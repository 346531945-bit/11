import {
  Injectable,
  Inject,
  Logger,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { SCRIPTS } from '@server/common/constants';
import {
  DRIZZLE_DATABASE,
  type PostgresJsDatabase,
} from '@server/selfhosted/platform.module';
// eslint-disable-next-line import/no-extraneous-dependencies
import { PermissionService } from '@server/selfhosted/platform.module';
import { and, asc, eq, inArray, ne, sql } from 'drizzle-orm';
import { scripts } from '@server/database/schema';
import { parseScriptShots } from '@server/common/schemas/jsonb-schemas';
import { OperationLogService } from '../operation-logs/operation-log.service';
import { UnifiedAiService } from '../ai-service/unified-ai.service';
import type { ScriptShot } from '@shared/api.interface';
import { generateTaskId } from './scripts-utils';

type ScriptRow = typeof scripts.$inferSelect;

interface LocalizeResultItem {
  code: string;
  originalMarket: string;
  shotCount: number;
  success: boolean;
  modelUsed?: string;
  error?: string;
  originalNarrationLen: number;
  newNarrationLen: number;
}

export interface BatchLocalizeResult {
  total: number;
  success: number;
  failed: number;
  items: LocalizeResultItem[];
}

export interface BatchTranslateTaskState {
  taskId: string;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  total: number;
  completed: number;
  failed: number;
  currentScriptName?: string;
  errors: Array<{ scriptId: string; message: string }>;
}

@Injectable()
export class ScriptsLocalizeService {
  private readonly logger = new Logger(ScriptsLocalizeService.name);
  private readonly batchLocalizeTasks = new Map<string, BatchTranslateTaskState>();
  private readonly fillChineseTasks = new Map<string, BatchTranslateTaskState>();
  private readonly batchEnrichTasks = new Map<string, BatchTranslateTaskState>();

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly operationLogService: OperationLogService,
    private readonly unifiedAiService: UnifiedAiService,
    private readonly permissionService: PermissionService,
  ) {}

  private async isAdmin(): Promise<boolean> {
    const permData = await this.permissionService.getUserPermissions({});
    if (!permData || !permData.roles || permData.roles.length === 0) return false;
    return permData.roles.includes('admin');
  }

  private async updateShotsAtomically(
    scriptId: string,
    mutator: (shots: ScriptShot[]) => ScriptShot[],
  ): Promise<ScriptShot[]> {
    return this.db.transaction(async (tx) => {
      const locked = await tx
        .select({ shots: scripts.shots })
        .from(scripts)
        .where(eq(scripts.id, scriptId))
        .for('update')
        .limit(1);
      if (locked.length === 0) {
        throw new NotFoundException('脚本不存在');
      }
      const currentShots: ScriptShot[] = locked[0].shots as ScriptShot[];
      const updatedShots = mutator(currentShots);
      await tx
        .update(scripts)
        // ScriptShot 是名义 interface，drizzle jsonb 列接受 Record<string, unknown>[]，
        // 结构兼容但 TS 类型不互通，需 as unknown 中转；运行时 drizzle 做 JSON.stringify
        .set({ shots: updatedShots as unknown as Record<string, unknown>[] })
        .where(eq(scripts.id, scriptId));
      return updatedShots;
    });
  }

  async fillChineseTranslation(userId: string): Promise<{ total: number; translated: number; skipped: number }> {
    const isAdmin = await this.isAdmin();
    const conditions = [eq(scripts.market, 'vn')];
    if (!isAdmin) {
      conditions.push(sql`(${scripts.createdBy}).user_id = ${userId}`);
    }
    const rows: ScriptRow[] = await this.db
      .select()
      .from(scripts)
      .where(and(...conditions))
      .orderBy(asc(scripts.code));

    const toTranslate: ScriptRow[] = [];
    let skipped = 0;

    for (const row of rows) {
      const originalShots = parseScriptShots(row.shots) as ScriptShot[];
      const needsTranslation = originalShots.some((shot: ScriptShot) => {
        const dc = shot.dialogueChinese ?? '';
        return dc === '' || dc === shot.dialogueOriginal;
      });
      if (needsTranslation) {
        toTranslate.push(row);
      } else {
        skipped += 1;
      }
    }

    let translated = 0;
    const BATCH_SIZE = SCRIPTS.BATCH_TRANSLATE_SIZE;

    for (let i = 0; i < toTranslate.length; i += BATCH_SIZE) {
      const batch = toTranslate.slice(i, i + BATCH_SIZE);
      try {
        const batchInput = batch.map((r: ScriptRow) => ({
          id: r.id,
          code: r.code,
          shots: r.shots,
        }));

        const systemPrompt = '你是专业翻译，把越南语短视频口播翻译成中文，风格口语化、适合跨境电商语境。';
        const userPrompt = [
          '给以下多个越南语脚本（JSON 数组）做翻译，每个脚本的 shots 每镜 dialogueOriginal 是越南语，请把中文翻译填入 dialogueChinese。',
          'subtitle 不需要翻译，保持原样。',
          '输出格式为 JSON 数组，每个元素包含 id、code、shots 三个字段，shots 长度必须与输入一致。',
          '只返回完整 JSON，不要任何多余的文字、解释、标记或代码块。',
          '',
          JSON.stringify(batchInput, null, 2),
        ].join('\n');

        const chatResult = await this.unifiedAiService.callChat(
          'text_script_translate_zh',
          [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        );

        if (!chatResult.success || !chatResult.result?.text) {
          throw new BadRequestException(chatResult.message || 'AI 翻译失败');
        }

        const parsed = this.unifiedAiService.extractJson(chatResult.result.text);
        const results = Array.isArray(parsed) ? parsed : (parsed.results ?? parsed.items ?? []);

        if (!Array.isArray(results) || results.length === 0) {
          throw new BadRequestException('返回结果不是有效数组');
        }

        for (const itemRaw of results) {
          const item = itemRaw as Record<string, unknown>;
          const scriptId = String(item.id ?? '');
          const originalRow = batch.find((r: ScriptRow) => r.id === scriptId);
          if (!originalRow) continue;

          const originalShots = originalRow.shots as ScriptShot[];
          const newShotsRaw = item.shots;
          if (!Array.isArray(newShotsRaw) || newShotsRaw.length !== originalShots.length) {
            this.logger.warn(`[补全中文翻译] 脚本 ${originalRow.code} 镜头数不一致，跳过`);
            skipped += 1;
            continue;
          }

          const newShots: ScriptShot[] = originalShots.map((origShot: ScriptShot, idx: number) => {
            const raw = newShotsRaw[idx] as Record<string, unknown>;
            return {
              ...origShot,
              dialogueChinese: typeof raw.dialogueChinese === 'string'
                ? raw.dialogueChinese
                : origShot.dialogueChinese,
            };
          });

          await this.updateShotsAtomically(originalRow.id, () => newShots);
          // 同步更新 updatedBy
          await this.db
            .update(scripts)
            .set({ updatedBy: userId })
            .where(eq(scripts.id, originalRow.id));

          translated += 1;

          this.logger.log(`[补全中文翻译] 脚本 ${originalRow.code} 完成，${originalShots.length} 镜`);

          void this.operationLogService.create({
            module: '脚本库',
            action: '补全中文翻译',
            targetType: '脚本',
            targetCode: originalRow.code,
            targetName: `脚本 ${originalRow.code}`,
            detail: `越南语脚本补全中文翻译，镜头数：${newShots.length}；模型：${chatResult.model ?? ''}`,
            status: 'success',
            operatorId: userId,
          });
        }
      } catch (error: unknown) {
        const errorMsg = error instanceof Error ? error.message : String(error);
        skipped += batch.length;
        this.logger.error(`[补全中文翻译] 批次 ${i / BATCH_SIZE + 1} 失败: ${errorMsg}`);
      }
    }

    return {
      total: rows.length,
      translated,
      skipped,
    };
  }

  async batchLocalizeToVietnamese(userId: string): Promise<BatchLocalizeResult> {
    const isAdmin = await this.isAdmin();
    const conditions = [ne(scripts.market, 'vn'), ne(scripts.market, 'zh')];
    if (!isAdmin) {
      conditions.push(sql`(${scripts.createdBy}).user_id = ${userId}`);
    }
    const rows: ScriptRow[] = await this.db
      .select()
      .from(scripts)
      .where(and(...conditions))
      .orderBy(asc(scripts.code));

    const items: LocalizeResultItem[] = [];
    let success = 0;
    let failed = 0;

    for (const row of rows) {
      const originalShots = parseScriptShots(row.shots) as ScriptShot[];
      const originalNarrationLen = (row.fullNarration ?? '').length;
      const baseItem: LocalizeResultItem = {
        code: row.code,
        originalMarket: row.market,
        shotCount: originalShots.length,
        success: false,
        originalNarrationLen,
        newNarrationLen: 0,
      };

      try {
        const prompt = this.buildVietnameseLocalizePrompt(
          row.category,
          row.market,
          row.hookType,
          originalShots,
        );

        const chatResult = await this.unifiedAiService.callChat(
          'text_script_translate_vi',
          [{ role: 'user', content: prompt }],
          { refType: 'script', refId: row.code },
        );

        if (!chatResult.success || !chatResult.result?.text) {
          throw new BadRequestException(chatResult.message || 'AI 调用失败');
        }

        const modelUsed = chatResult.model || 'script_generation primary';
        const parsed = this.unifiedAiService.extractJson(chatResult.result.text);
        const newShotsRaw = parsed.shots;
        const fullNarration = typeof parsed.fullNarration === 'string'
          ? parsed.fullNarration
          : '';

        if (!Array.isArray(newShotsRaw)) {
          throw new BadRequestException('返回的 shots 不是数组');
        }
        if (newShotsRaw.length !== originalShots.length) {
          throw new BadRequestException(
            `镜头数不一致：原文 ${originalShots.length} 镜，返回 ${newShotsRaw.length} 镜`,
          );
        }

        const newShots: ScriptShot[] = originalShots.map((origShot: ScriptShot, idx: number) => {
          const raw = newShotsRaw[idx] as Record<string, unknown>;
          return {
            ...origShot,
            dialogueOriginal: typeof raw.dialogueOriginal === 'string' ? raw.dialogueOriginal : '',
            dialogueChinese: typeof raw.dialogueChinese === 'string'
              ? raw.dialogueChinese
              : origShot.dialogueChinese,
            subtitle: typeof raw.subtitle === 'string' ? raw.subtitle : '',
          };
        });

        await this.updateShotsAtomically(row.id, () => newShots);
        // 同步更新非 shot 字段
        await this.db
          .update(scripts)
          .set({
            fullNarration,
            market: 'vn',
            updatedBy: userId,
          })
          .where(eq(scripts.id, row.id));

        baseItem.success = true;
        baseItem.modelUsed = modelUsed;
        baseItem.newNarrationLen = fullNarration.length;
        success += 1;

        void this.operationLogService.create({
          module: '脚本库',
          action: '本地化越南语',
          targetType: '脚本',
          targetCode: row.code,
          targetName: `脚本 ${row.code}`,
          detail: `原市场：${row.market} → 新市场：越南语；镜头数：${newShots.length}；` +
            `使用模型：${modelUsed}；原旁白长度：${originalNarrationLen}；新旁白长度：${fullNarration.length}`,
          status: 'success',
          operatorId: userId,
        });
      } catch (error: unknown) {
        const errorMsg = error instanceof Error ? error.message : String(error);
        baseItem.error = errorMsg;
        failed += 1;

        this.logger.error(`[本地化越南语] 脚本 ${row.code} 失败: ${errorMsg}`);

        void this.operationLogService.create({
          module: '脚本库',
          action: '本地化越南语',
          targetType: '脚本',
          targetCode: row.code,
          targetName: `脚本 ${row.code}`,
          detail: `原市场：${row.market} → 新市场：越南语；镜头数：${originalShots.length}；` +
            `失败：${errorMsg}`,
          status: 'failed',
          errorMessage: errorMsg,
          operatorId: userId,
        });
      }

      items.push(baseItem);
    }

    return {
      total: rows.length,
      success,
      failed,
      items,
    };
  }

  // ====== 批量翻译异步任务 ======

  private scheduleTaskCleanup(map: Map<string, BatchTranslateTaskState>, taskId: string): void {
    setTimeout(() => {
      map.delete(taskId);
    }, SCRIPTS.TASK_CLEANUP_MS);
  }

  /**
   * 启动越南语本地化批量翻译（异步 fire-and-forget）
   */
  startBatchLocalizeVietnamese(
    scriptIds: string[],
    userId: string,
  ): { taskId: string; total: number } {
    const taskId = generateTaskId('batch_localize_vn');
    const total = scriptIds.length;
    this.batchLocalizeTasks.set(taskId, {
      taskId,
      status: 'pending',
      total,
      completed: 0,
      failed: 0,
      errors: [],
    });

    void this.runBatchLocalize(taskId, scriptIds, userId).catch((err: unknown) => {
      this.logger.error(
        `批量本地化越南语任务失败: ${taskId}`,
        err instanceof Error ? err.stack : String(err),
      );
      const state = this.batchLocalizeTasks.get(taskId);
      if (state) {
        state.status = 'failed';
        this.scheduleTaskCleanup(this.batchLocalizeTasks, taskId);
      }
    });

    return { taskId, total };
  }

  getBatchLocalizeStatus(taskId: string): BatchTranslateTaskState | null {
    return this.batchLocalizeTasks.get(taskId) ?? null;
  }

  private async runBatchLocalize(
    taskId: string,
    scriptIds: string[],
    userId: string,
  ): Promise<void> {
    const state = this.batchLocalizeTasks.get(taskId);
    if (!state) return;
    state.status = 'processing';

    const isAdmin = await this.isAdmin();
    const conditions = [inArray(scripts.id, scriptIds)];
    if (!isAdmin) {
      conditions.push(sql`(${scripts.createdBy}).user_id = ${userId}`);
    }
    const rows: ScriptRow[] = await this.db
      .select()
      .from(scripts)
      .where(and(...conditions))
      .orderBy(asc(scripts.code));

    state.total = rows.length;

    for (const row of rows) {
      state.currentScriptName = row.code;
      const originalShots = parseScriptShots(row.shots) as ScriptShot[];

      try {
        const prompt = this.buildVietnameseLocalizePrompt(
          row.category,
          row.market,
          row.hookType,
          originalShots,
        );

        const chatResult = await this.unifiedAiService.callChat(
          'text_script_translate_vi',
          [{ role: 'user', content: prompt }],
          { refType: 'script', refId: row.code },
        );

        if (!chatResult.success || !chatResult.result?.text) {
          throw new BadRequestException(chatResult.message || 'AI 调用失败');
        }

        const modelUsed = chatResult.model || 'script_generation primary';
        const parsed = this.unifiedAiService.extractJson(chatResult.result.text);
        const newShotsRaw = parsed.shots;
        const fullNarration = typeof parsed.fullNarration === 'string'
          ? parsed.fullNarration
          : '';

        if (!Array.isArray(newShotsRaw)) {
          throw new BadRequestException('返回的 shots 不是数组');
        }
        if (newShotsRaw.length !== originalShots.length) {
          throw new BadRequestException(
            `镜头数不一致：原文 ${originalShots.length} 镜，返回 ${newShotsRaw.length} 镜`,
          );
        }

        const newShots: ScriptShot[] = originalShots.map((origShot: ScriptShot, idx: number) => {
          const raw = newShotsRaw[idx] as Record<string, unknown>;
          return {
            ...origShot,
            dialogueOriginal: typeof raw.dialogueOriginal === 'string' ? raw.dialogueOriginal : '',
            dialogueChinese: typeof raw.dialogueChinese === 'string'
              ? raw.dialogueChinese
              : origShot.dialogueChinese,
            subtitle: typeof raw.subtitle === 'string' ? raw.subtitle : '',
          };
        });

        await this.updateShotsAtomically(row.id, () => newShots);
        // 同步更新非 shot 字段
        await this.db
          .update(scripts)
          .set({
            fullNarration,
            market: 'vn',
            updatedBy: userId,
          })
          .where(eq(scripts.id, row.id));

        state.completed += 1;

        void this.operationLogService.create({
          module: '脚本库',
          action: '本地化越南语',
          targetType: '脚本',
          targetCode: row.code,
          targetName: `脚本 ${row.code}`,
          detail: `原市场：${row.market} → 新市场：越南语；镜头数：${newShots.length}；` +
            `使用模型：${modelUsed}；原旁白长度：${originalShots.length}；新旁白长度：${fullNarration.length}`,
          status: 'success',
          operatorId: userId,
        });
      } catch (error: unknown) {
        const errorMsg = error instanceof Error ? error.message : String(error);
        state.failed += 1;
        state.errors.push({ scriptId: row.id, message: errorMsg });

        this.logger.error(`[本地化越南语] 脚本 ${row.code} 失败: ${errorMsg}`);

        void this.operationLogService.create({
          module: '脚本库',
          action: '本地化越南语',
          targetType: '脚本',
          targetCode: row.code,
          targetName: `脚本 ${row.code}`,
          detail: `原市场：${row.market} → 新市场：越南语；镜头数：${originalShots.length}；` +
            `失败：${errorMsg}`,
          status: 'failed',
          errorMessage: errorMsg,
          operatorId: userId,
        });
      }
    }

    state.status = state.failed === state.total && state.total > 0 ? 'failed' : 'completed';
    state.currentScriptName = undefined;
    this.scheduleTaskCleanup(this.batchLocalizeTasks, taskId);
  }

  /**
   * 启动中文翻译补全（异步 fire-and-forget）
   */
  startFillChineseTranslation(userId: string): { taskId: string; total: number } {
    const taskId = generateTaskId('fill_zh');
    this.fillChineseTasks.set(taskId, {
      taskId,
      status: 'pending',
      total: 0,
      completed: 0,
      failed: 0,
      errors: [],
    });

    void this.runFillChinese(taskId, userId).catch((err: unknown) => {
      this.logger.error(
        `批量补全中文翻译后台执行失败: ${taskId}`,
        err instanceof Error ? err.stack : String(err),
      );
      const state = this.fillChineseTasks.get(taskId);
      if (state) {
        state.status = 'failed';
        this.scheduleTaskCleanup(this.fillChineseTasks, taskId);
      }
    });

    return { taskId, total: 0 };
  }

  getFillChineseTranslationStatus(taskId: string): BatchTranslateTaskState | null {
    return this.fillChineseTasks.get(taskId) ?? null;
  }

  private async runFillChinese(taskId: string, userId: string): Promise<void> {
    const state = this.fillChineseTasks.get(taskId);
    if (!state) return;
    state.status = 'processing';

    const isAdmin = await this.isAdmin();
    const conditions = [eq(scripts.market, 'vn')];
    if (!isAdmin) {
      conditions.push(sql`(${scripts.createdBy}).user_id = ${userId}`);
    }
    const rows: ScriptRow[] = await this.db
      .select()
      .from(scripts)
      .where(and(...conditions))
      .orderBy(asc(scripts.code));

    const toTranslate: ScriptRow[] = [];

    for (const row of rows) {
      const originalShots = parseScriptShots(row.shots) as ScriptShot[];
      const needsTranslation = originalShots.some((shot: ScriptShot) => {
        const dc = shot.dialogueChinese ?? '';
        return dc === '' || dc === shot.dialogueOriginal;
      });
      if (needsTranslation) {
        toTranslate.push(row);
      }
    }

    state.total = toTranslate.length;
    const BATCH_SIZE = SCRIPTS.BATCH_TRANSLATE_SIZE;

    for (let i = 0; i < toTranslate.length; i += BATCH_SIZE) {
      const batch = toTranslate.slice(i, i + BATCH_SIZE);
      try {
        const batchInput = batch.map((r: ScriptRow) => ({
          id: r.id,
          code: r.code,
          shots: r.shots,
        }));

        const systemPrompt = '你是专业翻译，把越南语短视频口播翻译成中文，风格口语化、适合跨境电商语境。';
        const userPrompt = [
          '给以下多个越南语脚本（JSON 数组）做翻译，每个脚本的 shots 每镜 dialogueOriginal 是越南语，请把中文翻译填入 dialogueChinese。',
          'subtitle 不需要翻译，保持原样。',
          '输出格式为 JSON 数组，每个元素包含 id、code、shots 三个字段，shots 长度必须与输入一致。',
          '只返回完整 JSON，不要任何多余的文字、解释、标记或代码块。',
          '',
          JSON.stringify(batchInput, null, 2),
        ].join('\n');

        const chatResult = await this.unifiedAiService.callChat(
          'text_script_translate_zh',
          [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        );

        if (!chatResult.success || !chatResult.result?.text) {
          throw new BadRequestException(chatResult.message || 'AI 翻译失败');
        }

        const parsed = this.unifiedAiService.extractJson(chatResult.result.text);
        const results = Array.isArray(parsed) ? parsed : (parsed.results ?? parsed.items ?? []);

        if (!Array.isArray(results) || results.length === 0) {
          throw new BadRequestException('返回结果不是有效数组');
        }

        for (const itemRaw of results) {
          const item = itemRaw as Record<string, unknown>;
          const scriptId = String(item.id ?? '');
          const originalRow = batch.find((r: ScriptRow) => r.id === scriptId);
          if (!originalRow) continue;

          const originalShots = originalRow.shots as ScriptShot[];
          const newShotsRaw = item.shots;
          if (!Array.isArray(newShotsRaw) || newShotsRaw.length !== originalShots.length) {
            this.logger.warn(`[补全中文翻译] 脚本 ${originalRow.code} 镜头数不一致，跳过`);
            state.failed += 1;
            state.errors.push({
              scriptId: originalRow.id,
              message: '镜头数不一致',
            });
            continue;
          }

          const newShots: ScriptShot[] = originalShots.map((origShot: ScriptShot, idx: number) => {
            const raw = newShotsRaw[idx] as Record<string, unknown>;
            return {
              ...origShot,
              dialogueChinese: typeof raw.dialogueChinese === 'string'
                ? raw.dialogueChinese
                : origShot.dialogueChinese,
            };
          });

          await this.updateShotsAtomically(originalRow.id, () => newShots);
          // 同步更新 updatedBy
          await this.db
            .update(scripts)
            .set({ updatedBy: userId })
            .where(eq(scripts.id, originalRow.id));

          state.completed += 1;
          state.currentScriptName = originalRow.code;

          void this.operationLogService.create({
            module: '脚本库',
            action: '补全中文翻译',
            targetType: '脚本',
            targetCode: originalRow.code,
            targetName: `脚本 ${originalRow.code}`,
            detail: `越南语脚本补全中文翻译，镜头数：${newShots.length}；模型：${chatResult.model ?? ''}`,
            status: 'success',
            operatorId: userId,
          });
        }
      } catch (error: unknown) {
        const errorMsg = error instanceof Error ? error.message : String(error);
        for (const row of batch) {
          state.failed += 1;
          state.errors.push({ scriptId: row.id, message: errorMsg });
        }
        this.logger.error(`[补全中文翻译] 批次 ${i / BATCH_SIZE + 1} 失败: ${errorMsg}`);
      }
    }

    state.status = state.failed === state.total && state.total > 0 ? 'failed' : 'completed';
    state.currentScriptName = undefined;
    this.scheduleTaskCleanup(this.fillChineseTasks, taskId);
  }

  private buildVietnameseLocalizePrompt(
    category: string,
    market: string,
    hookType: string,
    shots: ScriptShot[],
  ): string {
    const shotsJson = JSON.stringify(shots, null, 2);
    return `你是资深跨境电商短视频脚本本地化专家，请把以下短视频脚本做越南语本地化重写。

要求：
1. 不要直译，要用越南人日常口语自然表达，保留原有的卖点、节奏、Hook 点和镜头顺序。
2. 每镜的口播（dialogueOriginal）和字幕（subtitle）都改成地道越南语。
3. dialogueChinese 字段保留原文（原语言是什么就保留什么，作为对照），不要改。
4. 镜头数量必须与原文一致，每镜时长不变。
5. 去掉所有具体价格、折扣数字和竞品品牌名，保留卖点描述。
6. 只返回 JSON，格式如下：
{
  "shots": [
    {
      "shotNo": "1",
      "dialogueOriginal": "越南语口播",
      "dialogueChinese": "原文保留",
      "subtitle": "越南语字幕"
    }
  ],
  "fullNarration": "完整越南语旁白（所有镜头口播拼接）"
}

原脚本信息：
- 品类：${category}
- 原市场：${market}
- 开头类型：${hookType}

镜头数据：
${shotsJson}`;
  }

  startBatchEnrich(userId: string): { taskId: string; total: number } {
    const taskId = generateTaskId('batch_enrich');
    this.batchEnrichTasks.set(taskId, {
      taskId,
      status: 'pending',
      total: 0,
      completed: 0,
      failed: 0,
      errors: [],
    });

    void this.runBatchEnrich(taskId, userId).catch((err: unknown) => {
      this.logger.error(
        `批量补全脚本任务失败: ${taskId}`,
        err instanceof Error ? err.stack : String(err),
      );
      const state = this.batchEnrichTasks.get(taskId);
      if (state) {
        state.status = 'failed';
        this.scheduleTaskCleanup(this.batchEnrichTasks, taskId);
      }
    });

    return { taskId, total: 0 };
  }

  getBatchEnrichStatus(taskId: string): BatchTranslateTaskState | null {
    return this.batchEnrichTasks.get(taskId) ?? null;
  }

  private async runBatchEnrich(taskId: string, userId: string): Promise<void> {
    const state = this.batchEnrichTasks.get(taskId);
    if (!state) return;
    state.status = 'processing';

    const isAdmin = await this.isAdmin();
    const allRows: Array<{
      id: string;
      code: string;
      category: string;
      market: string;
      hookType: string;
      shots: unknown;
      fullNarration: string;
    }> = await this.db
      .select({
        id: scripts.id,
        code: scripts.code,
        category: scripts.category,
        market: scripts.market,
        hookType: scripts.hookType,
        shots: scripts.shots,
        fullNarration: scripts.fullNarration,
      })
      .from(scripts)
      .where(
        isAdmin
          ? sql`1=1`
          : sql`(${scripts.createdBy}).user_id = ${userId}`,
      )
      .orderBy(asc(scripts.code));

    const toEnrich: typeof allRows = [];
    for (const row of allRows) {
      const parsedShots = parseScriptShots(row.shots) as ScriptShot[];
      const hasNarration = row.fullNarration && row.fullNarration.trim().length > 0;
      const shotsHaveDialogue = parsedShots.every(
        (s: ScriptShot) => s.dialogueOriginal && s.dialogueOriginal.trim().length > 0,
      );
      const hasEnoughShots = parsedShots.length >= 3;

      if (!hasNarration || !shotsHaveDialogue || !hasEnoughShots) {
        toEnrich.push(row);
      }
    }

    state.total = toEnrich.length;

    const BATCH_SIZE = SCRIPTS.BATCH_ENRICH_SIZE;
    let completed = 0;

    for (let i = 0; i < toEnrich.length; i += BATCH_SIZE) {
      const batch = toEnrich.slice(i, i + BATCH_SIZE);
      const batchInput = batch.map((row) => {
        const parsedShots = parseScriptShots(row.shots) as ScriptShot[];
        return {
          id: row.id,
          code: row.code,
          category: row.category,
          market: row.market,
          hookType: row.hookType,
          shotCount: parsedShots.length,
          shots: parsedShots.map((s: ScriptShot) => ({
            shotNo: s.shotNo,
            duration: s.duration || '6s',
            shotType: s.shotType || '',
            description: s.description || '',
          })),
        };
      });

      const targetLanguage = '越南语';
      const systemPrompt = `你是越南跨境电商短视频脚本专家。输出${targetLanguage}口播文案，简短有感染力，符合TikTok带货风格。只输出JSON，不要任何解释。`;

      const userPrompt = [
        '补全以下越南语塑身衣短视频脚本：',
        '- 若镜头<3个：拆成4-5个连贯镜头，每个镜头有shotType/description/dialogueOriginal/dialogueChinese/subtitle',
        '- 若镜头已有但缺dialogueOriginal：根据画面描述生成越南语口播+中文翻译+字幕',
        '- 生成fullNarration（所有镜头口播拼接成完整旁白，越南语）',
        '',
        '【输入】',
        JSON.stringify(batchInput[0], null, 2),
        '',
        '【输出】JSON对象：{"id": "...", "code": "...", "shots": [...], "fullNarration": "..."}',
        'shotNo为字符串，dialogueOriginal/subtitle/fullNarration用越南语，dialogueChinese/shotType/description用中文',
      ].join('\n');

      try {
        const chatResult = await this.unifiedAiService.callChat(
          'text_script_enrich_vi',
          [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          { temperature: 0.7, refType: 'script', refId: batch[0].code },
        );

        if (!chatResult.success || !chatResult.result) {
          throw new BadRequestException(chatResult.message || 'AI 调用失败');
        }

        const raw = this.unifiedAiService.extractJson(chatResult.result.text);
        const singleItem = Array.isArray(raw) ? raw[0] : raw;
        const results = singleItem ? [singleItem] : [];

        for (const item of results) {
          const id = String((item as Record<string, unknown>).id || '');
          const code = String((item as Record<string, unknown>).code || '');
          const newShots = Array.isArray((item as Record<string, unknown>).shots)
            ? (item as Record<string, unknown>).shots as unknown[]
            : [];
          const fullNarration =
            typeof (item as Record<string, unknown>).fullNarration === 'string'
              ? (item as Record<string, unknown>).fullNarration as string
              : '';

          if (!id || newShots.length < 1) {
            state.errors.push({ scriptId: id || code, message: '返回数据格式不正确' });
            state.failed += 1;
            continue;
          }

          const normalizedShots: ScriptShot[] = newShots.map(
            (s: unknown, idx: number) => {
              const rec = s as Record<string, unknown>;
              return {
                shotNo: typeof rec.shotNo === 'string' && rec.shotNo ? rec.shotNo : String(idx + 1),
                duration: typeof rec.duration === 'string' && rec.duration ? rec.duration : '6s',
                shotType: typeof rec.shotType === 'string' ? rec.shotType : '',
                shotAngle: typeof rec.shotAngle === 'string' ? rec.shotAngle : '',
                transition: typeof rec.transition === 'string' ? rec.transition : '硬切',
                description: typeof rec.description === 'string' ? rec.description : '',
                dialogueOriginal: typeof rec.dialogueOriginal === 'string' ? rec.dialogueOriginal : '',
                dialogueChinese: typeof rec.dialogueChinese === 'string' ? rec.dialogueChinese : '',
                subtitle: typeof rec.subtitle === 'string' ? rec.subtitle : '',
                imageUrl: typeof rec.imageUrl === 'string' ? rec.imageUrl : '',
                imageModel: typeof rec.imageModel === 'string' ? rec.imageModel : '',
              };
            },
          );

          const patch: Partial<typeof scripts.$inferInsert> = {};
          patch.fullNarration = fullNarration;
          patch.updatedAt = new Date();
          // userProfile custom type 写入需要 drizzle encoder 处理 string → ROW(...)
          // TS 类型声明为 string 但 drizzle $inferInsert 推导出 custom type 实例类型，需断言
          patch.updatedBy = userId as unknown as typeof scripts.$inferInsert.updatedBy;

          try {
            // shots 可能改变数量（拆镜头），用 updateShotsAtomically 原子替换
            await this.updateShotsAtomically(id, () => normalizedShots);
            // 同步更新非 shot 字段
            const updated = await this.db
              .update(scripts)
              .set(patch)
              .where(eq(scripts.id, id))
              .returning({ id: scripts.id });

            if (updated.length > 0) {
              completed += 1;
              state.completed = completed;
              state.currentScriptName = code;
            } else {
              state.errors.push({ scriptId: code, message: '更新失败，未找到记录' });
              state.failed += 1;
            }
          } catch (err) {
            if (err instanceof NotFoundException) {
              state.errors.push({ scriptId: code, message: '更新失败，未找到记录' });
            } else {
              const errorMsg = err instanceof Error ? err.message : String(err);
              state.errors.push({ scriptId: code, message: `更新失败：${errorMsg}` });
            }
            state.failed += 1;
          }
        }

        const missingResults = batch.length - results.length;
        if (missingResults > 0) {
          const returnedCodes = new Set(
            results.map((r: unknown) => String((r as Record<string, unknown>).code || '')),
          );
          for (const row of batch) {
            if (!returnedCodes.has(row.code)) {
              state.errors.push({ scriptId: row.code, message: 'AI 返回中缺少该脚本' });
              state.failed += 1;
            }
          }
        }
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        for (const row of batch) {
          state.errors.push({ scriptId: row.code, message: errorMsg });
          state.failed += 1;
        }
      }

      this.logger.log(`批量补全进度：${Math.min(i + BATCH_SIZE, toEnrich.length)} / ${toEnrich.length}`);
    }

    state.status = 'completed';
    this.scheduleTaskCleanup(this.batchEnrichTasks, taskId);
  }
}
