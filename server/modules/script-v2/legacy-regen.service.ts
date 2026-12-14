import { Inject, Injectable, Logger } from '@nestjs/common';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import {
  DRIZZLE_DATABASE,
  type PostgresJsDatabase,
} from '@server/selfhosted/platform.module';
import {
  bgm,
  category,
  char,
  country,
  lang,
  product,
  script,
  script_shot as scriptShot,
} from '@server/database/schema_spec';
import { UnifiedAiService } from '../ai-service/unified-ai.service';
import { SCRIPT_TEMPLATE } from './script-template';
import { extractJsonFromText } from '@server/common/utils/json-extract.util';

/**
 * 内部批量接口：按《脚本生成模板 v3.0》对存量（legacy）脚本重生成 / 重打分。
 *
 * 调用点：script_generation（模型绑定在模型绑定表独立配置，运行时解析）。
 * 本服务只做单条处理，批量编排由上游驱动。
 */

const MIN_SHOT_COUNT = 4;
const MAX_SHOT_DURATION = 5;
const MAX_STICKER_LEN = 12;

type ChatMsg = { role: 'system' | 'user'; content: string };

export interface RegenSuccess {
  ok: true;
  scriptId: string;
  shots: number;
  duration: number;
  model: string;
  ms: number;
  warnings: string[];
}

export interface RegenFailure {
  ok: false;
  reason: string;
  model?: string;
  ms?: number;
  warnings?: string[];
}

export type RegenResult = RegenSuccess | RegenFailure;

export interface RescoreResult {
  ok: boolean;
  scriptId: string;
  score?: number;
  reason?: string;
  model?: string;
  ms?: number;
  reasonCode?: string;
}

type ProductRow = typeof product.$inferSelect;
type ScriptRow = typeof script.$inferSelect;
type ShotRow = typeof scriptShot.$inferSelect;

interface RegenContext {
  scriptRow: ScriptRow;
  productRow: ProductRow;
  categoryName: string;
  countryName: string;
  langName: string;
  charRow: typeof char.$inferSelect | null;
  charText: string;
  bgmCandidates: Array<{ bgmId: string; name: string; mood: string }>;
  /** 类目无产品导致借用全库最高分产品时的提示，成功生成后并入 warnings */
  borrowedWarn?: string;
}

interface NormalizedShot {
  shotNo: number;
  sceneName: string;
  sceneDesc: string | null;
  duration: number;
  shotSize: string | null;
  camera: string | null;
  transition: string | null;
  visualDesc: string | null;
  action: string | null;
  voiceTextCn: string;
  voiceTextLocal: string;
  stickerText: string | null;
  refNeed: string | null;
  sfx: string | null;
  postIntent: string | null;
  charCount: number;
}

