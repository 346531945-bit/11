import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException, Logger } from '@nestjs/common';
import { DRIZZLE_DATABASE, FileService, type PostgresJsDatabase } from '@server/selfhosted/platform.module';
import { CapabilityService } from '@server/selfhosted/platform.module';
// eslint-disable-next-line import/no-extraneous-dependencies
import { PermissionService } from '@server/selfhosted/platform.module';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { and, asc, count, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import { extractPostgresErrorCode, PG_UNIQUE_VIOLATION } from '@server/common/utils/postgres-error';
import { products, scripts, videoTasks, finalVideos, characters, hookTests, consistencyChecks, categories } from '@server/database/schema';
import {
  type BatchOperationError,
  type BatchOperationResponse,
  type BulkImportResult,
  type ListResponse,
  type Product,
  type ProductAiExtractResponse,
} from '@shared/api.interface';
import { buildIlikePattern } from '@server/common/utils/escape-like';
import { transformProductRow } from '@server/common/utils/product-transformer';
import { parseSellingPoints } from '@server/common/schemas/jsonb-schemas';
import { MediaTransferService } from '@server/common/utils/media-transfer.service';
import { OperationLogService } from '../operation-logs/operation-log.service';
import { UnifiedAiService } from '../ai-service/unified-ai.service';
import type { ChatContentPart } from '../ai-service/dto/ai-generation.dto';
import { CategoriesService } from '../categories/categories.service';
import type { CreateProductDto } from './dto/create-product.dto';
import type { UpdateProductDto } from './dto/update-product.dto';

// yauzl 是间接依赖，运行时可用
// eslint-disable-next-line @typescript-eslint/no-var-requires, @typescript-eslint/no-require-imports
const yauzl = require('yauzl') as typeof import('yauzl');

const AI_EXTRACT_INSTANCE_ID = 'product_image_info_extraction_for_cross_border_ecommerce_1';

const CATEGORY_ALIASES: Record<string, string> = {
  'cutting tool': '切割工具',
  'cutting tools': '切割工具',
  '切割': '切割工具',
  '刀具': '切割工具',
  'plumbing': '水管配件',
  'plumbing accessories': '水管配件',
  'water pipe': '水管配件',
  '水管': '水管配件',
  '管道配件': '水管配件',
  'beauty': '美妆工具',
  'beauty tool': '美妆工具',
  'beauty tools': '美妆工具',
  'makeup': '美妆工具',
  '美妆': '美妆工具',
  '化妆品': '美妆工具',
  'skincare': '美妆工具',
  '护肤': '美妆工具',
  'shapewear': '塑身衣',
  'body shaper': '塑身衣',
  'waist trainer': '塑身衣',
  '塑身': '塑身衣',
  '瘦身衣': '塑身衣',
  '收腹裤': '塑身衣',
  'other': '其他',
  '其它': '其他',
  'unknown': '其他',
};

const HOOK_TYPE_OPTIONS = [
  '效果展示开场', '痛点开场', '对比开场', '人物证言',
  '奇观演示开场', '创意换装开场', '街头奇观开场',
  '超现实悬浮开场', '时间定格开场', '节奏周货开场', '其他',
] as const;

function normalizeEnumValue(value: string, options: readonly string[], aliases: Record<string, string>): string {
  const trimmed = value.trim();
  if (!trimmed) return options.length > 0 ? options[options.length - 1] : '';
  if (options.includes(trimmed)) return trimmed;
  const lower = trimmed.toLowerCase();
  const direct = aliases[lower];
  if (direct && options.includes(direct)) return direct;
  for (const option of options) {
    if (trimmed.includes(option) || option.includes(trimmed)) return option;
  }
  // 兜底：返回 options 中最后一个（通常为"其他"）
  return options.length > 0 ? options[options.length - 1] : trimmed;
}

function normalizeChineseText(text: string): string {
  let result = text.trim();
  if (!result) return '';
  result = result.replace(/\s+/g, ' ');
  result = result.replace(/。+/g, '。');
  result = result.replace(/，+/g, '，');
  if (/^[a-zA-Z0-9\s\-_,.;:'"()\[\]{}!?]*$/.test(result)) {
    return result;
  }
  return result;
}

function normalizeSellingPoints(points: string[]): string[] {
  return points
    .map((p: string) => normalizeChineseText(p))
    .filter((p: string) => p.length > 0);
}

@Injectable()
export class ProductsService {
  private readonly logger = new Logger(ProductsService.name);

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    @Inject(CapabilityService) private readonly capabilityService: CapabilityService,
    private readonly operationLogService: OperationLogService,
    private readonly unifiedAiService: UnifiedAiService,
    private readonly categoriesService: CategoriesService,
    private readonly permissionService: PermissionService,
    private readonly mediaTransferService: MediaTransferService,
    private readonly httpService: HttpService,
    private readonly fileService: FileService,
  ) {}

  private async isAdmin(): Promise<boolean> {
    const permData = await this.permissionService.getUserPermissions({});
    if (!permData || !permData.roles || permData.roles.length === 0) return false;
    return permData.roles.includes('admin');
  }

  async findAll(params: {
    category?: string;
    keyword?: string;
    styleTags?: string[];
    page?: number;
    pageSize?: number;
    userId: string;
  }): Promise<ListResponse<Product>> {
    const { category, keyword, styleTags, page, pageSize, userId } = params;
    const conditions = [];
    const isAdmin = await this.isAdmin();
    if (!isAdmin) {
      conditions.push(sql`(${products.createdBy}).user_id = ${userId}`);
    }
    if (category) conditions.push(eq(products.category, category));
    if (styleTags && styleTags.length > 0) {
      const tagArray = sql.join(
        styleTags.map((t: string) => sql`${t}`),
        sql`, `,
      );
      conditions.push(
        sql`${products.styleTags} @> ARRAY[${tagArray}]::varchar[]`,
      );
    }
    if (keyword?.trim()) {
      const kw = buildIlikePattern(keyword.trim());
      conditions.push(or(
        ilike(products.code, kw),
        ilike(products.name, kw),
        ilike(products.category, kw),
        ilike(products.targetAudience, kw),
        sql`${products.sellingPoints}::text ILIKE ${kw}`,
      ));
    }
    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    const p = page ?? 1;
    const ps = Math.min(pageSize ?? 20, 500);

    const [items, totalResult] = await Promise.all([
      whereClause
        ? this.db.select().from(products).where(whereClause).orderBy(asc(products.code)).limit(ps).offset((p - 1) * ps)
        : this.db.select().from(products).orderBy(asc(products.code)).limit(ps).offset((p - 1) * ps),
      whereClause
        ? this.db.select({ count: count() }).from(products).where(whereClause)
        : this.db.select({ count: count() }).from(products),
    ]);

    return {
      items: await this.enrichProducts(items.map(transformProductRow)),
      total: totalResult[0]?.count ?? 0,
    };
  }

  private async enrichProductsWithExtractStatus(items: Product[]): Promise<Product[]> {
    if (items.length === 0) return items;
    const ids = items.map((p: Product) => p.id);
    try {
      const idListSql = sql.join(ids.map((id: string) => sql`${id}::uuid`), sql`, `);
      const rawResult = await this.db.execute(sql`
        SELECT id, extract_status, extract_error_msg
        FROM products
        WHERE id = ANY(ARRAY[${idListSql}]::uuid[])
      `);
      const resultRows = rawResult as unknown as { id: string; extract_status: string; extract_error_msg: string | null }[];
      const statusMap = new Map<string, { status: string; errorMsg: string }>();
      for (const row of resultRows) {
        statusMap.set(row.id, {
          status: row.extract_status || 'success',
          errorMsg: row.extract_error_msg ?? '',
        });
      }
      return items.map((item: Product) => {
        const info = statusMap.get(item.id);
        return {
          ...item,
          extractStatus: (info?.status ?? 'success') as Product['extractStatus'],
          extractErrorMsg: info?.errorMsg ?? '',
        };
      });
    } catch {
      return items.map((item: Product) => ({
        ...item,
        extractStatus: 'success' as Product['extractStatus'],
        extractErrorMsg: '',
      }));
    }
  }

  /**
   * 统一补查 extract 状态字段
   */
  private async enrichProducts(items: Product[]): Promise<Product[]> {
    return this.enrichProductsWithExtractStatus(items);
  }

  async findOne(id: string, userId: string): Promise<Product> {
    const isAdmin = await this.isAdmin();
    const conditions = [eq(products.id, id)];
    if (!isAdmin) {
      conditions.push(sql`(${products.createdBy}).user_id = ${userId}`);
    }
    const result = await this.db.select().from(products).where(and(...conditions));
    if (result.length === 0) {
      throw new NotFoundException('产品不存在');
    }
    const [enriched] = await this.enrichProducts([transformProductRow(result[0])]);
    return enriched;
  }

  async findByCode(code: string, userId: string): Promise<Product> {
    const isAdmin = await this.isAdmin();
    const conditions = [eq(products.code, code)];
    if (!isAdmin) {
      conditions.push(sql`(${products.createdBy}).user_id = ${userId}`);
    }
    const result = await this.db.select().from(products).where(and(...conditions));
    if (result.length === 0) {
      throw new NotFoundException('产品不存在');
    }
    const [enriched] = await this.enrichProducts([transformProductRow(result[0])]);
    return enriched;
  }

  async create(dto: CreateProductDto, userId: string): Promise<Product> {
    // 产品图外链转存：http(s)/data URL → 平台永久存储
    const transferredRefs: string[] = [];
    for (let i = 0; i < dto.refImages.length; i += 1) {
      const originalUrl = dto.refImages[i];
      // 平台内部路径直接保留
      if (this.mediaTransferService.isPlatformUrl(originalUrl)) {
        transferredRefs.push(originalUrl);
        continue;
      }
      const fileName = `product-${dto.code}-${i}`;
      const result = await this.mediaTransferService.transferExternalImage(
        originalUrl,
        fileName,
      );
      if (result && result.downloadUrl) {
        transferredRefs.push(result.downloadUrl);
      } else {
        // 转存失败保留原 URL，记 warn，不阻断创建
        if (originalUrl && !this.mediaTransferService.isPlatformUrl(originalUrl)) {
          this.logger.warn(
            `产品图外链转存失败，保留原 URL: code=${dto.code}, index=${i}, url=${originalUrl.slice(0, 120)}`,
          );
        }
        transferredRefs.push(originalUrl);
      }
    }
    const dtoWithTransferred: CreateProductDto = {
      ...dto,
      refImages: transferredRefs,
    };

    let category: string = dtoWithTransferred.category ?? '';
    if (!category.trim()) {
      try {
        const rec = await this.categoriesService.recommendCategory({
          name: dto.name,
          description: dto.description ?? '',
          sellingPoints: dto.sellingPoints,
        });
        category = rec.recommended.name;
      } catch (recErr) {
        this.logger.warn(
          `自动分类失败，兜底使用「塑身衣」: ${
            recErr instanceof Error ? recErr.message : String(recErr)
          }`,
        );
        category = '塑身衣';
      }
    }

    const insertValues: typeof products.$inferInsert = {
      code: dtoWithTransferred.code,
      name: dtoWithTransferred.name,
      category,
      sellingPoints: dtoWithTransferred.sellingPoints,
      targetAudience: dtoWithTransferred.targetAudience,
      painPoints: dtoWithTransferred.painPoints ?? '',
      uniqueSellingPoint: dtoWithTransferred.uniqueSellingPoint ?? '',
      material: dtoWithTransferred.material ?? '',
      sizeSpec: dtoWithTransferred.sizeSpec ?? '',
      recommendedScene: dtoWithTransferred.recommendedScene ?? '',
      howToUse: dtoWithTransferred.howToUse ?? '',
      hookType: dtoWithTransferred.hookType ?? '',
      negativeConstraints: dtoWithTransferred.negativeConstraints ?? '',
      refImages: dtoWithTransferred.refImages,
      styleTags: dtoWithTransferred.styleTags ?? [],
      shortVideoScore: dtoWithTransferred.shortVideoScore ?? 3,
      visualImpactScore: dtoWithTransferred.visualImpactScore ?? 3,
      cost: String(dtoWithTransferred.cost ?? 0),
      functionDesc: dtoWithTransferred.functionDesc ?? '',
      description: dtoWithTransferred.description ?? '',
      createdBy: userId,
      updatedBy: userId,
    };

    let rows: typeof products.$inferSelect[];
    try {
      rows = await this.db.insert(products).values(insertValues).returning();
    } catch (error) {
      if (extractPostgresErrorCode(error) === PG_UNIQUE_VIOLATION) {
        throw new ConflictException('产品编号已存在');
      }
      throw error;
    }

    const [created] = await this.enrichProducts([transformProductRow(rows[0])]);

    void this.operationLogService.create({
      module: '产品库',
      action: '新增',
      targetType: '产品',
      targetCode: created.code,
      targetName: created.name,
      detail: `新增产品「${created.name}」(${created.code})`,
      status: 'success',
      operatorId: userId,
    });
    return created;
  }

  async update(id: string, dto: UpdateProductDto, userId: string): Promise<Product> {
    const isAdmin = await this.isAdmin();
    if (!isAdmin) {
      const existing = await this.db
        .select({ id: products.id })
        .from(products)
        .where(and(
          eq(products.id, id),
          sql`(${products.createdBy}).user_id = ${userId}`,
        ))
        .limit(1);
      if (existing.length === 0) {
        const exists = await this.db.select({ id: products.id }).from(products).where(eq(products.id, id)).limit(1);
        if (exists.length === 0) throw new NotFoundException('产品不存在');
        throw new ForbiddenException('无权修改该产品');
      }
    }

    const patch: Partial<typeof products.$inferInsert> = {};
    if (dto.code !== undefined) patch.code = dto.code;
    if (dto.name !== undefined) patch.name = dto.name;
    if (dto.category !== undefined) patch.category = dto.category;
    if (dto.sellingPoints !== undefined) patch.sellingPoints = dto.sellingPoints;
    if (dto.targetAudience !== undefined) patch.targetAudience = dto.targetAudience;
    if (dto.painPoints !== undefined) patch.painPoints = dto.painPoints;
    if (dto.uniqueSellingPoint !== undefined) patch.uniqueSellingPoint = dto.uniqueSellingPoint;
    if (dto.material !== undefined) patch.material = dto.material;
    if (dto.sizeSpec !== undefined) patch.sizeSpec = dto.sizeSpec;
    if (dto.recommendedScene !== undefined) patch.recommendedScene = dto.recommendedScene;
    if (dto.refImages !== undefined) patch.refImages = dto.refImages;
    if (dto.description !== undefined) patch.description = dto.description;
    if (dto.howToUse !== undefined) patch.howToUse = dto.howToUse;
    if (dto.hookType !== undefined) patch.hookType = dto.hookType;
    if (dto.negativeConstraints !== undefined) patch.negativeConstraints = dto.negativeConstraints;
    if (dto.styleTags !== undefined) patch.styleTags = dto.styleTags;
    if (dto.shortVideoScore !== undefined) patch.shortVideoScore = dto.shortVideoScore;
    if (dto.visualImpactScore !== undefined) patch.visualImpactScore = dto.visualImpactScore;
    if (dto.cost !== undefined) patch.cost = String(dto.cost);
    if (dto.functionDesc !== undefined) patch.functionDesc = dto.functionDesc;
    if (Object.keys(patch).length === 0) {
      throw new BadRequestException('未提供可更新字段');
    }

    patch.updatedAt = new Date();
    patch.updatedBy = userId;

    let rows: typeof products.$inferSelect[];
    try {
      rows = await this.db.update(products)
        .set(patch)
        .where(eq(products.id, id))
        .returning();
    } catch (error) {
      if (extractPostgresErrorCode(error) === PG_UNIQUE_VIOLATION) {
        throw new ConflictException('产品编号已存在');
      }
      throw error;
    }
    if (rows.length === 0) {
      throw new NotFoundException('产品不存在');
    }

    if (dto.extractStatus !== undefined || dto.extractErrorMsg !== undefined) {
      const statusSql = dto.extractStatus !== undefined
        ? sql`extract_status = ${dto.extractStatus}::varchar`
        : sql``;
      const errorSql = dto.extractErrorMsg !== undefined
        ? sql`extract_error_msg = ${dto.extractErrorMsg}::text`
        : sql``;
      const setParts = [];
      if (dto.extractStatus !== undefined) setParts.push(statusSql);
      if (dto.extractErrorMsg !== undefined) setParts.push(errorSql);
      if (setParts.length > 0) {
        const setSql = sql.join(setParts, sql`, `);
        await this.db.execute(sql`UPDATE products SET ${setSql} WHERE id = ${id}::uuid`);
      }
    }

    const updatedBase = transformProductRow(rows[0]);
    const [updated] = await this.enrichProducts([updatedBase]);
    void this.operationLogService.create({
      module: '产品库',
      action: '编辑',
      targetType: '产品',
      targetCode: updated.code,
      targetName: updated.name,
      detail: `编辑产品「${updated.name}」信息`,
      status: 'success',
      operatorId: userId,
    });
    return updated;
  }

  async remove(id: string, operatorId: string): Promise<{ success: true }> {
    const isAdmin = await this.isAdmin();
    const whereConditions = [eq(products.id, id)];
    if (!isAdmin) {
      whereConditions.push(sql`(${products.createdBy}).user_id = ${operatorId}`);
    }
    const productRows = await this.db
      .select({ code: products.code })
      .from(products)
      .where(and(...whereConditions));
    if (productRows.length === 0) {
      const exists = await this.db.select({ id: products.id }).from(products).where(eq(products.id, id)).limit(1);
      if (exists.length === 0) throw new NotFoundException('产品不存在');
      throw new ForbiddenException('无权删除该产品');
    }

    const result = await this.db.delete(products)
      .where(eq(products.id, id))
      .returning({ id: products.id, code: products.code, name: products.name });
    if (result.length === 0) {
      throw new NotFoundException('产品不存在');
    }

    const deleted = result[0];
    void this.operationLogService.create({
      module: '产品库',
      action: '删除',
      targetType: '产品',
      targetCode: deleted.code,
      targetName: deleted.name,
      detail: `删除产品「${deleted.name}」(${deleted.code})`,
      status: 'success',
      operatorId,
    });
    return { success: true };
  }

  async batchCreate(
    dtos: CreateProductDto[],
    userId: string,
  ): Promise<{ successCount: number; failCount: number; items: Product[]; errors: Array<{ index: number; code?: string; message: string }> }> {
    const results: Product[] = [];
    const errors: Array<{ index: number; code?: string; message: string }> = [];

    for (let i = 0; i < dtos.length; i += 1) {
      try {
        const created = await this.create(dtos[i], userId);
        results.push(created);
      } catch (err) {
        errors.push({
          index: i,
          code: dtos[i].code,
          message: err instanceof Error ? err.message : String(err),
        });
      }
    }

    const successCount = results.length;
    const failCount = errors.length;

    if (successCount > 0) {
      void this.operationLogService.create({
        module: '产品库',
        action: '新增',
        targetType: '产品',
        targetCode: '',
        targetName: '',
        detail: `批量录入产品：成功 ${successCount} 个，失败 ${failCount} 个`,
        status: failCount > 0 ? 'failed' : 'success',
        errorMessage: failCount > 0 ? errors.map((e) => `#${e.index}(${e.code ?? ''}): ${e.message}`).join('; ') : '',
        operatorId: userId,
      });
    }

    return { successCount, failCount, items: results, errors };
  }

  async batchRemove(ids: string[], operatorId: string): Promise<BatchOperationResponse> {
    if (ids.length === 0) {
      return { successCount: 0, failCount: 0 };
    }
    const toDelete = [...new Set(ids)];
    const isAdmin = await this.isAdmin();

    const whereConditions = [inArray(products.id, toDelete)];
    if (!isAdmin) {
      whereConditions.push(sql`(${products.createdBy}).user_id = ${operatorId}`);
    }

    const productRows = await this.db
      .select({ code: products.code })
      .from(products)
      .where(and(...whereConditions));
    const codes = productRows.map((r) => r.code);

    const deleted = await this.db.delete(products)
      .where(and(...whereConditions))
      .returning({ id: products.id, code: products.code, name: products.name });

    const successCount = deleted.length;
    const failCount = toDelete.length - successCount;

    if (successCount > 0) {
      const names = deleted.map((d) => d.name).join('、');
      void this.operationLogService.create({
        module: '产品库',
        action: '删除',
        targetType: '产品',
        targetCode: deleted[0]?.code ?? '',
        targetName: names,
        detail: `批量删除 ${successCount} 个产品：${names}`,
        status: 'success',
        operatorId,
      });
    }
    return { successCount, failCount };
  }

  private async checkProductReferences(codes: string[]): Promise<{
    scripts: number;
    videoTasks: number;
    finalVideos: number;
    characters: number;
    hookTests: number;
    consistencyChecks: number;
    total: number;
  }> {
    const [
      scriptsCount,
      videoTasksCount,
      finalVideosCount,
      charactersCount,
      hookTestsCount,
      consistencyChecksCount,
    ] = await Promise.all([
      this.db
        .select({ count: count() })
        .from(scripts)
        .where(inArray(scripts.relatedProductCode, codes))
        .then((r) => r[0]?.count ?? 0),
      this.db
        .select({ count: count() })
        .from(videoTasks)
        .where(inArray(videoTasks.productCode, codes))
        .then((r) => r[0]?.count ?? 0),
      this.db
        .select({ count: count() })
        .from(finalVideos)
        .where(inArray(finalVideos.productCode, codes))
        .then((r) => r[0]?.count ?? 0),
      this.db
        .select({ count: count() })
        .from(characters)
        .where(inArray(characters.relatedProductCode, codes))
        .then((r) => r[0]?.count ?? 0),
      this.db
        .select({ count: count() })
        .from(hookTests)
        .where(inArray(hookTests.productCode, codes))
        .then((r) => r[0]?.count ?? 0),
      this.db
        .select({ count: count() })
        .from(consistencyChecks)
        .where(inArray(consistencyChecks.productCode, codes))
        .then((r) => r[0]?.count ?? 0),
    ]);

    const total = scriptsCount + videoTasksCount + finalVideosCount
      + charactersCount + hookTestsCount + consistencyChecksCount;

    return {
      scripts: scriptsCount,
      videoTasks: videoTasksCount,
      finalVideos: finalVideosCount,
      characters: charactersCount,
      hookTests: hookTestsCount,
      consistencyChecks: consistencyChecksCount,
      total,
    };
  }

  async batchUpdateCategory(
    ids: string[],
    category: string,
    operatorId: string,
  ): Promise<BatchOperationResponse> {
    if (ids.length === 0) {
      return { successCount: 0, failCount: 0 };
    }
    const toUpdate = [...new Set(ids)];
    const isAdmin = await this.isAdmin();

    const whereConditions = [inArray(products.id, toUpdate)];
    if (!isAdmin) {
      whereConditions.push(sql`(${products.createdBy}).user_id = ${operatorId}`);
    }

    const updated = await this.db.update(products)
      .set({
        category,
        updatedAt: new Date(),
        updatedBy: operatorId,
      })
      .where(and(...whereConditions))
      .returning({ id: products.id, code: products.code, name: products.name });

    const successCount = updated.length;
    const failCount = toUpdate.length - successCount;

    if (successCount > 0) {
      const names = updated.map((d) => d.name).join('、');
      void this.operationLogService.create({
        module: '产品库',
        action: '编辑',
        targetType: '产品',
        targetCode: updated[0]?.code ?? '',
        targetName: names,
        detail: `批量修改 ${successCount} 个产品类目为「${category}」：${names}`,
        status: 'success',
        operatorId,
      });
    }
    return { successCount, failCount };
  }

  async batchReExtract(
    ids: string[],
    operatorId: string,
  ): Promise<BatchOperationResponse> {
    if (ids.length === 0) {
      return { successCount: 0, failCount: 0, errors: [] };
    }
    const toExtract = [...new Set(ids)];
    const isAdmin = await this.isAdmin();

    const whereConditions = [inArray(products.id, toExtract)];
    if (!isAdmin) {
      whereConditions.push(sql`(${products.createdBy}).user_id = ${operatorId}`);
    }

    const rows = await this.db
      .select({ id: products.id, code: products.code, refImages: products.refImages })
      .from(products)
      .where(and(...whereConditions));

    const errors: BatchOperationError[] = [];
    const concurrency = 1;

    const processOne = async (
      row: { id: string; code: string; refImages: string[] | null },
      attempt: number,
    ): Promise<{ id: string; code: string; status: 'success' | 'partial' | 'failed'; errorMsg: string }> => {
      const urls = (row.refImages ?? []) as string[];
      const extracted = await this.aiExtract(urls, operatorId);
      const patch: UpdateProductDto = {
        name: extracted.name,
        category: extracted.category,
        targetAudience: extracted.targetAudience,
        painPoints: extracted.painPoints,
        sellingPoints: extracted.sellingPoints,
        uniqueSellingPoint: extracted.uniqueSellingPoint,
        material: extracted.material,
        hookType: extracted.hookType,
        howToUse: extracted.howToUse,
        negativeConstraints: extracted.negativeConstraints,
        recommendedScene: extracted.recommendedScene,
        description: extracted.description,
        styleTags: extracted.styleTags,
        shortVideoScore: extracted.shortVideoScore,
        visualImpactScore: extracted.visualImpactScore,
        extractStatus: extracted.extractStatus,
        extractErrorMsg: extracted.extractErrorMsg,
      };
      await this.update(row.id, patch, operatorId);
      if (attempt > 1) {
        this.logger.log(`[批量重跑提炼] 第${attempt}次重试成功: code=${row.code}, status=${extracted.extractStatus}`);
      }
      return { id: row.id, code: row.code, status: extracted.extractStatus, errorMsg: extracted.extractErrorMsg };
    };

    const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

    for (let i = 0; i < rows.length; i += concurrency) {
      const batch = rows.slice(i, i + concurrency);
      for (const rawRow of batch) {
        const row = rawRow as { id: string; code: string; refImages: string[] | null };
        try {
          await processOne(row, 1);
        } catch (firstErr) {
          const firstMsg = firstErr instanceof Error ? firstErr.message : String(firstErr);
          this.logger.warn(
            `[批量重跑提炼] 第1次失败: code=${row.code}, error=${firstMsg}，延迟后重试1次`,
          );
          const jitterMs = 2000 + Math.floor(Math.random() * 3000);
          await sleep(jitterMs);
          try {
            await processOne(row, 2);
          } catch (secondErr) {
            const msg = secondErr instanceof Error ? secondErr.message : String(secondErr);
            errors.push({ id: row.id, message: `${row.code}: ${msg}` });
            this.logger.error(`[批量重跑提炼] 重试仍失败: code=${row.code}, error=${msg}`);
            try {
              await this.update(row.id, {
                extractStatus: 'failed',
                extractErrorMsg: msg,
              }, operatorId);
            } catch {
              // ignore
            }
          }
        }
        if (i + 1 < rows.length) {
          const jitterMs = 500 + Math.floor(Math.random() * 1500);
          await sleep(jitterMs);
        }
      }
    }

    const successCount = rows.length - errors.length;
    const failCount = errors.length;

    if (rows.length > 0) {
      void this.operationLogService.create({
        module: '产品库',
        action: 'AI提炼产品信息',
        targetType: '产品',
        targetCode: '',
        targetName: '',
        detail: `批量重跑 AI 提炼：成功 ${successCount} 个，失败 ${failCount} 个`,
        status: failCount > 0 ? 'failed' : 'success',
        errorMessage: failCount > 0 ? errors.map((e) => e.message).join('; ') : '',
        operatorId,
      });
    }

    return { successCount, failCount, errors };
  }

  async aiExtract(refImages: string[], operatorId: string): Promise<ProductAiExtractResponse> {
    const allUrls: string[] = refImages.filter(
      (url: string): url is string => typeof url === 'string' && url.trim().length > 0,
    );

    if (allUrls.length === 0) {
      throw new BadRequestException('请至少上传一张参考图后再使用 AI 提炼');
    }

    // 从 categories 表动态读取类目列表
    const categoryRows = await this.db
      .select({ name: categories.name })
      .from(categories)
      .orderBy(categories.isBuiltin, categories.name);
    const categoryNames = categoryRows.map((r) => r.name);
    // 确保有"其他"作为兜底
    if (!categoryNames.includes('其他')) {
      categoryNames.push('其他');
    }
    const categoryOptionsText = categoryNames.join('、');

    try {
      const systemPrompt = '你是跨境电商产品图片分析专家，擅长从多张产品图片中提炼高转化率的产品信息和卖点。请综合分析所有上传的产品图片，提炼出最准确、最完整的产品信息。请全部使用简体中文输出。';

      const extractionRequirements = [
        '【重要】本次输出必须全部使用简体中文。',
        '',
        '语言要求：',
        '1. 所有字段均使用简体中文输出，禁止出现英文单词、外文短语或中英文夹杂；专业术语统一用中文表达',
        '2. 语言风格按中文跨境电商运营和抖音/快手带货文案的语感组织，语句通顺自然，避免直译腔和机翻感',
        '3. sellingPoints 的每个卖点写成完整通顺的中文句子，要有具体信息点，不要空泛形容词',
        '',
        '枚举字段取值限制（必须严格从给定选项中选一个）：',
        `- category（产品类目）可选值：${categoryOptionsText}；无法判断时填"其他"`,
        '- hookType（开头钩子类型）可选值：效果展示开场、痛点开场、对比开场、人物证言、奇观演示开场、创意换装开场、街头奇观开场、超现实悬浮开场、时间定格开场、节奏周货开场、其他；无法判断时填"其他"',
        '',
        '其他要求：',
        '- sellingPoints 提取 3-5 个核心卖点，按冲击力从强到弱排序',
        '- hookType：从可选值中选择最适合该产品的短视频开头钩子类型',
        '- howToUse：简要说明产品的使用方法和操作步骤',
        '- negativeConstraints：拍摄或推广时需要避免的禁忌、雷区或负面因素',
        '- styleTags：输出 3-6 个风格标签，基于产品外观、品类、卖点、材质风格提炼，贴合越南电商语境，例如高腰收腹、无痕、透气、纯色基础款、蕾丝性感、运动休闲等；标签简短精炼，每个不超过6个字；图片信息不足时减少标签数量，不要编造不存在的属性',
        '- 图片中没有明确信息的字段填空字符串',
        '',
        '【输出 JSON 字段说明】',
        '- name：产品名称',
        '- category：产品类目',
        '- targetAudience：目标受众',
        '- painPoints：人群痛点',
        '- sellingPoints：核心卖点数组',
        '- uniqueSellingPoint：差异化卖点',
        '- material：材质',
        '- hookType：开头钩子类型',
        '- howToUse：使用方法',
        '- negativeConstraints：负面约束',
        '- recommendedScene：推荐拍摄场景',
        '- styleTags：风格标签数组（3-6个）',
        '- shortVideoScore：短视频潜力评分，1-5 整数，维度：卖点钩子强度/痛点反差/竖屏适配/转化潜力',
        '- shortVideoScoreReason：短视频潜力评分依据，一句话',
        '- visualImpactScore：视觉冲击评分，1-5 整数，维度：外观质感/色彩对比/细节吸引力/上镜表现',
        '- visualImpactScoreReason：视觉冲击评分依据，一句话',
        '- description：产品描述（100-200字，涵盖产品特点、材质、穿着感受等综合描述）',
      ].join('\n');

      const jsonInstruction = '你必须输出合法的JSON格式，不要任何多余的文字、解释、标记或代码块。直接输出JSON对象本身。';
        const systemPrefix = systemPrompt ? `${systemPrompt}\n\n` : '';
        const combinedPrompt = `${systemPrefix}${extractionRequirements}\n\n${jsonInstruction}`;

        // 预处理所有图片 URL，确保外部 AI 视觉模型可访问
        const processedImageUrls: string[] = await Promise.all(
          allUrls.map((url: string) => this.unifiedAiService.prepareImageUrl(url)),
        );

      let raw: Record<string, unknown>;
      let actualProviderText: string;

      const callVisionExtract = async (imageUrls: string[], useFallbackModel: boolean): Promise<Record<string, unknown>> => {
        const contentParts: ChatContentPart[] = [
          { type: 'text', text: combinedPrompt },
        ];
        for (const url of imageUrls) {
          contentParts.push({
            type: 'image_url',
            image_url: { url, detail: 'auto' },
          });
        }
        const chatResult = await this.unifiedAiService.callChat(
          'vision_product_extract',
          [{ role: 'user', content: contentParts }],
          useFallbackModel ? { model: 'fallback' } : undefined,
        );
        if (!chatResult.success || !chatResult.result) {
          throw new BadRequestException(chatResult.message || '视觉理解失败');
        }
        actualProviderText = `实际服务商：统一AI服务，模型：${chatResult.model ?? ''}`;
        return this.unifiedAiService.extractJson(chatResult.result.text);
      };

      try {
        try {
          raw = await callVisionExtract(processedImageUrls, false);
        } catch (firstErr) {
          this.logger.warn(
            `主链路提炼失败（${processedImageUrls.length}张图），尝试降参重试: ${
              firstErr instanceof Error ? firstErr.message : String(firstErr)
            }`,
          );
          const reducedUrls = processedImageUrls.slice(0, Math.max(1, Math.ceil(processedImageUrls.length / 2)));
          try {
            raw = await callVisionExtract(reducedUrls, true);
          } catch (secondErr) {
            this.logger.warn(
              `降参重试仍失败，走平台插件兜底: ${
                secondErr instanceof Error ? secondErr.message : String(secondErr)
              }`,
            );
            throw secondErr;
          }
        }
      } catch (unifiedErr) {
        this.logger.warn(`统一AI服务全链路失败，尝试平台插件兜底: ${unifiedErr instanceof Error ? unifiedErr.message : String(unifiedErr)}`);
        const fallbackImage = allUrls.length > 0 ? allUrls[0] : '';
        const result = await this.capabilityService
          .load(AI_EXTRACT_INSTANCE_ID)
          .call('imageToJson', {
            product_image: [fallbackImage],
            additional_extraction_requirements:
              `【重要】本次输出必须全部使用简体中文。\n\n语言要求：\n1. 所有字段均使用简体中文输出，禁止出现英文单词、外文短语或中英文夹杂；专业术语统一用中文表达\n2. 语言风格按中文跨境电商运营和抖音/快手带货文案的语感组织，语句通顺自然，避免直译腔和机翻感\n3. sellingPoints 的每个卖点写成完整通顺的中文句子，要有具体信息点，不要空泛形容词\n\n枚举字段取值限制（必须严格从给定选项中选一个）：\n- category（产品类目）可选值：${categoryOptionsText}；无法判断时填"其他"\n\n核心描述字段（必须输出，不可留空）：\n- description：用 80-200 字的完整段落描述产品，涵盖品类、核心功能、材质工艺、目标人群、使用场景和核心卖点，语言有带货感\n- negativeConstraints：列出 2-4 条使用禁忌/不适用人群/注意事项，每条用分号分隔；图片无法判断时填"请参考产品说明书中的注意事项"\n- recommendedScene：明确写出最推荐的 2-3 个使用场景或适用人群，如"产后修复期、日常办公久坐、运动健身"\n\n评分字段（必须输出整数 1-5，并给出理由）：\n- shortVideoScore：短视频带货潜力评分，1-5 分，5 分最高；综合评判钩子强弱、视觉冲击力、卖点清晰度和转化潜力\n- shortVideoScoreReason：一句话说明给出 shortVideoScore 的依据\n- visualImpactScore：画面视觉冲击力评分，1-5 分，5 分最高；评判产品外观、色彩、造型在短视频中的吸睛程度\n- visualImpactScoreReason：一句话说明给出 visualImpactScore 的依据\n\n其他要求：\n- sellingPoints 提取 3-5 个核心卖点，按冲击力从强到弱排序\n- hookType：从可选值中选择最适合该产品的短视频开头钩子类型\n- howToUse：简要说明产品的使用方法和操作步骤\n- styleTags：输出 3-6 个风格标签，基于产品外观、品类、卖点、材质风格提炼，贴合越南电商语境\n- 图片中没有明确信息的字段填合理推断值，禁止留空字符串`, 
          });
        raw = result as Record<string, unknown>;
        actualProviderText = '实际服务商：平台插件（兜底）';

        const descEmpty = !String(raw.description ?? '').trim();
        const negEmpty = !String(raw.negativeConstraints ?? '').trim();
        const sceneEmpty = !String(raw.recommendedScene ?? '').trim();
        const scoreInvalid = !Number.isInteger(Number(raw.shortVideoScore)) || !Number.isInteger(Number(raw.visualImpactScore));
        if (descEmpty || negEmpty || sceneEmpty || scoreInvalid) {
          this.logger.log(
            `平台插件兜底缺字段(desc=${descEmpty},neg=${negEmpty},scene=${sceneEmpty},score=${scoreInvalid})，调用文本模型补全`,
          );
          try {
            const existingSellingPoints = parseSellingPoints(raw.sellingPoints).join('；');
            const existingMaterial = String(raw.material ?? '');
            const existingTarget = String(raw.targetAudience ?? '');
            const existingCategory = String(raw.category ?? '');
            const existingPain = String(raw.painPoints ?? '');
            const existingUsp = String(raw.uniqueSellingPoint ?? '');

            const fillPrompt = `你是跨境电商产品文案专家。以下是已从产品图片中提取到的结构化信息，请基于这些信息补全缺失字段。全部使用简体中文输出。

【已有信息】
- 类目：${existingCategory || '未知'}
- 目标受众：${existingTarget || '未知'}
- 人群痛点：${existingPain || '未知'}
- 核心卖点：${existingSellingPoints || '未知'}
- 差异化卖点：${existingUsp || '未知'}
- 材质：${existingMaterial || '未知'}

【需要补全的字段】
1. description：产品描述，100-200字，涵盖产品特点、材质工艺、目标人群、使用场景和核心卖点，语言有带货感，适合短视频口播
2. negativeConstraints：2-4条使用禁忌/不适用人群/注意事项，用分号分隔；结合产品类型合理推断
3. recommendedScene：2-3个最推荐的使用场景或适用人群，用顿号分隔
4. shortVideoScore：短视频带货潜力评分（1-5整数），综合钩子强弱、视觉冲击力、卖点清晰度、转化潜力
5. shortVideoScoreReason：一句话说明评分依据
6. visualImpactScore：画面视觉冲击力评分（1-5整数），评判产品外观、色彩、造型在短视频中的吸睛程度
7. visualImpactScoreReason：一句话说明评分依据

你必须输出合法JSON，不要任何多余文字或代码块。字段名：description、negativeConstraints、recommendedScene、shortVideoScore、shortVideoScoreReason、visualImpactScore、visualImpactScoreReason。`;

            const fillResult = await this.unifiedAiService.callChat(
              'text_product_fill_info',
              [{ role: 'user', content: fillPrompt }],
            );
            if (fillResult.success && fillResult.result) {
              const fillData = this.unifiedAiService.extractJson(fillResult.result.text);
              if (descEmpty && fillData.description) raw.description = fillData.description;
              if (negEmpty && fillData.negativeConstraints) raw.negativeConstraints = fillData.negativeConstraints;
              if (sceneEmpty && fillData.recommendedScene) raw.recommendedScene = fillData.recommendedScene;
              if (scoreInvalid) {
                if (fillData.shortVideoScore !== undefined) raw.shortVideoScore = fillData.shortVideoScore;
                if (fillData.visualImpactScore !== undefined) raw.visualImpactScore = fillData.visualImpactScore;
                if (fillData.shortVideoScoreReason) raw.shortVideoScoreReason = fillData.shortVideoScoreReason;
                if (fillData.visualImpactScoreReason) raw.visualImpactScoreReason = fillData.visualImpactScoreReason;
              }
              actualProviderText += ' + 文本模型补全字段';
              this.logger.log(`平台插件兜底字段补全成功`);
            }
          } catch (fillErr) {
            this.logger.warn(
              `文本模型补全失败，保留平台插件原始结果: ${
                fillErr instanceof Error ? fillErr.message : String(fillErr)
              }`,
            );
          }
        }
      }
      const sellingPointsRaw = raw.sellingPoints;
      const rawSellingPoints: string[] = parseSellingPoints(sellingPointsRaw);

      const rawCategory = String(raw.category ?? '');

      const rawHookType = String(raw.hookType ?? '');

      const rawStyleTags = Array.isArray(raw.styleTags)
        ? raw.styleTags
            .map((t: unknown) => normalizeChineseText(String(t ?? '')))
            .filter((t: string) => t.length > 0 && t.length <= 12)
            .slice(0, 8)
        : [];

      const scoreFallbackFlags: { shortVideo: boolean; visual: boolean } = { shortVideo: false, visual: false };

      const clampScore = (rawVal: unknown, fieldName: string): number => {
        const num = Number(rawVal);
        if (!Number.isInteger(num) || num < 1 || num > 5) {
          this.logger.warn(
            `[AI提炼评分兜底] ${fieldName} 原始值=${JSON.stringify(rawVal)} 不合法，兜底为 3 分`,
          );
          if (fieldName === 'shortVideoScore') scoreFallbackFlags.shortVideo = true;
          if (fieldName === 'visualImpactScore') scoreFallbackFlags.visual = true;
          return 3;
        }
        return num;
      };

      const extracted: ProductAiExtractResponse = {
        name: normalizeChineseText(String(raw.name ?? '')),
        category: normalizeEnumValue(rawCategory, categoryNames, CATEGORY_ALIASES),
        targetAudience: normalizeChineseText(String(raw.targetAudience ?? '')),
        painPoints: normalizeChineseText(String(raw.painPoints ?? '')),
        sellingPoints: normalizeSellingPoints(rawSellingPoints),
        uniqueSellingPoint: normalizeChineseText(String(raw.uniqueSellingPoint ?? '')),
        material: normalizeChineseText(String(raw.material ?? '')),
        hookType: normalizeEnumValue(rawHookType, HOOK_TYPE_OPTIONS, {}),
        howToUse: normalizeChineseText(String(raw.howToUse ?? '')),
        negativeConstraints: normalizeChineseText(String(raw.negativeConstraints ?? '')),
        recommendedScene: normalizeChineseText(String(raw.recommendedScene ?? '')),
        description: normalizeChineseText(String(raw.description ?? '')),
        styleTags: rawStyleTags,
        shortVideoScore: clampScore(raw.shortVideoScore, 'shortVideoScore'),
        shortVideoScoreReason: normalizeChineseText(String(raw.shortVideoScoreReason ?? '')),
        visualImpactScore: clampScore(raw.visualImpactScore, 'visualImpactScore'),
        visualImpactScoreReason: normalizeChineseText(String(raw.visualImpactScoreReason ?? '')),
        extractStatus: 'success',
        extractErrorMsg: '',
      };

      const qualityIssues: string[] = [];
      const descLen = extracted.description.length;
      if (descLen === 0) {
        qualityIssues.push('产品描述为空');
      } else if (descLen < 30) {
        qualityIssues.push(`产品描述过短(${descLen}字)`);
      }
      if (scoreFallbackFlags.shortVideo) qualityIssues.push('短视频潜力评分为兜底值');
      if (scoreFallbackFlags.visual) qualityIssues.push('视觉冲击评分为兜底值');
      if (qualityIssues.length > 0) {
        extracted.extractStatus = 'partial';
        extracted.extractErrorMsg = qualityIssues.join('；');
        this.logger.warn(
          `[AI提炼质量校验] 结果标记为 partial: ${qualityIssues.join('；')}`,
        );
      }

      void this.operationLogService.create({
        module: '产品库',
        action: 'AI提炼产品信息',
        targetType: '产品',
        targetName: extracted.name,
        detail: `AI 提炼产品信息成功：${extracted.name || '未识别名称'}；${actualProviderText}`,
        status: 'success',
        operatorId,
      });

      return extracted;
    } catch (err) {
      void this.operationLogService.create({
        module: '产品库',
        action: 'AI提炼产品信息',
        targetType: '产品',
        detail: 'AI 提炼产品信息失败',
        status: 'failed',
        errorMessage: err instanceof Error ? err.message : String(err),
        operatorId,
      });
      throw err;
    }
  }

  /**
   * 异步 AI 提炼回填：调用 aiExtract 后用 update 回填字段，
   * 跳过 code/sizeSpec/refImages 三个保护字段。
   */
  async triggerExtractAsync(productId: string, operatorId: string): Promise<void> {
    try {
      const product = await this.findOne(productId, operatorId);
      const extracted = await this.aiExtract(product.refImages, operatorId);

      // 只回填 AI 提炼字段，保护字段不动
      const patch: UpdateProductDto = {
        name: extracted.name,
        category: extracted.category,
        targetAudience: extracted.targetAudience,
        painPoints: extracted.painPoints,
        sellingPoints: extracted.sellingPoints,
        uniqueSellingPoint: extracted.uniqueSellingPoint,
        material: extracted.material,
        hookType: extracted.hookType,
        howToUse: extracted.howToUse,
        negativeConstraints: extracted.negativeConstraints,
        recommendedScene: extracted.recommendedScene,
        description: extracted.description,
        styleTags: extracted.styleTags,
        shortVideoScore: extracted.shortVideoScore,
        visualImpactScore: extracted.visualImpactScore,
        extractStatus: extracted.extractStatus,
        extractErrorMsg: extracted.extractErrorMsg,
      };

      await this.update(productId, patch, operatorId);
      this.logger.log(`[AI提炼完成] productId=${productId}, code=${product.code}, status=${extracted.extractStatus}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.error(
        `[AI提炼失败] productId=${productId}, error=${msg}`,
        err instanceof Error ? err.stack : undefined,
      );
      try {
        await this.update(productId, {
          extractStatus: 'failed',
          extractErrorMsg: msg,
        }, operatorId);
      } catch (updateErr) {
        this.logger.error(`[AI提炼失败] 落库失败状态失败: productId=${productId}`);
      }
    }
  }

  // ===== 批量导入：zip URL =====

  async importFromZipUrl(params: {
    zipUrl: string;
    autoExtract?: boolean;
    operatorId: string;
  }): Promise<BulkImportResult> {
    const { zipUrl, autoExtract, operatorId } = params;
    const startedAt = new Date().toISOString();
    const importId = this.generateImportId();

    // 1. 下载 zip
    let zipBuffer: Buffer;
    try {
      const response = await firstValueFrom(
        this.httpService.get<ArrayBuffer>(zipUrl, {
          responseType: 'arraybuffer',
          timeout: 60000,
          maxRedirects: 5,
          validateStatus: (status: number) => status >= 200 && status < 300,
        }),
      );
      zipBuffer = Buffer.from(response.data);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.warn(`[zip导入] 下载失败: zipUrl=${zipUrl}, error=${msg}`);
      return {
        importId,
        status: 'failed',
        totalSku: 0,
        totalImages: 0,
        successCount: 0,
        failCount: 0,
        pendingExtractCount: 0,
        items: [],
        startedAt,
        endedAt: new Date().toISOString(),
      };
    }

    // 2. 解析 zip：按二级目录分组
    let skuMap: Map<string, Array<{ fileName: string; buffer: Buffer }>>;
    try {
      skuMap = await this.parseZipSkuImages(zipBuffer);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.warn(`[zip导入] 解压失败: zipUrl=${zipUrl}, error=${msg}`);
      return {
        importId,
        status: 'failed',
        totalSku: 0,
        totalImages: 0,
        successCount: 0,
        failCount: 0,
        pendingExtractCount: 0,
        items: [],
        startedAt,
        endedAt: new Date().toISOString(),
      };
    }

    const codes = Array.from(skuMap.keys());
    let totalImages = 0;
    for (const imgs of skuMap.values()) {
      totalImages += imgs.length;
    }

    // 3. 逐个 SKU 上传图片 + 创建产品
    const items: BulkImportResult['items'] = [];
    let successCount = 0;
    let failCount = 0;
    let pendingExtractCount = 0;

    for (const code of codes) {
      const images = skuMap.get(code) ?? [];
      const itemResult: BulkImportResult['items'][number] = {
        code,
        status: 'failed',
        imageCount: images.length,
        transferredCount: 0,
        extractStatus: 'skipped',
      };

      try {
        // 逐张上传图片到平台存储
        const uploadedUrls: string[] = [];
        for (let i = 0; i < images.length; i += 1) {
          const img = images[i];
          try {
            const contentType = this.inferContentType(img.fileName);
            const finalFileName = this.ensureImageExtension(
              `product-${code}-${i}`,
              contentType,
            );
            const uploadResult = await this.fileService.upload(img.buffer, {
              fileName: finalFileName,
              contentType,
              upsert: false,
            });
            const meta = uploadResult as {
              downloadURL?: string;
            };
            if (meta.downloadURL) {
              uploadedUrls.push(meta.downloadURL);
              itemResult.transferredCount += 1;
            }
          } catch (uploadErr) {
            const msg = uploadErr instanceof Error ? uploadErr.message : String(uploadErr);
            this.logger.warn(
              `[zip导入] 图片上传失败: code=${code}, file=${img.fileName}, error=${msg}`,
            );
          }
        }

        if (uploadedUrls.length === 0) {
          itemResult.error = '所有图片上传失败';
          items.push(itemResult);
          failCount += 1;
          continue;
        }

        // 从 SKU 解析尺码
        const { sizeSpec } = this.parseSkuSize(code);

        const createDto: CreateProductDto = {
          code,
          name: `${code}（待提炼）`,
          category: '',
          sellingPoints: ['待 AI 提炼'],
          targetAudience: '待 AI 提炼',
          refImages: uploadedUrls,
          sizeSpec,
        };

        const created = await this.create(createDto, operatorId);
        itemResult.productId = created.id;
        itemResult.status = 'created';
        successCount += 1;

        if (autoExtract) {
          itemResult.extractStatus = 'pending';
          pendingExtractCount += 1;
          // fire-and-forget 异步触发提炼
          void this.triggerExtractAsync(created.id, operatorId);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        itemResult.error = msg;
        failCount += 1;
        this.logger.warn(`[zip导入] 创建产品失败: code=${code}, error=${msg}`);
      }

      items.push(itemResult);
    }

    void this.operationLogService.create({
      module: '产品库',
      action: '批量导入',
      targetType: '产品',
      targetCode: '',
      targetName: '',
      detail: `zip 导入：SKU ${codes.length} 个，图片 ${totalImages} 张，成功 ${successCount} 个，失败 ${failCount} 个`,
      status: failCount > 0 ? 'failed' : 'success',
      operatorId,
    });

    return {
      importId,
      status: 'completed',
      totalSku: codes.length,
      totalImages,
      successCount,
      failCount,
      pendingExtractCount,
      items,
      startedAt,
      endedAt: new Date().toISOString(),
    };
  }

  // ===== 批量导入：带转存的批量创建 =====

  async importBatchWithTransfer(params: {
    products: CreateProductDto[];
    autoExtract?: boolean;
    operatorId: string;
  }): Promise<BulkImportResult> {
    const { products: dtos, autoExtract, operatorId } = params;
    const startedAt = new Date().toISOString();
    const importId = this.generateImportId();

    const items: BulkImportResult['items'] = [];
    let successCount = 0;
    let failCount = 0;
    let pendingExtractCount = 0;
    let totalImages = 0;

    for (let i = 0; i < dtos.length; i += 1) {
      const dto = dtos[i];
      const itemResult: BulkImportResult['items'][number] = {
        code: dto.code,
        status: 'failed',
        imageCount: dto.refImages.length,
        transferredCount: 0,
        extractStatus: 'skipped',
      };
      totalImages += dto.refImages.length;

      try {
        const created = await this.create(dto, operatorId);
        itemResult.productId = created.id;
        itemResult.status = 'created';
        itemResult.transferredCount = created.refImages.length;
        successCount += 1;

        if (autoExtract) {
          itemResult.extractStatus = 'pending';
          pendingExtractCount += 1;
          void this.triggerExtractAsync(created.id, operatorId);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        itemResult.error = msg;
        failCount += 1;
        this.logger.warn(
          `[批量导入] 创建失败: index=${i}, code=${dto.code}, error=${msg}`,
        );
      }

      items.push(itemResult);
    }

    void this.operationLogService.create({
      module: '产品库',
      action: '批量导入',
      targetType: '产品',
      targetCode: '',
      targetName: '',
      detail: `批量创建导入：${dtos.length} 个产品，成功 ${successCount} 个，失败 ${failCount} 个`,
      status: failCount > 0 ? 'failed' : 'success',
      operatorId,
    });

    return {
      importId,
      status: 'completed',
      totalSku: dtos.length,
      totalImages,
      successCount,
      failCount,
      pendingExtractCount,
      items,
      startedAt,
      endedAt: new Date().toISOString(),
    };
  }

  // ===== 私有辅助方法 =====

  private generateImportId(): string {
    const ts = Date.now();
    const rand = Math.random().toString(36).slice(2, 8);
    return `imp_${ts}_${rand}`;
  }

  private parseSkuSize(sku: string): { sizeSpec: string } {
    const parts = sku.split('-');
    if (parts.length < 2) {
      return { sizeSpec: '' };
    }
    const size = parts[parts.length - 1] ?? '';
    return { sizeSpec: size };
  }

  private inferContentType(fileName: string): string {
    const lower = fileName.toLowerCase();
    if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
    if (lower.endsWith('.png')) return 'image/png';
    if (lower.endsWith('.webp')) return 'image/webp';
    if (lower.endsWith('.gif')) return 'image/gif';
    return 'image/png';
  }

  private ensureImageExtension(fileName: string, contentType: string): string {
    const lowerName = fileName.toLowerCase();
    if (
      lowerName.endsWith('.png')
      || lowerName.endsWith('.jpg')
      || lowerName.endsWith('.jpeg')
      || lowerName.endsWith('.webp')
      || lowerName.endsWith('.gif')
    ) {
      return fileName;
    }
    const ct = contentType.toLowerCase();
    if (ct.includes('jpeg') || ct.includes('jpg')) return `${fileName}.jpg`;
    if (ct.includes('webp')) return `${fileName}.webp`;
    if (ct.includes('gif')) return `${fileName}.gif`;
    return `${fileName}.png`;
  }

  private isImageFile(name: string): boolean {
    const lower = name.toLowerCase();
    return lower.endsWith('.jpg')
      || lower.endsWith('.jpeg')
      || lower.endsWith('.png')
      || lower.endsWith('.webp')
      || lower.endsWith('.gif');
  }

  /**
   * 解析 zip，按「二级目录=SKU」分组返回图片 buffer。
   * 限制最大 1000 张图片。使用 yauzl 流式读取 entry。
   */
  private parseZipSkuImages(
    zipBuffer: Buffer,
  ): Promise<Map<string, Array<{ fileName: string; buffer: Buffer }>>> {
    const MAX_IMAGES = 1000;
    const MAX_IMAGE_SIZE = 20 * 1024 * 1024; // 20MB

    return new Promise((resolve, reject) => {
      yauzl.fromBuffer(zipBuffer, { lazyEntries: true }, (err, zipfile) => {
        if (err || !zipfile) {
          reject(new Error(`zip 打开失败: ${err?.message ?? 'unknown'}`));
          return;
        }

        const skuMap = new Map<string, Array<{ fileName: string; buffer: Buffer }>>();
        let totalImages = 0;

        zipfile.on('entry', (entry) => {
          // 跳过目录 entry
          if (/[/\\]$/.test(entry.fileName)) {
            zipfile.readEntry();
            return;
          }

          const fileName = entry.fileName;
          // 只处理图片文件
          if (!this.isImageFile(fileName)) {
            zipfile.readEntry();
            return;
          }

          // 解析路径，取二级目录名作为 SKU
          // 例：实拍白底图/SSY106-fu-S/01.jpg → code = SSY106-fu-S
          const parts = fileName.split(/[/\\]/).filter((p: string) => p.length > 0);
          if (parts.length < 3) {
            // 不是三级结构（一级目录/二级目录=SKU/图片文件），跳过
            zipfile.readEntry();
            return;
          }
          const skuCode = parts[1];
          const baseName = parts[parts.length - 1];

          // 单张图片大小限制
          if (entry.uncompressedSize > MAX_IMAGE_SIZE) {
            this.logger.warn(
              `[zip导入] 图片过大跳过: ${fileName} (${(entry.uncompressedSize / 1024 / 1024).toFixed(1)}MB)`,
            );
            zipfile.readEntry();
            return;
          }

          // 总数限制
          if (totalImages >= MAX_IMAGES) {
            this.logger.warn(`[zip导入] 图片数量超过 ${MAX_IMAGES} 限制，停止处理`);
            zipfile.close();
            resolve(skuMap);
            return;
          }

          zipfile.openReadStream(entry, (streamErr, readStream) => {
            if (streamErr || !readStream) {
              this.logger.warn(
                `[zip导入] 读取 entry 失败: ${fileName}, error=${streamErr?.message ?? 'unknown'}`,
              );
              zipfile.readEntry();
              return;
            }

            const chunks: Buffer[] = [];
            readStream.on('data', (chunk: Buffer) => {
              chunks.push(chunk);
            });
            readStream.on('end', () => {
              const buffer = Buffer.concat(chunks);
              const existing = skuMap.get(skuCode) ?? [];
              existing.push({ fileName: baseName, buffer });
              skuMap.set(skuCode, existing);
              totalImages += 1;
              zipfile.readEntry();
            });
            readStream.on('error', (readErr) => {
              this.logger.warn(
                `[zip导入] 读取 entry 流错误: ${fileName}, error=${readErr.message}`,
              );
              zipfile.readEntry();
            });
          });
        });

        zipfile.on('end', () => {
          resolve(skuMap);
        });

        zipfile.on('error', (zipErr) => {
          reject(new Error(`zip 解析错误: ${zipErr.message}`));
        });

        zipfile.readEntry();
      });
    });
  }
}
