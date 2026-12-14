import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { BadRequestException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@server/selfhosted/platform.module';
import { and, asc, eq } from 'drizzle-orm';
import { product, product_image as productImage } from '@server/database/schema_spec';
import { UnifiedAiService } from '../ai-service/unified-ai.service';
import type { ChatContentPart } from '../ai-service/dto/ai-generation.dto';

/**
 * 产品信息全量刷新 + 图片标签回填（内部批量接口，仅服务端调用）。
 *
 * - refresh：单 SKU 一次 vision+text 调用补全规格/功能/场景/穿法/风格标签/钩子类型/置信度；
 *   sp_1_core..sp_5_scene 只在为空时补，已有值一律不覆盖（人工资产）；
 *   confirmed_by/confirmed_at、video_score 一律不动。
 * - tagImages：分批（每批最多 4 张）vision 调用，回填 usage_tag / sub_tag；判不出留空，不瞎猜。
 * - pending：列出 function_desc 为空优先的待刷新 SKU。
 */

/** hook_type 合法取值（与 script-v2 10 值枚举保持一致） */
const HOOK_TYPE_OPTIONS = [
  '效果展示开场',
  '痛点开场',
  '对比开场',
  '提问开场',
  '场景代入开场',
  '价格开场',
  '反常识开场',
  '数字开场',
  '悬念开场',
  '真人出镜开场',
] as const;

/**
 * usage_tag 白名单。
 * 依据：服务端 DTO / 数据库约束 / 代码常量中均未对 usage_tag 做硬枚举（varchar(32) 自由文本）；
 * 前端 product-detail 下拉是一组软标签（三视图/正面/侧面/背面/平铺/细节/上身/场景/尺寸表），
 * 仅作录入提示，不落库强制。本接口按任务约定使用以下 6 类用途标签作为白名单，模型判不在白名单内的按空处理。
 */
// 与产品详情页录入下拉（client/src/pages/product-detail/index.tsx 的 USAGE_TAGS / SUB_TAGS）严格对齐，
// 保证 AI 回填的标签在前端下拉里可选可改；不在枚举内一律留空。
const USAGE_TAG_WHITELIST = ['三视图', '正面', '侧面', '背面', '平铺', '细节', '上身', '场景', '尺寸表'] as const;
const SUB_TAG_WHITELIST = ['蕾丝边', '腰头', '缝线', '网眼'] as const;

const MAX_REFRESH_IMAGES = 6;
const MAX_TAG_IMAGES_PER_CALL = 4;
const DEFAULT_TAG_LIMIT = 12;
const MAX_TAG_LIMIT = 40;

function toTrimmedString(v: unknown, maxLen?: number): string {
  if (v === null || v === undefined) return '';
  const s = String(v).trim();
  if (!maxLen) return s;
  return s.length > maxLen ? s.slice(0, maxLen) : s;
}

function parseJsonStringArray(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return v.map((x) => String(x).trim()).filter((x) => x.length > 0);
}

@Injectable()
export class ProductRefreshService {
  private readonly logger = new Logger(ProductRefreshService.name);

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly unifiedAiService: UnifiedAiService,
  ) {}

  // ====== 1. 单 SKU 文本字段刷新 ======

  async refreshProduct(sku: string, dryRun = false) {
    const [row] = await this.db
      .select()
      .from(product)
      .where(and(eq(product.sku, sku), eq(product.isDeleted, false)))
      .limit(1);
    if (!row) throw new NotFoundException(`产品不存在或已删除：${sku}`);

    // 取图：优先 ai_source_images（jsonb 数组），否则 product_image 按 seq 取，最多 6 张
    let sourceUrls = parseJsonStringArray(row.aiSourceImages);
    if (sourceUrls.length === 0) {
      const imgs = await this.db
        .select({ fileUrl: productImage.fileUrl })
        .from(productImage)
        .where(and(eq(productImage.sku, sku), eq(productImage.isDeleted, false)))
        .orderBy(asc(productImage.seq));
      sourceUrls = imgs.map((i) => i.fileUrl);
    }
    const imageUrls = sourceUrls.slice(0, MAX_REFRESH_IMAGES);

    // 内网路径转 base64 / 公网 URL 原样返回，保证外部视觉模型可达
    const preparedUrls = await Promise.all(imageUrls.map((u) => this.toVisionInput(u)));

    const prompt = this.buildRefreshPrompt(row);

    const contentParts: ChatContentPart[] = [{ type: 'text', text: prompt }];
    for (const url of preparedUrls) {
      contentParts.push({ type: 'image_url', image_url: { url, detail: 'auto' } });
    }

    const chatResult = await this.unifiedAiService.callChat(
      'vision_product_extract',
      [{ role: 'user', content: contentParts }],
      { temperature: 0.2, productCode: sku },
    );
    if (!chatResult.success || !chatResult.result) {
      throw new BadRequestException(chatResult.message || '产品信息提炼失败');
    }
    const raw = this.unifiedAiService.extractJson(chatResult.result.text);

    // ---- 模型产出归一化：模型判不出（空串）时保留原值，不清空已有资料 ----
    const derived: Record<string, unknown> = {};
    const derivedText: Array<{ key: 'specText' | 'functionDesc' | 'sceneText' | 'usageText'; model: string }> = [
      { key: 'specText', model: toTrimmedString(raw.spec_text, 80) },
      { key: 'functionDesc', model: toTrimmedString(raw.function_desc, 80) },
      { key: 'sceneText', model: toTrimmedString(raw.scene_text, 120) },
      { key: 'usageText', model: toTrimmedString(raw.usage_text, 60) },
    ];
    for (const d of derivedText) {
      if (d.model) derived[d.key] = d.model;
    }
    const styleTags = parseJsonStringArray(raw.style_tags).slice(0, 5);
    if (styleTags.length > 0) derived.styleTags = styleTags;

    // hook_type 必须落在 10 值枚举，否则不写、保留原值
    let hookType = toTrimmedString(raw.hook_type, 32);
    const hookValid = (HOOK_TYPE_OPTIONS as readonly string[]).includes(hookType);
    if (hookType && !hookValid) {
      this.logger.warn(`[refresh] ${sku} hook_type=${hookType} 不在枚举内，保留原值`);
      hookType = '';
    }
    if (hookType) derived.hookType = hookType;

    const confidenceRaw = Number(raw.ai_confidence);
    const aiConfidence = Number.isFinite(confidenceRaw)
      ? Math.min(1, Math.max(0, confidenceRaw))
      : null;

    // ---- sp_1_core..sp_5_scene：只在为空/NULL 时补，已有值一律不覆盖 ----
    const spDefs: Array<{ key: string; column: 'sp1Core' | 'sp2Function' | 'sp3Compare' | 'sp4Detail' | 'sp5Scene'; modelKey: string }> = [
      { key: 'sp_1_core', column: 'sp1Core', modelKey: 'sp_1_core' },
      { key: 'sp_2_function', column: 'sp2Function', modelKey: 'sp_2_function' },
      { key: 'sp_3_compare', column: 'sp3Compare', modelKey: 'sp_3_compare' },
      { key: 'sp_4_detail', column: 'sp4Detail', modelKey: 'sp_4_detail' },
      { key: 'sp_5_scene', column: 'sp5Scene', modelKey: 'sp_5_scene' },
    ];
    const spUpdate: Record<string, string> = {};
    const filled: string[] = [];
    const skipped: string[] = [];
    for (const def of spDefs) {
      const existing = row[def.column];
      if (existing && existing.trim()) {
        skipped.push(def.key); // 人工资产，不覆盖
        continue;
      }
      const candidate = toTrimmedString(raw[def.modelKey], 255);
      if (candidate) {
        spUpdate[def.column] = candidate;
        filled.push(def.key);
      } else {
        skipped.push(`${def.key}（模型未产出）`);
      }
    }

    const update: Record<string, unknown> = { ...spUpdate, ...derived };
    update.aiSourceImages = imageUrls;
    update.aiConfidence = aiConfidence;
    // confirmed_by / confirmed_at / video_score 刻意不进入 update

    if (dryRun) {
      return {
        sku,
        dryRun: true,
        imagesUsed: imageUrls,
        filled,
        skipped,
        proposed: update,
        model: chatResult.model ?? undefined,
      };
    }

    await this.db.update(product).set(update).where(eq(product.sku, sku));
    return {
      sku,
      dryRun: false,
      imagesUsed: imageUrls,
      filled,
      skipped,
      updated: true,
      model: chatResult.model ?? undefined,
    };
  }

  // ====== 2. 图片标签回填 ======

  async tagImages(sku: string, limit?: number) {
    const [row] = await this.db
      .select({ sku: product.sku })
      .from(product)
      .where(and(eq(product.sku, sku), eq(product.isDeleted, false)))
      .limit(1);
    if (!row) throw new NotFoundException(`产品不存在或已删除：${sku}`);

    const limitN = Math.min(
      Number.isFinite(Number(limit)) && Number(limit) > 0 ? Math.round(Number(limit)) : DEFAULT_TAG_LIMIT,
      MAX_TAG_LIMIT,
    );

    const images = await this.db
      .select()
      .from(productImage)
      .where(and(eq(productImage.sku, sku), eq(productImage.isDeleted, false)))
      .orderBy(asc(productImage.seq))
      .limit(limitN);

    const results: Array<{
      imageId: string;
      seq: number;
      fileUrl: string;
      usageTag: string | null;
      subTag: string | null;
      source: 'ai' | 'unmatched';
    }> = [];

    for (let i = 0; i < images.length; i += MAX_TAG_IMAGES_PER_CALL) {
      const chunk = images.slice(i, i + MAX_TAG_IMAGES_PER_CALL);
      const chunkPrepared = await Promise.all(chunk.map((img) => this.toVisionInput(img.fileUrl)));

      const prompt = this.buildTagPrompt(chunk.length);
      const contentParts: ChatContentPart[] = [{ type: 'text', text: prompt }];
      for (const url of chunkPrepared) {
        contentParts.push({ type: 'image_url', image_url: { url, detail: 'auto' } });
      }

      const chatResult = await this.unifiedAiService.callChat(
        'vision_product_extract',
        [{ role: 'user', content: contentParts }],
        { temperature: 0.1, productCode: sku },
      );
      if (!chatResult.success || !chatResult.result) {
        throw new BadRequestException(chatResult.message || '图片标签识别失败');
      }
      const raw = this.parseLooseJson(chatResult.result.text);
      const itemsRaw = Array.isArray(raw.items) ? raw.items : Array.isArray(raw) ? (raw as unknown[]) : [];
      if (process.env.TAG_DEBUG === '1') {
        this.logger.log(`[tag-images] ${sku} raw=${JSON.stringify(raw).slice(0, 600)}`);
      }
      const byId = new Map<string, Record<string, unknown>>();
      for (const it of itemsRaw) {
        if (it && typeof it === 'object') byId.set(String((it as Record<string, unknown>).image_id ?? ''), it as Record<string, unknown>);
      }

      chunk.forEach((img, idx) => {
        const hit = byId.get(img.imageId) ?? (itemsRaw[idx] as Record<string, unknown> | undefined);
        // 模型有时按 camelCase 回字段，两种都认，避免全判成"判不出"
        const rawUsage = hit ? (hit.usage_tag ?? hit.usageTag ?? hit.usage ?? hit.tag) : '';
        const rawSub = hit ? (hit.sub_tag ?? hit.subTag ?? hit.subtag ?? hit.sub) : '';
        let usageTag = toTrimmedString(rawUsage);
        let subTag = toTrimmedString(rawSub, 6);

        // 白名单校验：不在白名单内一律留空，不猜测
        if (usageTag && !(USAGE_TAG_WHITELIST as readonly string[]).includes(usageTag)) {
          this.logger.warn(`[tag-images] ${sku} 图 ${img.imageId} usage_tag=${usageTag} 不在白名单，置空`);
          usageTag = '';
        }
        // sub_tag 只接受录入下拉里的四个值，其余留空，不瞎猜
        if (subTag && !(SUB_TAG_WHITELIST as readonly string[]).includes(subTag)) subTag = '';

        results.push({
          imageId: img.imageId,
          seq: img.seq,
          fileUrl: img.fileUrl,
          usageTag: usageTag || null,
          subTag: subTag || null,
          source: hit ? 'ai' : 'unmatched',
        });
      });
    }

    // 只更新 usage_tag / sub_tag 两列，不动 file_url / seq / is_main
    for (const r of results) {
      await this.db
        .update(productImage)
        .set({ usageTag: r.usageTag, subTag: r.subTag })
        .where(eq(productImage.imageId, r.imageId));
    }

    return {
      sku,
      total: images.length,
      tagged: results.filter((r) => r.usageTag).length,
      items: results,
    };
  }

  // ====== 3. 待刷新 SKU 列表 ======

  async listPending() {
    const rows = await this.db
      .select({
        sku: product.sku,
        productName: product.productName,
        specText: product.specText,
        functionDesc: product.functionDesc,
        sceneText: product.sceneText,
        usageText: product.usageText,
        styleTags: product.styleTags,
        hookType: product.hookType,
        imageCount: product.imageCount,
      })
      .from(product)
      .where(eq(product.isDeleted, false))
      .orderBy(asc(product.sku));

    const empty = (v: unknown) => v === null || v === undefined || String(v).trim() === '';

    const items = rows.map((r) => {
      const missing: string[] = [];
      if (empty(r.functionDesc)) missing.push('function_desc');
      if (empty(r.sceneText)) missing.push('scene_text');
      if (empty(r.usageText)) missing.push('usage_text');
      if (empty(r.specText)) missing.push('spec_text');
      if (!Array.isArray(r.styleTags) || r.styleTags.length === 0) missing.push('style_tags');
      if (empty(r.hookType)) missing.push('hook_type');
      return {
        sku: r.sku,
        productName: r.productName,
        imageCount: r.imageCount,
        missing,
        needRefresh: missing.length > 0,
      };
    });

    // function_desc 为空的优先，其次按缺失字段数降序，再按 sku 升序
    items.sort((a, b) => {
      const aFn = a.missing.includes('function_desc') ? 0 : 1;
      const bFn = b.missing.includes('function_desc') ? 0 : 1;
      if (aFn !== bFn) return aFn - bFn;
      if (b.missing.length !== a.missing.length) return b.missing.length - a.missing.length;
      return a.sku.localeCompare(b.sku);
    });

    return { total: items.length, pending: items.filter((i) => i.needRefresh).length, items };
  }

  // ====== prompt 组装 ======

  private buildRefreshPrompt(row: typeof product.$inferSelect): string {
    const existing = [
      `- 产品名称：${row.productName || '（空）'}`,
      `- 类目：${row.categoryCode || '（空）'}`,
      `- 描述：${row.description || '（空）'}`,
      `- 目标人群：${row.audience || '（空）'}`,
      `- 痛点：${row.painPoint || '（空）'}`,
      `- 卖点1（核心）：${row.sp1Core || '（空）'}`,
      `- 卖点2（功能）：${row.sp2Function || '（空）'}`,
      `- 卖点3（对比）：${row.sp3Compare || '（空）'}`,
      `- 卖点4（细节）：${row.sp4Detail || '（空）'}`,
      `- 卖点5（场景）：${row.sp5Scene || '（空）'}`,
      `- 禁忌事项：${row.forbidden || '（空）'}`,
      `- 材质：${row.material || '（空）'}`,
    ].join('\n');

    return [
      '你是跨境电商内衣/塑身衣产品库的信息补全专家。请根据给定产品已有资料与图片，提炼结构化产品信息，全部使用简体中文。',
      '',
      '【产品现有资料】',
      existing,
      '',
      '【任务】输出 JSON 对象，字段如下：',
      '- spec_text：规格参数（材质/尺码/工艺，80字内）',
      '- function_desc：功能说明（收腹压力分区/支撑方式，80字内）',
      '- scene_text：适用场景（3-5个场景短语，顿号分隔）',
      '- usage_text：穿法/使用要点（60字内）',
      '- style_tags：风格标签数组，最多5个，每个不超过6个字',
      `- hook_type：开头钩子类型，必须从以下 10 个值中选一个：${HOOK_TYPE_OPTIONS.join('、')}`,
      '- ai_confidence：你对本次提炼结果的置信度，0.0 到 1.0 之间的数字',
      '',
      '【约束】',
      '- 图片或资料中无法判断的字段填空字符串；style_tags 判不出给空数组。',
      '- 不得编造产品不存在的属性；不得出现孕肚、医疗功效承诺等表述。',
      '- 只输出 JSON 对象本身，不要任何多余文字、解释或代码块。',
    ].join('\n');
  }

  /**
   * 站内 /uploads/xxx.jpg 这类相对路径，外部服务商无法下载，直接读本地文件转 base64 data URL。
   * （产品详情页存的图就是这种相对路径，交给 prepareImageUrl 会被原样透传，模型会当作"没给图"）
   */
  private async toVisionInput(fileUrl: string): Promise<string> {
    const url = (fileUrl ?? '').trim();
    if (!url || url.startsWith('data:') || url.startsWith('http://') || url.startsWith('https://')) {
      return this.unifiedAiService.prepareImageUrl(url);
    }
    const uploadDir = process.env.UPLOAD_DIR || '/opt/qemay/uploads';
    const rel = url.replace(/^\/+/, '').replace(/^uploads\//, '');
    const absPath = join(uploadDir, rel);
    try {
      const buf = await readFile(absPath);
      const mime =
        { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' }[
          extname(absPath).toLowerCase()
        ] ?? 'image/jpeg';
      return `data:${mime};base64,${buf.toString('base64')}`;
    } catch (err) {
      this.logger.warn(`读取本地图片失败 ${absPath}: ${err instanceof Error ? err.message : String(err)}`);
      return this.unifiedAiService.prepareImageUrl(url);
    }
  }

  /** 容错解析：模型常带一段中文说明或 json 代码块，先抠出第一个 JSON 片段再解析 */
  private parseLooseJson(text: string): Record<string, unknown> {
    const cleaned = (text ?? '').replace(/```(?:json)?/gi, '').trim();
    try {
      const parsed = JSON.parse(cleaned);
      return Array.isArray(parsed) ? ({ items: parsed } as Record<string, unknown>) : (parsed as Record<string, unknown>);
    } catch {
      /* 走下面的截取 */
    }
    for (const [open, close] of [['{', '}'], ['[', ']']] as const) {
      const start = cleaned.indexOf(open);
      const end = cleaned.lastIndexOf(close);
      if (start >= 0 && end > start) {
        try {
          const parsed = JSON.parse(cleaned.slice(start, end + 1));
          return Array.isArray(parsed) ? ({ items: parsed } as Record<string, unknown>) : (parsed as Record<string, unknown>);
        } catch {
          /* 继续尝试 */
        }
      }
    }
    this.logger.error(`[tag-images] JSON 解析失败: ${cleaned.slice(0, 300)}`);
    throw new BadRequestException('AI返回的JSON格式无效');
  }

  private buildTagPrompt(imageCount: number): string {
    return [
      `你是电商图片分类助手。下面是同一产品的 ${imageCount} 张产品图，按编号顺序排列（图1、图2……）。请判断每张图的用途标签与细化二级标签。`,
      '',
      `- usage_tag（用途标签）只能从以下 ${USAGE_TAG_WHITELIST.length} 类中选一个：${USAGE_TAG_WHITELIST.join('、')}。`,
      `- sub_tag（二级标签）只能从以下 4 个里选一个，或返回空字符串：${SUB_TAG_WHITELIST.join('、')}。`,
      '- 含义：三视图=同图并排展示正/侧/背；正面=单品正面平铺或正身；侧面=侧面角度；背面=背身；平铺=摊平摆放的全貌；细节=局部特写（面料/排扣/缝线）；上身=真人穿着上身；场景=使用场景或环境搭配；尺寸表=尺码表格。',
      '- 每张图都必须给出 usage_tag：先看是不是表格（→尺寸表）、有没有人穿着（→上身）、是不是局部特写（→细节），再按角度归到正面/侧面/背面/平铺/三视图。',
      '- 只有图片完全不是产品图（纯文字、空白、纯 Logo）时，usage_tag 才返回空字符串；sub_tag 判断不出可以留空。',
      '',
      '按图片编号顺序输出 JSON：{"items":[{"image_id":"图1","usage_tag":"...","sub_tag":"..."}]}',
    ].join('\n');
  }
}
