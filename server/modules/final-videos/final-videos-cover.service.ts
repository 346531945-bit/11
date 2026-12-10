import {
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@server/selfhosted/platform.module';
import { eq, sql } from 'drizzle-orm';
import { finalVideos, scripts, products } from '@server/database/schema';
import { UnifiedAiService } from '../ai-service/unified-ai.service';
import {
  MARKET_LANGUAGES,
  MARKET_TTS_LANGUAGES,
  MARKET_LABELS,
  type Market,
  resolveMarket,
} from '@shared/api.interface';
export interface FinalVideoCoverInfo {
  coverType: 'auto' | 'custom' | 'ai';
  coverCustomUrl: string;
  coverAiText: string;
}

interface ScriptShotInfo {
  shotNo: string;
  dialogueOriginal: string;
  subtitle: string;
  description: string;
}

@Injectable()
export class FinalVideosCoverService {
  private readonly logger = new Logger(FinalVideosCoverService.name);

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly unifiedAiService: UnifiedAiService,
  ) {}

  /**
   * 生成 AI 封面：对应市场语言的悬念标题 + 9:16 产品主图
   * 同时更新 final_videos 记录的 coverType / coverAiText / coverCustomUrl
   */
  async generateCover(
    finalVideoId: string,
    userId: string,
  ): Promise<{ coverUrl: string; coverText: string }> {
    // 1. 读取 final_video + 关联脚本 + 产品信息
    const record = await this.db
      .select()
      .from(finalVideos)
      .where(eq(finalVideos.id, finalVideoId))
      .limit(1);

    if (record.length === 0) {
      throw new NotFoundException('成片记录不存在');
    }
    const video = record[0];

    // 读取脚本信息（开头钩子、第一镜描述、卖点等）
    let scriptHookType = '';
    let scriptFirstShot: ScriptShotInfo | null = null;
    let scriptTitle = '';
    if (video.scriptCode) {
      const scriptRows = await this.db
        .select()
        .from(scripts)
        .where(eq(scripts.code, video.scriptCode))
        .limit(1);
      if (scriptRows.length > 0) {
        const s = scriptRows[0];
        scriptHookType = s.hookType ?? '';
        scriptTitle = s.title ?? '';
        const shots = Array.isArray(s.shots) ? (s.shots as unknown[]) : [];
        if (shots.length > 0) {
          const first = (shots[0] ?? {}) as Record<string, unknown>;
          scriptFirstShot = {
            shotNo: String(first.shotNo ?? ''),
            dialogueOriginal: String(first.dialogueOriginal ?? ''),
            subtitle: String(first.subtitle ?? ''),
            description: String(first.description ?? ''),
          };
        }
      }
    }

    // 读取产品信息（卖点、痛点、主图视角、品类、主图）
    let productSellingPoints: string[] = [];
    let productPainPoints = '';
    let productCategory = '';
    let productBrand = '';
    let productMaterial = '';
    let productMainImage = '';
    if (video.productCode) {
      const productRows = await this.db
        .select()
        .from(products)
        .where(eq(products.code, video.productCode))
        .limit(1);
      if (productRows.length > 0) {
        const p = productRows[0];
        productSellingPoints = Array.isArray(p.sellingPoints)
          ? (p.sellingPoints as string[])
          : [];
        productPainPoints = p.painPoints ?? '';
        productCategory = p.category ?? '';
        productMaterial = p.material ?? '';
        const refImgs = Array.isArray(p.refImages) ? (p.refImages as string[]) : [];
        productMainImage = refImgs[0] ?? '';
      }
    }

    // 2. 生成对应市场语言的悬念/反问式封面标题
    const coverText = await this.generateCoverTitle({
      productName: video.productName,
      productCategory,
      productBrand,
      sellingPoints: productSellingPoints,
      painPoints: productPainPoints,
      hookType: scriptHookType,
      firstShotDialogue: scriptFirstShot?.dialogueOriginal ?? '',
      firstShotDescription: scriptFirstShot?.description ?? '',
      scriptTitle,
      market: video.market ?? 'vn',
      productCode: video.productCode ?? undefined,
    });

    // 3. 生成 9:16 封面图
    const coverUrl = await this.generateCoverImage({
      productName: video.productName,
      productCategory,
      productBrand,
      productMaterial,
      sellingPoints: productSellingPoints,
      productMainImage,
      productCode: video.productCode ?? undefined,
    });

    // 4. 写入数据库
    await this.db
      .update(finalVideos)
      .set({
        coverType: 'ai',
        coverAiText: coverText,
        coverCustomUrl: coverUrl,
        updatedAt: new Date(),
        updatedBy: sql`ROW(${userId})::user_profile`,
      })
      .where(eq(finalVideos.id, finalVideoId));

    this.logger.log(
      `AI 封面生成完成 finalVideoId=${finalVideoId}, coverText=${coverText}`,
    );

    return { coverUrl, coverText };
  }

  /**
   * 手动上传封面
   */
  async uploadCover(
    finalVideoId: string,
    coverUrl: string,
    userId: string,
  ): Promise<void> {
    if (!coverUrl) {
      throw new BadRequestException('封面图片 URL 不能为空');
    }
    const updated = await this.db
      .update(finalVideos)
      .set({
        coverType: 'custom',
        coverCustomUrl: coverUrl,
        updatedAt: new Date(),
        updatedBy: sql`ROW(${userId})::user_profile`,
      })
      .where(eq(finalVideos.id, finalVideoId))
      .returning({ id: finalVideos.id });

    if (updated.length === 0) {
      throw new NotFoundException('成片记录不存在');
    }
  }

  /**
   * 获取封面信息
   */
  async getCoverInfo(finalVideoId: string): Promise<FinalVideoCoverInfo> {
    const rows = await this.db
      .select({
        coverType: finalVideos.coverType,
        coverCustomUrl: finalVideos.coverCustomUrl,
        coverAiText: finalVideos.coverAiText,
      })
      .from(finalVideos)
      .where(eq(finalVideos.id, finalVideoId))
      .limit(1);

    if (rows.length === 0) {
      throw new NotFoundException('成片记录不存在');
    }

    const row = rows[0];
    return {
      coverType: (row.coverType as 'auto' | 'custom' | 'ai') ?? 'auto',
      coverCustomUrl: row.coverCustomUrl ?? '',
      coverAiText: row.coverAiText ?? '',
    };
  }

  // ====== 内部：标题生成 ======

  private async generateCoverTitle(params: {
    productName: string;
    productCategory: string;
    productBrand: string;
    sellingPoints: string[];
    painPoints: string;
    hookType: string;
    firstShotDialogue: string;
    firstShotDescription: string;
    scriptTitle: string;
    market: string;
    productCode?: string;
  }): Promise<string> {
    const effectiveMarket: Market = resolveMarket(params.market);
    const marketLabel = MARKET_LABELS[effectiveMarket];
    const targetLangName = MARKET_LANGUAGES[effectiveMarket];
    const targetLangCode = MARKET_TTS_LANGUAGES[effectiveMarket];

    const sellingPointsText = params.sellingPoints.length > 0
      ? params.sellingPoints.slice(0, 5).join('; ')
      : '';

    const prompt = `You are a TikTok video copywriter for the ${marketLabel} market.

Create an attention-grabbing ${targetLangName} question/hook title for a TikTok video cover.

Rules:
- 1 sentence only, 8-15 words
- Must be a question, or create curiosity/suspense
- Do NOT state the selling point directly — make people curious and want to click
- Use conversational, colloquial ${targetLangName} that sounds natural on TikTok
- No exclamation marks at the end; make it a genuine question or tease
- Output ONLY the ${targetLangName} title text, no quotes, no explanation, no other text

Product info:
- Product name: ${params.productName}
- Category: ${params.productCategory}
- Brand: ${params.productBrand}
- Selling points: ${sellingPointsText || '(unknown)'}
- Customer pain points: ${params.painPoints || '(unknown)'}
- Hook type of the video: ${params.hookType || '(unknown)'}
- First shot description: ${params.firstShotDescription || '(unknown)'}
- Script title: ${params.scriptTitle || '(unknown)'}`;

    try {
      const result = await this.unifiedAiService.callChat(
        'text_cover_title',
        [
          { role: 'system', content: `You are a TikTok viral content expert specializing in ${targetLangName} content. Always output only the requested text, no extra words.` },
          { role: 'user', content: prompt },
        ],
        {
          temperature: 0.9,
          productCode: params.productCode,
          refType: 'final_video_cover',
          refId: params.productCode,
        },
      );

      let text = (result.result?.text ?? '').trim();
      // 去掉可能的引号、前后缀
      text = text.replace(/^["'「『【\s]+|["'」』】\s.]+$/g, '').trim();
      // 只取第一行
      const firstLine = text.split('\n')[0]?.trim() ?? '';
      if (firstLine) return firstLine;

      this.logger.warn('AI 封面标题为空，使用兜底标题');
      return this.buildFallbackTitle(params.productName, params.market);
    } catch (err: unknown) {
      this.logger.error(
        `生成封面标题失败: ${err instanceof Error ? err.message : String(err)}`,
      );
      return this.buildFallbackTitle(params.productName, params.market);
    }
  }

  private buildFallbackTitle(productName: string, market: string): string {
    const effectiveMarket = resolveMarket(market);
    switch (effectiveMarket) {
      case 'th':
        return `คุณเคยลอง ${productName} ไหม?`;
      case 'id':
        return `Apakah kamu sudah coba ${productName}?`;
      case 'en':
        return `Have you tried ${productName}?`;
      case 'cn':
        return `你试过${productName}吗？`;
      case 'vn':
        return `Bạn đã thử ${productName} chưa?`;
      default:
        this.logger.warn(`[兜底标题] 未识别 market=${market}，使用越南语兜底`);
        return `Bạn đã thử ${productName} chưa?`;
    }
  }

  // ====== 内部：封面图生成 ======

  private async generateCoverImage(params: {
    productName: string;
    productCategory: string;
    productBrand: string;
    productMainView?: string;
    // 产品主视角已从产品库移除，保留参数位兼容历史调用
    productMaterial: string;
    sellingPoints: string[];
    productMainImage?: string;
    productCode?: string;
  }): Promise<string> {
    const sellingPointsEn = params.sellingPoints.slice(0, 3).join(', ');
    const hasRefImage = !!params.productMainImage;

    const prompt =
      `Professional TikTok cover image. ` +
      `A single product as the hero subject, centered and clearly visible. ` +
      `Product: ${params.productName}${params.productBrand ? `, brand: ${params.productBrand}` : ''}` +
      `${params.productCategory ? `, category: ${params.productCategory}` : ''}` +
      `${params.productMainView ? `, view angle: ${params.productMainView}` : ''}` +
      `${params.productMaterial ? `, material: ${params.productMaterial}` : ''}. ` +
      `Clean minimalist background with soft gradient, professional product photography, ` +
      `studio lighting, vibrant colors, visually striking. ` +
      `Leave generous empty space on the top 25% and bottom 25% for title text overlay (safe zone). ` +
      `Do NOT include any text, letters, logos or watermarks on the image. ` +
      `${sellingPointsEn ? `Highlight these features subtly: ${sellingPointsEn}. ` : ''}` +
      `${hasRefImage ? 'Reference the provided product image — the product appearance, color, material and shape must match the reference exactly. ' : ''}` +
      `TikTok thumbnail style, eye-catching and scroll-stopping.`;

    const referenceImages = hasRefImage ? [params.productMainImage as string] : undefined;

    const result = await this.unifiedAiService.callImageGeneration(
      'image_cover_image',
      prompt,
      {
        size: '1024x1792',
        n: 1,
        productCode: params.productCode,
        refType: 'final_video_cover',
        refId: params.productCode,
        referenceImages,
      },
    );

    if (!result.result?.url) {
      throw new BadRequestException('AI 封面图生成结果为空');
    }

    return result.result.url;
  }
}
