import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  DRIZZLE_DATABASE,
  type PostgresJsDatabase,
} from '@server/selfhosted/platform.module';
// eslint-disable-next-line import/no-extraneous-dependencies
import { PermissionService } from '@server/selfhosted/platform.module';
import {
  and,
  count,
  desc,
  eq,
  sql,
} from 'drizzle-orm';
import {
  products,
  productImageSets,
  productImageSetItems,
  costLogs,
  customTimestamptz,
  characters,
} from '@server/database/schema';
import { safeDateIso } from '@server/common/utils/date';
import { transformProductRow } from '@server/common/utils/product-transformer';
import { MediaTransferService } from '@server/common/utils/media-transfer.service';
import { UnifiedAiService } from '../ai-service/unified-ai.service';
import { CostLogsService } from '../cost-stats/cost-logs.service';
import { PromptTemplatesService } from '../prompt-templates/prompt-templates.service';
import { TemplateDefsService } from './template-defs.service';
import {
  PRODUCT_IMAGE_SET_STATUSES,
  PRODUCT_IMAGE_TEMPLATES,
  PRODUCT_IMAGE_TEMPLATE_LABELS,
  MARKET_LANGUAGES,
  type Product,
  type ProductImageSet,
  type ProductImageSetItem,
  type ProductImageSetStatus,
  type ProductImageTemplate,
  type CharacterProfile,
} from '@shared/api.interface';

// 临时类型扩展：schema.ts 为自动生成产物，DB 恢复后会 codegen 覆盖
// 以下字段已规划 DDL，先在本地扩展类型让 TS 通过编译
type ExtendedSetItemRow = typeof productImageSetItems.$inferSelect & {
  sellingTextVi: string | null;
  sellingTextZh: string | null;
  stickerPosition: string | null;
  compositeResultUrl: string | null;
  compositeFilePath: string | null;
  retryCount: number;
  characterDescription: string | null;
  referenceImageUrls: unknown;
};
type ExtendedSetRow = typeof productImageSets.$inferSelect & {
  characterDescription: string | null;
  characterReferenceImages: unknown;
  retryCount: number;
  sellingCopyGenerated: boolean;
};

interface SellingCopyResult {
  mainTitleVi: string;
  mainTitleZh: string;
  sellingPoints: Array<{ vi: string; zh: string }>;
}

interface CharacterInfo {
  characterName: string | null;
  characterDescription: string;
  referenceImages: string[];
}

const MARKET_DEFAULT_CHARACTER: Record<string, string> = {
  vn: '25-30 岁越南女性，微胖身材，允许腹部赘肉、严禁孕肚，长相自然真实，日常穿搭风格',
  th: '25-30 岁泰国女性，自然身材，长相甜美，日常穿搭风格',
  id: '25-30 岁印尼女性，自然身材，长相真实，日常穿搭风格',
  en: '25-30 岁欧美女性，自然身材，长相立体，日常穿搭风格',
};

const GLOBAL_NEGATIVE_PROMPT =
  'text, watermark, logo, signature, caption, subtitle, label, ' +
  'blurry, low quality, low resolution, deformed, distorted, ' +
  'bad anatomy, extra limbs, deformed limbs, extra fingers, missing fingers, ' +
  'distorted face, deformed face, ugly, gross, ' +
  'nsfw, nude, suggestive';

const BEFORE_AFTER_NEGATIVE_EXTRA =
  'no pregnancy belly, no deformed body, no exaggerated proportions, ' +
  'same person both sides, same angle both sides';

const TEMPLATE_STICKER_POSITIONS: Record<string, string> = {
  main_hero: 'top-center',
  material_detail: 'top-left',
  daily_outfit: 'top-left',
  before_after: 'top-left',
  selling_point: 'bottom-left',
};

