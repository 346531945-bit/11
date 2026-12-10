import {
  Injectable,
  Inject,
  Logger,
} from '@nestjs/common';
import {
  DRIZZLE_DATABASE,
  type PostgresJsDatabase,
} from '@server/selfhosted/platform.module';
import { eq } from 'drizzle-orm';
import { scripts, categories } from '@server/database/schema';
import { UnifiedAiService } from '../ai-service/unified-ai.service';
import { SCRIPTS } from '@server/common/constants';
import { extractJsonFromText } from '@server/common/utils/json-extract.util';

type ScriptRow = typeof scripts.$inferSelect;

export interface CategoryFitResult {
  mainCategory: string;
  fitCategories: string[];
  fitDescription: string;
}

export interface BackfillResult {
  taskId: string;
  status: 'running' | 'completed' | 'failed';
  total: number;
  success: number;
  failed: number;
  skipped: number;
  failedItems: Array<{ id: string; code?: string; error: string }>;
  startedAt: string;
  endedAt?: string;
}

// 大品类 key → 中文标签映射（从 PRODUCT_MATCHER.CATEGORY_NORM 同步）
const MAIN_CATEGORY_KEYS = [
  'shapewear',
  'bra',
  'leggings',
  'dress',
  'top',
  'swimsuit',
  'pajamas',
  'sock',
] as const;

const MAIN_CATEGORY_LABELS: Record<string, string> = {
  shapewear: '塑身裤/收腹裤类',
  bra: '文胸/内衣类',
  leggings: '打底裤/瑜伽裤类',
  dress: '连衣裙/裙装类',
  top: '上衣/T恤类',
  swimsuit: '泳衣/比基尼类',
  pajamas: '家居服/睡衣类',
  sock: '袜子类',
};

// 默认细分类目候选列表
const DEFAULT_FIT_CATEGORY_POOL = [
  '塑身衣', '连体塑身衣', '分体塑身衣', '塑身裤', '收腹裤',
  '收腹内裤', '高腰短裤', '提臀裤', '收腹带', '束腰',
  '文胸', '无痕文胸', '聚拢文胸', '运动文胸',
  '打底裤', '瑜伽裤',
  '连衣裙', '裙装',
  '上衣', 'T恤', '衬衫', '卫衣',
  '泳衣', '比基尼',
  '家居服', '睡衣',
  '袜子', '丝袜', '连裤袜',
];