@Injectable()
export class LegacyRegenService {
  private readonly logger = new Logger(LegacyRegenService.name);

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly unifiedAiService: UnifiedAiService,
  ) {}


  // ============ 评分调用链（独立调用点 script_rescore，读 app.model_binding） ============

  private async loadRescoreRoute(): Promise<{
    baseUrl: string;
    apiKey: string;
    models: string[];
    timeoutMs: number;
  }> {
    const bindingRows = await this.db.execute(sql`
      SELECT call_point, primary_model, fallback_models, timeout_s
        FROM app.model_binding
       WHERE call_point IN ('script_rescore', 'script_scoring')
         AND coalesce(enabled, true) = true
       ORDER BY CASE WHEN call_point = 'script_rescore' THEN 0 ELSE 1 END
       LIMIT 1
    `);
    const b = (bindingRows as unknown as Array<Record<string, unknown>>)[0];
    if (!b) {
      throw new Error('未找到脚本评分绑定：请先在 app.model_binding 配置 call_point=script_rescore');
    }
    const models: string[] = [];
    if (b.primary_model) models.push(String(b.primary_model));
    const fb = b.fallback_models as unknown;
    if (Array.isArray(fb)) {
      for (const it of fb) {
        const m = typeof it === 'string' ? it : (it as Record<string, unknown>)?.model;
        if (m) models.push(String(m));
      }
    }
    const provRows = await this.db.execute(sql`
      SELECT base_url, api_key_enc FROM app.provider_config
       WHERE provider_code = 'apinebula' LIMIT 1
    `);
    const p = (provRows as unknown as Array<Record<string, unknown>>)[0];
    if (!p) throw new Error('未找到 apinebula provider 配置（app.provider_config）');
    return {
      baseUrl: String(p.base_url ?? 'https://apinebula.cc/v1').replace(/\/$/, ''),
      apiKey: String(p.api_key_enc ?? ''),
      models: models.length > 0 ? models : ['gpt-6.2-sol'],
      timeoutMs: Math.max(60000, Number(b.timeout_s ?? 0) * 1000 || 90000),
    };
  }

  private async chatOnce(
    baseUrl: string,
    apiKey: string,
    model: string,
    messages: Array<{ role: string; content: string }>,
    timeoutMs: number,
  ): Promise<string> {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), timeoutMs);
    try {
      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
          // Cloudflare 1010：无 UA 会被直接 403 拦截
          'User-Agent':
            'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
          Accept: 'application/json',
        },
        body: JSON.stringify({ model, messages, temperature: 0.3, max_tokens: 600 }),
        signal: ac.signal,
      });
      const text = await res.text();
      if (!res.ok) throw new Error(`HTTP ${res.status} ${text.slice(0, 180)}`);
      const json = JSON.parse(text) as { choices?: Array<{ message?: { content?: string } }> };
      const content = json.choices?.[0]?.message?.content ?? '';
      if (!content) throw new Error('空响应');
      return content;
    } finally {
      clearTimeout(timer);
    }
  }

  // ============ 单条重生成 ============

  async regenOne(scriptId: string, dryRun: boolean): Promise<RegenResult> {
    const startedAt = Date.now();
    if (!scriptId) return { ok: false, reason: 'missing_script_id' };

    let ctx: RegenContext;
    try {
      ctx = await this.loadContext(scriptId);
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'load_failed';
      return { ok: false, reason };
    }

    const targetShots = ctx.scriptRow.shotCount && ctx.scriptRow.shotCount >= MIN_SHOT_COUNT
      ? ctx.scriptRow.shotCount
      : MIN_SHOT_COUNT;

    let lastModel = '';
    let normalized: NormalizedShot[] | null = null;
    let warnings: string[] = [];
    let lastReason = '';
    let rawRecord: Record<string, unknown> | null = null;

    // 不合格重试 1 次
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const messages: ChatMsg[] = [
        { role: 'system', content: this.buildSystemPrompt() },
        { role: 'user', content: this.buildUserPrompt(ctx, targetShots) },
      ];

      let chatResult;
      try {
        chatResult = await this.unifiedAiService.callChat('script_generation', messages, {
          temperature: 0.6,
        });
      } catch (err) {
        this.logger.error(`regenOne callChat 异常 scriptId=${scriptId}`, err instanceof Error ? err.stack : String(err));
        return { ok: false, reason: 'ai_error', ms: Date.now() - startedAt };
      }

      lastModel = chatResult.model ?? '';
      if (!chatResult.success || !chatResult.result) {
        return {
          ok: false,
          reason: 'ai_error',
          model: lastModel,
          ms: Date.now() - startedAt,
        };
      }

      rawRecord = extractJsonFromText(chatResult.result.text);
      if (!rawRecord) {
        lastReason = 'parse_failed';
        continue;
      }

      const parsed = this.normalizeAndValidate(rawRecord, targetShots, ctx.scriptRow.langCode);
      if (!parsed.ok) {
        lastReason = parsed.reason;
        continue;
      }
      normalized = parsed.shots ?? [];
      warnings = parsed.warnings ?? [];
      if (ctx.borrowedWarn) warnings.push(ctx.borrowedWarn);
      break;
    }

    if (!normalized) {
      return {
        ok: false,
        reason: lastReason || 'validation_failed',
        model: lastModel,
        ms: Date.now() - startedAt,
        warnings,
      };
    }

    const totalDuration = normalized.reduce((sum, s) => sum + s.duration, 0);
    const durationText = totalDuration.toFixed(2);

    // 造型：模型给的造型词优先，缺省用类目名 +「上身出镜」
    const modelStyling = this.readRawString(rawRecord?.styling);
    const styling = modelStyling || `${ctx.categoryName}上身出镜`;

    // BGM：模型指定优先 → 沿用脚本原有 bgm_id → 候选第一条；候选为空则留空
    const modelBgmId = this.readRawString(rawRecord?.bgmId);
    const bgmIds = ctx.bgmCandidates.map((b) => b.bgmId);
    let bgmId = '';
    if (modelBgmId && bgmIds.includes(modelBgmId)) bgmId = modelBgmId;
    else if (ctx.scriptRow.bgmId && bgmIds.includes(ctx.scriptRow.bgmId)) bgmId = ctx.scriptRow.bgmId;
    else if (bgmIds.length > 0) bgmId = bgmIds[0];

    // 音色：人物音色为空则留空
    const voiceCode = ctx.charRow?.voiceCode ?? '';

    if (!dryRun) {
      await this.db.transaction(async (tx) => {
        // 物理删除该脚本已有分镜，再插新行
        await tx.delete(scriptShot).where(eq(scriptShot.scriptId, scriptId));

        for (const shot of normalized!) {
          await tx.insert(scriptShot).values({
            scriptId,
            shotNo: shot.shotNo,
            sceneName: shot.sceneName,
            sceneDesc: shot.sceneDesc,
            duration: String(shot.duration),
            shotSize: shot.shotSize,
            camera: shot.camera,
            transition: shot.transition,
            visualDesc: shot.visualDesc,
            action: shot.action,
            voiceTextCn: shot.voiceTextCn,
            voiceTextLocal: shot.voiceTextLocal,
            stickerText: shot.stickerText,
            refNeed: shot.refNeed,
            sfx: shot.sfx,
            postIntent: shot.postIntent,
            charCount: shot.charCount,
            isDeleted: false,
          });
        }

        await tx
          .update(script)
          .set({
            shotCount: normalized!.length,
            planDuration: durationText,
            status: '草稿',
            voiceCode,
            styling,
            bgmId,
          })
          .where(eq(script.scriptId, scriptId));
      });
    }

    return {
      ok: true,
      scriptId,
      shots: normalized.length,
      duration: Number(durationText),
      model: lastModel,
      ms: Date.now() - startedAt,
      warnings,
    };
  }

  // ============ 单条重打分 ============

  async rescoreOne(scriptId: string): Promise<RescoreResult> {
    const startedAt = Date.now();
    if (!scriptId) return { ok: false, scriptId, reasonCode: 'missing_script_id' };

    const [scriptRow] = await this.db
      .select()
      .from(script)
      .where(and(eq(script.scriptId, scriptId), eq(script.isDeleted, false)))
      .limit(1);
    if (!scriptRow) return { ok: false, scriptId, reasonCode: 'not_found' };

    const shots: ShotRow[] = await this.db
      .select()
      .from(scriptShot)
      .where(and(eq(scriptShot.scriptId, scriptId), eq(scriptShot.isDeleted, false)))
      .orderBy(asc(scriptShot.shotNo));
    if (shots.length === 0) return { ok: false, scriptId, reasonCode: 'no_shots' };

    const systemPrompt = [
      '你是跨境短视频脚本质量评审专家。按以下四个维度综合打分：',
      '1. 钩子强度：开场能否在前 3 秒抓住目标用户；',
      '2. 卖点清晰度：五档卖点是否讲清楚、对应到产品结构；',
      '3. 口播自然度：口播口语化、本地化是否自然，不生硬；',
      '4. 画面可拍性：分镜是否可落地拍摄，动作/景别/运镜明确。',
      '输出 1–10 的整数分（1 最差，10 最好），并给出 80 字以内的打分理由。',
    ].join('\n');

    const userPrompt = [
      '【脚本信息】',
      `标题：${scriptRow.title}`,
      `类目：${scriptRow.categoryCode}`,
      `国家/语言：${scriptRow.countryCode} / ${scriptRow.langCode}`,
      `钩子类型：${scriptRow.hookType}`,
      '',
      '【分镜表】',
      ...shots.map(
        (s) =>
          `镜${s.shotNo}｜场景：${s.sceneName}｜画面：${s.visualDesc ?? ''}｜动作：${s.action ?? ''}｜中文口播：${s.voiceTextCn}｜本地口播：${s.voiceTextLocal}｜贴纸：${s.stickerText ?? ''}`,
      ),
      '',
      '【输出格式】',
      '严格输出 JSON，不要 markdown 包裹、不要多余解释：',
      '{ "score": 8, "reason": "80 字以内理由" }',
    ].join('\n');

    let route;
    try {
      route = await this.loadRescoreRoute();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.error(`rescoreOne 绑定解析失败 scriptId=${scriptId}: ${msg}`);
      return { ok: false, scriptId, reasonCode: 'binding_missing', error: msg, ms: Date.now() - startedAt };
    }

    let content = '';
    let model = '';
    const failedModels: string[] = [];
    for (const m of route.models) {
      try {
        content = await this.chatOnce(
          route.baseUrl,
          route.apiKey,
          m,
          [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          route.timeoutMs,
        );
        model = m;
        break;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        failedModels.push(`${m}: ${msg.slice(0, 120)}`);
        this.logger.warn(`rescoreOne 模型失败，回落下一个 m=${m} scriptId=${scriptId}: ${msg.slice(0, 160)}`);
      }
    }
    if (!content) {
      return {
        ok: false,
        scriptId,
        reasonCode: 'ai_error',
        error: failedModels.join(' | ').slice(0, 400),
        ms: Date.now() - startedAt,
      };
    }

    const raw = extractJsonFromText(content);
    if (!raw) return { ok: false, scriptId, reasonCode: 'parse_failed', model, ms: Date.now() - startedAt };

    const rawScore = Number(raw.score);
    const score = Number.isFinite(rawScore)
      ? Math.min(10, Math.max(1, Math.round(rawScore)))
      : 5;
    const reason = this.readRawString(raw.reason).slice(0, 200);

    await this.db
      .update(script)
      .set({ qualityScore: score, scoredAt: new Date() })
      .where(eq(script.scriptId, scriptId));

    return {
      ok: true,
      scriptId,
      score,
      reason,
      model,
      ms: Date.now() - startedAt,
    };
  }

  // ============ 内部组装 ============

  private async loadContext(scriptId: string): Promise<RegenContext> {
    const [scriptRow] = await this.db
      .select()
      .from(script)
      .where(and(eq(script.scriptId, scriptId), eq(script.isDeleted, false)))
      .limit(1);
    if (!scriptRow) throw new Error('not_found');

    let borrowedWarn: string | undefined;
    // 产品：先按 SKU 匹配；无匹配则取同类目 video_score 最高且未删除的产品
    let productRow: ProductRow | undefined;
    if (scriptRow.sku) {
      [productRow] = await this.db
        .select()
        .from(product)
        .where(and(eq(product.sku, scriptRow.sku), eq(product.isDeleted, false)))
        .limit(1);
    }
    if (!productRow) {
      [productRow] = await this.db
        .select()
        .from(product)
        .where(and(eq(product.categoryCode, scriptRow.categoryCode), eq(product.isDeleted, false)))
        .orderBy(desc(product.videoScore), asc(product.sku))
        .limit(1);
    }
    // 兜底：该脚本类目（如「塑身衣」）暂无产品时，退到全库 video_score 最高的产品，
    // 避免整批因为"类目没产品"卡死；这种现象会以 warn 形式回报，方便后续补产品。
    if (!productRow) {
      [productRow] = await this.db
        .select()
        .from(product)
        .where(eq(product.isDeleted, false))
        .orderBy(desc(product.videoScore), asc(product.sku))
        .limit(1);
      borrowedWarn = productRow ? `product_borrowed:${productRow.sku}(类目 ${scriptRow.categoryCode} 无产品)` : undefined;
    }
    if (!productRow) throw new Error('no_product');

    const [categoryRow] = await this.db
      .select({ categoryName: category.categoryName })
      .from(category)
      .where(and(eq(category.categoryCode, scriptRow.categoryCode), eq(category.isDeleted, false)))
      .limit(1);

    const [countryRow] = await this.db
      .select({ countryName: country.countryName })
      .from(country)
      .where(eq(country.countryCode, scriptRow.countryCode))
      .limit(1);

    const [langRow] = await this.db
      .select({ langName: lang.langName })
      .from(lang)
      .where(eq(lang.langCode, scriptRow.langCode))
      .limit(1);

    let charRow: typeof char.$inferSelect | null = null;
    if (scriptRow.charId) {
      [charRow] = await this.db
        .select()
        .from(char)
        .where(and(eq(char.charId, scriptRow.charId), eq(char.isDeleted, false)))
        .limit(1);
    }

    const charText = charRow
      ? `${charRow.displayName ?? charRow.charId}（三视图：${charRow.viewsUrl || '无'}）`
      : scriptRow.charDesc ?? '';

    const bgmRows = await this.db
      .select({ bgmId: bgm.bgmId, name: bgm.name, mood: bgm.mood })
      .from(bgm)
      .where(eq(bgm.isDeleted, false))
      .orderBy(asc(bgm.bgmId));

    return {
      scriptRow,
      productRow,
      categoryName: categoryRow?.categoryName ?? scriptRow.categoryCode,
      countryName: countryRow?.countryName ?? scriptRow.countryCode,
      langName: langRow?.langName ?? scriptRow.langCode,
      charRow,
      charText,
      bgmCandidates: bgmRows,
      borrowedWarn,
    };
  }

  /** system 提示词：模板 v3.0 的硬规则段（单一内容源，不另抄文案） */
  private buildSystemPrompt(): string {
    const rulesSec = SCRIPT_TEMPLATE.sections.find((s) => s.key === 'rules');
    const lines: string[] = [];
    if (rulesSec) {
      lines.push(rulesSec.intro);
      for (const b of rulesSec.bullets ?? []) lines.push(`- ${b}`);
    }
    lines.push('严格按 user 消息给定的 JSON 结构输出，不要输出解释、不要输出字幕/品牌/价格/Logo。');
    return lines.join('\n');
  }

  private buildUserPrompt(ctx: RegenContext, targetShots: number): string {
    const p = ctx.productRow;
    const lines: string[] = [];

    lines.push('【产品信息】');
    lines.push(`产品名称：${p.productName}`);
    lines.push(`类目：${ctx.categoryName}`);
    lines.push(`目标人群：${p.audience || '无'}`);
    lines.push(`核心痛点：${p.painPoint || '无'}`);
    lines.push(`卖点①核心：${p.sp1Core || '无'}`);
    lines.push(`卖点②功能：${p.sp2Function || '无'}`);
    lines.push(`卖点③对比：${p.sp3Compare || '无'}`);
    lines.push(`卖点④细节：${p.sp4Detail || '无'}`);
    lines.push(`卖点⑤场景：${p.sp5Scene || '无'}`);
    lines.push(`规格/材质：${p.specText || '无'}`);
    lines.push('');

    lines.push('【脚本固定参数】');
    lines.push(`国家：${ctx.countryName}（${ctx.scriptRow.countryCode}）`);
    lines.push(`语言：${ctx.langName}（${ctx.scriptRow.langCode}），本地语言口播必须使用该语言`);
    lines.push(`人物：${ctx.charText || '无'}`);
    lines.push(`钩子类型：${ctx.scriptRow.hookType}`);
    lines.push(`语速：${ctx.scriptRow.speed}`);
    if (ctx.scriptRow.stressWords) lines.push(`重音词：${ctx.scriptRow.stressWords}`);
    lines.push(`目标镜数：${targetShots} 镜（实际以分镜表为准，单镜 >0 且 ≤5 秒，按 0.5 秒步进、不要每镜都填 5 秒）`);
    lines.push('贴纸：每镜 sticker_text 必填且只填 1 个 2–6 字关键词（如「显肚子」「排扣」「支撑条」），不带标点、不带空格');
    lines.push('');

    if (ctx.bgmCandidates.length > 0) {
      lines.push('【BGM 候选（按画面情绪任选其一，返回 bgmId）】');
      for (const b of ctx.bgmCandidates) lines.push(`- ${b.bgmId} ${b.name}（${b.mood}）`);
      lines.push('');
    }

    lines.push('【输出 JSON 结构】');
    lines.push('严格返回如下对象，不要 markdown 包裹、不要多余解释：');
    lines.push(
      JSON.stringify({
        styling: '人物穿搭与造型词，可空',
        bgmId: '从 BGM 候选中选 1 个，可空',
        shots: [
          {
            shot_no: 1,
            scene_name: '',
            scene_desc: '',
            duration: 4.5,
            shot_size: '',
            camera: '',
            transition: '',
            visual_desc: '',
            action: '',
            voice_text_cn: '',
            voice_text_local: '',
            sticker_text: '',
            ref_need: '',
            sfx: '',
            post_intent: '',
          },
        ],
      }),
    );
    lines.push('');
    lines.push('字段要求：');
    lines.push('- voice_text_cn：中文口播母版，必填；voice_text_local：本地语言口播，与中文同语义，必填；二者不得相同。');
    lines.push('- sticker_text：单个关键词，不带价格，不含空格/逗号/顿号/斜杠，≤12 字。');
    lines.push('- 产品结构按实拍资料还原，不得改款改色；不得出现孕肚，不得宣称医疗减肥或矫正。');

    return lines.join('\n');
  }

  private normalizeAndValidate(
    raw: Record<string, unknown>,
    targetShots: number,
    langCode: string,
  ): { ok: boolean; shots?: NormalizedShot[]; warnings?: string[]; reason?: string } {
    const warnings: string[] = [];
    const rawShots = Array.isArray(raw.shots) ? raw.shots : [];
    if (rawShots.length < MIN_SHOT_COUNT) {
      return { ok: false, reason: 'no_shots' };
    }
    if (rawShots.length !== targetShots) {
      warnings.push(`目标 ${targetShots} 镜，实际 ${rawShots.length} 镜，按实际条数写入`);
    }

    const shots: NormalizedShot[] = [];
    for (let i = 0; i < rawShots.length; i += 1) {
      const row = (rawShots[i] ?? {}) as Record<string, unknown>;
      const str = (k: string) => this.readRawString(row[k]);

      const duration = Number(row.duration);
      if (!Number.isFinite(duration) || duration <= 0 || duration > MAX_SHOT_DURATION) {
        return { ok: false, reason: `invalid_duration:shot_${i + 1}` };
      }

      const voiceTextCn = str('voice_text_cn');
      const voiceTextLocal = str('voice_text_local');
      if (!voiceTextCn || !voiceTextLocal) {
        return { ok: false, reason: `empty_voice:shot_${i + 1}` };
      }
      if (voiceTextCn === voiceTextLocal) {
        return { ok: false, reason: `local_mismatch:shot_${i + 1}` };
      }
      if (langCode === 'vi' && /[一-龥　-〿＀-￯]/.test(voiceTextLocal)) {
        return { ok: false, reason: `local_not_vietnamese:shot_${i + 1}` };
      }

      // 贴纸必须每镜 1 个关键词（模板硬规则），缺失或格式不对一律不合格，交给外层重试
      const stickerText = str('sticker_text');
      if (!stickerText) {
        return { ok: false, reason: `empty_sticker:shot_${i + 1}` };
      }
      if (stickerText.length > MAX_STICKER_LEN || /[\s,，、/;；:：!！?？.。"“'’()（）]/.test(stickerText)) {
        return { ok: false, reason: `invalid_sticker:shot_${i + 1}` };
      }

      const sceneName = str('scene_name') || `镜头${i + 1}`;

      shots.push({
        shotNo: i + 1,
        sceneName,
        sceneDesc: this.nullable(str('scene_desc')),
        duration,
        shotSize: this.nullable(str('shot_size')),
        camera: this.nullable(str('camera')),
        transition: this.nullable(str('transition')),
        visualDesc: this.nullable(str('visual_desc')),
        action: this.nullable(str('action')),
        voiceTextCn,
        voiceTextLocal,
        stickerText: this.nullable(stickerText),
        refNeed: this.nullable(str('ref_need')),
        sfx: this.nullable(str('sfx')),
        postIntent: this.nullable(str('post_intent')),
        charCount: [...voiceTextCn].length,
      });
    }

    return { ok: true, shots, warnings };
  }

  private readRawString(v: unknown): string {
    if (v === undefined || v === null) return '';
    return String(v).trim();
  }

  private nullable(v: string): string | null {
    return v === '' ? null : v;
  }
}