@Injectable()
export class ProductImageSetsService {
  private readonly logger = new Logger(ProductImageSetsService.name);

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly unifiedAiService: UnifiedAiService,
    private readonly mediaTransferService: MediaTransferService,
    private readonly costLogService: CostLogsService,
    private readonly promptTemplatesService: PromptTemplatesService,
    private readonly templateDefsService: TemplateDefsService,
    private readonly permissionService: PermissionService,
  ) {}

  private async isAdmin(): Promise<boolean> {
    const permData = await this.permissionService.getUserPermissions({});
    if (!permData || !permData.roles || permData.roles.length === 0) return false;
    return permData.roles.includes('admin');
  }

  // ============== 公共方法 ==============

  async create(
    dto: { productCode: string; market: string; characterId?: string; sellingCopyModel?: string; imageModel?: string },
    userId: string,
  ): Promise<ProductImageSet> {
    // 1. 读产品信息
    const productRows = await this.db
      .select()
      .from(products)
      .where(eq(products.code, dto.productCode))
      .limit(1);
    if (productRows.length === 0) {
      throw new BadRequestException(
        `产品不存在: ${dto.productCode}`,
      );
    }
    const product = transformProductRow(productRows[0]);

    // 2. 读取人物信息（有 characterId 读库，无则按 market 生成默认描述）
    const characterInfo = await this.resolveCharacterInfo(
      dto.characterId,
      dto.market,
    );

    // 3. 生成 set_no
    const setNo = await this.generateSetNo();

    // 4. 从新模板表读取类目对应模板，逐个渲染 prompt
    const templates = await this.templateDefsService.buildTemplatePrompts(
      product,
      characterInfo.characterDescription,
      dto.market,
    );
    const totalImages = templates.length || 5;

    // 5. 估算积分（按模板实际数量估算）
    const estimatedPerImage = this.estimateImagePoints();
    const estimatedPoints = estimatedPerImage * totalImages;

    // 6. 插入主表 + items（事务保证一致）
    const setId = await this.db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(productImageSets)
        .values({
          setNo,
          productCode: product.code,
          productName: product.name,
          market: dto.market,
          characterId: dto.characterId?.trim() || null,
          characterName: characterInfo.characterName,
          status: 'queued',
          totalImages,
          completedImages: 0,
          estimatedPoints: String(estimatedPoints.toFixed(2)),
          actualPoints: '0',
          errorMessage: null,
          completedAt: null,
          characterDescription: characterInfo.characterDescription,
          characterReferenceImages: characterInfo.referenceImages,
        } as typeof productImageSets.$inferInsert)
        .returning({ id: productImageSets.id });

      const setIdVal = inserted.id;

      await tx.insert(productImageSetItems).values(
        templates.map((t) => ({
          setId: setIdVal,
          templateKey: t.templateKey,
          templateName: t.templateName,
          prompt: t.prompt,
          negativePrompt: t.negativePrompt,
          status: 'queued',
          resultUrl: null,
          thumbnailUrl: null,
          filePath: null,
          thumbFilePath: null,
          providerName: '',
          modelName: '',
          pointsCharged: '0',
          errorMessage: null,
          latencyMs: null,
          completedAt: null,
          characterDescription: characterInfo.characterDescription,
          referenceImageUrls: characterInfo.referenceImages,
          stickerPosition: t.stickerPosition,
        } as unknown as typeof productImageSetItems.$inferInsert)),
      );

      return setIdVal;
    });

    // 7. 异步触发：先尝试生成越南语卖点文案，再生成图片
    //    文案生成失败不阻塞图片生成（降级为无文案）
    void this.runCreatePipeline(setId, product, dto.market, {
      sellingCopyModel: dto.sellingCopyModel,
      imageModel: dto.imageModel,
    }).catch((err) => {
      this.logger.error(
        `套图创建流水线异常 [${setId}]: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    });

    return this.findOne(setId);
  }

  async regenerateSet(
    setId: string,
    userId: string,
  ): Promise<ProductImageSet> {
    const setRows = await this.db
      .select()
      .from(productImageSets)
      .where(eq(productImageSets.id, setId))
      .limit(1);
    if (setRows.length === 0) {
      throw new NotFoundException('套图不存在');
    }
    const setRow = setRows[0] as ExtendedSetRow;

    if (setRow.retryCount >= 5) {
      throw new BadRequestException('整组重生成次数已达上限（最多 5 次）');
    }

    await this.db.transaction(async (tx) => {
      await tx
        .update(productImageSets)
        .set({
          status: 'queued',
          completedImages: 0,
          errorMessage: null,
          completedAt: null,
          retryCount: setRow.retryCount + 1,
        } as unknown as Partial<typeof productImageSets.$inferInsert>)
        .where(eq(productImageSets.id, setId));

      await tx
        .update(productImageSetItems)
        .set({
          status: 'queued',
          resultUrl: null,
          thumbnailUrl: null,
          filePath: null,
          thumbFilePath: null,
          providerName: '',
          modelName: '',
          pointsCharged: '0',
          errorMessage: null,
          latencyMs: null,
          completedAt: null,
          compositeResultUrl: null,
          compositeFilePath: null,
          retryCount: sql`${productImageSetItems.retryCount} + 1`,
        } as unknown as Partial<typeof productImageSetItems.$inferInsert>)
        .where(eq(productImageSetItems.setId, setId));
    });

    // 异步重新生成全部图片
    void this.generateAllImages(setId).catch((err) => {
      this.logger.error(
        `套图整组重生成异常 [${setId}]: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    });

    return this.findOne(setId);
  }

  async getDownloadUrls(setId: string): Promise<{
    items: Array<{ fileName: string; url: string }>;
  }> {
    const itemRows = await this.db
      .select()
      .from(productImageSetItems)
      .where(eq(productImageSetItems.setId, setId))
      .orderBy(productImageSetItems.templateKey);

    if (itemRows.length === 0) {
      throw new NotFoundException('套图不存在或无图片项');
    }

    const items = itemRows.map((row, index) => {
      const r = row as ExtendedSetItemRow;
      const url = r.compositeResultUrl || r.resultUrl || '';
      return {
        fileName: `${r.templateKey}_${index + 1}.png`,
        url,
      };
    });

    return { items };
  }

  async getItemDownloadUrl(
    setId: string,
    itemId: string,
  ): Promise<string> {
    const itemRows = await this.db
      .select()
      .from(productImageSetItems)
      .where(
        and(
          eq(productImageSetItems.id, itemId),
          eq(productImageSetItems.setId, setId),
        ),
      )
      .limit(1);
    if (itemRows.length === 0) {
      throw new NotFoundException('套图项不存在或不属于该套图');
    }
    const r = itemRows[0] as ExtendedSetItemRow;
    return r.compositeResultUrl || r.resultUrl || '';
  }

  async findAll(query: {
    page?: number;
    pageSize?: number;
    status?: string;
    productCode?: string;
    market?: string;
  }): Promise<{ items: ProductImageSet[]; total: number }> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 10;
    const conditions = [];
    if (query.status) {
      conditions.push(eq(productImageSets.status, query.status));
    }
    if (query.productCode) {
      conditions.push(
        eq(productImageSets.productCode, query.productCode),
      );
    }
    if (query.market) {
      conditions.push(eq(productImageSets.market, query.market));
    }

    const whereClause =
      conditions.length > 0 ? and(...conditions) : undefined;

    const [rows, totalResult] = await Promise.all([
      this.db
        .select()
        .from(productImageSets)
        .where(whereClause)
        .orderBy(desc(productImageSets.createdAt))
        .limit(pageSize)
        .offset((page - 1) * pageSize),
      whereClause
        ? this.db
            .select({ count: count() })
            .from(productImageSets)
            .where(whereClause)
        : this.db.select({ count: count() }).from(productImageSets),
    ]);

    const items: ProductImageSet[] = [];
    for (const row of rows) {
      // 列表页不含 items 详情，只带空数组
      items.push(this.toSetResponse(row, []));
    }

    return {
      items,
      total: totalResult[0]?.count ?? 0,
    };
  }

  async findOne(id: string): Promise<ProductImageSet> {
    const rows = await this.db
      .select()
      .from(productImageSets)
      .where(eq(productImageSets.id, id))
      .limit(1);
    if (rows.length === 0) {
      throw new NotFoundException('套图不存在');
    }

    const itemRows = await this.db
      .select()
      .from(productImageSetItems)
      .where(eq(productImageSetItems.setId, id))
      .orderBy(productImageSetItems.templateKey);

    const items: ProductImageSetItem[] = itemRows.map((r) =>
      this.toItemResponse(r),
    );

    return this.toSetResponse(rows[0], items);
  }

  async regenerateItem(
    setId: string,
    itemId: string,
    _userId: string,
  ): Promise<ProductImageSetItem> {
    // 校验 item 属于该 set
    const itemRows = await this.db
      .select()
      .from(productImageSetItems)
      .where(
        and(
          eq(productImageSetItems.id, itemId),
          eq(productImageSetItems.setId, setId),
        ),
      )
      .limit(1);
    if (itemRows.length === 0) {
      throw new NotFoundException('套图项不存在或不属于该套图');
    }
    const currentRow = itemRows[0] as ExtendedSetItemRow;

    // 重置 item 图片相关状态，文案/合成图等保留
    const [updated] = await this.db
      .update(productImageSetItems)
      .set({
        status: 'queued',
        resultUrl: null,
        thumbnailUrl: null,
        filePath: null,
        thumbFilePath: null,
        providerName: '',
        modelName: '',
        pointsCharged: '0',
        errorMessage: null,
        latencyMs: null,
        completedAt: null,
        retryCount: currentRow.retryCount + 1,
      } as unknown as Partial<typeof productImageSetItems.$inferInsert>)
      .where(eq(productImageSetItems.id, itemId))
      .returning();

    // 主表状态变 generating
    await this.db
      .update(productImageSets)
      .set({
        status: 'generating',
        errorMessage: null,
        completedAt: null,
      })
      .where(eq(productImageSets.id, setId));

    // 异步重新生成单张
    void this.generateSingleImage(setId, itemId).catch((err) => {
      this.logger.error(
        `套图单项重生成异常 [set=${setId}, item=${itemId}]: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    });

    return this.toItemResponse(updated[0]);
  }

  async remove(id: string, userId: string): Promise<void> {
    const rows = await this.db
      .select({
        id: productImageSets.id,
        status: productImageSets.status,
        createdBy: productImageSets.createdBy,
      })
      .from(productImageSets)
      .where(eq(productImageSets.id, id))
      .limit(1);
    if (rows.length === 0) {
      throw new NotFoundException('套图不存在');
    }
    const set = rows[0];

    if (set.status === 'generating' || set.status === 'processing') {
      throw new ConflictException('任务进行中，无法删除');
    }

    const isAdmin = await this.isAdmin();
    if (!isAdmin) {
      const createdByVal = set.createdBy;
      // userProfile 列读出为 string，直接比较
      if (createdByVal !== userId) {
        throw new ForbiddenException('无权删除该套图');
      }
    }

    const deleted = await this.db
      .delete(productImageSets)
      .where(eq(productImageSets.id, id))
      .returning({ id: productImageSets.id });
    if (deleted.length === 0) {
      throw new NotFoundException('套图不存在');
    }
  }

  // ============== 异步生成 ==============

  /**
   * create 后的完整流水线：文案生成 → 图片生成
   * 文案生成失败不阻塞图片生成
   */
  private async runCreatePipeline(
    setId: string,
    product: Product,
    market: string,
    modelOverrides?: { sellingCopyModel?: string; imageModel?: string },
  ): Promise<void> {
    // 先尝试生成越南语卖点文案
    try {
      await this.generateSellingCopy(
        setId,
        product,
        market,
        modelOverrides?.sellingCopyModel,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.warn(
        `[套图文案生成失败，降级为无文案] setId=${setId}, error=${msg}`,
      );
    }

    // 再生成图片
    await this.generateAllImages(setId, modelOverrides?.imageModel);
  }

  async generateAllImages(
    setId: string,
    imageModel?: string,
  ): Promise<void> {
    try {
      // 状态 → generating
      await this.db
        .update(productImageSets)
        .set({ status: 'generating', errorMessage: null })
        .where(eq(productImageSets.id, setId));

      const itemRows = await this.db
        .select()
        .from(productImageSetItems)
        .where(eq(productImageSetItems.setId, setId))
        .orderBy(productImageSetItems.templateKey);

      let totalPoints = 0;
      let successCount = 0;
      let failCount = 0;
      const errors: string[] = [];

      // 读取产品 refImages，合并进参考图
      let productRefImages: string[] = [];
      const setRowsForProduct = await this.db
        .select({ productCode: productImageSets.productCode })
        .from(productImageSets)
        .where(eq(productImageSets.id, setId))
        .limit(1);
      if (setRowsForProduct.length > 0 && setRowsForProduct[0].productCode) {
        const prodRows = await this.db
          .select()
          .from(products)
          .where(eq(products.code, setRowsForProduct[0].productCode))
          .limit(1);
        if (prodRows.length > 0) {
          const prod = transformProductRow(prodRows[0]);
          productRefImages = Array.isArray(prod.refImages) ? prod.refImages : [];
        }
      }

      // 顺序生成，避免 rate limit
      for (const item of itemRows) {
        try {
          const r = item as ExtendedSetItemRow;
          const charRefUrls = Array.isArray(r.referenceImageUrls)
            ? (r.referenceImageUrls as string[])
            : [];
          // 产品图在前（主参考），人物图在后（形象参考）
          const refUrls = [...productRefImages, ...charRefUrls];
          // prompt 追加产品参考图提示（已有 prompt 不含产品图说明时补上）
          const productHint = productRefImages.length > 0
            ? '\n\nImportant: Use the provided product reference images to keep the product appearance, color, material and details consistent and accurate. Do not change the product design.'
            : '';
          const enhancedPrompt = item.prompt + productHint;
          const result = await this.generateSingleImageSync(
            setId,
            item.id,
            enhancedPrompt,
            item.negativePrompt ?? undefined,
            refUrls,
            imageModel,
          );
          totalPoints += result.pointsCharged;
          successCount += 1;
        } catch (err) {
          const msg =
            err instanceof Error ? err.message : String(err);
          errors.push(`${item.templateKey}: ${msg}`);
          failCount += 1;
          // 单张失败不中断，继续下一张
        }
      }

      // 计算最终状态
      const finalStatus: ProductImageSetStatus =
        failCount > 0 ? 'failed' : 'succeeded';
      const errorMsg =
        errors.length > 0 ? errors.join('; ') : null;

      await this.db
        .update(productImageSets)
        .set({
          status: finalStatus,
          completedImages: successCount,
          actualPoints: String(totalPoints.toFixed(2)),
          errorMessage: errorMsg,
          completedAt: new Date(),
        })
        .where(eq(productImageSets.id, setId));
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : String(err);
      this.logger.error(`套图生成失败 [${setId}]: ${msg}`);
      await this.db
        .update(productImageSets)
        .set({
          status: 'failed',
          errorMessage: msg,
          completedAt: new Date(),
        })
        .where(eq(productImageSets.id, setId));
    }
  }

  /**
   * 异步生成单张（供 regenerateItem 调用）
   * 完成后根据剩余未完成项决定主表最终状态
   */
  private async generateSingleImage(
    setId: string,
    itemId: string,
    imageModel?: string,
  ): Promise<void> {
    const itemRows = await this.db
      .select()
      .from(productImageSetItems)
      .where(eq(productImageSetItems.id, itemId))
      .limit(1);
    if (itemRows.length === 0) return;
    const item = itemRows[0] as ExtendedSetItemRow;
    const charRefUrls = Array.isArray(item.referenceImageUrls)
      ? (item.referenceImageUrls as string[])
      : [];

    // 读取产品 refImages，合并进参考图
    let productRefImages: string[] = [];
    const setRowsForProd = await this.db
      .select({ productCode: productImageSets.productCode })
      .from(productImageSets)
      .where(eq(productImageSets.id, setId))
      .limit(1);
    if (setRowsForProd.length > 0 && setRowsForProd[0].productCode) {
      const prodRows = await this.db
        .select()
        .from(products)
        .where(eq(products.code, setRowsForProd[0].productCode))
        .limit(1);
      if (prodRows.length > 0) {
        const prod = transformProductRow(prodRows[0]);
        productRefImages = Array.isArray(prod.refImages) ? prod.refImages : [];
      }
    }

    // 产品图在前（主参考），人物图在后（形象参考）
    const refUrls = [...productRefImages, ...charRefUrls];
    const productHint = productRefImages.length > 0
      ? '\n\nImportant: Use the provided product reference images to keep the product appearance, color, material and details consistent and accurate. Do not change the product design.'
      : '';
    const enhancedPrompt = item.prompt + productHint;

    try {
      await this.generateSingleImageSync(
        setId,
        itemId,
        enhancedPrompt,
        item.negativePrompt ?? undefined,
        refUrls,
        imageModel,
      );
    } catch {
      // 单张失败已在 generateSingleImageSync 内更新 item 状态
      // 这里不抛出，继续处理主表状态
    }

    // 检查所有 items 状态，决定主表状态
    const allItems = await this.db
      .select()
      .from(productImageSetItems)
      .where(eq(productImageSetItems.setId, setId));

    const succeeded = allItems.filter(
      (i) => i.status === 'succeeded',
    ).length;
    const failed = allItems.filter((i) => i.status === 'failed').length;
    const totalActual = allItems.reduce(
      (sum: number, i) => sum + Number(i.pointsCharged ?? 0),
      0,
    );

    const allDone = succeeded + failed === allItems.length;
    if (allDone) {
      const finalStatus: ProductImageSetStatus =
        failed > 0 ? 'failed' : 'succeeded';
      const failedItems = allItems.filter((i) => i.status === 'failed');
      const errorMsg =
        failedItems.length > 0
          ? failedItems
              .map((i) => `${i.templateKey}: ${i.errorMessage ?? '生成失败'}`)
              .join('; ')
          : null;
      await this.db
        .update(productImageSets)
        .set({
          status: finalStatus,
          completedImages: succeeded,
          actualPoints: String(totalActual.toFixed(2)),
          errorMessage: errorMsg,
          completedAt: new Date(),
        })
        .where(eq(productImageSets.id, setId));
    } else {
      // 还有在生成中的，更新完成数
      await this.db
        .update(productImageSets)
        .set({
          completedImages: succeeded,
          actualPoints: String(totalActual.toFixed(2)),
        })
        .where(eq(productImageSets.id, setId));
    }
  }

  /**
   * 同步生成单张图片，更新 item 记录
   * @param referenceImages 人物/产品参考图列表，传入 callImageGeneration
   */
  private async generateSingleImageSync(
    setId: string,
    itemId: string,
    prompt: string,
    negativePrompt?: string,
    referenceImages?: string[],
    imageModel?: string,
  ): Promise<{ pointsCharged: number }> {
    const startTime = Date.now();

    // 更新 item 状态为 generating
    await this.db
      .update(productImageSetItems)
      .set({ status: 'generating', errorMessage: null })
      .where(eq(productImageSetItems.id, itemId));

    try {
      // 合并 negative prompt
      const fullPrompt = negativePrompt
        ? `${prompt}\n\nNegative prompt: ${negativePrompt}`
        : prompt;

      const result = await this.unifiedAiService.callImageGeneration(
        'image_product_set',
        fullPrompt,
        {
          aspectRatio: '9:16',
          refType: 'product_image_set',
          refId: setId,
          referenceImages,
          model: imageModel,
        },
      );

      const latencyMs = Date.now() - startTime;
      const points = result.pointsCharged ?? 0;
      const imageUrl = result.result?.url ?? '';

      let finalUrl = imageUrl;
      let filePathVal: string | null = null;

      // 转存图片到平台对象存储（失败不影响主状态，保留原URL）
      const uploadResult = await this.mediaTransferService.transferExternalMedia(
        imageUrl,
        `pis_${itemId}`,
        'image',
      );
      if (uploadResult?.downloadUrl) {
        finalUrl = uploadResult.downloadUrl;
        filePathVal = uploadResult.filePath || null;
      } else {
        this.logger.warn(
          `[套图转存失败，保留原URL] itemId=${itemId}`,
        );
      }

      await this.db
        .update(productImageSetItems)
        .set({
          status: 'succeeded',
          resultUrl: finalUrl,
          filePath: filePathVal,
          providerName: result.providerConfigId ?? '',
          modelName: result.model ?? '',
          pointsCharged: String(points.toFixed(2)),
          latencyMs,
          completedAt: new Date(),
          errorMessage: null,
        })
        .where(eq(productImageSetItems.id, itemId));

      // 费用记账：按每张图幂等记录
      void this.recordImageCostIfNotExists(
        itemId,
        result.model ?? '',
        result.providerConfigId ?? '',
        points,
        'actual',
      ).catch((logErr: unknown) => {
        const logMsg = logErr instanceof Error ? logErr.message : String(logErr);
        this.logger.error(`[套图费用记账失败] itemId=${itemId}: ${logMsg}`);
      });

      return { pointsCharged: points };
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : String(err);
      const latencyMs = Date.now() - startTime;

      await this.db
        .update(productImageSetItems)
        .set({
          status: 'failed',
          errorMessage: msg,
          latencyMs,
          completedAt: new Date(),
        })
        .where(eq(productImageSetItems.id, itemId));

      throw err;
    }
  }

  // ============== 辅助方法 ==============

  /**
   * 根据 characterId 或 market 解析人物信息
   */
  private async resolveCharacterInfo(
    characterId: string | undefined,
    market: string,
  ): Promise<CharacterInfo> {
    if (characterId) {
      const charRows = await this.db
        .select()
        .from(characters)
        .where(eq(characters.id, characterId))
        .limit(1);
      if (charRows.length > 0) {
        const c = charRows[0];
        const profile = (c.characterProfile ?? {}) as CharacterProfile;
        const descParts: string[] = [];
        if (profile.age) descParts.push(profile.age);
        if (profile.ethnicity) descParts.push(profile.ethnicity);
        if (profile.bodyType) descParts.push(profile.bodyType);
        if (profile.features && Array.isArray(profile.features)) {
          descParts.push(profile.features.join('、'));
        }
        if (profile.outfit) descParts.push(profile.outfit);
        if (profile.vibe) descParts.push(profile.vibe);
        const characterDescription = descParts.length > 0
          ? descParts.join('，')
          : c.featureDescription || c.description;

        const referenceImages = [
          c.frontImageUrl,
          c.sideImageUrl,
          c.backImageUrl,
        ].filter((url): url is string => !!url).slice(0, 3);

        return {
          characterName: c.name || null,
          characterDescription,
          referenceImages,
        };
      }
    }

    // 未选人物：按 market 生成默认人物描述
    const defaultDesc =
      MARKET_DEFAULT_CHARACTER[market] ?? MARKET_DEFAULT_CHARACTER.vn;
    return {
      characterName: null,
      characterDescription: defaultDesc,
      referenceImages: [],
    };
  }

  /**
   * 生成越南语卖点文案并写入 items
   * 失败时 catch 记录 warning，不阻塞后续图片生成
   */
  private async generateSellingCopy(
    setId: string,
    product: Product,
    market: string,
    sellingCopyModel?: string,
  ): Promise<void> {
    const language = MARKET_LANGUAGES[market as keyof typeof MARKET_LANGUAGES]
      ?? '越南语';

    const prompt = `你是一名专业的跨境电商文案写手。请根据以下产品信息，生成 1 条主标题 + 2-3 条卖点短句。

要求：
1. 输出语言为${language}，同时给出中文对照
2. 文案风格：简洁有力、直击痛点、有行动号召感、适合电商主图和卖点图贴纸
3. 主标题 6-12 个词（${language}），卖点每条 4-8 个词（${language}）
4. 严格按 JSON 格式返回，不要任何额外解释文字

产品信息：
- 产品名：${product.name}
- 产品描述：${product.description}
- 核心卖点：${product.uniqueSellingPoint}
- 目标市场：${market}

返回 JSON 格式：
{
  "mainTitleVi": "${language}主标题",
  "mainTitleZh": "中文主标题",
  "sellingPoints": [
    { "vi": "${language}卖点1", "zh": "中文卖点1" },
    { "vi": "${language}卖点2", "zh": "中文卖点2" }
  ]
}`;

    const result = await this.unifiedAiService.callChat(
      'text_product_selling_copy',
      [{ role: 'user', content: prompt }],
      {
        temperature: 0.7,
        refType: 'product_image_set',
        refId: setId,
        model: sellingCopyModel,
      },
    );

    const text = result.result?.text ?? '';
    if (!text) {
      throw new Error('文案生成返回为空');
    }

    let copyResult: SellingCopyResult;
    try {
      // 尝试从返回文本中提取 JSON（兼容模型返回 ```json 包裹等情况）
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      const jsonStr = jsonMatch ? jsonMatch[0] : text;
      copyResult = JSON.parse(jsonStr) as SellingCopyResult;
    } catch {
      throw new Error('文案生成返回 JSON 解析失败');
    }

    if (!copyResult.mainTitleVi || !Array.isArray(copyResult.sellingPoints)) {
      throw new Error('文案生成返回字段不完整');
    }

    // 分配文案到 5 张 item
    const itemRows = await this.db
      .select()
      .from(productImageSetItems)
      .where(eq(productImageSetItems.setId, setId))
      .orderBy(productImageSetItems.templateKey);

    const sellingPoints = copyResult.sellingPoints;

    for (const item of itemRows) {
      const patch: Partial<typeof productImageSetItems.$inferInsert> = {};
      let sellingTextVi = '';
      let sellingTextZh = '';
      let stickerPosition = 'top-left';

      switch (item.templateKey as ProductImageTemplate) {
        case 'main_hero':
          sellingTextVi = copyResult.mainTitleVi;
          sellingTextZh = copyResult.mainTitleZh;
          stickerPosition = 'top-center';
          break;
        case 'selling_point': {
          // selling_point 图放 2 条卖点
          const pt1 = sellingPoints[0];
          const pt2 = sellingPoints[1] ?? sellingPoints[0];
          sellingTextVi = pt1 ? `${pt1.vi}\n${pt2.vi}` : '';
          sellingTextZh = pt1 ? `${pt1.zh}\n${pt2.zh}` : '';
          stickerPosition = 'bottom-left';
          break;
        }
        default: {
          // 其余 3 张循环分配 1 条卖点
          const otherTemplates = ['material_detail', 'daily_outfit', 'before_after'];
          const idx = otherTemplates.indexOf(item.templateKey);
          if (idx >= 0 && sellingPoints[idx % sellingPoints.length]) {
            const pt = sellingPoints[idx % sellingPoints.length];
            sellingTextVi = pt.vi;
            sellingTextZh = pt.zh;
          }
          stickerPosition = 'top-left';
          break;
        }
      }

      if (sellingTextVi) {
        (patch as Record<string, unknown>).sellingTextVi = sellingTextVi;
        (patch as Record<string, unknown>).sellingTextZh = sellingTextZh;
        (patch as Record<string, unknown>).stickerPosition = stickerPosition;
        await this.db
          .update(productImageSetItems)
          .set(patch)
          .where(eq(productImageSetItems.id, item.id));
      }
    }

    // 标记主表文案已生成
    await this.db
      .update(productImageSets)
      .set({
        sellingCopyGenerated: true,
      } as unknown as Partial<typeof productImageSets.$inferInsert>)
      .where(eq(productImageSets.id, setId));
  }

  private async buildTemplatePrompts(
    product: Product,
    characterDesc: string,
    market: string,
  ): Promise<
    Array<{
      templateKey: ProductImageTemplate;
      templateName: string;
      prompt: string;
      negativePrompt: string;
      stickerPosition: string;
    }>
  > {
    return this.templateDefsService.buildTemplatePrompts(
      product,
      characterDesc,
      market,
    ) as Promise<
      Array<{
        templateKey: ProductImageTemplate;
        templateName: string;
        prompt: string;
        negativePrompt: string;
        stickerPosition: string;
      }>
    >;
  }

  private async generateSetNo(): Promise<string> {
    const now = new Date();
    const dateStr = now
      .toISOString()
      .slice(0, 10)
      .replace(/-/g, ''); // YYYYMMDD
    const prefix = `PIS-${dateStr}-`;

    const rows = await this.db
      .select({ setNo: productImageSets.setNo })
      .from(productImageSets)
      .where(sql`${productImageSets.setNo} LIKE ${prefix + '%'}`)
      .orderBy(desc(productImageSets.setNo))
      .limit(1);

    let nextSeq = 1;
    if (rows.length > 0 && rows[0].setNo) {
      const lastNo = rows[0].setNo;
      const seqPart = lastNo.slice(prefix.length);
      const parsed = parseInt(seqPart, 10);
      if (!Number.isNaN(parsed)) {
        nextSeq = parsed + 1;
      }
    }

    return `${prefix}${String(nextSeq).padStart(4, '0')}`;
  }

  private estimateImagePoints(): number {
    // 保守估算：默认模型单张约 0.1 积分
    return 0.1;
  }

  private async recordImageCostIfNotExists(
    itemId: string,
    model: string,
    providerConfigId: string,
    points: number,
    recordType: 'estimated' | 'actual',
  ): Promise<void> {
    await this.costLogService.record({
      taskType: 'image_generation',
      capability: 'image_generation',
      providerId: providerConfigId || undefined,
      model,
      refType: 'product_image_item',
      refId: itemId,
      quantity: 1,
      points,
      status: 'success',
      recordType,
      currency: 'POINTS',
    });
  }

  private toSetResponse(
    row: typeof productImageSets.$inferSelect,
    items: ProductImageSetItem[],
  ): ProductImageSet {
    const r = row as ExtendedSetRow;
    const status = PRODUCT_IMAGE_SET_STATUSES.includes(
      r.status as ProductImageSetStatus,
    )
      ? (r.status as ProductImageSetStatus)
      : 'queued';

    const charRefImgs = Array.isArray(r.characterReferenceImages)
      ? (r.characterReferenceImages as string[])
      : [];

    return {
      id: r.id,
      setNo: r.setNo,
      productCode: r.productCode,
      productName: r.productName,
      market: r.market,
      characterId: r.characterId ?? undefined,
      characterName: r.characterName ?? undefined,
      status,
      totalImages: r.totalImages,
      completedImages: r.completedImages,
      estimatedPoints: Number(r.estimatedPoints ?? 0),
      actualPoints: Number(r.actualPoints ?? 0),
      errorMessage: r.errorMessage ?? undefined,
      items,
      createdAt: r.createdAt.toISOString(),
      completedAt: safeDateIso(r.completedAt),
      characterDescription: r.characterDescription ?? undefined,
      characterReferenceImages: charRefImgs,
      retryCount: Number(r.retryCount ?? 0),
      sellingCopyGenerated: !!r.sellingCopyGenerated,
    };
  }

  private toItemResponse(
    row: typeof productImageSetItems.$inferSelect,
  ): ProductImageSetItem {
    const r = row as ExtendedSetItemRow;
    const status = PRODUCT_IMAGE_SET_STATUSES.includes(
      r.status as ProductImageSetStatus,
    )
      ? (r.status as ProductImageSetStatus)
      : 'queued';
    const templateKey = PRODUCT_IMAGE_TEMPLATES.includes(
      r.templateKey as ProductImageTemplate,
    )
      ? (r.templateKey as ProductImageTemplate)
      : 'main_hero';

    const refUrls = Array.isArray(r.referenceImageUrls)
      ? (r.referenceImageUrls as string[])
      : [];

    return {
      id: r.id,
      setId: r.setId,
      templateKey,
      templateName: r.templateName,
      prompt: r.prompt,
      negativePrompt: r.negativePrompt ?? undefined,
      status,
      resultUrl: r.resultUrl ?? undefined,
      thumbnailUrl: r.thumbnailUrl ?? undefined,
      providerName: r.providerName ?? undefined,
      modelName: r.modelName ?? undefined,
      pointsCharged: Number(r.pointsCharged ?? 0),
      errorMessage: r.errorMessage ?? undefined,
      latencyMs: r.latencyMs ?? undefined,
      createdAt: r.createdAt.toISOString(),
      completedAt: safeDateIso(r.completedAt),
      sellingTextVi: r.sellingTextVi ?? undefined,
      sellingTextZh: r.sellingTextZh ?? undefined,
      stickerPosition: r.stickerPosition ?? undefined,
      compositeResultUrl: r.compositeResultUrl ?? undefined,
      compositeFilePath: r.compositeFilePath ?? undefined,
      retryCount: Number(r.retryCount ?? 0),
      characterDescription: r.characterDescription ?? undefined,
      referenceImageUrls: refUrls,
    };
  }
}
