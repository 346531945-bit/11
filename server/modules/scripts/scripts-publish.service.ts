import { Inject, Injectable, Logger } from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@server/selfhosted/platform.module';
import { eq, inArray } from 'drizzle-orm';
import { scripts, products } from '@server/database/schema';
import { UnifiedAiService } from '../ai-service/unified-ai.service';
import {
  MARKET_LANGUAGES,
  resolveMarket,
  type GeneratePublishCopyResponse,
  type GeneratePublishCopyResult,
  type Market,
} from '@shared/api.interface';
import { CATEGORY_HASHTAG_BLACKLIST, filterHashtagsByCategory } from './scripts-utils';

interface ScriptPublishRow {
  id: string;
  title: string;
  category: string;
  market: string;
  hookType: string;
  beforeAfter: string;
  callToAction: string;
  fullNarration: string;
  relatedProductCode: string | null;
  publishGenStatus: string;
}

interface ProductPublishRow {
  code: string;
  category: string;
  sellingPoints: unknown;
  painPoints: string;
  uniqueSellingPoint: string;
}

const VIETNAMESE_DIACRITIC_RE = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;
const THAI_CHARS_RE = /[\u0E00-\u0E7F]/;
const INDONESIAN_COMMON_RE = /\b(yang|dan|dengan|untuk|dari|pada|ini|itu|juga|sudah|belum|bisa|sangat|lebih|seperti)\b/i;
const ENGLISH_COMMON_RE = /\b(the|and|you|your|with|for|this|that|get|our|best|new|now|more)\b/i;
const CHINESE_CHARS_RE = /[\u4e00-\u9fff]/;