@Injectable()
export class ScriptCategoryFitService {
  private readonly logger = new Logger(ScriptCategoryFitService.name);

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly unifiedAiService: UnifiedAiService,
  ) {}

  /**
   * 分析单条脚本的品类适配信息
   */
  async analyzeScriptCategory(scriptRow: ScriptRow): Promise<CategoryFitResult> {
    const scriptContent = this.buildScriptAnalysisText(scriptRow);

    const categoryNames = await this.loadCategoryNames();
    const fitCategoryPool = this.mergeFitCategoryPool(categoryNames);

    const systemPrompt = [
      '你是跨境电商品类分析专家，擅长根据短视频脚本内容判断其最适合推广的产品品类。',
      '请仔细阅读脚本内容，分析其核心产品类型、卖点和使用场景，输出品类适配结果。',
    ].join('\n');

    const userPrompt = [
      '【脚本内容】',
      scriptContent,
      '',
      '【分析要求】',
      '1. mainCategory：从以下大品类 key 中选择 1 个最匹配的作为主品类：',
      `   ${MAIN_CATEGORY_KEYS.join('、')}`,
      '   对应中文含义：',
      ...Object.entries(MAIN_CATEGORY_LABELS).map(
        ([key, label]) => `   - ${key}：${label}`,
      ),
      '',
      '2. fitCategories：从以下细分类目中选择 2-5 个最适配的（中文名称）：',
      `   ${fitCategoryPool.join('、')}`,
      '   要求：真实合理，与脚本内容高度相关。如果脚本内容涉及列表之外但真实存在的细分类目，也可以适量补充。',
      '',
      '3. fitDescription：一句话说明这个脚本适合什么类型的产品、突出什么卖点。中文，30字以内。',
      '',
      '【输出格式】',
      '严格输出 JSON 对象，不要 markdown 包裹、不要多余解释。字段：',
      '{ "mainCategory": "string", "fitCategories": ["string", ...], "fitDescription": "string" }',
    ].join('\n');

    const chatResult = await this.unifiedAiService.callChat(
      'text_script_category_fit',
      [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      { temperature: 0.3 },
    );

    if (!chatResult.success || !chatResult.result) {
      throw new Error(chatResult.message || '品类分析失败');
    }

    const raw = extractJsonFromText(chatResult.result.text);
    if (!raw) {
      throw new Error('品类分析返回不是合法 JSON');
    }
    return this.validateAndNormalizeResult(raw);
  }

  /**
   * 单条分析并保存
   */
  async analyzeAndSave(scriptId: string): Promise<void> {
    const rows = await this.db
      .select()
      .from(scripts)
      .where(eq(scripts.id, scriptId))
      .limit(1);

    if (rows.length === 0) {
      this.logger.warn(`analyzeAndSave: 脚本不存在 id=${scriptId}`);
      return;
    }

    const scriptRow = rows[0];

    // 幂等：已有有效 mainCategory 则跳过
    const existingFit = scriptRow.categoryFit as CategoryFitResult | null;
    if (existingFit && existingFit.mainCategory) {
      return;
    }

    const result = await this.analyzeScriptCategory(scriptRow);

    await this.db
      .update(scripts)
      .set({
        categoryFit: result as unknown as Record<string, unknown>,
      })
      .where(eq(scripts.id, scriptId));

    this.logger.log(
      `脚本 ${scriptRow.code} 品类分析完成: mainCategory=${result.mainCategory}, fitCategories=${result.fitCategories.join(',')}`,
    );
  }

  private backfillTasks = new Map<string, BackfillResult>();

  /**
   * 启动后台批量回填任务，立即返回 taskId
   */
  startBackfillTask(batchSize = 10): { taskId: string } {
    const taskId = `cat-fit-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const task: BackfillResult = {
      taskId,
      status: 'running',
      total: 0,
      success: 0,
      failed: 0,
      skipped: 0,
      failedItems: [],
      startedAt: new Date().toISOString(),
    };
    this.backfillTasks.set(taskId, task);

    void this.runBackfill(task, batchSize).catch((err: unknown) => {
      this.logger.error(`批量品类分析任务异常失败 taskId=${taskId}`, err instanceof Error ? err.stack : String(err));
      task.status = 'failed';
      task.endedAt = new Date().toISOString();
    });

    return { taskId };
  }

  /**
   * 查询回填任务状态
   */
  getBackfillStatus(taskId: string): BackfillResult | null {
    return this.backfillTasks.get(taskId) ?? null;
  }

  /**
   * 实际执行回填（后台异步）
   */
  private async runBackfill(task: BackfillResult, batchSize: number): Promise<void> {
    const effectiveBatchSize = batchSize > 0 ? batchSize : SCRIPTS.BATCH_TRANSLATE_SIZE;

    const allRows = await this.db
      .select({
        id: scripts.id,
        code: scripts.code,
        categoryFit: scripts.categoryFit,
      })
      .from(scripts)
      .where(eq(scripts.status, 'completed'));

    task.total = allRows.length;

    const pendingRows = allRows.filter((row) => {
      const fit = row.categoryFit as CategoryFitResult | null;
      if (fit && fit.mainCategory) {
        task.skipped += 1;
        return false;
      }
      return true;
    });

    this.logger.log(
      `品类回填 task=${task.taskId} 开始：total=${task.total}, pending=${pendingRows.length}, skipped=${task.skipped}, batchSize=${effectiveBatchSize}`,
    );

    for (let i = 0; i < pendingRows.length; i += effectiveBatchSize) {
      const batch = pendingRows.slice(i, i + effectiveBatchSize);

      for (const row of batch) {
        try {
          const fullRows = await this.db
            .select()
            .from(scripts)
            .where(eq(scripts.id, row.id))
            .limit(1);

          if (fullRows.length === 0) {
            task.skipped += 1;
            continue;
          }

          const result = await this.analyzeScriptCategory(fullRows[0]);

          await this.db
            .update(scripts)
            .set({
              categoryFit: result as unknown as Record<string, unknown>,
            })
            .where(eq(scripts.id, row.id));

          task.success += 1;
        } catch (err) {
          task.failed += 1;
          const errorMsg = err instanceof Error ? err.message : String(err);
          task.failedItems.push({
            id: row.id,
            code: row.code ?? undefined,
            error: errorMsg,
          });
          this.logger.warn(
            `品类分析失败 id=${row.id} code=${row.code}: ${errorMsg}`,
          );
        }
      }

      this.logger.log(
        `品类回填进度 task=${task.taskId}：${Math.min(i + effectiveBatchSize, pendingRows.length)}/${pendingRows.length} (success=${task.success}, failed=${task.failed})`,
      );
    }

    task.status = 'completed';
    task.endedAt = new Date().toISOString();
    this.logger.log(
      `品类回填完成 task=${task.taskId}：total=${task.total}, success=${task.success}, failed=${task.failed}, skipped=${task.skipped}`,
    );
  }

  /**
   * 批量回填所有 completed 状态脚本的 category_fit（同步版，慎用——会阻塞请求）
   * @deprecated 请使用 startBackfillTask 后台异步执行
   */
  async backfillAllScripts(batchSize = 10): Promise<BackfillResult> {
    const { taskId } = this.startBackfillTask(batchSize);
    await new Promise<void>((resolve) => {
      const check = (): void => {
        const t = this.backfillTasks.get(taskId);
        if (!t || t.status !== 'running') {
          resolve();
        } else {
          setTimeout(check, 2000);
        }
      };
      check();
    });
    return this.backfillTasks.get(taskId) ?? ({
      taskId,
      status: 'failed',
      total: 0,
      success: 0,
      failed: 0,
      skipped: 0,
      failedItems: [],
      startedAt: new Date().toISOString(),
    } as BackfillResult);
  }

  // ====== 内部方法 ======

  /**
   * 构造用于品类分析的脚本文本（精简版，控制 token 用量）
   */
  private buildScriptAnalysisText(scriptRow: ScriptRow): string {
    const master = scriptRow.masterStructure as Record<string, unknown> | null;
    const localization = scriptRow.localization as Record<string, unknown> | null;
    const shots = (scriptRow.shots as Array<Record<string, unknown>>) ?? [];

    const lines: string[] = [];

    lines.push(`标题：${scriptRow.title || ''}`);
    lines.push(`描述：${scriptRow.description || ''}`);
    lines.push(`前后对比：${scriptRow.beforeAfter || ''}`);
    lines.push(`CTA：${scriptRow.callToAction || ''}`);
    lines.push(`完整旁白：${scriptRow.fullNarration || ''}`);

    if (master) {
      lines.push(`整体结构：${master.overallStructure ?? ''}`);
      lines.push(`钩子类型：${master.hookType ?? ''}`);
    }

    if (localization) {
      lines.push(`人物设定：${localization.characterSetting ?? ''}`);
      lines.push(`场景风格：${localization.sceneStyle ?? ''}`);
    }

    // 取前 6 条分镜
    const shotSamples = shots.slice(0, 6);
    if (shotSamples.length > 0) {
      lines.push('');
      lines.push('分镜（前6条）：');
      shotSamples.forEach((shot, idx) => {
        lines.push(
          `  ${idx + 1}. 描述：${shot.description ?? ''} | 原文：${shot.dialogueOriginal ?? ''} | 中文：${shot.dialogueChinese ?? ''}`,
        );
      });
    }

    return lines.join('\n');
  }

  /**
   * 从 categories 表加载所有细分类目名
   */
  private async loadCategoryNames(): Promise<string[]> {
    try {
      const rows = await this.db
        .select({ name: categories.name })
        .from(categories);
      return rows.map((r) => r.name).filter(Boolean);
    } catch (err) {
      this.logger.warn(`加载 categories 表失败，使用默认池: ${err instanceof Error ? err.message : String(err)}`);
      return [];
    }
  }

  /**
   * 合并默认细分类目池和数据库 categories 表，去重
   */
  private mergeFitCategoryPool(dbCategories: string[]): string[] {
    const merged = new Set<string>(DEFAULT_FIT_CATEGORY_POOL);
    dbCategories.forEach((name) => {
      if (name && name.trim()) merged.add(name.trim());
    });
    return Array.from(merged);
  }

  /**
   * 校验并归一化 AI 返回的结果
   */
  private validateAndNormalizeResult(raw: unknown): CategoryFitResult {
    const obj = raw as Record<string, unknown>;

    let mainCategory = String(obj.mainCategory ?? '').trim();
    if (!MAIN_CATEGORY_KEYS.includes(mainCategory as typeof MAIN_CATEGORY_KEYS[number])) {
      // 尝试模糊匹配
      const lower = mainCategory.toLowerCase();
      const matched = MAIN_CATEGORY_KEYS.find((key) => key === lower);
      if (matched) {
        mainCategory = matched;
      } else {
        this.logger.warn(`mainCategory "${mainCategory}" 不在合法列表中，降级为 shapewear`);
        mainCategory = 'shapewear';
      }
    }

    let fitCategories: string[] = [];
    if (Array.isArray(obj.fitCategories)) {
      fitCategories = obj.fitCategories
        .map((c: unknown) => String(c ?? '').trim())
        .filter(Boolean);
    }
    if (fitCategories.length === 0) {
      fitCategories = ['塑身裤'];
    }
    if (fitCategories.length > 8) {
      fitCategories = fitCategories.slice(0, 8);
    }

    let fitDescription = String(obj.fitDescription ?? '').trim();
    if (!fitDescription) {
      fitDescription = '适合该品类产品的短视频推广脚本';
    }
    // 限制 50 字（宽松一点，避免截断有意义内容）
    if (fitDescription.length > 50) {
      fitDescription = fitDescription.slice(0, 50);
    }

    return { mainCategory, fitCategories, fitDescription };
  }
}