@Injectable()
export class ScriptsPublishService {
  private readonly logger = new Logger(ScriptsPublishService.name);

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly unifiedAiService: UnifiedAiService,
  ) {}

  async generatePublishCopy(
    scriptIds: string[],
    userId: string,
    market?: string,
  ): Promise<GeneratePublishCopyResponse> {
    // 1. 批量读取脚本（去重）
    const uniqueIds = [...new Set(scriptIds)];
    const scriptRows = await this.db
      .select({
        id: scripts.id,
        title: scripts.title,
        category: scripts.category,
        market: scripts.market,
        hookType: scripts.hookType,
        beforeAfter: scripts.beforeAfter,
        callToAction: scripts.callToAction,
        fullNarration: scripts.fullNarration,
        relatedProductCode: scripts.relatedProductCode,
        publishGenStatus: scripts.publishGenStatus,
      })
      .from(scripts)
      .where(inArray(scripts.id, uniqueIds));

    const scriptMap = new Map<string, ScriptPublishRow>();
    for (const row of scriptRows) {
      scriptMap.set(row.id, row as ScriptPublishRow);
    }

    // 2. 收集产品 code，批量读取产品信息
    const productCodes = new Set<string>();
    for (const row of scriptRows) {
      if (row.relatedProductCode) {
        productCodes.add(row.relatedProductCode);
      }
    }

    const productMap = new Map<string, ProductPublishRow>();
    if (productCodes.size > 0) {
      const productRows = await this.db
        .select({
          code: products.code,
          category: products.category,
          sellingPoints: products.sellingPoints,
          painPoints: products.painPoints,
          uniqueSellingPoint: products.uniqueSellingPoint,
        })
        .from(products)
        .where(inArray(products.code, [...productCodes]));
      for (const row of productRows) {
        productMap.set(row.code, row as ProductPublishRow);
      }
    }

    const results: GeneratePublishCopyResult[] = [];
    let successCount = 0;
    let failCount = 0;

    // 3. 逐个生成（串行避免并发过高）
    for (const scriptId of uniqueIds) {
      const script = scriptMap.get(scriptId);
      if (!script) {
        results.push({
          scriptId,
          publishTitle: '',
          publishCaption: '',
          publishHashtags: [],
          hashtagsText: '',
          status: 'skipped',
          errorMessage: '脚本不存在',
        });
        failCount += 1;
        continue;
      }

      try {
        const result = await this.generateOne(script, productMap, market, userId);
        results.push(result);
        if (result.status === 'success') {
          successCount += 1;
        } else {
          failCount += 1;
        }
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        this.logger.error(`generatePublishCopy 异常 scriptId=${scriptId}: ${message}`);
        // 异常也落库 failed
        try {
          await this.updatePublishFields(scriptId, {
            publishGenStatus: 'failed',
            publishGenError: message,
          });
        } catch {
          // ignore
        }
        results.push({
          scriptId,
          publishTitle: '',
          publishCaption: '',
          publishHashtags: [],
          hashtagsText: '',
          status: 'failed',
          errorMessage: message,
        });
        failCount += 1;
      }
    }

    return { results, successCount, failCount };
  }

  private async generateOne(
    script: ScriptPublishRow,
    productMap: Map<string, ProductPublishRow>,
    forcedMarket: string | undefined,
    userId: string,
  ): Promise<GeneratePublishCopyResult> {
    const targetMarket = resolveMarket(forcedMarket ?? script.market);
    const product = script.relatedProductCode
      ? productMap.get(script.relatedProductCode)
      : undefined;

    const sellingPoints = this.resolveSellingPoints(product, targetMarket);
    const prompt = this.buildPrompt({
      script,
      product,
      sellingPoints,
      market: targetMarket,
    });

    // 先标记 generating
    await this.updatePublishFields(script.id, {
      publishGenStatus: 'generating',
      publishGenError: '',
    });

    const aiResult = await this.unifiedAiService.callChat(
      'text_script_publish_copy',
      [{ role: 'user', content: prompt }],
      {
        temperature: 0.7,
        productCode: script.relatedProductCode ?? undefined,
        refType: 'script',
        refId: script.id,
      },
    );

    if (!aiResult.success || !aiResult.result) {
      const errorMsg = aiResult.message || 'AI 调用失败';
      await this.updatePublishFields(script.id, {
        publishGenStatus: 'failed',
        publishGenError: errorMsg,
      });
      return {
        scriptId: script.id,
        publishTitle: '',
        publishCaption: '',
        publishHashtags: [],
        hashtagsText: '',
        status: 'failed',
        errorMessage: errorMsg,
      };
    }

    const rawText = aiResult.result.text.trim();
    const parsed = this.parsePublishCopyJson(rawText);

    if (!parsed) {
      const errorMsg = 'AI 返回内容解析失败，无法提取 JSON';
      await this.updatePublishFields(script.id, {
        publishGenStatus: 'failed',
        publishGenError: errorMsg,
      });
      return {
        scriptId: script.id,
        publishTitle: '',
        publishCaption: '',
        publishHashtags: [],
        hashtagsText: '',
        status: 'failed',
        errorMessage: errorMsg,
      };
    }

    // 校验
    const { valid, errors } = this.validatePublishCopy(parsed, targetMarket, script.category);
    if (!valid) {
      const errorMsg = `校验失败：${errors.join('；')}`;
      await this.updatePublishFields(script.id, {
        publishGenStatus: 'failed',
        publishGenError: errorMsg,
      });
      return {
        scriptId: script.id,
        publishTitle: '',
        publishCaption: '',
        publishHashtags: [],
        hashtagsText: '',
        status: 'failed',
        errorMessage: errorMsg,
      };
    }

    // 标签黑名单过滤
    const filteredHashtags = filterHashtagsByCategory(parsed.hashtags, script.category);

    const hashtagsText = filteredHashtags.map((t: string) => `#${t}`).join(' ');

    await this.updatePublishFields(script.id, {
      publishTitle: parsed.title,
      publishCaption: parsed.caption,
      publishHashtags: filteredHashtags,
      publishGenStatus: 'success',
      publishGenError: '',
    });

    return {
      scriptId: script.id,
      publishTitle: parsed.title,
      publishCaption: parsed.caption,
      publishHashtags: filteredHashtags,
      hashtagsText,
      status: 'success',
    };
  }

  private resolveSellingPoints(
    product: ProductPublishRow | undefined,
    _market: Market,
  ): string[] {
    if (!product) return [];
    return this.safeJsonbArray(product.sellingPoints);
  }

  private safeJsonbArray(val: unknown): string[] {
    if (!val) return [];
    if (Array.isArray(val)) {
      return val.filter((v: unknown) => typeof v === 'string' && v.trim().length > 0) as string[];
    }
    return [];
  }

  private buildPrompt(opts: {
    script: ScriptPublishRow;
    product: ProductPublishRow | undefined;
    sellingPoints: string[];
    market: Market;
  }): string {
    const { script, product, sellingPoints, market } = opts;
    const outputLang = MARKET_LANGUAGES[market] ?? '英语';
    const narrationPreview = script.fullNarration.slice(0, 500);
    const category = product?.category || script.category;

    const blacklistHint = this.buildBlacklistHint(script.category);

    return [
      `你是一名资深 TikTok Shop ${outputLang}电商运营文案专家。请根据以下脚本和产品信息，生成一套 TikTok 发布素材。`,
      '',
      '## 输出要求',
      `- 输出语言：${outputLang}`,
      '- 输出格式：严格 JSON，只输出 JSON 对象，不要任何解释文字、markdown 代码块或前后缀。',
      '- JSON 结构：{ "title": "...", "caption": "...", "hashtags": ["...", "..."] }',
      '',
      '## 字段规范',
      '- title：带钩子的短标题，电商种草口吻，长度 30-60 字符，要有吸引力，让用户想点进来',
      '- caption：由【卖点罗列 + 痛点/前后对比 + 结尾 CTA 号召】组织成完整段落，直接可用，长度 150-300 字符',
      '- hashtags：8-12 个标签，包含品类词 + 市场本地热门词 + 卖点词；**不带 # 前缀**，全小写；禁止使用跨类目违禁标签',
      '',
      `## 脚本信息`,
      `- 标题：${script.title}`,
      `- 钩子类型：${script.hookType}`,
      `- 前后对比：${script.beforeAfter}`,
      `- 结尾 CTA：${script.callToAction}`,
      `- 旁白正文（节选 500 字）：`,
      narrationPreview,
      '',
      `## 产品信息`,
      `- 品类：${category}`,
      `- 市场：${market}`,
      product?.painPoints ? `- 痛点：${product.painPoints}` : '',
      product?.uniqueSellingPoint ? `- 核心卖点：${product.uniqueSellingPoint}` : '',
      sellingPoints.length > 0 ? `- 卖点列表：\n${sellingPoints.map((s: string, i: number) => `  ${i + 1}. ${s}`).join('\n')}` : '',
      '',
      '## 违禁/禁用标签（绝对不能出现在 hashtags 中）',
      blacklistHint,
      '',
      '请严格按要求输出 JSON。',
    ].filter(Boolean).join('\n');
  }

  private buildBlacklistHint(category: string): string {
    const blacklist = CATEGORY_HASHTAG_BLACKLIST[category];
    if (!blacklist || blacklist.length === 0) {
      return '- 禁止使用涉及医疗、治病、减肥疗效、药物等违规宣传词汇的标签';
    }
    return `- 以下标签绝对禁止出现（${category} 类目违禁）：${blacklist.join(', ')}`;
  }

  private parsePublishCopyJson(raw: string): { title: string; caption: string; hashtags: string[] } | null {
    try {
      // 尝试直接解析
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      return this.normalizeParsed(parsed);
    } catch {
      // 提取 JSON 对象
      const match = raw.match(/\{[\s\S]*\}/);
      if (!match) return null;
      try {
        const parsed = JSON.parse(match[0]) as Record<string, unknown>;
        return this.normalizeParsed(parsed);
      } catch {
        return null;
      }
    }
  }

  private normalizeParsed(parsed: Record<string, unknown>): { title: string; caption: string; hashtags: string[] } | null {
    const title = typeof parsed.title === 'string' ? parsed.title.trim() : '';
    const caption = typeof parsed.caption === 'string' ? parsed.caption.trim() : '';
    const hashtagsRaw = parsed.hashtags;
    let hashtags: string[] = [];
    if (Array.isArray(hashtagsRaw)) {
      hashtags = hashtagsRaw
        .filter((v: unknown) => typeof v === 'string')
        .map((v: string) => v.trim().toLowerCase().replace(/^#+/, ''))
        .filter((v: string) => v.length > 0);
    }
    if (!title && !caption && hashtags.length === 0) return null;
    return { title, caption, hashtags };
  }

  private validatePublishCopy(
    data: { title: string; caption: string; hashtags: string[] },
    market: Market,
    category: string,
  ): { valid: boolean; errors: string[] } {
    const errors: string[] = [];

    if (!data.title) errors.push('title 为空');
    if (!data.caption) errors.push('caption 为空');
    if (!data.hashtags || data.hashtags.length === 0) {
      errors.push('hashtags 为空数组');
    }

    // 语言一致性简单检测
    if (data.title) {
      const langOk = this.checkLanguage(data.title, market);
      if (!langOk) {
        errors.push(`标题语言与目标市场 ${market} 不一致`);
      }
    }

    return { valid: errors.length === 0, errors };
  }

  private checkLanguage(text: string, market: Market): boolean {
    switch (market) {
      case 'vn':
        return VIETNAMESE_DIACRITIC_RE.test(text);
      case 'th':
        return THAI_CHARS_RE.test(text);
      case 'id':
        return INDONESIAN_COMMON_RE.test(text) || !CHINESE_CHARS_RE.test(text);
      case 'en':
        return ENGLISH_COMMON_RE.test(text) || !CHINESE_CHARS_RE.test(text);
      case 'cn':
        return CHINESE_CHARS_RE.test(text);
      default:
        return true;
    }
  }

  private async updatePublishFields(
    scriptId: string,
    patch: {
      publishTitle?: string;
      publishCaption?: string;
      publishHashtags?: string[];
      publishGenStatus?: string;
      publishGenError?: string;
    },
  ): Promise<void> {
    const setPatch: Record<string, unknown> = {};
    if (patch.publishTitle !== undefined) setPatch.publishTitle = patch.publishTitle;
    if (patch.publishCaption !== undefined) setPatch.publishCaption = patch.publishCaption;
    if (patch.publishHashtags !== undefined) setPatch.publishHashtags = patch.publishHashtags;
    if (patch.publishGenStatus !== undefined) setPatch.publishGenStatus = patch.publishGenStatus;
    if (patch.publishGenError !== undefined) setPatch.publishGenError = patch.publishGenError;

    if (Object.keys(setPatch).length === 0) return;

    await this.db
      .update(scripts)
      .set(setPatch)
      .where(eq(scripts.id, scriptId));
  }
}
