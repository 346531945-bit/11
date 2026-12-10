import {
  Injectable,
  Inject,
  Logger,
  NotFoundException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  OnModuleInit,
} from '@nestjs/common';
import { extractPostgresErrorCode, PG_UNIQUE_VIOLATION } from '@server/common/utils/postgres-error';
import { SCRIPTS, PRODUCT_MATCHER } from '@server/common/constants';
import { TaskSchedulerService } from '@server/common/scheduler/task-scheduler.service';
import {
  DRIZZLE_DATABASE,
  type PostgresJsDatabase,
  CapabilityService,
  FileService,
} from '@server/selfhosted/platform.module';
// eslint-disable-next-line import/no-extraneous-dependencies
import { PermissionService } from '@server/selfhosted/platform.module';
import { and, asc, count, desc, eq, ilike, inArray, lt, or, sql } from 'drizzle-orm';
import type { SQL } from 'drizzle-orm';
import { buildIlikePattern, escapeLikePattern } from '@server/common/utils/escape-like';
import { extractJsonFromText } from '@server/common/utils/json-extract.util';
import { parseInternalFilePath } from '@server/common/utils/file-path.util';
import { stripBase64FromPromptImage } from '@server/common/utils/image-url.util';
import { MediaTransferService } from '@server/common/utils/media-transfer.service';
import {
  normalizeMasterStructure,
  normalizeLocalization,
  normalizeScriptShots,
  normalizeVideoAnalysisStructure,
  normalizeMatchedProducts,
} from '@server/common/normalize/jsonb-normalize';
import { scripts, products, categories, characters, viralRecreationTasks, videoTasks, finalVideos, consistencyChecks } from '@server/database/schema';
import { transformProductRow } from '@server/common/utils/product-transformer';
import { parseScriptShots, parseSellingPoints } from '@server/common/schemas/jsonb-schemas';
import { OperationLogService } from '../operation-logs/operation-log.service';
import { CharactersService } from '../characters/characters.service';
import { UnifiedAiService } from '../ai-service/unified-ai.service';
import { AiRouterService } from '../ai-service/ai-router.service';
import { VideoProcessingService } from '../ai-service/video-processing.service';
import { ErrorsService } from '../errors/errors.service';
import {
  MARKET_CURRENCIES,
  MARKET_LABELS,
  MARKET_LANGUAGES,
  resolveMarket,
  type AnalyzeVideoAndMatchResponse,
  type AnalyzeVideoResponse,
  type AsrResult,
  type BatchGenerateScriptItem,
  type BatchGenerateScriptResponse,
  type BatchGenerateScriptsResponse,
  type BatchGenerateScriptsResultItem,
  type BatchGenerateTtsResponse,
  type CharacterProfile,
  type GenerateScriptResponse,
  type GenerateStoryboardImageResponse,
  type GenerateTtsResponse,
  type ListResponse,
  type Localization,
  type MatchedProduct,
  type MasterStructure,
  type MatchScriptResponse,
  type Product,
  type Script,
  type ScriptListItem,
  type ScriptShot,
  type MatchLevel,
  type ScriptFitRequest,
  type ScriptFitListResponse,
  type StoryboardTaskStatus,
  type UploadVideoResponse,
  type ViralRecreationTask,
  type ViralRecStage,
  type ViralRecStatus,
  type VideoAnalysisStructure,
  VIRAL_REC_STAGES,
} from '@shared/api.interface';
import { CreateScriptDto } from './dto/create-script.dto';
import { UpdateScriptDto } from './dto/update-script.dto';
import { FissionScriptDto } from './dto/fission-script.dto';
import { ProductMatcherService } from './product-matcher.service';
import { ScriptsLocalizeService } from './scripts-localize.service';
import { ScriptCategoryFitService } from './script-category-fit.service';
import { ScriptsFissionService } from './scripts-fission.service';
import { ScriptsPublishService } from './scripts-publish.service';
import {
  SCRIPT_GENERATION_INSTANCE_ID,
  CONTENT_SAFETY_CATEGORY_KEYWORDS,
  CONTENT_SAFETY_ERROR_KEYWORDS,
  isContentSafetyCategory,
  isContentSafetyError,
  parseSpeechRate,
  normalizeStickerPosition,
  stickerConfigToLocalizationStickers,
  getCategorySellingFocus,
  resolveTtsLanguage,
} from './scripts-utils';

type ScriptRow = typeof scripts.$inferSelect;

/** 列表查询额外计算列：三段式摘要所需的真实字段 */
interface ScriptListExtraFields {
  masterStructureShotCount: string | null;
  masterStructureLensLanguage: string | null;
  masterStructureTransitionStyle: string | null;
  masterStructureBgmStyle: string | null;
  localNationality: string | null;
  localNarrationLanguage: string | null;
  localSubtitleLanguage: string | null;
  localCharacterSetting: string | null;
  localSceneStyle: string | null;
}

interface GeneratedScriptExtra {
  callToAction: string;
  stickerConfig: {
    priceSticker?: { text: string; position: string };
    badges?: Array<{ text: string; position: string; startFrame: number; durationFrames: number }>;
    bubbles?: Array<{ text: string; position: string; startFrame: number; durationFrames: number }>;
  };
}

type GeneratedScriptResult = GenerateScriptResponse & GeneratedScriptExtra;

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
export class ScriptsService implements OnModuleInit {
  private readonly logger = new Logger(ScriptsService.name);

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    @Inject(CapabilityService) private readonly capabilityService: CapabilityService,
    private readonly operationLogService: OperationLogService,
    private readonly charactersService: CharactersService,
    private readonly unifiedAiService: UnifiedAiService,
    private readonly aiRouterService: AiRouterService,
    private readonly fileService: FileService,
    private readonly videoProcessingService: VideoProcessingService,
    private readonly errorsService: ErrorsService,
    private readonly productMatcherService: ProductMatcherService,
    private readonly permissionService: PermissionService,
    private readonly scriptsLocalizeService: ScriptsLocalizeService,
    private readonly scriptCategoryFitService: ScriptCategoryFitService,
    private readonly scriptsFissionService: ScriptsFissionService,
    private readonly scriptsPublishService: ScriptsPublishService,
    private readonly mediaTransferService: MediaTransferService,
    private readonly taskScheduler: TaskSchedulerService,
  ) {}

  private async isAdmin(): Promise<boolean> {
    const permData = await this.permissionService.getUserPermissions({});
    if (!permData || !permData.roles || permData.roles.length === 0) return false;
    return permData.roles.includes('admin');
  }

  private parseCategoryFit(raw: unknown): Script['categoryFit'] {
    const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    return {
      mainCategory: (obj.mainCategory as string) || '',
      fitCategories: Array.isArray(obj.fitCategories) ? (obj.fitCategories as string[]) : [],
      fitDescription: (obj.fitDescription as string) || '',
    };
  }

  private toScript(row: ScriptRow): Script {
    const localization = row.localization as Script['localization'];
    const stickerConfig = row.stickerConfig as Script['stickerConfig'];

    // 确保 localization.stickers 存在：从 stickerConfig 转换（向后兼容已有脚本）
    if (stickerConfig && (!localization.stickers || localization.stickers.length === 0)) {
      const stickers = stickerConfigToLocalizationStickers(stickerConfig);
      localization.stickers = stickers;
    }

    return {
      id: row.id,
      code: row.code,
      source: row.source,
      category: row.category,
      market: row.market,
      duration: row.duration,
      hookType: row.hookType,
      quality: row.quality,
      masterStructure: row.masterStructure as Script['masterStructure'],
      localization,
      beforeAfter: row.beforeAfter,
      shots: row.shots as Script['shots'],
      fullNarration: row.fullNarration,
      negativePrompts: row.negativePrompts as string[],
      relatedProductCode: row.relatedProductCode,
      referenceVideo: row.referenceVideo,
      referenceVideoUrl: row.referenceVideoUrl,
      characterId: row.characterId ?? undefined,
      characterName: row.characterName || undefined,
      title: row.title,
      description: row.description,
      status: row.status,
      callToAction: row.callToAction,
      categoryFit: this.parseCategoryFit(row.categoryFit),
      stickerConfig,
      publishTitle: row.publishTitle || undefined,
      publishCaption: row.publishCaption || undefined,
      publishHashtags: (row.publishHashtags as string[] | undefined) ?? [],
      publishGenStatus: (row.publishGenStatus as Script['publishGenStatus']) || 'idle',
      publishGenError: row.publishGenError || undefined,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  /** 列表轻量转换：仅返回卡片/表格所需字段，避免大 jsonb 膨胀响应体积 */
  private toScriptListItem(
    row: ScriptRow & ScriptListExtraFields,
  ): ScriptListItem & ScriptListExtraFields {
    return {
      id: row.id,
      code: row.code,
      source: row.source,
      category: row.category,
      market: row.market,
      duration: row.duration,
      hookType: row.hookType,
      quality: row.quality,
      status: row.status,
      relatedProductCode: row.relatedProductCode ?? undefined,
      characterId: row.characterId ?? undefined,
      characterName: row.characterName || undefined,
      title: row.title,
      description: row.description,
      categoryFit: this.parseCategoryFit(row.categoryFit),
      publishTitle: row.publishTitle || undefined,
      publishGenStatus: (row.publishGenStatus as ScriptListItem['publishGenStatus']) || 'idle',
      masterStructureShotCount: row.masterStructureShotCount,
      masterStructureLensLanguage: row.masterStructureLensLanguage,
      masterStructureTransitionStyle: row.masterStructureTransitionStyle,
      masterStructureBgmStyle: row.masterStructureBgmStyle,
      localNationality: row.localNationality,
      localNarrationLanguage: row.localNarrationLanguage,
      localSubtitleLanguage: row.localSubtitleLanguage,
      localCharacterSetting: row.localCharacterSetting,
      localSceneStyle: row.localSceneStyle,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    } as ScriptListItem & ScriptListExtraFields;
  }

  // ====== 发布素材生成（title / caption / hashtags）======

  async generatePublishCopy(
    scriptIds: string[],
    userId: string,
    market?: string,
  ): Promise<import('@shared/api.interface').GeneratePublishCopyResponse> {
    return this.scriptsPublishService.generatePublishCopy(scriptIds, userId, market);
  }

  async getCategories(userId: string): Promise<string[]> {
    const conditions: SQL[] = [];
    const isAdmin = await this.isAdmin();
    if (!isAdmin) {
      conditions.push(sql`(${scripts.createdBy}).user_id = ${userId}`);
    }
    const whereClause =
      conditions.length > 0 ? and(...conditions) : undefined;

    const rows = await this.db
      .select({ category: scripts.category })
      .from(scripts)
      .where(whereClause)
      .groupBy(scripts.category)
      .orderBy(asc(scripts.category));

    return rows
      .map((row: { category: string }) => row.category)
      .filter((c: string) => c && c.trim().length > 0);
  }

  /**
   * 按产品输出适配脚本清单（三级降级匹配）
   * 第一级：categoryFit 精确匹配（fitCategories 包含 category 或 mainCategory 相等）
   * 第二级：类目语义归一匹配（category 归一到大品类 key，匹配 mainCategory）
   * 第三级：卖点关键词模糊匹配兜底
   */
  async fitList(query: ScriptFitRequest & { userId: string }): Promise<ScriptFitListResponse> {
    const { category, mainCategory, sellingPoints, market, limit } = query;
    const pageSize = limit ? Math.min(50, limit) : 20;

    const isAdmin = await this.isAdmin();
    const baseConditions: SQL[] = [eq(scripts.status, 'completed')];
    if (!isAdmin) {
      baseConditions.push(sql`(${scripts.createdBy}).user_id = ${query.userId}`);
    }
    if (market) {
      baseConditions.push(eq(scripts.market, market));
    }

    // 质量排序权重：优质 > 普通 > 其他
    const qualityOrder = sql`
      CASE ${scripts.quality}
        WHEN '优质' THEN 1
        WHEN '普通' THEN 2
        ELSE 3
      END
    `;

    const matched = new Map<string, { row: ScriptRow; matchLevel: number; matchReason: string }>();

    // ===== 第一级：categoryFit 精确匹配 =====
    const level1Conditions: SQL[] = [...baseConditions];
    const catFitConditions: SQL[] = [];

    if (category) {
      catFitConditions.push(
        sql`${scripts.categoryFit}->'fitCategories' @> ${JSON.stringify([category])}::jsonb`,
      );
    }
    if (mainCategory) {
      catFitConditions.push(
        sql`${scripts.categoryFit}->>'mainCategory' = ${mainCategory}`,
      );
    }

    if (catFitConditions.length > 0) {
      level1Conditions.push(and(...catFitConditions));
      const level1Rows: ScriptRow[] = await this.db
        .select()
        .from(scripts)
        .where(and(...level1Conditions))
        .orderBy(qualityOrder, desc(scripts.updatedAt))
        .limit(pageSize);

      for (const row of level1Rows) {
        if (matched.has(row.id)) continue;
        let reason = '类目精确匹配';
        if (category && mainCategory) {
          reason = `类目精确匹配：${category} + 主品类 ${mainCategory}`;
        } else if (category) {
          reason = `类目精确匹配：${category}`;
        } else if (mainCategory) {
          reason = `主品类精确匹配：${mainCategory}`;
        }
        matched.set(row.id, { row, matchLevel: 1, matchReason: reason });
      }
    }

    // 第一级已足够则提前返回
    if (matched.size >= pageSize) {
      return this.buildFitListResponse(matched, pageSize);
    }

    // ===== 第二级：类目语义归一匹配 =====
    if (category) {
      const normKeys = this.productMatcherService.normalizeCategory(category);
      if (normKeys.length > 0) {
        // 排除第一级已命中的脚本
        const level2Conditions: SQL[] = [...baseConditions];
        const mainCatConditions: SQL[] = normKeys.map(
          (key: string) =>
            sql`${scripts.categoryFit}->>'mainCategory' = ${key}`,
        );
        level2Conditions.push(or(...mainCatConditions));

        // 排除第一级已命中的 id
        const level1Ids = Array.from(matched.keys());
        if (level1Ids.length > 0) {
          level2Conditions.push(
            sql`${scripts.id} NOT IN (${sql.join(level1Ids.map((id: string) => sql`${id}`), sql`, `)})`,
          );
        }

        const level2Rows: ScriptRow[] = await this.db
          .select()
          .from(scripts)
          .where(and(...level2Conditions))
          .orderBy(qualityOrder, desc(scripts.updatedAt))
          .limit(pageSize);

        const normLabels = normKeys
          .map((k: string) => PRODUCT_MATCHER.CATEGORY_NORM[k as keyof typeof PRODUCT_MATCHER.CATEGORY_NORM]?.label || k)
          .join('、');

        for (const row of level2Rows) {
          if (matched.has(row.id)) continue;
          matched.set(row.id, {
            row,
            matchLevel: 2,
            matchReason: `主品类归一匹配：${normLabels}`,
          });
        }
      }
    }

    // 前两级已足够则提前返回
    if (matched.size >= pageSize) {
      return this.buildFitListResponse(matched, pageSize);
    }

    // ===== 第三级：卖点关键词匹配兜底 =====
    if (sellingPoints && sellingPoints.length > 0) {
      const remaining = pageSize - matched.size;
      const keywords = this.extractSellingKeywords(sellingPoints);

      if (keywords.length > 0) {
        const level3Conditions: SQL[] = [...baseConditions];

        // 排除已命中的 id
        const matchedIds = Array.from(matched.keys());
        if (matchedIds.length > 0) {
          level3Conditions.push(
            sql`${scripts.id} NOT IN (${sql.join(matchedIds.map((id: string) => sql`${id}`), sql`, `)})`,
          );
        }

        // 卖点关键词模糊匹配 title / description / category
        const keywordConditions = or(
          ...keywords.map((kw: string) =>
            or(
              ilike(scripts.title, `%${escapeLikePattern(kw)}%`),
              ilike(scripts.description, `%${escapeLikePattern(kw)}%`),
              ilike(scripts.category, `%${escapeLikePattern(kw)}%`),
            ),
          ),
        );
        level3Conditions.push(keywordConditions);

        const level3Rows: ScriptRow[] = await this.db
          .select()
          .from(scripts)
          .where(and(...level3Conditions))
          .orderBy(qualityOrder, desc(scripts.updatedAt))
          .limit(remaining);

        const kwDisplay = keywords.slice(0, 3).join('、');
        for (const row of level3Rows) {
          if (matched.has(row.id)) continue;
          matched.set(row.id, {
            row,
            matchLevel: 3,
            matchReason: `卖点关键词匹配：${kwDisplay}`,
          });
        }
      }
    }

    return this.buildFitListResponse(matched, pageSize);
  }

  /**
   * 从卖点数组中提取有效关键词（去停用词、去重）
   */
  private extractSellingKeywords(sellingPoints: string[]): string[] {
    if (!sellingPoints || sellingPoints.length === 0) return [];
    const stopWords = PRODUCT_MATCHER.STOP_WORDS;
    const result = new Set<string>();

    for (const point of sellingPoints) {
      if (!point) continue;
      // 简单分词：按标点、空格、常见分隔符切分
      const tokens = point
        .split(/[，。、；：！？,.;:!?\s\n\t]+/)
        .map((t: string) => t.trim())
        .filter((t: string) => t.length >= 2 && !stopWords.has(t));
      for (const token of tokens) {
        result.add(token);
      }
    }

    return Array.from(result).slice(0, 20);
  }

  /**
   * 将匹配结果转换为 ScriptFitListResponse
   */
  private buildFitListResponse(
    matched: Map<string, { row: ScriptRow; matchLevel: number; matchReason: string }>,
    pageSize: number,
  ): ScriptFitListResponse {
    const qualityRank = (quality: string): number => {
      if (quality === '优质') return 1;
      if (quality === '普通') return 2;
      return 3;
    };

    const allItems = Array.from(matched.values())
      .sort((a, b) => {
        if (a.matchLevel !== b.matchLevel) return a.matchLevel - b.matchLevel;
        const qa = qualityRank(a.row.quality);
        const qb = qualityRank(b.row.quality);
        if (qa !== qb) return qa - qb;
        return b.row.updatedAt.getTime() - a.row.updatedAt.getTime();
      })
      .slice(0, pageSize)
      .map(({ row, matchLevel, matchReason }) => {
        const fit = this.parseCategoryFit(row.categoryFit);
        return {
          id: row.id,
          code: row.code,
          title: row.title,
          category: row.category,
          market: row.market,
          hookType: row.hookType,
          quality: row.quality,
          duration: row.duration,
          fitDescription: fit.fitDescription,
          matchLevel,
          matchReason,
        };
      });

    return {
      items: allItems,
      total: matched.size,
    };
  }

  async findAll(params: {
    category?: string;
    market?: string;
    quality?: string;
    source?: string;
    hookType?: string;
    keyword?: string;
    minDuration?: number;
    maxDuration?: number;
    page?: number;
    pageSize?: number;
    userId: string;
  }): Promise<ListResponse<ScriptListItem>> {
    const conditions = [];
    const isAdmin = await this.isAdmin();
    if (!isAdmin) {
      conditions.push(sql`(${scripts.createdBy}).user_id = ${params.userId}`);
    }
    if (params.category) conditions.push(eq(scripts.category, params.category));
    if (params.market) conditions.push(eq(scripts.market, params.market));
    if (params.quality) conditions.push(eq(scripts.quality, params.quality));
    if (params.source) conditions.push(ilike(scripts.source, `%${escapeLikePattern(params.source).replace(/\s/g, '%')}%`));
    if (params.hookType) conditions.push(eq(scripts.hookType, params.hookType));
    if (params.keyword) {
      const kw = buildIlikePattern(params.keyword);
      conditions.push(
        or(
          ilike(scripts.code, kw),
          ilike(scripts.fullNarration, kw),
        ),
      );
    }
    // 时长区间过滤：从 varchar 中提取数值秒数比较
    if (params.minDuration !== undefined && params.minDuration > 0) {
      conditions.push(
        sql`(
          CASE
            WHEN ${scripts.duration} ~ '^[\d.]+\s*s$' THEN substring(${scripts.duration} from '^([\d.]+)')::numeric
            WHEN ${scripts.duration} ~ '^[\d.]+$' THEN ${scripts.duration}::numeric
            ELSE 0
          END
        ) >= ${params.minDuration}`,
      );
    }
    if (params.maxDuration !== undefined && params.maxDuration > 0) {
      conditions.push(
        sql`(
          CASE
            WHEN ${scripts.duration} ~ '^[\d.]+\s*s$' THEN substring(${scripts.duration} from '^([\d.]+)')::numeric
            WHEN ${scripts.duration} ~ '^[\d.]+$' THEN ${scripts.duration}::numeric
            ELSE 0
          END
        ) <= ${params.maxDuration}`,
      );
    }

    const whereClause =
      conditions.length > 0 ? and(...conditions) : undefined;

    const [rows, totalResult] = await Promise.all([
      this.db
        .select({
          id: scripts.id,
          code: scripts.code,
          source: scripts.source,
          category: scripts.category,
          market: scripts.market,
          duration: scripts.duration,
          hookType: scripts.hookType,
          quality: scripts.quality,
          status: scripts.status,
          relatedProductCode: scripts.relatedProductCode,
          characterId: scripts.characterId,
          characterName: scripts.characterName,
          title: scripts.title,
          description: scripts.description,
          categoryFit: scripts.categoryFit,
          masterStructureShotCount: sql<string>`${scripts.masterStructure}->>'shotCount'`,
          masterStructureLensLanguage: sql<string>`${scripts.masterStructure}->>'lensLanguage'`,
          masterStructureTransitionStyle: sql<string>`${scripts.masterStructure}->>'transitionStyle'`,
          masterStructureBgmStyle: sql<string>`${scripts.masterStructure}->>'bgmStyle'`,
          localNationality: sql<string>`${scripts.localization}->>'nationality'`,
          localNarrationLanguage: sql<string>`${scripts.localization}->>'narrationLanguage'`,
          localSubtitleLanguage: sql<string>`${scripts.localization}->>'subtitleLanguage'`,
          localCharacterSetting: sql<string>`${scripts.localization}->>'characterSetting'`,
          localSceneStyle: sql<string>`${scripts.localization}->>'sceneStyle'`,
          createdAt: scripts.createdAt,
          updatedAt: scripts.updatedAt,
        })
        .from(scripts)
        .where(whereClause)
        .orderBy(asc(scripts.code))
        .limit(Math.min(params.pageSize ?? 50, 100))
        .offset(((params.page ?? 1) - 1) * (params.pageSize ?? 50)),
      this.db
        .select({ total: count() })
        .from(scripts)
        .where(whereClause),
    ]);

    return {
      items: (rows as Array<ScriptRow & ScriptListExtraFields>).map(
        (row: ScriptRow & ScriptListExtraFields) =>
          this.toScriptListItem(row),
      ),
      total: Number(totalResult[0]?.total ?? 0),
    };
  }

  async findOne(id: string, userId?: string): Promise<Script> {
    const conditions = [eq(scripts.id, id)];
    if (userId) {
      const isAdmin = await this.isAdmin();
      if (!isAdmin) {
        conditions.push(sql`(${scripts.createdBy}).user_id = ${userId}`);
      }
    }
    const rows: ScriptRow[] = await this.db
      .select()
      .from(scripts)
      .where(and(...conditions))
      .limit(1);

    if (rows.length === 0) {
      const exists = await this.db.select({ id: scripts.id }).from(scripts).where(eq(scripts.id, id)).limit(1);
      if (exists.length === 0) throw new NotFoundException('脚本不存在');
      throw new ForbiddenException('无权查看该脚本');
    }

    return this.toScript(rows[0]);
  }

  async matchScript(params: {
    productCode: string;
    market?: string;
    characterId?: string;
    userId?: string;
  }): Promise<MatchScriptResponse> {
    const { productCode, market, characterId, userId } = params;

    // 1. 读取产品信息
    const productRows = await this.db
      .select()
      .from(products)
      .where(eq(products.code, productCode))
      .limit(1);

    if (productRows.length === 0) {
      return {
        matched: false,
        reason: '产品不存在，无法匹配脚本',
        matchScore: 0,
      };
    }
    const product = transformProductRow(productRows[0]);

    const baseConditions: SQL[] = [eq(scripts.status, 'completed')];
    if (userId) {
      const isAdmin = await this.isAdmin();
      if (!isAdmin) {
        baseConditions.push(sql`(${scripts.createdBy}).user_id = ${userId}`);
      }
    }

    const now = Date.now();
    const DAY_MS = 24 * 60 * 60 * 1000;
    const shortVideoScore = product.shortVideoScore ?? 3;

    // 产品归一化品类（用于 category_norm 层级）
    const productNormKeys = this.productMatcherService.normalizeCategory(
      product.category || '',
    );

    // ===== 第 1-2 层：产品层 =====
    const productLevels: Array<{
      level: 'product_market' | 'product_only';
      conditions: SQL[];
      bonus: number;
    }> = [];

    productLevels.push({
      level: 'product_market',
      conditions: [
        ...baseConditions,
        eq(scripts.relatedProductCode, productCode),
        ...(market ? [eq(scripts.market, market)] : []),
      ],
      bonus: 0,
    });

    if (market) {
      productLevels.push({
        level: 'product_only',
        conditions: [
          ...baseConditions,
          eq(scripts.relatedProductCode, productCode),
        ],
        bonus: 0,
      });
    }

    for (const { level, conditions, bonus } of productLevels) {
      const result = await this.scoreAndPickBest({
        conditions,
        product,
        characterId,
        now,
        dayMs: DAY_MS,
        shortVideoScore,
        levelBonus: bonus,
      });
      if (!result) continue;
      return {
        matched: true,
        script: this.toScript(result.row),
        reason: this.buildMatchReason(level, result.score, result.count),
        matchScore: result.score,
        matchLevel: level,
      };
    }

    // ===== 第 3-4 层：细分类目精确相等 =====
    const categoryExactLevels: Array<{
      level: 'category_exact_market' | 'category_exact_only';
      conditions: SQL[];
      bonus: number;
    }> = [];

    categoryExactLevels.push({
      level: 'category_exact_market',
      conditions: [
        ...baseConditions,
        eq(scripts.category, product.category),
        ...(market ? [eq(scripts.market, market)] : []),
      ],
      bonus: 15,
    });

    if (market) {
      categoryExactLevels.push({
        level: 'category_exact_only',
        conditions: [
          ...baseConditions,
          eq(scripts.category, product.category),
        ],
        bonus: 15,
      });
    }

    for (const { level, conditions, bonus } of categoryExactLevels) {
      const result = await this.scoreAndPickBest({
        conditions,
        product,
        characterId,
        now,
        dayMs: DAY_MS,
        shortVideoScore,
        levelBonus: bonus,
      });
      if (!result) continue;
      return {
        matched: true,
        script: this.toScript(result.row),
        reason: this.buildMatchReason(level, result.score, result.count, {
          extra: `类目「${product.category}」精确相等`,
        }),
        matchScore: result.score,
        matchLevel: level,
      };
    }

    // ===== 第 5-6 层：大品类归一化兜底 =====
    if (productNormKeys.length > 0) {
      // 收集所有命中大品类的同义词，构建 ILIKE 条件
      const allSynonyms: string[] = [];
      for (const key of productNormKeys) {
        const syns = PRODUCT_MATCHER.CATEGORY_NORM[key]?.synonyms || [];
        allSynonyms.push(...syns);
      }

      if (allSynonyms.length > 0) {
        const categoryNormConditions = or(
          ...allSynonyms.map((syn: string) =>
            ilike(scripts.category, `%${escapeLikePattern(syn)}%`),
          ),
        );

        const categoryNormLevels: Array<{
          level: 'category_norm_market' | 'category_norm_only';
          conditions: SQL[];
          bonus: number;
        }> = [];

        categoryNormLevels.push({
          level: 'category_norm_market',
          conditions: [
            ...baseConditions,
            categoryNormConditions,
            ...(market ? [eq(scripts.market, market)] : []),
          ],
          bonus: 10,
        });

        if (market) {
          categoryNormLevels.push({
            level: 'category_norm_only',
            conditions: [
              ...baseConditions,
              categoryNormConditions,
            ],
            bonus: 10,
          });
        }

        const matchedLabels = productNormKeys
          .map((k) => PRODUCT_MATCHER.CATEGORY_NORM[k]?.label || k)
          .join('、');

        for (const { level, conditions, bonus } of categoryNormLevels) {
          const result = await this.scoreAndPickBest({
            conditions,
            product,
            characterId,
            now,
            dayMs: DAY_MS,
            shortVideoScore,
            levelBonus: bonus,
          });
          if (!result) continue;
          return {
            matched: true,
            script: this.toScript(result.row),
            reason: this.buildMatchReason(level, result.score, result.count, {
              extra: `大品类「${matchedLabels}」归一化匹配`,
            }),
            matchScore: result.score,
            matchLevel: level,
          };
        }
      }
    }

    // ===== 第 7-8 层：内容语义召回（最后兜底） =====
    const semanticResult = await this.tryContentSemanticMatch({
      baseConditions,
      product,
      market,
      characterId,
      now,
      dayMs: DAY_MS,
      shortVideoScore,
    });
    if (semanticResult) {
      return semanticResult;
    }

    return {
      matched: false,
      reason: '脚本库无匹配，建议AI生成',
      matchScore: 0,
    };
  }

  /**
   * 通用打分 & 挑最佳：在给定 SQL 条件下查脚本，按质量/来源/钩子/贴纸/CTA/新鲜度等打分
   * 返回最高分脚本行 + 总分 + 候选数量；无结果返回 null
   */
  private async scoreAndPickBest(params: {
    conditions: SQL[];
    product: Product;
    characterId?: string;
    now: number;
    dayMs: number;
    shortVideoScore: number;
    levelBonus: number;
    extraScorer?: (row: ScriptRow) => number;
  }): Promise<{ row: ScriptRow; score: number; count: number } | null> {
    const { conditions, product, characterId, now, dayMs, shortVideoScore, levelBonus, extraScorer } = params;

    const scriptRows: ScriptRow[] = await this.db
      .select()
      .from(scripts)
      .where(and(...conditions));

    if (scriptRows.length === 0) return null;

    const uniqueHookTypes = new Set(
      scriptRows.map((row: ScriptRow) => row.hookType).filter(Boolean),
    );

    const scored = scriptRows.map((row: ScriptRow) => {
      let score = levelBonus;

      if (row.quality === '优质') score += 20;
      if (row.source === 'ai' || row.source === 'manual') score += 10;
      else if (row.source === 'competitor') score += 5;

      if (shortVideoScore >= 4) score += 10;
      else if (shortVideoScore >= 3) score += 5;

      if (uniqueHookTypes.has(row.hookType)) score += 3;

      const sc = row.stickerConfig as Record<string, unknown> | undefined;
      if (sc && (sc.priceSticker || (sc.badges && Array.isArray(sc.badges) && sc.badges.length > 0) || (sc.bubbles && Array.isArray(sc.bubbles) && sc.bubbles.length > 0))) {
        score += 5;
      }

      if (row.callToAction && row.callToAction.trim().length > 0) score += 5;

      const createdAtMs = row.createdAt instanceof Date
        ? row.createdAt.getTime()
        : new Date(row.createdAt).getTime();
      const daysAgo = Math.floor((now - createdAtMs) / dayMs);
      if (daysAgo <= 0) score += 10;
      else if (daysAgo <= 7) score += 10 - daysAgo;
      else if (daysAgo <= 30) score += 3;
      else score += 1;

      if (characterId && row.characterId === characterId) score += 3;

      if (extraScorer) score += extraScorer(row);

      return { row, score };
    });

    scored.sort((a, b) => b.score - a.score);
    return { row: scored[0].row, score: scored[0].score, count: scriptRows.length };
  }

  /**
   * 构建匹配原因文案
   */
  private buildMatchReason(
    level: MatchLevel,
    score: number,
    count: number,
    opts?: { extra?: string; detail?: string },
  ): string {
    const levelLabels: Record<MatchLevel, string> = {
      product_market: '同产品同市场精确匹配',
      product_only: '同产品跨市场匹配',
      category_exact_market: '细分类目精确匹配·同市场',
      category_exact_only: '细分类目精确匹配·跨市场',
      category_norm_market: '大品类归一化匹配·同市场',
      category_norm_only: '大品类归一化匹配·跨市场',
      content_semantic_market: '内容语义召回·同市场',
      content_semantic_only: '内容语义召回·跨市场',
    };
    const parts: string[] = [levelLabels[level]];
    if (opts?.extra) parts.push(opts.extra);
    parts.push(`共找到 ${count} 个脚本，最高匹配分 ${score}`);
    if (opts?.detail) parts.push(opts.detail);
    return parts.join('，');
  }

  /**
   * 内容语义召回层：从脚本库全量候选中按词元重合度打分排序
   * 前三层级都为空时才调用，阈值 ≥ 20 分（总分 50）
   */
  private async tryContentSemanticMatch(params: {
    baseConditions: SQL[];
    product: Product;
    market?: string;
    characterId?: string;
    now: number;
    dayMs: number;
    shortVideoScore: number;
  }): Promise<MatchScriptResponse | null> {
    const { baseConditions, product, market, characterId, now, dayMs, shortVideoScore } = params;

    // 加载候选脚本（限制数量避免性能问题）
    const candidateRows: ScriptRow[] = await this.db
      .select()
      .from(scripts)
      .where(and(...baseConditions))
      .limit(200);

    if (candidateRows.length === 0) return null;

    // 产品侧三类词元：卖点 / 受众痛点 / 场景类目
    const productSellingTokens = this.productMatcherService.extractFeatureTokens([
      ...(product.sellingPoints || []),
      product.uniqueSellingPoint || '',
    ]);
    const productAudienceTokens = this.productMatcherService.extractFeatureTokens([
      product.painPoints || '',
      product.targetAudience || '',
    ]);
    const productScenarioTokens = this.productMatcherService.extractFeatureTokens([
      product.material || '',
      product.category || '',
      product.recommendedScene || '',
      product.description || '',
    ]);

    const SEMANTIC_THRESHOLD = 20;
    const SEMANTIC_MAX = 50; // 25 + 15 + 10
    const SEMANTIC_BONUS_MAX = 15;

    interface ScoredScript {
      row: ScriptRow;
      semanticScore: number;
      baseScore: number;
      totalScore: number;
      matchedSelling: string[];
      matchedAudience: string[];
      matchedScenario: string[];
    }

    const scored: ScoredScript[] = [];

    for (const row of candidateRows) {
      // 从脚本抽取所有文本内容
      const scriptTexts: string[] = [
        row.title || '',
        row.description || '',
        row.fullNarration || '',
        row.beforeAfter || '',
        row.callToAction || '',
      ];
      const shots = row.shots as ScriptShot[] | undefined;
      if (shots && Array.isArray(shots)) {
        for (const shot of shots) {
          if (shot.description) scriptTexts.push(shot.description);
          if (shot.dialogueOriginal) scriptTexts.push(shot.dialogueOriginal);
          if (shot.dialogueChinese) scriptTexts.push(shot.dialogueChinese);
        }
      }

      const scriptTokens = this.productMatcherService.extractFeatureTokens(scriptTexts);

      // 三部分打分
      const sellingResult = this.productMatcherService.computeTokenOverlapScore(
        scriptTokens,
        productSellingTokens,
        25,
      );
      const audienceResult = this.productMatcherService.computeTokenOverlapScore(
        scriptTokens,
        productAudienceTokens,
        15,
      );
      const scenarioResult = this.productMatcherService.computeTokenOverlapScore(
        scriptTokens,
        productScenarioTokens,
        10,
      );

      const semanticScore = sellingResult.score + audienceResult.score + scenarioResult.score;

      // 阈值过滤
      if (semanticScore < SEMANTIC_THRESHOLD) continue;

      // 基础质量分（复用原打分逻辑的一部分）
      let baseScore = 0;
      if (row.quality === '优质') baseScore += 20;
      if (row.source === 'ai' || row.source === 'manual') baseScore += 10;
      else if (row.source === 'competitor') baseScore += 5;
      if (shortVideoScore >= 4) baseScore += 10;
      else if (shortVideoScore >= 3) baseScore += 5;
      const sc = row.stickerConfig as Record<string, unknown> | undefined;
      if (sc && (sc.priceSticker || (sc.badges && Array.isArray(sc.badges) && sc.badges.length > 0) || (sc.bubbles && Array.isArray(sc.bubbles) && sc.bubbles.length > 0))) {
        baseScore += 5;
      }
      if (row.callToAction && row.callToAction.trim().length > 0) baseScore += 5;
      const createdAtMs = row.createdAt instanceof Date
        ? row.createdAt.getTime()
        : new Date(row.createdAt).getTime();
      const daysAgo = Math.floor((now - createdAtMs) / dayMs);
      if (daysAgo <= 0) baseScore += 10;
      else if (daysAgo <= 7) baseScore += 10 - daysAgo;
      else if (daysAgo <= 30) baseScore += 3;
      else baseScore += 1;
      if (characterId && row.characterId === characterId) baseScore += 3;

      // 语义分映射到 bonus：0-15 分（线性）
      const semanticBonus = Math.round((semanticScore / SEMANTIC_MAX) * SEMANTIC_BONUS_MAX);

      scored.push({
        row,
        semanticScore,
        baseScore,
        totalScore: baseScore + semanticBonus,
        matchedSelling: sellingResult.matchedTokens,
        matchedAudience: audienceResult.matchedTokens,
        matchedScenario: scenarioResult.matchedTokens,
      });
    }

    if (scored.length === 0) return null;

    // 同市场优先，再按总分排序
    scored.sort((a, b) => {
      if (market) {
        const aMarket = a.row.market === market ? 1 : 0;
        const bMarket = b.row.market === market ? 1 : 0;
        if (aMarket !== bMarket) return bMarket - aMarket;
      }
      return b.totalScore - a.totalScore;
    });

    const best = scored[0];
    const isMarketMatch = market ? best.row.market === market : true;
    const level: MatchLevel = isMarketMatch ? 'content_semantic_market' : 'content_semantic_only';

    const detailParts: string[] = [];
    if (best.matchedSelling.length > 0) {
      detailParts.push(`卖点重合 ${best.matchedSelling.slice(0, 3).join('、')}`);
    }
    if (best.matchedAudience.length > 0) {
      detailParts.push(`人群痛点重合 ${best.matchedAudience.slice(0, 2).join('、')}`);
    }
    if (best.matchedScenario.length > 0) {
      detailParts.push(`场景类目重合 ${best.matchedScenario.slice(0, 2).join('、')}`);
    }

    return {
      matched: true,
      script: this.toScript(best.row),
      reason: this.buildMatchReason(level, best.totalScore, scored.length, {
        extra: `语义得分 ${best.semanticScore}/${SEMANTIC_MAX}`,
        detail: detailParts.join('；'),
      }),
      matchScore: best.totalScore,
      matchLevel: level,
    };
  }

  async generateNextCode(): Promise<string> {
    const rows: { code: string }[] = await this.db
      .select({ code: scripts.code })
      .from(scripts)
      .where(sql`${scripts.code} ~ '^SCRIPT-\\d+$'`)
      .orderBy(sql`substring(${scripts.code}, '\\d+')::int DESC`)
      .limit(1);

    const lastCode = rows[0]?.code;
    if (!lastCode) return 'SCRIPT-001';
    const match = lastCode.match(/SCRIPT-(\d+)/);
    const nextNum = match ? parseInt(match[1], 10) + 1 : 1;
    return `SCRIPT-${String(nextNum).padStart(3, '0')}`;
  }

  private async normalizeCategory(category: string): Promise<string> {
    const trimmed = category.trim();
    if (!trimmed) return '';

    const allCategories: { name: string }[] = await this.db
      .select({ name: categories.name })
      .from(categories);

    const exact = allCategories.find((c) => c.name === trimmed);
    if (exact) return exact.name;

    const lower = trimmed.toLowerCase();
    const prefixMatch = allCategories.find(
      (c) =>
        trimmed.startsWith(c.name) ||
        c.name.startsWith(trimmed) ||
        c.name.toLowerCase().includes(lower) ||
        lower.includes(c.name.toLowerCase()),
    );
    if (prefixMatch) return prefixMatch.name;

    return trimmed;
  }

  async fission(dto: FissionScriptDto, userId: string) {
    return this.scriptsFissionService.fission(dto, userId);
  }

  async create(dto: CreateScriptDto, userId: string, autoAnalyzeCategory = true): Promise<Script> {
    const code = dto.code && dto.code.trim()
      ? dto.code
      : await this.generateNextCode();

    const normalizedCategory = await this.normalizeCategory(dto.category);

    const insertValues: typeof scripts.$inferInsert = {
      code,
      source: dto.source,
      category: normalizedCategory,
      market: dto.market,
      duration: dto.duration ?? '',
      hookType: dto.hookType ?? '',
      quality: dto.quality ?? '普通',
      masterStructure: dto.masterStructure ?? {},
      localization: dto.localization ?? {},
      beforeAfter: dto.beforeAfter ?? '',
      shots: dto.shots ?? [],
      fullNarration: dto.fullNarration ?? '',
      negativePrompts: dto.negativePrompts ?? [],
      callToAction: dto.callToAction ?? '',
      stickerConfig: dto.stickerConfig ?? {},
      relatedProductCode: dto.relatedProductCode || null,
      referenceVideo: dto.referenceVideo ?? '',
      referenceVideoUrl: dto.referenceVideoUrl ?? '',
      characterId: dto.characterId || null,
      characterName: dto.characterName ?? '',
      title: dto.title ?? '',
      description: dto.description ?? '',
      status: dto.status ?? 'completed',
      publishTitle: '',
      publishCaption: '',
      publishGenError: '',
      createdBy: userId,
      updatedBy: userId,
    };

    let rows: ScriptRow[];
    try {
      rows = await this.db
        .insert(scripts)
        .values(insertValues)
        .returning();
    } catch (error) {
      if (extractPostgresErrorCode(error) === PG_UNIQUE_VIOLATION) {
        throw new ConflictException('脚本编号已存在');
      }
      throw error;
    }

    const result = this.toScript(rows[0]);
    void this.operationLogService.create({
      module: '脚本库',
      action: dto.source === 'ai' ? 'AI生成脚本' : '新增',
      targetType: '脚本',
      targetCode: result.code,
      targetName: `脚本 ${result.code}`,
      detail: dto.source === 'ai'
        ? `AI生成脚本「${result.code}」`
        : `新增脚本「${result.code}」（${dto.source}来源）`,
      status: 'success',
      operatorId: userId,
    });

    // 异步触发品类适配分析（不阻塞返回，失败不影响主流程）
    if (autoAnalyzeCategory && result.status === 'completed') {
      void this.scriptCategoryFitService.analyzeAndSave(result.id).catch((err: unknown) => {
        this.logger.warn(
          `脚本 ${result.code} 异步品类分析失败: ${err instanceof Error ? err.message : String(err)}`,
        );
      });
    }

    return result;
  }

  async update(
    id: string,
    dto: UpdateScriptDto,
    userId: string,
  ): Promise<Script> {
    const isAdmin = await this.isAdmin();
    if (!isAdmin) {
      const existing = await this.db
        .select({ id: scripts.id })
        .from(scripts)
        .where(and(
          eq(scripts.id, id),
          sql`(${scripts.createdBy}).user_id = ${userId}`,
        ))
        .limit(1);
      if (existing.length === 0) {
        const exists = await this.db.select({ id: scripts.id }).from(scripts).where(eq(scripts.id, id)).limit(1);
        if (exists.length === 0) throw new NotFoundException('脚本不存在');
        throw new ForbiddenException('无权修改该脚本');
      }
    }

    const patch: Partial<typeof scripts.$inferInsert> = {};

    if (dto.code !== undefined) patch.code = dto.code;
    if (dto.source !== undefined) patch.source = dto.source;
    if (dto.category !== undefined)
      patch.category = await this.normalizeCategory(dto.category);
    if (dto.market !== undefined) patch.market = dto.market;
    if (dto.duration !== undefined) patch.duration = dto.duration;
    if (dto.hookType !== undefined) patch.hookType = dto.hookType;
    if (dto.quality !== undefined) patch.quality = dto.quality;
    if (dto.masterStructure !== undefined)
      patch.masterStructure = dto.masterStructure;
    if (dto.localization !== undefined)
      patch.localization = dto.localization;
    if (dto.beforeAfter !== undefined) patch.beforeAfter = dto.beforeAfter;
    if (dto.shots !== undefined) patch.shots = dto.shots;
    if (dto.fullNarration !== undefined) patch.fullNarration = dto.fullNarration;
    if (dto.negativePrompts !== undefined)
      patch.negativePrompts = dto.negativePrompts;
    if (dto.relatedProductCode !== undefined)
      patch.relatedProductCode = dto.relatedProductCode;
    if (dto.referenceVideo !== undefined)
      patch.referenceVideo = dto.referenceVideo;
    if (dto.referenceVideoUrl !== undefined)
      patch.referenceVideoUrl = dto.referenceVideoUrl;
    if (dto.title !== undefined) patch.title = dto.title;
    if (dto.description !== undefined) patch.description = dto.description;
    if (dto.status !== undefined) patch.status = dto.status;
    if ((dto as { callToAction?: string }).callToAction !== undefined)
      patch.callToAction = (dto as { callToAction?: string }).callToAction;
    if ((dto as { stickerConfig?: Record<string, unknown> }).stickerConfig !== undefined)
      patch.stickerConfig = (dto as { stickerConfig?: Record<string, unknown> }).stickerConfig;

    patch.updatedBy = userId;

    let rows: ScriptRow[];
    try {
      rows = await this.db
        .update(scripts)
        .set(patch)
        .where(eq(scripts.id, id))
        .returning();
    } catch (error) {
      if (extractPostgresErrorCode(error) === PG_UNIQUE_VIOLATION) {
        throw new ConflictException('脚本编号已存在');
      }
      throw error;
    }

    if (rows.length === 0) {
      throw new NotFoundException('脚本不存在');
    }

    const result = this.toScript(rows[0]);
    void this.operationLogService.create({
      module: '脚本库',
      action: '编辑',
      targetType: '脚本',
      targetCode: result.code,
      targetName: `脚本 ${result.code}`,
      detail: `编辑脚本「${result.code}」`,
      status: 'success',
      operatorId: userId,
    });

    return result;
  }

  async remove(id: string, operatorId: string): Promise<{ success: true }> {
    const isAdmin = await this.isAdmin();
    const whereConditions = [eq(scripts.id, id)];
    if (!isAdmin) {
      whereConditions.push(sql`(${scripts.createdBy}).user_id = ${operatorId}`);
    }
    const scriptRows = await this.db
      .select({ code: scripts.code })
      .from(scripts)
      .where(and(...whereConditions));

    if (scriptRows.length === 0) {
      const exists = await this.db.select({ id: scripts.id }).from(scripts).where(eq(scripts.id, id)).limit(1);
      if (exists.length === 0) throw new NotFoundException('脚本不存在');
      throw new ForbiddenException('无权删除该脚本');
    }

    const deleted = await this.db
      .delete(scripts)
      .where(eq(scripts.id, id))
      .returning({ id: scripts.id, code: scripts.code });

    if (deleted.length === 0) {
      throw new NotFoundException('脚本不存在');
    }

    void this.operationLogService.create({
      module: '脚本库',
      action: '删除',
      targetType: '脚本',
      targetCode: deleted[0].code,
      targetName: `脚本 ${deleted[0].code}`,
      detail: `删除脚本「${deleted[0].code}」`,
      status: 'success',
      operatorId,
    });

    return { success: true };
  }

  private async checkScriptReferences(
    code: string,
    id: string,
  ): Promise<{
    videoTasks: number;
    finalVideos: number;
    characters: number;
    consistencyChecks: number;
    total: number;
  }> {
    const [
      videoTasksCount,
      finalVideosCount,
      charactersCount,
      consistencyChecksCount,
    ] = await Promise.all([
      this.db
        .select({ count: count() })
        .from(videoTasks)
        .where(eq(videoTasks.scriptCode, code))
        .then((r) => r[0]?.count ?? 0),
      this.db
        .select({ count: count() })
        .from(finalVideos)
        .where(eq(finalVideos.scriptCode, code))
        .then((r) => r[0]?.count ?? 0),
      this.db
        .select({ count: count() })
        .from(characters)
        .where(eq(characters.relatedScriptCode, code))
        .then((r) => r[0]?.count ?? 0),
      this.db
        .select({ count: count() })
        .from(consistencyChecks)
        .where(eq(consistencyChecks.scriptId, id))
        .then((r) => r[0]?.count ?? 0),
    ]);

    const total = videoTasksCount + finalVideosCount
      + charactersCount + consistencyChecksCount;

    return {
      videoTasks: videoTasksCount,
      finalVideos: finalVideosCount,
      characters: charactersCount,
      consistencyChecks: consistencyChecksCount,
      total,
    };
  }



  private buildMarketPrompt(market: string): {
    marketLabel: string;
    targetLanguage: string;
    subtitleLanguage: string;
    nationality: string;
    isNonChinese: boolean;
    lines: string[];
  } {
    const effectiveMarket = resolveMarket(market);
    const targetLanguage = MARKET_LANGUAGES[effectiveMarket];
    const marketLabel = MARKET_LABELS[effectiveMarket];
    const isNonChinese = targetLanguage !== '中文';
    const subtitleLanguage = targetLanguage;
    const nationalityMap: Record<string, string> = {
      vn: '越南',
      th: '泰国',
      id: '印度尼西亚',
      en: '英语国家',
    };
    const nationality = nationalityMap[effectiveMarket] ?? marketLabel;
    return {
      marketLabel,
      targetLanguage,
      subtitleLanguage,
      nationality,
      isNonChinese,
      lines: [
        `【国家块】`,
        `- 目标市场：${marketLabel}`,
        `- 旁白语言：${targetLanguage}`,
        `- 字幕语言：${subtitleLanguage}`,
        `- 人物国籍：${nationality}`,
      ],
    };
  }

  private async buildCharacterPrompt(characterId: string | undefined): Promise<string[]> {
    if (!characterId) return [];

    const charRows = await this.db
      .select()
      .from(characters)
      .where(eq(characters.id, characterId))
      .limit(1);
    if (charRows.length === 0) {
      throw new BadRequestException('指定的人物不存在');
    }
    const char = charRows[0];
    const lines: string[] = ['【人物形象】'];
    lines.push(`人物名称：${char.name}`);

    // character_profile 列已在 DB，schema 待生成同步
    const charRecord = char as Record<string, unknown>;
    const profileRaw = charRecord.characterProfile;
    const profile = (profileRaw as Record<string, unknown> | undefined) ?? {};
    const hasProfile = Object.keys(profile).some(
      (k: string) => {
        const v = profile[k];
        if (Array.isArray(v)) return v.length > 0;
        return v !== undefined && v !== null && v !== '';
      },
    );

    if (hasProfile) {
      const profileParts: string[] = [];
      if (typeof profile.age === 'string' && profile.age) profileParts.push(`年龄：${profile.age}`);
      if (typeof profile.gender === 'string' && profile.gender) profileParts.push(`性别：${profile.gender}`);
      if (typeof profile.ethnicity === 'string' && profile.ethnicity) profileParts.push(`种族/肤色：${profile.ethnicity}`);
      if (typeof profile.height === 'string' && profile.height) profileParts.push(`身高：${profile.height}`);
      if (typeof profile.bodyType === 'string' && profile.bodyType) profileParts.push(`体型：${profile.bodyType}`);
      if (typeof profile.hairStyle === 'string' && profile.hairStyle) profileParts.push(`发型：${profile.hairStyle}`);
      if (typeof profile.hairColor === 'string' && profile.hairColor) profileParts.push(`发色：${profile.hairColor}`);
      if (typeof profile.occupation === 'string' && profile.occupation) profileParts.push(`职业：${profile.occupation}`);
      if (typeof profile.outfit === 'string' && profile.outfit) profileParts.push(`穿着风格：${profile.outfit}`);
      if (typeof profile.vibe === 'string' && profile.vibe) profileParts.push(`气质风格：${profile.vibe}`);
      if (Array.isArray(profile.features) && profile.features.length > 0) {
        profileParts.push(`面部特征：${profile.features.join('、')}`);
      }
      if (profileParts.length > 0) {
        lines.push(`形象描述（结构化）：${profileParts.join('；')}`);
      }
      // description 作兜底补充
      if (char.description && char.description.trim()) {
        lines.push(`补充描述：${char.description}`);
      }
    } else {
      lines.push(`形象描述：${char.description}`);
    }

    if (char.styleTags && char.styleTags.length > 0) {
      lines.push(`风格标签：${char.styleTags.join('、')}`);
    }
    if (char.vibe && char.vibe.trim() && !hasProfile) {
      lines.push(`气质：${char.vibe}`);
    }
    if (char.featureDescription && char.featureDescription.trim()) {
      lines.push(`特征描述：${char.featureDescription}`);
    }
    lines.push('');
    lines.push('要求：脚本中所有出现人物的镜头，画面描述要贴合该人物的外貌、年龄、体态、穿着风格和气质；台词的语气、口吻也应与该人物的设定一致。');
    return lines;
  }

  private buildScriptTaskPrompt(
    productInfoText: string,
    additionalRequirements?: string,
    isNonChinese?: boolean,
    targetLanguage?: string,
    targetMarketLabel?: string,
  ): string[] {
    const lang = targetLanguage ?? '越南语';
    const marketLabel = targetMarketLabel ?? '越南';
    const nonChinese = isNonChinese ?? true;

    const chineseRequirements = nonChinese
      ? [
        `口播（dialogueOriginal）、字幕（subtitle）、完整旁白（fullNarration）使用${lang}；脚本结构说明（overallStructure/description/hookType等元信息）和 dialogueChinese 字段使用中文。`,
        '跨境电商短视频带货风格，节奏明快、卖点清晰。',
        `钩子类型从以下选项中选择最适合的一个：效果展示开场、痛点开场、对比开场、人物证言、奇观演示开场、创意换装开场、街头奇观开场、超现实悬浮开场、时间定格开场、节奏周货开场、其他。`,
        '分镜脚本要具体可执行，每个镜头包含画面描述、对话/旁白、字幕内容。',
        '【开头类型多样化要求】根据产品类目和目标人群选择最合适的开场方式，不要每个脚本都用同一种开场公式。可选用类型（选择最贴合的1-2种）：1.生活场景引入——从有共鸣的日常场景切入；2.产品特写开场——先展示产品质感和品质细节；3.人物状态开场——人物佩戴/使用后展示效果；4.前后对比开场——先展示反差效果；5.悬念提问开场——用好奇心问题引发思考；6.创意演示开场——用动作/效果演示开场；7.痛点开场——直击共同困扰（仅在痛点强烈时使用）；8.价格惊喜开场——用震撼价格价值开场（仅适用于低价单品）。重要：开场必须自然有创意，不能公式化或模板化，开场类型要匹配产品最强的卖点角度。',
      ]
      : [
        `请全部使用${lang}输出（旁白、对话、字幕均为${lang}）。`,
        '跨境电商短视频带货风格，节奏明快、卖点清晰。',
        `钩子类型从以下选项中选择最适合的一个：效果展示开场、痛点开场、对比开场、人物证言、奇观演示开场、创意换装开场、街头奇观开场、超现实悬浮开场、时间定格开场、节奏周货开场、其他。`,
        '分镜脚本要具体可执行，每个镜头包含画面描述、对话/旁白、字幕内容。',
        '【开头类型多样化要求】根据产品类目和目标人群选择最合适的开场方式，不要每个脚本都用同一种开场公式。可选用类型（选择最贴合的1-2种）：1.生活场景引入——从有共鸣的日常场景切入；2.产品特写开场——先展示产品质感和品质细节；3.人物状态开场——人物佩戴/使用后展示效果；4.前后对比开场——先展示反差效果；5.悬念提问开场——用好奇心问题引发思考；6.创意演示开场——用动作/效果演示开场；7.痛点开场——直击共同困扰（仅在痛点强烈时使用）；8.价格惊喜开场——用震撼价格价值开场（仅适用于低价单品）。重要：开场必须自然有创意，不能公式化或模板化，开场类型要匹配产品最强的卖点角度。',
      ];
    if (additionalRequirements) {
      chineseRequirements.push(additionalRequirements);
    }

    return [
      '【镜头数量】典型4-8个镜头，根据内容需要灵活调整，不做硬性约束。',
      '',
      '【附加要求】',
      ...chineseRequirements,
      '',
      '## Opening Hook Diversity Requirements',
      'Choose the most suitable opening type based on the product category and target audience. Do NOT use the same opening formula for every script. Available types (pick 1-2 that fit best):',
      '1. Life scene intro - start with a relatable daily life scenario',
      '2. Product close-up - open with product texture and quality details',
      '3. Character status - open with the character wearing/using and showing effect',
      '4. Before/after comparison - show contrast effect first',
      '5. Suspense question - open with a curious question that makes viewers think',
      '6. Creative demonstration - open with an action/effect demonstration',
      '7. Pain point - address a common frustration (use only when pain is strong)',
      '8. Price surprise - open with shocking price value (use only for low-price items)',
      '',
      'Important: The opening must feel natural and creative, not formulaic or templated. Match the opening type to the product\'s strongest selling angle.',
      '',
      '【输出要求】',
      '请以 JSON 对象形式输出脚本，包含以下字段：',
      '- title：脚本标题（中文，一句话概括脚本核心创意）',
      '- description：脚本描述（中文，2-3句话说明这个脚本讲什么、适合什么类型产品）',
      '- hookType：钩子类型（字符串）',
      '- overallStructure：整体结构（字符串）',
      '- shotCount：镜头数量（字符串）',
      '- lensLanguage：镜头语言（字符串）',
      '- transitionStyle：转场风格（字符串）',
      '- bgmStyle：BGM风格（字符串）',
      '- narrationLanguage：旁白语言（字符串，与国家块设定一致）',
      '- subtitleLanguage：字幕语言（字符串，与国家块设定一致）',
      '- nationality：人物国籍（字符串，与国家块设定一致）',
      '- characterSetting：人物形象设定（字符串，外貌/身材/穿着/气质/性格，不含国籍、不含语言）',
      '- sceneStyle：场景风格（字符串）',
      '- voiceTimbre：配音音色（字符串）',
      '- subtitleStyle：字幕视觉背景风格，可选值 simple（纯白字+黑描边，默认）或 darkbg（深色半透明底条+白字）',
      '- subtitleAnimation：字幕入场动画，可选值 fade（淡入淡出，默认）、pop（弹出弹性缩放）、typewriter（打字机逐字出现）',
      '- speechRate：语速（字符串）',
      '- highlights：脚本中的重点关键词数组（2-5个字符串），用于字幕高亮显示',
      '- beforeAfter：前后对比描述（字符串）',
      '- kenBurns：是否开启 Ken Burns 缓慢推拉镜头效果，true 或 false，默认 true',
      '- callToAction：视频结尾简短自然的互动引导句子，鼓励点赞、评论、收藏或分享。语气随意亲切，不要太像销售。仅1句话，10-20个词。',
      '- stickerConfig：贴纸配置对象，包含视频贴纸建议：',
      '  - priceSticker: 可选 { text: string, position: string } - 价格展示贴纸（如 "GIÁ CHỈ 99K"），position: "top-left" | "top-right"',
      '  - badges: 可选数组，每项 { text, position, startFrame, durationFrames } - 促销徽章（如 "LIMITED", "HOT"），position 同上',
      '  - bubbles: 可选数组，每项 { text, position, startFrame, durationFrames } - 卖点语音气泡，在相关镜头出现',
      '  所有贴纸文字使用目标市场语言。',
      '- shots：分镜数组，每个镜头包含 shotNo、duration、shotType、shotAngle、transition、description、dialogueOriginal、dialogueChinese、subtitle',
      nonChinese
        ? '说明：shotAngle 为镜头角度（特写/中景/全景/正面/侧面/背面等）；transition 为转场方式（硬切/淡入淡出/叠化/缩放/左推等）；dialogueOriginal 为目标语言口播原文，dialogueChinese 为对应的中文翻译对照，subtitle 为目标语言字幕。'
        : '说明：shotAngle 为镜头角度（特写/中景/全景/正面/侧面/背面等）；transition 为转场方式（硬切/淡入淡出/叠化/缩放/左推等）。',
      '- fullNarration：完整旁白文案（字符串）',
      '- negativePrompts：负面提示词数组（字符串数组）',
    ];
  }

  private buildProductInfoText(product: Product): string {
    const sellingPointsText = product.sellingPoints.length > 0
      ? product.sellingPoints.join('；')
      : '暂无';
    const lines: string[] = [
      `【产品名称】${product.name || '暂无'}`,
      `【产品类目】${product.category || '暂无'}`,
    ];
    const categoryFocus = product.category
      ? getCategorySellingFocus(product.category)
      : '';
    if (categoryFocus) {
      lines.push(`【分类话术侧重】${categoryFocus}`);
    }
    lines.push(
      `【核心卖点】${sellingPointsText}`,
      `【目标受众】${product.targetAudience || '暂无'}`,
      `【人群痛点】${product.painPoints || '暂无'}`,
      `【差异化卖点】${product.uniqueSellingPoint || '暂无'}`,
      `【材质】${product.material || '暂无'}`,
      `【尺寸规格重量】${product.sizeSpec || '暂无'}`,
      `【推荐拍摄场景】${product.recommendedScene || '暂无'}`,
      `【开头钩子类型】${product.hookType || '暂无'}`,
      `【使用方法】${product.howToUse || '暂无'}`,
      `【产品描述】${product.description || '暂无'}`,
      `【负面约束/禁忌】${product.negativeConstraints || '暂无'}`,
    );
    return lines.join('\n');
  }

  private buildAnalysisContext(structure: Record<string, unknown>): string {
    const lines: string[] = [];
    if (structure.hookType) lines.push(`钩子类型：${structure.hookType}`);
    if (structure.overallStructure) lines.push(`整体结构：${structure.overallStructure}`);
    if (structure.shotCount) lines.push(`镜头数量：${structure.shotCount}`);
    if (structure.lensLanguage) lines.push(`镜头语言：${structure.lensLanguage}`);
    if (structure.transitionStyle) lines.push(`转场风格：${structure.transitionStyle}`);
    if (structure.bgmStyle) lines.push(`BGM风格：${structure.bgmStyle}`);
    if (structure.dialogueStyle) lines.push(`口播风格：${structure.dialogueStyle}`);
    if (structure.pacing) lines.push(`整体节奏：${structure.pacing}`);
    if (structure.callToAction) lines.push(`行动号召：${structure.callToAction}`);
    if (Array.isArray(structure.sellingPoints) && structure.sellingPoints.length > 0) {
      lines.push(`原视频卖点顺序：`);
      (structure.sellingPoints as string[]).forEach((sp: string, i: number) => {
        lines.push(`  ${i + 1}. ${sp}`);
      });
    }
    if (Array.isArray(structure.painPoints) && structure.painPoints.length > 0) {
      lines.push(`原视频痛点切入：${(structure.painPoints as string[]).join('；')}`);
    }
    if (Array.isArray(structure.keyMoments) && structure.keyMoments.length > 0) {
      lines.push(`关键记忆点：${(structure.keyMoments as string[]).join('；')}`);
    }
    if (Array.isArray(structure.shots) && structure.shots.length > 0) {
      lines.push('');
      lines.push('原视频分镜拆解：');
      (structure.shots as Array<Record<string, unknown>>).forEach((shot: Record<string, unknown>, i: number) => {
        lines.push(`  镜头 ${i + 1}（${shot.shotType || '未知'}，${shot.duration || '-'}秒）：${shot.description || ''}`);
        if (shot.dialogueChinese) lines.push(`    口播：${shot.dialogueChinese}`);
        if (shot.subtitle) lines.push(`    字幕：${shot.subtitle}`);
      });
    }
    if (structure.fullNarration) lines.push(`\n完整口播文案：\n${structure.fullNarration}`);
    const asrResult = structure.asrResult as AsrResult | undefined;
    if (structure.narrationOriginal) lines.push(`\n原视频口播原文：\n${structure.narrationOriginal}`);
    if (structure.narrationChinese) lines.push(`\n原视频口播中文对照：\n${structure.narrationChinese}`);
    if (asrResult?.language) {
      lines.push(`\n口播语言检测：${asrResult.language}`);
      if (asrResult.segments && asrResult.segments.length > 0) {
        lines.push('分时段口播：');
        asrResult.segments.forEach((seg) => {
          lines.push(`  [${seg.start.toFixed(1)}s - ${seg.end.toFixed(1)}s] ${seg.text}`);
        });
      }
    }
    lines.push('');
    lines.push('请在保持上述爆款创意结构、节奏和卖点顺序的基础上，为新产品适配生成专属脚本。将原视频的卖点替换为新产品的卖点，画面描述替换为与新产品相关的场景，口播文案重新组织但保持原有的节奏和语气。');
    return lines.join('\n');
  }

  async generateScript(
    productId: string,
    additionalRequirements?: string,
    operatorId?: string,
    characterId?: string,
    market?: string,
  ): Promise<GenerateScriptResponse> {
    const isAdmin = await this.isAdmin();
    const productConditions = [eq(products.id, productId)];
    if (!isAdmin && operatorId) {
      productConditions.push(sql`(${products.createdBy}).user_id = ${operatorId}`);
    }
    const productRows = await this.db
      .select()
      .from(products)
      .where(and(...productConditions))
      .limit(1);

    if (productRows.length === 0) {
      const exists = await this.db.select({ id: products.id }).from(products).where(eq(products.id, productId)).limit(1);
      if (exists.length === 0) throw new NotFoundException('产品不存在');
      throw new ForbiddenException('无权使用该产品生成脚本');
    }

    const product: Product = transformProductRow(productRows[0]);

    try {
      const { result: scriptResult, providerInfo } = await this.doGenerateScript(
        product,
        additionalRequirements,
        market,
        characterId,
      );

      let boundCharacterId: string | undefined;
      let boundCharacterName: string | undefined;

      if (characterId) {
        const charRows = await this.db
          .select({ id: characters.id, name: characters.name, market: characters.market })
          .from(characters)
          .where(eq(characters.id, characterId))
          .limit(1);
        if (charRows.length === 0) {
          throw new BadRequestException('指定的人物不存在');
        }
        boundCharacterId = charRows[0].id;
        boundCharacterName = charRows[0].name;

        // 市场一致性校验（仅 warn，不阻止生成）
        const effectiveMarket = resolveMarket(market);
        if (charRows[0].market && charRows[0].market !== effectiveMarket) {
          this.logger.warn(
            `人物市场(${charRows[0].market})与脚本市场(${effectiveMarket})不一致，以脚本市场为准生成旁白和字幕语言`,
          );
        }
      }

      const code = await this.generateNextCode();

      const insertValues: typeof scripts.$inferInsert = {
        code,
        source: 'ai',
        category: scriptResult.category,
        market: scriptResult.market,
        duration: scriptResult.duration,
        hookType: scriptResult.hookType,
        quality: scriptResult.quality,
        masterStructure: normalizeMasterStructure(scriptResult.masterStructure),
        localization: normalizeLocalization(scriptResult.localization),
        beforeAfter: scriptResult.beforeAfter,
        shots: normalizeScriptShots(scriptResult.shots),
        fullNarration: scriptResult.fullNarration,
        negativePrompts: scriptResult.negativePrompts,
        callToAction: scriptResult.callToAction ?? '',
        stickerConfig: (scriptResult.stickerConfig ?? {}) as Record<string, unknown>,
        relatedProductCode: scriptResult.relatedProductCode ?? '',
        referenceVideo: scriptResult.referenceVideo ?? '',
        referenceVideoUrl: scriptResult.referenceVideoUrl ?? '',
        title: scriptResult.title ?? '',
        description: scriptResult.description ?? '',
        status: 'completed',
        publishTitle: '',
        publishCaption: '',
        publishGenError: '',
        characterId: boundCharacterId ?? null,
        characterName: boundCharacterName ?? '',
        createdBy: operatorId,
        updatedBy: operatorId,
      };

      const [inserted] = await this.db.insert(scripts).values(insertValues).returning({ id: scripts.id });
      const scriptId = inserted?.id ?? '';

      if (!characterId && product) {
        try {
          const autoChar = await this.autoCreateCharacter(
            productRows[0],
            scriptResult,
            operatorId ?? '',
          );
          boundCharacterId = autoChar.id;
          boundCharacterName = autoChar.name;
          await this.db
            .update(scripts)
            .set({
              characterId: autoChar.id,
              characterName: autoChar.name,
            })
            .where(eq(scripts.code, code));
        } catch (autoErr) {
          const autoMsg = autoErr instanceof Error ? autoErr.message : String(autoErr);
          this.logger.warn(`AI自动建档失败，脚本已生成但未绑定人物: ${autoMsg}`);
          void this.operationLogService.create({
            module: '人物形象库',
            action: 'AI自动建档',
            targetType: '人物',
            targetCode: code,
            targetName: 'AI人物',
            detail: `AI自动建档失败：${autoMsg}`,
            status: 'failed',
            errorMessage: autoMsg,
            operatorId,
          });
        }
      }

      const detailParts = [`AI为产品「${product.name}」（${product.code}）生成脚本`];
      if (boundCharacterName) {
        detailParts.push(`；绑定人物：${boundCharacterName}`);
      }
      detailParts.push(`；${providerInfo}`);

      void this.operationLogService.create({
        module: '脚本库',
        action: 'AI生成脚本',
        targetType: '产品',
        targetCode: product.code,
        targetName: product.name,
        detail: detailParts.join(''),
        status: 'success',
        operatorId,
      });

      // 异步触发品类适配分析（不阻塞返回，失败不影响主流程）
      if (scriptId) {
        void this.scriptCategoryFitService.analyzeAndSave(scriptId).catch((err: unknown) => {
          this.logger.warn(
            `AI生成脚本 ${code} 异步品类分析失败: ${err instanceof Error ? err.message : String(err)}`,
          );
        });
      }

      return {
        ...scriptResult,
        id: scriptId,
        code,
        characterId: boundCharacterId,
        characterName: boundCharacterName,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      void this.operationLogService.create({
        module: '脚本库',
        action: 'AI生成脚本',
        targetType: '产品',
        targetCode: product.code,
        targetName: product.name,
        detail: `AI生成脚本失败：${message}`,
        status: 'failed',
        errorMessage: message,
        operatorId,
      });
      throw err;
    }
  }

  private async autoCreateCharacter(
    product: typeof products.$inferSelect,
    script: GenerateScriptResponse,
    operatorId: string,
  ): Promise<{ id: string; name: string; avatar: string; description: string; frontImageUrl?: string; sideImageUrl?: string; backImageUrl?: string }> {
    const characterSetting = script.localization?.characterSetting ?? '';
    const targetAudience = product.targetAudience ?? '';
    const category = product.category ?? '';

    const descPrompt = [
      '请根据以下产品和脚本人物设定，生成一段详细的中文人物形象描述，用于AI生图。',
      `产品类目：${category}`,
      `目标人群：${targetAudience}`,
      `人物设定：${characterSetting}`,
      '要求：',
      '1. 生成 naturalDescription（100字以内的自然语言人物描述，用于生图提示词）',
      '2. 同时生成结构化 profile（11项：age年龄、gender性别、ethnicity种族/国籍、height身高、bodyType身材体型、hairStyle发型、hairColor发色、occupation职业、outfit服装风格、vibe气质神态、features面部特征数组2-3项）',
      '3. 严格返回 JSON 格式：{ "naturalDescription": "...", "profile": { "age": "", "gender": "", ..., "features": [""] } }',
      '4. 所有字段用中文，features 为字符串数组',
    ].join('\n');

    const textResult = await this.unifiedAiService.callChat(
      'text_character_profile',
      [{ role: 'user', content: descPrompt }],
      { refType: 'script', refId: script.code ?? '' },
    );
    if (!textResult.success || !textResult.result) {
      throw new BadRequestException(textResult.message || '文本生成失败');
    }
    const rawText = textResult.result.text.trim();

    let description = rawText;
    let characterProfile: CharacterProfile = {};
    try {
      const jsonMatch = rawText.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]) as Record<string, unknown>;
        if (typeof parsed.naturalDescription === 'string') {
          description = parsed.naturalDescription;
        }
        if (parsed.profile && typeof parsed.profile === 'object') {
          const p = parsed.profile as Record<string, unknown>;
          const profileFields = ['age', 'gender', 'ethnicity', 'height', 'bodyType', 'hairStyle', 'hairColor', 'occupation', 'outfit', 'vibe'] as const;
          for (const f of profileFields) {
            if (typeof p[f] === 'string' && p[f].trim()) {
              (characterProfile as Record<string, string>)[f] = p[f].trim();
            }
          }
          if (Array.isArray(p.features)) {
            characterProfile.features = p.features
              .filter((v: unknown) => typeof v === 'string' && v.trim())
              .map((v: string) => v.trim());
          }
        }
      }
    } catch (parseErr) {
      this.logger.warn(
        `[autoCreateCharacter 人物画像 JSON 解析失败，降级为纯文本描述] ${parseErr instanceof Error ? parseErr.message : String(parseErr)}`,
      );
    }

    const imagePrompt = [
      `根据以下人物描述生成一张人物定妆照：${description}`,
      `产品类目：${category}，目标人群：${targetAudience}`,
      '要求：人像摄影风格，光线柔和，人物清晰，背景简洁，无文字无字母无符号。',
    ].join('；');

    const imageResult = await this.unifiedAiService.callImageGeneration(
      'image_character_photo',
      imagePrompt,
      { size: '1024x1792', productCode: product.code, refType: 'script', refId: script.code ?? '' },
    );
    if (!imageResult.success || !imageResult.result) {
      throw new BadRequestException(imageResult.message || '图片生成失败');
    }
    const avatarUrl = imageResult.result.url;

    const categorySimple = (product.category || '').replace(/[\s（）()]/g, '').slice(0, 4) || 'AI';
    const charCode = await this.generateCharacterCode();
    const characterName = `${categorySimple}-${charCode}`;

    const created = await this.charactersService.create(
      {
        name: characterName,
        description,
        avatar: avatarUrl,
        source: 'ai_generated',
        relatedProductCode: product.code,
        relatedScriptCode: script.code ?? '',
        characterProfile,
      },
      operatorId,
    );

    // 补齐三视图生成（fire-and-forget + 失败兜底，不影响主流程）
    let frontImageUrl: string | undefined;
    let sideImageUrl: string | undefined;
    let backImageUrl: string | undefined;
    void (async () => {
      try {
        const threeViewResult = await this.charactersService.generateThreeViewImages(
          description,
          product.code,
        );
        if (threeViewResult.success) {
          frontImageUrl = threeViewResult.frontImageUrl;
          sideImageUrl = threeViewResult.sideImageUrl;
          backImageUrl = threeViewResult.backImageUrl;
          await this.db
            .update(characters)
            .set({
              frontImageUrl: threeViewResult.frontImageUrl ?? '',
              sideImageUrl: threeViewResult.sideImageUrl ?? '',
              backImageUrl: threeViewResult.backImageUrl ?? '',
              threeViewImageUrl: threeViewResult.threeViewImageUrl ?? '',
              generationModel: threeViewResult.model ?? '',
              updatedAt: new Date(),
              updatedBy: operatorId,
            })
            .where(eq(characters.id, created.id));
        } else {
          this.logger.warn(
            `[autoCreateCharacter 三视图生成失败] characterId=${created.id}: ${threeViewResult.error || '未知错误'}`,
          );
        }
      } catch (threeViewErr) {
        this.logger.warn(
          `[autoCreateCharacter 三视图生成异常] characterId=${created.id}`,
          threeViewErr instanceof Error ? threeViewErr.stack : undefined,
        );
      }
    })();

    void this.operationLogService.create({
      module: '人物形象库',
      action: 'AI自动建档',
      targetType: '人物',
      targetCode: created.name,
      targetName: created.name,
      detail: `AI自动建档人物「${created.name}」：${description}`,
      status: 'success',
      operatorId,
    });

    return {
      id: created.id,
      name: created.name,
      avatar: created.avatar,
      description: created.description,
      frontImageUrl,
      sideImageUrl,
      backImageUrl,
    };
  }

  private async generateCharacterCode(): Promise<string> {
    const result = await this.db
      .select({ count: count() })
      .from(characters)
      .where(eq(characters.source, 'ai_generated'));
    const nextNum = (Number(result[0]?.count ?? 0) + 1);
    return String(nextNum).padStart(3, '0');
  }

  private async doGenerateScript(
    product: Product,
    additionalRequirements?: string,
    market?: string,
    characterId?: string,
  ): Promise<{ result: GeneratedScriptResult; providerInfo: string }> {
    const productInfoText: string = this.buildProductInfoText(product);

    // 1. 市场段
    const {
      marketLabel,
      targetLanguage,
      isNonChinese: isNonChineseTarget,
      lines: marketLines,
    } = this.buildMarketPrompt(market ?? '');
    const effectiveMarket = resolveMarket(market);

    // 2. 人物形象段（可选）
    const characterLines: string[] = await this.buildCharacterPrompt(characterId);

    // 3. 脚本任务要求段
    const taskLines: string[] = this.buildScriptTaskPrompt(
      productInfoText,
      additionalRequirements,
      isNonChineseTarget,
      targetLanguage,
      marketLabel,
    );

    // systemPrompt（保持原逻辑，用市场语言/标签）
    const systemPrompt = isNonChineseTarget
      ? `你是跨境电商短视频脚本专家，擅长为各类产品打造高转化率的短视频带货脚本。口播（dialogueOriginal）、字幕（subtitle）、完整旁白（fullNarration）使用${targetLanguage}；脚本结构说明（overallStructure/description/hookType等元信息）和 dialogueChinese 字段使用中文。输出风格符合${marketLabel}本地跨境电商运营和TikTok/短视频带货文案的语感。`
      : `你是跨境电商短视频脚本专家，擅长为各类产品打造高转化率的短视频带货脚本。请全部使用${targetLanguage}输出，旁白、对话、字幕均使用${targetLanguage}，输出风格符合${marketLabel}本地跨境电商运营和TikTok/短视频带货文案的语感。`;

    // userPrompt 组装顺序：【目标市场】→【人物形象】（可选）→【产品信息】→【脚本任务要求/输出格式】
    const userPrompt = [
      ...marketLines,
      '',
      ...characterLines,
      characterLines.length > 0 ? '' : null,
      '【产品信息】',
      productInfoText,
      '',
      ...taskLines,
    ].filter(Boolean).join('\n');

    let raw: Record<string, unknown>;
    let actualProviderText: string;

    // 从 taskLines 中重新提取 chineseRequirements 给兜底插件使用（从 taskLines 取「附加要求」段）
    // 为保持兜底插件接口不变，这里直接构造 chineseRequirements
    const chineseRequirements = isNonChineseTarget
      ? [
        `口播（dialogueOriginal）、字幕（subtitle）、完整旁白（fullNarration）使用${targetLanguage}；脚本结构说明（overallStructure/description/hookType等元信息）和 dialogueChinese 字段使用中文。`,
        '跨境电商短视频带货风格，节奏明快、卖点清晰。',
        `钩子类型从以下选项中选择最适合的一个：效果展示开场、痛点开场、对比开场、人物证言、奇观演示开场、创意换装开场、街头奇观开场、超现实悬浮开场、时间定格开场、节奏周货开场、其他。`,
        '分镜脚本要具体可执行，每个镜头包含画面描述、对话/旁白、字幕内容。',
        '【开头类型多样化要求】根据产品类目和目标人群选择最合适的开场方式，不要每个脚本都用同一种开场公式。可选用类型（选择最贴合的1-2种）：1.生活场景引入——从有共鸣的日常场景切入；2.产品特写开场——先展示产品质感和品质细节；3.人物状态开场——人物佩戴/使用后展示效果；4.前后对比开场——先展示反差效果；5.悬念提问开场——用好奇心问题引发思考；6.创意演示开场——用动作/效果演示开场；7.痛点开场——直击共同困扰（仅在痛点强烈时使用）；8.价格惊喜开场——用震撼价格价值开场（仅适用于低价单品）。重要：开场必须自然有创意，不能公式化或模板化，开场类型要匹配产品最强的卖点角度。',
      ]
      : [
        `请全部使用${targetLanguage}输出（旁白、对话、字幕均为${targetLanguage}）。`,
        '跨境电商短视频带货风格，节奏明快、卖点清晰。',
        `钩子类型从以下选项中选择最适合的一个：效果展示开场、痛点开场、对比开场、人物证言、奇观演示开场、创意换装开场、街头奇观开场、超现实悬浮开场、时间定格开场、节奏周货开场、其他。`,
        '分镜脚本要具体可执行，每个镜头包含画面描述、对话/旁白、字幕内容。',
        '【开头类型多样化要求】根据产品类目和目标人群选择最合适的开场方式，不要每个脚本都用同一种开场公式。可选用类型（选择最贴合的1-2种）：1.生活场景引入——从有共鸣的日常场景切入；2.产品特写开场——先展示产品质感和品质细节；3.人物状态开场——人物佩戴/使用后展示效果；4.前后对比开场——先展示反差效果；5.悬念提问开场——用好奇心问题引发思考；6.创意演示开场——用动作/效果演示开场；7.痛点开场——直击共同困扰（仅在痛点强烈时使用）；8.价格惊喜开场——用震撼价格价值开场（仅适用于低价单品）。重要：开场必须自然有创意，不能公式化或模板化，开场类型要匹配产品最强的卖点角度。',
      ];
    if (additionalRequirements) {
      chineseRequirements.push(additionalRequirements);
    }

    try {
      const jsonInstruction = '你必须输出合法的JSON格式，不要任何多余的文字、解释、标记或代码块。直接输出JSON对象本身。';
      const combinedSystem = systemPrompt ? `${systemPrompt}\n\n${jsonInstruction}` : jsonInstruction;
      const chatResult = await this.unifiedAiService.callChat(
        'text_script_generate',
        [
          { role: 'system', content: combinedSystem },
          { role: 'user', content: userPrompt },
        ],
      );
      if (!chatResult.success || !chatResult.result) {
        throw new BadRequestException(chatResult.message || '脚本生成失败');
      }
      raw = this.unifiedAiService.extractJson(chatResult.result.text);
      actualProviderText = `实际服务商：统一AI服务，模型：${chatResult.model ?? ''}`;
    } catch (unifiedErr) {
      this.logger.warn(`统一AI服务脚本生成失败，尝试平台插件兜底: ${unifiedErr instanceof Error ? unifiedErr.message : String(unifiedErr)}`);
      const result = await this.capabilityService
        .load(SCRIPT_GENERATION_INSTANCE_ID)
        .call('textToJson', {
          product_info: productInfoText,
          target_market: marketLabel,
          shot_count: '灵活调整（根据内容需要，4-8镜，不强制固定数量）',
          additional_requirements: chineseRequirements.join('\n') + '\n- callToAction：视频结尾互动引导句子（目标语言）。\n- stickerConfig：贴纸配置对象（priceSticker/badges/bubbles）。',
        });
      raw = result as Record<string, unknown>;
      actualProviderText = '实际服务商：平台插件（兜底）';
    }

    const effectiveLocalizationMarket = effectiveMarket;
    const effectiveLocLang = targetLanguage;
    const locNationalityMap: Record<string, string> = {
      vn: '越南',
      th: '泰国',
      id: '印度尼西亚',
      en: '英语国家',
    };

    const globalDefaults = {
      voiceTimbre: '',
      subtitleStyle: 'simple',
      subtitleAnimation: 'fade',
      speechRate: '正常',
    };

    const masterStructure = {
      hookType: String(raw.hookType ?? ''),
      overallStructure: String(raw.overallStructure ?? ''),
      shotCount: String(raw.shotCount ?? ''),
      lensLanguage: String(raw.lensLanguage ?? ''),
      transitionStyle: String(raw.transitionStyle ?? ''),
      bgmStyle: String(raw.bgmStyle ?? ''),
      kenBurns: raw.kenBurns !== false,
    } as MasterStructure;

    const rawLoc = raw.localization as Record<string, unknown> | undefined;
    const highlightsRaw = rawLoc?.highlights ?? raw.highlights;
    const highlights: string[] = Array.isArray(highlightsRaw)
      ? highlightsRaw.map((h: unknown) => String(h ?? ''))
      : [];

    const localization = {
      narrationLanguage: String(raw.narrationLanguage ?? effectiveLocLang),
      subtitleLanguage: String(raw.subtitleLanguage ?? rawLoc?.subtitleLanguage ?? effectiveLocLang),
      nationality: String(raw.nationality ?? rawLoc?.nationality ?? (locNationalityMap[effectiveLocalizationMarket] ?? marketLabel)),
      characterSetting: String(raw.characterSetting ?? ''),
      sceneStyle: String(raw.sceneStyle ?? ''),
      voiceTimbre: String(raw.voiceTimbre ?? (rawLoc?.voiceTimbre as string) ?? globalDefaults.voiceTimbre),
      subtitleStyle: String(raw.subtitleStyle ?? (rawLoc?.subtitleStyle as string) ?? globalDefaults.subtitleStyle),
      subtitleAnimation: String(raw.subtitleAnimation ?? (rawLoc?.subtitleAnimation as string) ?? globalDefaults.subtitleAnimation),
      speechRate: String(raw.speechRate ?? (rawLoc?.speechRate as string) ?? globalDefaults.speechRate),
      highlights,
    } as Localization;

    const shotsRaw = raw.shots;
    const shots: ScriptShot[] = parseScriptShots(shotsRaw) as ScriptShot[];

    const negativePromptsRaw = raw.negativePrompts;
    const negativePrompts: string[] = Array.isArray(negativePromptsRaw)
      ? negativePromptsRaw.map((p: unknown) => String(p ?? ''))
      : [];

    const callToAction: string = String(raw.callToAction ?? '');

    const rawStickerConfig = raw.stickerConfig as Record<string, unknown> | undefined;
    const stickerConfig: {
      priceSticker?: { text: string; position: string };
      badges?: Array<{ text: string; position: string; startFrame: number; durationFrames: number }>;
      bubbles?: Array<{ text: string; position: string; startFrame: number; durationFrames: number }>;
    } = {};
    if (rawStickerConfig && typeof rawStickerConfig === 'object') {
      const ps = rawStickerConfig.priceSticker as Record<string, unknown> | undefined;
      if (ps && typeof ps.text === 'string' && typeof ps.position === 'string') {
        stickerConfig.priceSticker = { text: ps.text, position: ps.position };
      }
      const badgesRaw = rawStickerConfig.badges;
      if (Array.isArray(badgesRaw)) {
        stickerConfig.badges = badgesRaw
          .filter((b: unknown) => b && typeof b === 'object')
          .map((b: Record<string, unknown>) => ({
            text: String(b.text ?? ''),
            position: String(b.position ?? ''),
            startFrame: Number(b.startFrame ?? 0),
            durationFrames: Number(b.durationFrames ?? 0),
          }));
      }
      const bubblesRaw = rawStickerConfig.bubbles;
      if (Array.isArray(bubblesRaw)) {
        stickerConfig.bubbles = bubblesRaw
          .filter((b: unknown) => b && typeof b === 'object')
          .map((b: Record<string, unknown>) => ({
            text: String(b.text ?? ''),
            position: String(b.position ?? ''),
            startFrame: Number(b.startFrame ?? 0),
            durationFrames: Number(b.durationFrames ?? 0),
          }));
      }
    }

    // 从生成结果中提取时长（优先用 shots 累计，兜底用 raw.duration，再兜底空字符串）
    let generatedDuration: string = '';
    if (raw.duration && typeof raw.duration === 'string' && raw.duration.trim()) {
      generatedDuration = raw.duration.trim();
    } else if (shots.length > 0) {
      const totalSec = shots.reduce((sum: number, s: ScriptShot) => {
        const sec = parseFloat(s.duration);
        return sum + (isNaN(sec) ? 0 : sec);
      }, 0);
      if (totalSec > 0) {
        generatedDuration = `${totalSec.toFixed(1)}s`;
      }
    }

    // 将 stickerConfig 转换为渲染端期望的 stickers 格式，写入 localization
    const stickers = stickerConfigToLocalizationStickers(stickerConfig);
    localization.stickers = stickers;

    return {
      result: {
        code: undefined,
        category: product.category || '',
        market: effectiveMarket,
        duration: generatedDuration || '25s',
        hookType: String(raw.hookType ?? ''),
        quality: '普通',
        title: String(raw.title ?? ''),
        description: String(raw.description ?? ''),
        masterStructure,
        localization,
        beforeAfter: String(raw.beforeAfter ?? ''),
        shots,
        fullNarration: String(raw.fullNarration ?? ''),
        negativePrompts,
        callToAction,
        stickerConfig,
        relatedProductCode: product.code || '',
        referenceVideo: '',
        referenceVideoUrl: '',
      },
      providerInfo: actualProviderText,
    };
  }

  async batchGenerateScriptsByProducts(
    productIds: string[],
    additionalRequirements: string | undefined,
    operatorId: string,
    characterId: string | undefined,
    market: string | undefined,
  ): Promise<BatchGenerateScriptsResponse> {
    if (!productIds || productIds.length === 0) {
      throw new BadRequestException('请至少选择一个产品');
    }

    const results: BatchGenerateScriptsResultItem[] = [];
    const successCodes: string[] = [];

    for (const productId of productIds) {
      try {
        const result = await this.generateScript(
          productId,
          additionalRequirements,
          operatorId,
          characterId,
          market,
        );
        if (result.code) {
          successCodes.push(result.code);
          results.push({
            productId,
            scriptCode: result.code,
            status: 'success',
          });
        } else {
          results.push({
            productId,
            status: 'success',
          });
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        results.push({
          productId,
          status: 'failed',
          error: message,
        });
      }
    }

    // ===== 批量查询成功脚本的 id（替代循环内单条查询 N+1）=====
    if (successCodes.length > 0) {
      const scriptRows = await this.db
        .select({ id: scripts.id, code: scripts.code })
        .from(scripts)
        .where(inArray(scripts.code, successCodes));
      const codeToIdMap = new Map<string, string>();
      for (const s of scriptRows) {
        codeToIdMap.set(s.code, s.id);
      }
      for (const r of results) {
        if (r.status === 'success' && r.scriptCode) {
          (r as BatchGenerateScriptsResultItem & { scriptId?: string }).scriptId =
            codeToIdMap.get(r.scriptCode);
        }
      }
    }

    const successCount = results.filter((r: BatchGenerateScriptsResultItem) => r.status === 'success').length;
    const failedCount = results.length - successCount;

    void this.operationLogService.create({
      module: '脚本库',
      action: '批量生成脚本',
      targetType: '产品',
      targetCode: `${productIds.length}个产品`,
      targetName: `${successCount}成功${failedCount}失败`,
      detail: `按产品批量生成脚本：共${productIds.length}个，成功${successCount}个，失败${failedCount}个`,
      status: failedCount === 0 ? 'success' : 'failed',
      errorMessage: failedCount > 0
        ? results
          .filter((r: BatchGenerateScriptsResultItem) => r.status === 'failed')
          .map((r: BatchGenerateScriptsResultItem) => `${r.productId}: ${r.error ?? ''}`)
          .slice(0, 5)
          .join('；')
        : '',
      operatorId,
    });

    return {
      submitted: productIds.length,
      results,
    };
  }

  async batchGenerateScript(
    productIds: string[],
    referenceVideoUrl?: string,
    operatorId?: string,
    analysisStructure?: Record<string, unknown>,
  ): Promise<BatchGenerateScriptResponse> {
    if (!productIds || productIds.length === 0) {
      throw new BadRequestException('请至少选择一个产品');
    }

    const isAdmin = await this.isAdmin();
    const productConditions = [inArray(products.id, productIds)];
    if (!isAdmin && operatorId) {
      productConditions.push(sql`(${products.createdBy}).user_id = ${operatorId}`);
    }
    const productRows = await this.db
      .select()
      .from(products)
      .where(and(...productConditions));

    if (productRows.length === 0) {
      const exists = await this.db.select({ id: products.id }).from(products).where(inArray(products.id, productIds)).limit(1);
      if (exists.length === 0) throw new NotFoundException('未找到所选产品');
      throw new ForbiddenException('无权使用所选产品生成脚本');
    }

    const items: BatchGenerateScriptItem[] = [];
    let successCount = 0;
    let failedCount = 0;
    const failedDetails: string[] = [];

    for (const row of productRows) {
      const product: Product = transformProductRow(row);
      try {
        const { result: script, providerInfo: _scriptProvider } = await this.generateScriptFromProduct(product, referenceVideoUrl, analysisStructure, undefined);
        items.push({
          productId: product.id,
          productCode: product.code,
          productName: product.name,
          script,
        });
        successCount += 1;
      } catch (err) {
        failedCount += 1;
        failedDetails.push(`${product.name}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    void this.operationLogService.create({
      module: '脚本库',
      action: '爆款适配生成',
      targetType: '产品',
      targetCode: `${productRows.length}个产品`,
      targetName: `${successCount}成功${failedCount}失败`,
      detail: `爆款适配批量生成：共${productRows.length}个产品，成功${successCount}个，失败${failedCount}个${failedCount > 0 ? `（${failedDetails.slice(0, 3).join('；')}）` : ''}`,
      status: failedCount === 0 ? 'success' : 'failed',
      errorMessage: failedCount > 0 ? failedDetails.join('；') : '',
      operatorId,
    });

    return { items };
  }

  private async generateScriptFromProduct(
    product: Product,
    referenceVideoUrl?: string,
    analysisStructure?: Record<string, unknown>,
    market?: string,
  ): Promise<{ result: GenerateScriptResponse; providerInfo: string }> {
    const productInfoText: string = this.buildProductInfoText(product);

    // 国家块（统一从 buildMarketPrompt 产出，保证语言/国籍/市场一致）
    const {
      marketLabel: targetMarketLabel,
      targetLanguage,
      isNonChinese: isNonChineseTarget,
      lines: marketLines,
    } = this.buildMarketPrompt(market ?? '');
    const effectiveMarket = resolveMarket(market);

    const chineseRequirements = isNonChineseTarget
      ? [
        `口播（dialogueOriginal）、字幕（subtitle）、完整旁白（fullNarration）使用${targetLanguage}；脚本结构说明（overallStructure/description/hookType等元信息）和 dialogueChinese 字段使用中文。`,
        '跨境电商短视频带货风格，节奏明快、卖点清晰。',
        referenceVideoUrl || analysisStructure ? '基于爆款视频的创意结构和节奏，为当前产品适配生成专属脚本。' : '为当前产品生成高转化率的带货脚本。',
        `钩子类型从以下选项中选择最适合的一个：效果展示开场、痛点开场、对比开场、人物证言、奇观演示开场、创意换装开场、街头奇观开场、超现实悬浮开场、时间定格开场、节奏周货开场、其他。`,
        '分镜脚本要具体可执行，每个镜头包含画面描述、对话/旁白、字幕内容。',
      ]
      : [
        `请全部使用${targetLanguage}输出（旁白、对话、字幕均为${targetLanguage}）。`,
        '跨境电商短视频带货风格，节奏明快、卖点清晰。',
        referenceVideoUrl || analysisStructure ? '基于爆款视频的创意结构和节奏，为当前产品适配生成专属脚本。' : '为当前产品生成高转化率的带货脚本。',
        `钩子类型从以下选项中选择最适合的一个：效果展示开场、痛点开场、对比开场、人物证言、奇观演示开场、创意换装开场、街头奇观开场、超现实悬浮开场、时间定格开场、节奏周货开场、其他。`,
        '分镜脚本要具体可执行，每个镜头包含画面描述、对话/旁白、字幕内容。',
      ];

    const systemPrompt = isNonChineseTarget
      ? `你是跨境电商短视频脚本专家，擅长基于爆款视频创意结构为新产品适配生成高转化率的专属带货脚本。口播（dialogueOriginal）、字幕（subtitle）、完整旁白（fullNarration）使用${targetLanguage}；脚本结构说明（overallStructure/description/hookType等元信息）和 dialogueChinese 字段使用中文。输出风格符合${targetMarketLabel}本地跨境电商运营和TikTok/短视频带货文案的语感。`
      : `你是跨境电商短视频脚本专家，擅长基于爆款视频创意结构为新产品适配生成高转化率的专属带货脚本。请全部使用${targetLanguage}输出，旁白、对话、字幕均使用${targetLanguage}，输出风格符合${targetMarketLabel}本地跨境电商运营和TikTok/短视频带货文案的语感。`;

    const analysisText = analysisStructure
      ? this.buildAnalysisContext(analysisStructure)
      : '';

    const userPrompt = [
      ...marketLines,
      '',
      '【产品信息】',
      productInfoText,
      '',
      '【镜头数量】5-6镜',
      '',
      analysisText ? '【爆款视频分析结果】' : '',
      analysisText || '',
      analysisText ? '' : '',
      '【附加要求】',
      ...chineseRequirements,
      referenceVideoUrl ? `【参考视频地址】${referenceVideoUrl}` : '',
      '',
      '【输出要求】',
      '请以 JSON 对象形式输出脚本，包含以下字段：',
      '- title：脚本标题（中文，一句话概括脚本核心创意）',
      '- description：脚本描述（中文，2-3句话说明这个脚本讲什么、适合什么类型产品）',
      '- hookType：钩子类型（字符串）',
      '- overallStructure：整体结构（字符串）',
      '- shotCount：镜头数量（字符串）',
      '- lensLanguage：镜头语言（字符串）',
      '- transitionStyle：转场风格（字符串）',
      '- bgmStyle：BGM风格（字符串）',
      '- narrationLanguage：旁白语言（字符串，与国家块设定一致）',
      '- subtitleLanguage：字幕语言（字符串，与国家块设定一致）',
      '- nationality：人物国籍（字符串，与国家块设定一致）',
      '- characterSetting：人物形象设定（字符串，外貌/身材/穿着/气质/性格，不含国籍、不含语言）',
      '- sceneStyle：场景风格（字符串）',
      '- voiceTimbre：配音音色（字符串）',
      '- subtitleStyle：字幕视觉背景风格，可选值 simple（纯白字+黑描边，默认）或 darkbg（深色半透明底条+白字）',
      '- subtitleAnimation：字幕入场动画，可选值 fade（淡入淡出，默认）、pop（弹出弹性缩放）、typewriter（打字机逐字出现）',
      '- speechRate：语速（字符串）',
      '- highlights：脚本中的重点关键词数组（2-5个字符串），用于字幕高亮显示',
      '- beforeAfter：前后对比描述（字符串）',
      '- kenBurns：是否开启 Ken Burns 缓慢推拉镜头效果，true 或 false，默认 true',
      '- shots：分镜数组，每个镜头包含 shotNo、duration、shotType、shotAngle、transition、description、dialogueOriginal、dialogueChinese、subtitle',
      isNonChineseTarget
        ? '说明：shotAngle 为镜头角度（特写/中景/全景/正面/侧面/背面等）；transition 为转场方式（硬切/淡入淡出/叠化/缩放/左推等）；dialogueOriginal 为目标语言口播原文，dialogueChinese 为对应的中文翻译对照，subtitle 为目标语言字幕。'
        : '说明：shotAngle 为镜头角度（特写/中景/全景/正面/侧面/背面等）；transition 为转场方式（硬切/淡入淡出/叠化/缩放/左推等）。',
      '- fullNarration：完整旁白文案（字符串）',
      '- negativePrompts：负面提示词数组（字符串数组）',
    ].filter(Boolean).join('\n');

    let parsedResult: unknown;
    let actualProviderText: string;
    try {
      const jsonInstruction = '你必须输出合法的JSON格式，不要任何多余的文字、解释、标记或代码块。直接输出JSON对象本身。';
      const combinedSystem = systemPrompt ? `${systemPrompt}\n\n${jsonInstruction}` : jsonInstruction;
      const chatResult = await this.unifiedAiService.callChat(
        'text_script_from_product',
        [
          { role: 'system', content: combinedSystem },
          { role: 'user', content: userPrompt },
        ],
      );
      if (!chatResult.success || !chatResult.result) {
        throw new BadRequestException(chatResult.message || '脚本生成失败');
      }
      parsedResult = this.unifiedAiService.extractJson(chatResult.result.text);
      actualProviderText = `实际服务商：统一AI服务，模型：${chatResult.model ?? ''}`;
    } catch (unifiedErr) {
      this.logger.warn(`统一AI服务爆款适配生成失败，尝试平台插件兜底: ${unifiedErr instanceof Error ? unifiedErr.message : String(unifiedErr)}`);
      parsedResult = await this.capabilityService
        .load(SCRIPT_GENERATION_INSTANCE_ID)
        .call('textToJson', {
          product_info: productInfoText,
          target_market: targetMarketLabel,
          video_duration: '30秒',
          additional_requirements: chineseRequirements.join('\n'),
        });
      actualProviderText = '实际服务商：平台插件（兜底）';
    }

    const parsed = this.parseGenerateResult(parsedResult, product, referenceVideoUrl, effectiveMarket);

    return {
      result: parsed,
      providerInfo: actualProviderText,
    };
  }

  private parseGenerateResult(
    result: unknown,
    product: Product,
    referenceVideoUrl?: string,
    market?: string,
  ): GenerateScriptResponse {
    const raw = result as Record<string, unknown>;

    const masterStructure = {
      hookType: String(raw.hookType ?? ''),
      overallStructure: String(raw.overallStructure ?? ''),
      shotCount: String(raw.shotCount ?? ''),
      lensLanguage: String(raw.lensLanguage ?? ''),
      transitionStyle: String(raw.transitionStyle ?? ''),
      bgmStyle: String(raw.bgmStyle ?? ''),
      kenBurns: raw.kenBurns !== false,
    } as MasterStructure;

    const rawLoc = raw.localization as Record<string, unknown> | undefined;
    const highlightsRaw = rawLoc?.highlights ?? raw.highlights;
    const highlights: string[] = Array.isArray(highlightsRaw)
      ? highlightsRaw.map((h: unknown) => String(h ?? ''))
      : [];

    const effectiveMarket = resolveMarket(market);
    const effectiveLang = MARKET_LANGUAGES[effectiveMarket] ?? '越南语';
    const nationalityMap: Record<string, string> = {
      vn: '越南',
      th: '泰国',
      id: '印度尼西亚',
      en: '英语国家',
    };

    const globalDefaults = {
      voiceTimbre: '',
      subtitleStyle: 'simple',
      subtitleAnimation: 'fade',
      speechRate: '正常',
    };

    const localization = {
      narrationLanguage: String(raw.narrationLanguage ?? effectiveLang),
      subtitleLanguage: String(raw.subtitleLanguage ?? rawLoc?.subtitleLanguage ?? effectiveLang),
      nationality: String(raw.nationality ?? rawLoc?.nationality ?? (nationalityMap[effectiveMarket] ?? MARKET_LABELS[effectiveMarket])),
      characterSetting: String(raw.characterSetting ?? ''),
      sceneStyle: String(raw.sceneStyle ?? ''),
      voiceTimbre: String(raw.voiceTimbre ?? (rawLoc?.voiceTimbre as string) ?? globalDefaults.voiceTimbre),
      subtitleStyle: String(raw.subtitleStyle ?? (rawLoc?.subtitleStyle as string) ?? globalDefaults.subtitleStyle),
      subtitleAnimation: String(raw.subtitleAnimation ?? (rawLoc?.subtitleAnimation as string) ?? globalDefaults.subtitleAnimation),
      speechRate: String(raw.speechRate ?? (rawLoc?.speechRate as string) ?? globalDefaults.speechRate),
      highlights,
    } as Localization;

    const shotsRaw = raw.shots;
    const shots: ScriptShot[] = parseScriptShots(shotsRaw) as ScriptShot[];

    const negativePromptsRaw = raw.negativePrompts;
    const negativePrompts: string[] = Array.isArray(negativePromptsRaw)
      ? negativePromptsRaw.map((p: unknown) => String(p ?? ''))
      : [];

    return {
      code: undefined,
      category: product.category || '',
      market: market || 'vn',
      duration: '30s',
      hookType: String(raw.hookType ?? ''),
      quality: '普通',
      title: String(raw.title ?? ''),
      description: String(raw.description ?? ''),
      masterStructure,
      localization,
      beforeAfter: String(raw.beforeAfter ?? ''),
      shots,
      fullNarration: String(raw.fullNarration ?? ''),
      negativePrompts,
      relatedProductCode: product.code || '',
      referenceVideo: '',
      referenceVideoUrl: referenceVideoUrl || '',
    };
  }

  async uploadVideo(
    file: { buffer: Buffer; originalname: string; mimetype: string; size: number },
    operatorId?: string,
  ): Promise<UploadVideoResponse> {
    const MAX_SIZE_BYTES = 100 * 1024 * 1024;
    const ALLOWED_MIMES = ['video/mp4', 'video/quicktime', 'video/webm', 'video/x-matroska'];

    if (!file) {
      throw new BadRequestException('请上传视频文件');
    }

    if (!ALLOWED_MIMES.includes(file.mimetype)) {
      throw new BadRequestException(
        `不支持的视频格式 ${file.mimetype}，仅支持 mp4、mov、webm`,
      );
    }

    if (file.size > MAX_SIZE_BYTES) {
      throw new BadRequestException(
        `视频文件过大（${(file.size / 1024 / 1024).toFixed(1)}MB），最大支持 100MB`,
      );
    }

    const fileMeta = await this.fileService.upload(file.buffer, {
      fileName: file.originalname,
      contentType: file.mimetype,
    });

    void this.operationLogService.create({
      module: '脚本管理',
      action: '上传视频',
      targetType: 'video',
      targetCode: fileMeta.filePath || '',
      targetName: file.originalname,
      detail: `大小 ${file.size} 字节，类型 ${file.mimetype}`,
      operatorId: operatorId,
      operatorName: '',
    });

    return {
      filePath: fileMeta.filePath,
      downloadUrl: fileMeta.downloadURL,
      fileName: file.originalname,
      fileSize: file.size,
      fileType: file.mimetype,
    };
  }

  async analyzeVideo(
    videoUrl?: string,
    videoFilePath?: string,
    operatorId?: string,
  ): Promise<AnalyzeVideoAndMatchResponse> {
    let sourceVideoUrl = videoUrl || '';

    if (videoFilePath && !sourceVideoUrl) {
      try {
        const parsed = parseInternalFilePath(videoFilePath);
        if (parsed) {
          sourceVideoUrl = await this.fileService
            .from(parsed.bucketId)
            .createSignedUrl(parsed.filePath, 3600);
        } else {
          sourceVideoUrl = videoFilePath;
        }
      } catch (signError) {
        this.logger.warn(`视频签名失败，尝试直接使用路径: ${signError instanceof Error ? signError.message : String(signError)}`);
        sourceVideoUrl = videoFilePath;
      }
    }

    if (!sourceVideoUrl) {
      throw new BadRequestException('请提供视频链接或上传视频文件');
    }

    const analyzePrompt = [
      '你是一位资深短视频内容分析师，擅长拆解爆款带货视频的创意结构和转化逻辑。',
      '下面是从视频中抽取的若干关键帧（按时间顺序排列），请基于这些画面分析视频的整体结构。',
      '',
      '【分析说明】',
      '- 图片按时间顺序排列，代表视频的不同时间点',
      '- 请结合所有画面推断视频的叙事结构、镜头变化、产品展示方式',
      '- 如果有文字/字幕画面，请提取其中的关键信息',
      '',
      '【输出要求】',
      '必须输出合法的 JSON 对象，不要任何多余的文字、解释、标记或代码块。直接输出 JSON 对象本身。',
      'JSON 必须包含以下字段：',
      '1. hookType：钩子类型（字符串）——视频开头用什么方式抓住观众注意力（如：效果展示开场、痛点开场、对比开场、人物证言、奇观演示、创意换装、街头采访等）',
      '2. overallStructure：整体结构（字符串）——用一段话描述视频的叙事结构和推进逻辑',
      '3. shotCount：镜头数量（字符串，如 "5"）——根据画面变化推断大致的镜头数量',
      '4. lensLanguage：镜头语言（字符串）——运镜方式、景别变化、拍摄角度的特点',
      '5. transitionStyle：转场风格（字符串）——镜头之间如何过渡',
      '6. bgmStyle：BGM风格（字符串）——根据画面节奏推测背景音乐的节奏、情绪、类型',
      '7. sellingPoints：卖点顺序（字符串数组）——视频中按顺序讲了哪些产品卖点，每个卖点用一句话概括',
      '8. painPoints：痛点切入（字符串数组）——视频提到了哪些用户痛点或问题场景',
      '9. pacing：整体节奏（字符串）——快慢节奏变化、信息密度',
      '10. keyMoments：关键时间点（字符串数组）——视频中 3-5 个最重要的记忆点或转折时刻',
      '11. dialogueStyle：口播风格（字符串）——根据画面和人物动作推测话术特点、语气',
      '12. callToAction：行动号召（字符串）——视频结尾如何引导观众下单或行动',
      '13. shots：分镜拆解（数组）——按时间顺序拆解每个关键画面节点，每个节点包含：',
      '   - shotNo：镜头编号（如 "1"、"2"）',
      '   - duration：大致时长（秒，如 "3"）',
      '   - shotType：镜头类型（如 特写、全景、中景、手持、俯拍等）',
      '   - description：画面描述（详细描述这个镜头的画面内容、人物动作、场景、产品展示方式）',
      '   - dialogueOriginal：该镜头对应的口播原文（来自视频语音识别，如该时间段无语音则留空）',
      '   - dialogueChinese：该镜头对应的中文口播文案（基于原文翻译与优化）',
      '   - subtitle：字幕内容（精简后的字幕文字）',
      '14. fullNarration：完整口播文案（字符串）——将所有镜头整合为一段完整流畅的中文带货文案',
      '15. category：产品类目（字符串）——推断视频推广的产品属于什么类目（如 服饰、美妆、数码、家居 等）',
      '16. targetMarket：目标市场（字符串）——根据语言和内容推断目标市场/国家（如 越南、泰国、印尼、英语、中文 等）',
      '17. targetAudienceDesc：目标人群（字符串）——视频面向的主要受众群体描述',
      '18. usageScenario：使用场景（字符串）——产品的主要使用场景描述',
    ].join('\n');

    const frameResult = await this.videoProcessingService.extractFramesAsBase64(
      sourceVideoUrl,
      8,
    ).catch(() => null);

    const frames: string[] = frameResult?.frames || [];
    const duration = frameResult?.duration || 0;

    if (frames.length === 0) {
      throw new BadRequestException('视频抽帧失败，请检查视频文件');
    }

    this.logger.log(
      `视频抽帧完成: ${frames.length} 帧, 视频时长约 ${duration.toFixed(1)}秒`,
    );

    let asrResult: AsrResult | null = null;
    let asrModel = '';
    let hasAudio = false;

    try {
      const audioData = await this.videoProcessingService.extractAudioFromUrl(sourceVideoUrl);
      if (audioData?.audioBuffer && audioData.audioBuffer.length > 0 && audioData.hasAudio) {
        hasAudio = true;
        try {
          const asrAiResult = await this.unifiedAiService.callAsr(
            'asr_script_library',
            audioData.audioBuffer,
            'mp3',
            { responseFormat: 'verbose_json' },
          );
          if (asrAiResult.success && asrAiResult.result) {
            asrResult = asrAiResult.result;
            asrModel = asrAiResult.model ?? '';
            this.logger.log(
              `ASR 转写完成: 模型=${asrModel}, 语言=${asrResult.language || 'auto'}, 文本长度=${(asrResult.text || '').length}`,
            );
          } else {
            this.logger.warn(`ASR 转写失败: ${asrAiResult.message || '未知错误'}`);
          }
        } catch (asrErr) {
          this.logger.warn(
            `ASR 调用异常，将仅基于画面分析: ${asrErr instanceof Error ? asrErr.message : String(asrErr)}`,
          );
        }
      } else {
        this.logger.log('视频无音轨或音频为空，将仅基于画面分析');
      }
    } catch (audioErr) {
      this.logger.warn(
        `音频提取失败，将仅基于画面分析: ${audioErr instanceof Error ? audioErr.message : String(audioErr)}`,
      );
    }

    let enhancedPrompt = analyzePrompt;
    if (asrResult && asrResult.text) {
      const asrSection = [
        '',
        '【视频口播转写（ASR）】',
        `检测语言：${asrResult.language || '自动检测'}`,
        '口播原文：',
        asrResult.text,
      ];
      if (asrResult.segments && asrResult.segments.length > 0) {
        asrSection.push('');
        asrSection.push('分时段口播（带时间戳，单位：秒）：');
        asrResult.segments.forEach((seg) => {
          asrSection.push(`  [${seg.start.toFixed(1)}-${seg.end.toFixed(1)}] ${seg.text}`);
        });
      }
      asrSection.push('');
      asrSection.push('请结合口播原文内容和画面进行分析。口播原文是视频中实际说的话，优先以口播原文为准分析卖点、话术和节奏；各镜头的 dialogueOriginal 请填入对应时间段的口播原文，dialogueChinese 填入对应的中文翻译。');
      enhancedPrompt = [analyzePrompt, ...asrSection].join('\n');
    }

    const aiResult = await this.unifiedAiService.callVideoUnderstanding(
      'video_understanding_script_library',
      frames,
      enhancedPrompt,
    );

    const rawText = aiResult.result?.text || '';
    if (!rawText) {
      throw new BadRequestException('视频理解返回内容为空');
    }

    // AI 返回文本解析出的 JSON 结构不确定，走 normalize 兜底补齐字段
    const rawStructure = extractJsonFromText(rawText);
    const structure = rawStructure ? normalizeVideoAnalysisStructure(rawStructure) : null;

    if (structure) {
      structure.category = structure.category ?? '';
      structure.targetMarket = structure.targetMarket ?? '';
      structure.targetAudienceDesc = structure.targetAudienceDesc ?? '';
      structure.usageScenario = structure.usageScenario ?? '';

      if (asrResult) {
        structure.asrResult = asrResult;
        if (asrResult.text) {
          structure.narrationOriginal = asrResult.text;
        }
      }
      if (!hasAudio) {
        structure.narrationOriginal = '';
        structure.narrationChinese = '该视频未检测到语音内容，以下口播文案为基于画面推测。';
      }
    }

    void this.operationLogService.create({
      module: 'AI调用',
      action: '视频理解',
      targetType: '爆款视频',
      targetCode: structure?.hookType || 'unknown',
      targetName: structure?.overallStructure ? structure.overallStructure.slice(0, 50) : '爆款视频分析',
      detail: `视频理解模型：${aiResult.model || ''}，抽帧数：${frames.length}，时长：${duration.toFixed(1)}秒，钩子类型：${structure?.hookType || '-'}，卖点数量：${structure?.sellingPoints?.length || 0}，镜头数：${structure?.shotCount || '-'}，ASR模型：${asrModel || '未启用'}，转写长度：${asrResult?.text?.length || 0}`,
      status: 'success',
    });

    const baseResponse: AnalyzeVideoResponse = {
      success: true,
      message: hasAudio ? '分析完成（含口播转写）' : '分析完成（视频未检测到语音，仅基于画面分析）',
      structure: structure || undefined,
      rawAnalysis: rawText,
      model: aiResult.model,
      provider: aiResult.providerConfigId,
    };

    if (!structure) {
      return {
        ...baseResponse,
        matchedProducts: [],
        hasHighConfidenceMatch: false,
      };
    }

    let matchedProducts: MatchedProduct[] = [];
    let hasHighConfidenceMatch = false;
    try {
      matchedProducts = await this.productMatcherService.matchProductsFromAnalysis(structure, { limit: 10 });
      hasHighConfidenceMatch = matchedProducts.length > 0 && matchedProducts[0].matchScore >= 60;
    } catch (matchErr) {
      this.logger.warn(
        `产品匹配失败，将仅返回分析结果: ${matchErr instanceof Error ? matchErr.message : String(matchErr)}`,
      );
    }

    if (operatorId) {
      const topThree = matchedProducts.slice(0, 3);
      const detail = topThree.length > 0
        ? topThree.map(
            (p: MatchedProduct) => `${p.productName}（${p.matchScore}分）`,
          ).join('、')
        : '无匹配产品';

      void this.operationLogService.create({
        module: '脚本库',
        action: '爆款视频分析匹配',
        targetType: '视频',
        targetCode: `约${duration.toFixed(0)}秒`,
        targetName: `匹配到 ${matchedProducts.length} 个产品`,
        detail,
        status: matchedProducts.length > 0 ? 'success' : 'failed',
        operatorId,
      });
    }

    return {
      ...baseResponse,
      matchedProducts,
      hasHighConfidenceMatch,
    };
  }

  // ====== 产品匹配（委托给 ProductMatcherService） ======



  // ====== 批量爆款适配 ======

  async batchAdaptFromVideo(
    productIds: string[],
    analysisStructure: VideoAnalysisStructure,
    operatorId: string,
    referenceVideoUrl?: string,
  ): Promise<BatchGenerateScriptResponse> {
    if (!productIds || productIds.length === 0) {
      throw new BadRequestException('请至少选择一个产品');
    }

    const isAdmin = await this.isAdmin();
    const productConditions = [inArray(products.id, productIds)];
    if (!isAdmin) {
      productConditions.push(sql`(${products.createdBy}).user_id = ${operatorId}`);
    }
    const productRows = await this.db
      .select()
      .from(products)
      .where(and(...productConditions));

    if (productRows.length === 0) {
      const exists = await this.db.select({ id: products.id }).from(products).where(inArray(products.id, productIds)).limit(1);
      if (exists.length === 0) throw new NotFoundException('未找到所选产品');
      throw new ForbiddenException('无权使用所选产品生成脚本');
    }

    const items: BatchGenerateScriptItem[] = [];
    let successCount = 0;
    let failedCount = 0;
    const failedDetails: string[] = [];

    for (const row of productRows) {
      const product: Product = transformProductRow(row);
      try {
        const { result: script } = await this.generateScriptFromProduct(
          product,
          referenceVideoUrl,
          // VideoAnalysisStructure → jsonb 列写入：drizzle jsonb 接受 Record<string, unknown>，
          // interface 结构兼容但 TS 类型不互通，需 as unknown 中转
          analysisStructure as unknown as Record<string, unknown>,
          undefined,
        );
        // 爆款复刻来源
        (script as GenerateScriptResponse & { source?: string }).source = 'competitor';
        items.push({
          productId: product.id,
          productCode: product.code,
          productName: product.name,
          script,
        });
        successCount += 1;
      } catch (err) {
        failedCount += 1;
        failedDetails.push(`${product.name}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    void this.operationLogService.create({
      module: '脚本库',
      action: '爆款适配生成',
      targetType: '产品',
      targetCode: `${productRows.length}个产品`,
      targetName: `${successCount}成功${failedCount}失败`,
      detail: `基于爆款视频批量适配：共${productRows.length}个产品，成功${successCount}个，失败${failedCount}个${failedCount > 0 ? `（${failedDetails.slice(0, 3).join('；')}）` : ''}`,
      status: failedCount === 0 ? 'success' : 'failed',
      errorMessage: failedCount > 0 ? failedDetails.join('；') : '',
      operatorId,
    });

    return { items };
  }

  // ====== 分镜图异步生成 ======

  onModuleInit(): void {
    // 启动时执行一次清理
    setTimeout(() => {
      void this.cleanupTimeoutStoryboardTasks().catch((err: unknown) => {
        this.logger.warn(
          '清理超时分镜图任务失败: ' +
              `${err instanceof Error ? err.message : String(err)}`,
        );
      });
    }, 5000);

    // 注册周期性超时扫描
    this.taskScheduler.registerTask(
      'scripts-storyboard-timeout-scan',
      SCRIPTS.STORYBOARD_TIMEOUT_SCAN_INTERVAL_MS,
      () => this.cleanupTimeoutStoryboardTasks(),
    );
    this.logger.log(
      `[分镜图超时扫描] 已注册到调度器，间隔 ${SCRIPTS.STORYBOARD_TIMEOUT_SCAN_INTERVAL_MS / 1000 / 60} 分钟`,
    );
  }

  private async cleanupTimeoutStoryboardTasks(): Promise<void> {
    try {
      const timeoutThreshold = new Date(Date.now() - SCRIPTS.STORYBOARD_TIMEOUT_MS);

      const rows = await this.db
        .select({ id: scripts.id })
        .from(scripts)
        .where(
          and(
            or(
              eq(scripts.storyboardGenStatus, 'processing'),
              eq(scripts.storyboardGenStatus, 'pending'),
            ),
            lt(scripts.updatedAt, timeoutThreshold),
          ),
        )
        .limit(SCRIPTS.STORYBOARD_TIMEOUT_SCAN_LIMIT);

      if (rows.length === 0) return;

      let failedCount = 0;
      for (const row of rows) {
        try {
          const updated = await this.db
            .update(scripts)
            .set({
              storyboardGenStatus: 'failed',
              storyboardGenError:
                '任务超时自动终止（超过30分钟仍在处理，可重新提交）',
              storyboardGenCompletedAt: new Date(),
            })
            .where(
              and(
                eq(scripts.id, row.id),
                or(
                  eq(scripts.storyboardGenStatus, 'processing'),
                  eq(scripts.storyboardGenStatus, 'pending'),
                ),
              ),
            )
            .returning({ id: scripts.id });
          if (updated.length > 0) failedCount += 1;
        } catch (rowErr: unknown) {
          this.logger.warn(
            `[分镜图超时扫描] 更新脚本失败 id=${row.id}`,
            rowErr instanceof Error ? rowErr.message : String(rowErr),
          );
        }
      }

      if (failedCount > 0) {
        this.logger.log(
          `分镜图超时扫描：标记 ${failedCount} 条为失败（超时阈值 30 分钟）`,
        );
      }
    } catch (error: unknown) {
      this.logger.error(
        '[分镜图超时扫描] 执行失败',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  async startStoryboardGeneration(
    scriptId: string,
    operatorId: string,
    options?: {
      shotNos?: string[];
      productCode?: string;
      characterId?: string;
      model?: string;
      size?: string;
    },
  ): Promise<{ taskId: string; status: StoryboardTaskStatus }> {
    const taskId = scriptId;

    // 检查脚本是否存在并获取当前状态
    const isAdmin = await this.isAdmin();
    const whereConditions = [eq(scripts.id, scriptId)];
    if (!isAdmin) {
      whereConditions.push(sql`(${scripts.createdBy}).user_id = ${operatorId}`);
    }
    const scriptRows: ScriptRow[] = await this.db
      .select()
      .from(scripts)
      .where(and(...whereConditions))
      .limit(1);

    if (scriptRows.length === 0) {
      const exists = await this.db.select({ id: scripts.id }).from(scripts).where(eq(scripts.id, scriptId)).limit(1);
      if (exists.length === 0) throw new NotFoundException('脚本不存在');
      throw new ForbiddenException('无权修改该脚本');
    }

    const currentStatus = scriptRows[0].storyboardGenStatus as StoryboardTaskStatus | undefined;
    const startedAt = scriptRows[0].storyboardGenStartedAt;
    if (currentStatus === 'processing') {
      const staleMs = startedAt ? Date.now() - new Date(startedAt).getTime() : 0;
      const STALE_THRESHOLD_MS = 20 * 60 * 1000;
      if (startedAt && staleMs < STALE_THRESHOLD_MS) {
        return { taskId, status: 'processing' };
      }
      this.logger.warn(`分镜图任务超时重置 script=${scriptId}, startedAt=${startedAt}, staleMs=${staleMs}`);
    }

    // 更新状态为 processing
    await this.db
      .update(scripts)
      .set({
        storyboardGenStatus: 'processing',
        storyboardGenError: null,
        storyboardGenStartedAt: new Date(),
        storyboardGenCompletedAt: null,
      })
      .where(eq(scripts.id, scriptId));

    // Fire-and-forget：异步执行，不等待
    void this.generateStoryboardImagesAsync(scriptId, operatorId, options)
      .then(() => {
        this.logger.log(`分镜图生成完成 script=${scriptId}`);
      })
      .catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : String(err);
        this.logger.error(`分镜图异步生成异常: ${msg}`);
        void this.db
          .update(scripts)
          .set({
            storyboardGenStatus: 'failed',
            storyboardGenError: msg.slice(0, 500),
            storyboardGenCompletedAt: new Date(),
          })
          .where(eq(scripts.id, scriptId))
          .catch((updateErr: unknown) => {
            this.logger.error(`更新分镜失败状态失败: ${updateErr instanceof Error ? updateErr.message : String(updateErr)}`);
          });
      });

    return { taskId, status: 'processing' };
  }

  async getStoryboardStatus(scriptId: string): Promise<{
    status: StoryboardTaskStatus;
    errorMessage?: string;
    total: number;
    completed: number;
    failed: number;
    shots: ScriptShot[];
  }> {
    const scriptRows: ScriptRow[] = await this.db
      .select()
      .from(scripts)
      .where(eq(scripts.id, scriptId))
      .limit(1);

    if (scriptRows.length === 0) {
      throw new NotFoundException('脚本不存在');
    }

    const row = scriptRows[0];
    const shots: ScriptShot[] = (row.shots as ScriptShot[]) || [];
    const rawStatus = row.storyboardGenStatus as StoryboardTaskStatus | undefined;
    const status: StoryboardTaskStatus = rawStatus || 'idle';

    const completed = shots.filter((s: ScriptShot) => !!s.imageUrl).length;
    const failed = shots.filter((s: ScriptShot) => !!s.imageError).length;

    return {
      status,
      errorMessage: row.storyboardGenError ?? undefined,
      total: shots.length,
      completed,
      failed,
      shots,
    };
  }

  private async generateStoryboardImagesAsync(
    scriptId: string,
    operatorId: string,
    options: {
      shotNos?: string[];
      productCode?: string;
      characterId?: string;
      model?: string;
      size?: string;
    } | undefined,
  ): Promise<void> {
    try {
      const scriptRows: ScriptRow[] = await this.db
        .select()
        .from(scripts)
        .where(eq(scripts.id, scriptId))
        .limit(1);

      if (scriptRows.length === 0) {
        throw new NotFoundException('脚本不存在');
      }

      const scriptRow = scriptRows[0];
      const shots: ScriptShot[] = scriptRow.shots as ScriptShot[];

      // 确定要生成的镜头索引列表
      let targetIndices: number[] = [];
      if (options?.shotNos && options.shotNos.length > 0) {
        const noSet = new Set(options.shotNos);
        targetIndices = shots
          .map((s: ScriptShot, i: number) => ({ shotNo: s.shotNo, index: i }))
          .filter((item) => noSet.has(item.shotNo))
          .map((item) => item.index);
      } else {
        // 默认生成所有没有 imageUrl 的镜头
        targetIndices = shots
          .map((s: ScriptShot, i: number) => ({ hasImage: !!s.imageUrl, index: i }))
          .filter((item) => !item.hasImage)
          .map((item) => item.index);
        // 如果全部已有图，也生成全部（重新生成）
        if (targetIndices.length === 0) {
          targetIndices = shots.map((_s: ScriptShot, i: number) => i);
        }
      }

      for (const shotIndex of targetIndices) {
        try {
          await this.generateStoryboardImage(
            scriptId,
            shotIndex,
            operatorId,
            options?.productCode,
            options?.characterId,
            options?.model,
            options?.size,
          );
        } catch (shotErr) {
          this.logger.warn(
            `分镜图生成失败 script=${scriptId} shotIndex=${shotIndex}: ` +
            `${shotErr instanceof Error ? shotErr.message : String(shotErr)}`,
          );
        }
      }

      // 生成完成：更新状态为 completed（部分成功也算完成，详情通过 shots 查询）
      await this.db
        .update(scripts)
        .set({
          storyboardGenStatus: 'completed',
          storyboardGenCompletedAt: new Date(),
        })
        .where(eq(scripts.id, scriptId));
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      try {
        await this.db
          .update(scripts)
          .set({
            storyboardGenStatus: 'failed',
            storyboardGenError: errMsg,
            storyboardGenCompletedAt: new Date(),
          })
          .where(eq(scripts.id, scriptId));
      } catch (updateErr) {
        this.logger.error(
          `更新分镜图失败状态异常: ${updateErr instanceof Error ? updateErr.message : String(updateErr)}`,
        );
      }
    }
  }

  /**
   * 原子更新 shots 数组：事务内先 SELECT FOR UPDATE 加行锁，再调用 mutator，最后写回。
   * 防止并发修改不同镜头时互相覆盖丢更新。
   * mutator 接收当前 shots 数组，返回修改后的新数组。
   * 适用于需要批量改动多条 shot 或改变 shot 数量的场景。
   */
  private async updateShotsAtomically(
    scriptId: string,
    mutator: (shots: ScriptShot[]) => ScriptShot[],
  ): Promise<ScriptShot[]>
  {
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

  /**
   * 单条 shot 原子更新：用 jsonb_set 直接合并 patch 到指定下标的 shot 对象上。
   * 不会读全量→改→整列覆盖，并发改不同 shot 互不冲突。
   * patch 中的字段会被合并到目标 shot（浅合并）。
   */
  private async updateShotAtomically(
    scriptId: string,
    shotIndex: number,
    patch: Partial<ScriptShot>,
  ): Promise<void> {
    if (shotIndex < 0) {
      throw new BadRequestException('分镜索引不能为负数');
    }
    const patchJson = JSON.stringify(patch);
    const updated = await this.db
      .update(scripts)
      .set({
        shots: sql<typeof scripts.$inferInsert.shots>`
          jsonb_set(
            ${scripts.shots},
            ${`{${shotIndex}}`}::text[],
            (${scripts.shots}->${shotIndex}::integer) || ${patchJson}::jsonb,
            true
          )
        `,
      })
      .where(eq(scripts.id, scriptId))
      .returning({ id: scripts.id });
    if (updated.length === 0) {
      throw new NotFoundException('脚本不存在');
    }
  }

  private buildReferenceImagesForShot(
    productRefImages: string[],
    characterImageUrls: string[],
  ): string[] | undefined {
    const seen = new Set<string>();
    const result: string[] = [];
    for (const url of productRefImages) {
      if (url && !seen.has(url)) {
        seen.add(url);
        result.push(url);
      }
    }
    for (const url of characterImageUrls) {
      if (url && !seen.has(url)) {
        seen.add(url);
        result.push(url);
      }
    }
    return result.length > 0 ? result : undefined;
  }

  async generateStoryboardImage(
    scriptId: string,
    shotIndex: number,
    operatorId: string,
    productCode?: string,
    characterId?: string,
    model?: string,
    size?: string,
  ): Promise<GenerateStoryboardImageResponse> {
    const isAdmin = await this.isAdmin();
    const whereConditions = [eq(scripts.id, scriptId)];
    if (!isAdmin) {
      whereConditions.push(sql`(${scripts.createdBy}).user_id = ${operatorId}`);
    }
    const scriptRows: ScriptRow[] = await this.db
      .select()
      .from(scripts)
      .where(and(...whereConditions))
      .limit(1);

    if (scriptRows.length === 0) {
      const exists = await this.db.select({ id: scripts.id }).from(scripts).where(eq(scripts.id, scriptId)).limit(1);
      if (exists.length === 0) throw new NotFoundException('脚本不存在');
      throw new ForbiddenException('无权修改该脚本');
    }

    const scriptRow = scriptRows[0];
    const shots: ScriptShot[] = scriptRow.shots as ScriptShot[];

    if (shotIndex < 0 || shotIndex >= shots.length) {
      throw new BadRequestException('分镜索引超出范围');
    }

    const shot: ScriptShot = shots[shotIndex];

    let product: Product | null = null;
    if (productCode) {
      const productRows = await this.db
        .select()
        .from(products)
        .where(eq(products.code, productCode))
        .limit(1);
      if (productRows.length > 0) {
        product = transformProductRow(productRows[0]);
      }
    }

    let character: {
      id: string;
      name: string;
      description: string;
      avatar: string;
      frontImageUrl: string;
      sideImageUrl: string;
      backImageUrl: string;
      threeViewImageUrl: string;
      source: string;
      characterProfile?: Record<string, unknown>;
    } | null = null;

    // 按矩阵区分三种模式：
    // - 手选人物（前端显式传 characterId）：带人物参考图，不带 characterProfile 文字
    // - 自动建档人物（脚本绑了 characterId 但前端未传）：带人物参考图 + 带 characterProfile 文字
    // - 无人物：不加人物段，追加"产品占比≥50%"提示
    const hasExplicitCharacter = !!characterId; // 手选人物
    const hasScriptCharacter = !!scriptRow.characterId; // 脚本自动建档人物
    const effectiveCharacterId = characterId || (scriptRow.characterId ?? undefined);
    if (effectiveCharacterId) {
      const charRows = await this.db
        .select({
          id: characters.id,
          name: characters.name,
          description: characters.description,
          avatar: characters.avatar,
          frontImageUrl: characters.frontImageUrl,
          sideImageUrl: characters.sideImageUrl,
          backImageUrl: characters.backImageUrl,
          threeViewImageUrl: characters.threeViewImageUrl,
          source: characters.source,
          characterProfile: characters.characterProfile,
        })
        .from(characters)
        .where(eq(characters.id, effectiveCharacterId))
        .limit(1);
      if (charRows.length > 0) {
        character = charRows[0];
      }
    }

    // 读取脚本 localization（国家段：旁白语言/国籍/场景风格/字幕语言）
    const localizationRaw = (scriptRow.localization as Record<string, unknown> | null) ?? {};
    const localization = {
      narrationLanguage: String(localizationRaw.narrationLanguage ?? ''),
      subtitleLanguage: String(localizationRaw.subtitleLanguage ?? ''),
      nationality: String(localizationRaw.nationality ?? ''),
      sceneStyle: String(localizationRaw.sceneStyle ?? ''),
      voiceTimbre: String(localizationRaw.voiceTimbre ?? ''),
    };

    // 产品参考图（全部去重）
    const productRefImages: string[] = [];
    const seenProductRef = new Set<string>();
    if (product?.refImages && Array.isArray(product.refImages)) {
      for (const url of product.refImages) {
        const trimmed = String(url ?? '').trim();
        if (trimmed && !seenProductRef.has(trimmed)) {
          seenProductRef.add(trimmed);
          productRefImages.push(trimmed);
        }
      }
    }
    const productMainImage: string | undefined = productRefImages[0];

    // ====== 内容安全前置检查 1：品类判断 ======
    // 内衣/塑身衣/泳衣/性感服饰等高风险品类直接跳过 AI 生成，用产品主图兜底
    if (product && product.category) {
      let categoryName = product.category;
      // 尝试从 categories 表查完整名称（增强匹配）
      try {
        const catRows = await this.db
          .select({ name: categories.name })
          .from(categories)
          .where(eq(categories.name, product.category))
          .limit(1);
        if (catRows.length > 0 && catRows[0].name) {
          categoryName = catRows[0].name;
        }
      } catch (err) {
        this.logger.error('查询 categories 失败', err instanceof Error ? err.stack : String(err));
        // 查 categories 失败不影响主流程，用 products.category 原值
      }

      if (isContentSafetyCategory(categoryName)) {
        await this.updateShotsAtomically(scriptId, (currentShots: ScriptShot[]) =>
          currentShots.map((s: ScriptShot, idx: number) => {
            if (idx === shotIndex) {
              return {
                ...s,
                imageUrl: productMainImage,
                imageModel: 'product_fallback',
                imageError: '品类内容安全限制，已自动使用产品主图',
              };
            }
            return s;
          }),
        );

        void this.operationLogService.create({
          module: '脚本库',
          action: '生成分镜图',
          targetType: '脚本',
          targetCode: scriptRow.code,
          targetName: `脚本 ${scriptRow.code}`,
          detail: `${shot.shotNo || `第${shotIndex + 1}镜`}：品类「${categoryName}」触发内容安全前置降级，使用产品主图`,
          status: 'degraded',
          operatorId,
        });

        return {
          success: true,
          imageUrl: productMainImage,
          source: 'product_fallback',
          fallbackReason: 'category_content_safety',
        };
      }
    }

    // ====== 内容安全前置检查 2：错误记忆库预先检查 ======
    // 若该产品在 storyboard 阶段已有未解决的内容安全错误，直接降级
    if (
      productCode
      && productMainImage
      && await this.errorsService.hasContentSafetyErrorForProduct(productCode, 'storyboard')
    ) {
      await this.updateShotsAtomically(scriptId, (currentShots: ScriptShot[]) =>
        currentShots.map((s: ScriptShot, idx: number) => {
          if (idx === shotIndex) {
            return {
              ...s,
              imageUrl: productMainImage,
              imageModel: 'product_fallback',
              imageError: '错误记忆库命中内容安全记录，已自动使用产品主图',
            };
          }
          return s;
        }),
      );

      void this.operationLogService.create({
        module: '脚本库',
        action: '生成分镜图',
        targetType: '脚本',
        targetCode: scriptRow.code,
        targetName: `脚本 ${scriptRow.code}`,
        detail: `${shot.shotNo || `第${shotIndex + 1}镜`}：错误记忆库命中内容安全记录，跳过 AI 生成，使用产品主图`,
        status: 'degraded',
        operatorId,
      });

      return {
        success: true,
        imageUrl: productMainImage,
        source: 'product_fallback',
        fallbackReason: 'error_memory_precheck',
      };
    }

    // 第一镜的结果图作为后续镜头的风格延续参考
    const firstShotImageUrl: string | undefined = shotIndex > 0
      ? (shots[0]?.imageUrl || undefined)
      : undefined;

    const promptParts: string[] = [];

    // 首镜强化：TikTok 算法首帧停留力
    const isFirstShot = shot.shotNo === '1' || shotIndex === 0;
    if (isFirstShot) {
      promptParts.push('IMPORTANT: This is the FIRST frame of a TikTok video. It must have immediate visual impact and stop-scrolling power. Capture attention in the first moment viewers see it.');
    }

    // 一致性引导前缀（按矩阵区分人物模式）
    const consistencyParts: string[] = [];
    const characterImageUrls: string[] = [];
    if (character) {
      const seen = new Set<string>();
      const urls = [
        character.frontImageUrl,
        character.sideImageUrl,
        character.backImageUrl,
        character.threeViewImageUrl,
        character.avatar,
      ];
      for (const u of urls) {
        const trimmed = String(u ?? '').trim();
        if (trimmed && !seen.has(trimmed)) {
          seen.add(trimmed);
          characterImageUrls.push(trimmed);
        }
      }
    }
    if (character && characterImageUrls.length > 0) {
      if (hasExplicitCharacter) {
        // 手选人物：只加人物参考图，不加 characterProfile 文字描述
        consistencyParts.push('请保持人物面部特征、身材、服装颜色、发型完全一致。');
        const descParts: string[] = characterImageUrls.map((url: string, i: number) =>
          stripBase64FromPromptImage(url, `人物参考图${i + 1}`),
        );
        consistencyParts.push(`人物参考图（${characterImageUrls.length}张）：${descParts.join('，')}。`);
      } else if (hasScriptCharacter) {
        // 自动建档人物：加人物参考图 + characterProfile 文字描述
        consistencyParts.push('请保持人物面部特征、身材、服装颜色、发型完全一致。');
        const descParts: string[] = characterImageUrls.map((url: string, i: number) =>
          stripBase64FromPromptImage(url, `人物参考图${i + 1}`),
        );
        consistencyParts.push(`人物参考图（${characterImageUrls.length}张）：${descParts.join('，')}。`);
        const profile = character.characterProfile ?? {};
        const hasProfile = Object.keys(profile).some(
          (k: string) => {
            const v = profile[k];
            if (Array.isArray(v)) return v.length > 0;
            return v !== undefined && v !== null && v !== '';
          },
        );
        if (hasProfile) {
          const profileParts: string[] = [];
          if (typeof profile.age === 'string' && profile.age) profileParts.push(profile.age);
          if (typeof profile.gender === 'string' && profile.gender) profileParts.push(profile.gender);
          if (typeof profile.ethnicity === 'string' && profile.ethnicity) profileParts.push(profile.ethnicity);
          if (typeof profile.height === 'string' && profile.height) profileParts.push(profile.height);
          if (typeof profile.bodyType === 'string' && profile.bodyType) profileParts.push(profile.bodyType);
          if (typeof profile.hairStyle === 'string' && profile.hairStyle) profileParts.push(profile.hairStyle);
          if (typeof profile.hairColor === 'string' && profile.hairColor) profileParts.push(profile.hairColor);
          if (typeof profile.occupation === 'string' && profile.occupation) profileParts.push(profile.occupation);
          if (typeof profile.outfit === 'string' && profile.outfit) profileParts.push(profile.outfit);
          if (typeof profile.vibe === 'string' && profile.vibe) profileParts.push(profile.vibe);
          if (Array.isArray(profile.features) && profile.features.length > 0) {
            profileParts.push(profile.features.join(', '));
          }
          consistencyParts.push(`人物画像描述：${profileParts.join(', ')}。`);
        } else {
          consistencyParts.push(`人物描述：${character.description || character.name}。`);
        }
      }
    }
    if (productMainImage) {
      consistencyParts.push('产品外观保持一致。');
    }
    if (firstShotImageUrl) {
      consistencyParts.push(
        `第一镜风格参考图：${stripBase64FromPromptImage(
          firstShotImageUrl,
          '第一镜风格参考图',
        )}。请保持画面风格、色调、人物形象与第一镜完全一致。`,
      );
    }
    if (consistencyParts.length > 0) {
      promptParts.push(consistencyParts.join(' '));
    }

    promptParts.push('跨境电商产品短视频风格，电影级光影。vibrant colors, high contrast, professional color grading.');
    promptParts.push(`画面景别：${shot.shotType || '中景'}。`);
    promptParts.push(`画面描述：${shot.description || ''}`);
    if (shot.dialogueOriginal) {
      promptParts.push(`台词/旁白内容：${shot.dialogueOriginal}`);
    }
    if (product) {
      promptParts.push(`产品名称：${product.name}。`);
      if (product.material) {
        promptParts.push(`产品材质：${product.material}。`);
      }
      if (product.sellingPoints && product.sellingPoints.length > 0) {
        promptParts.push(`核心卖点：${product.sellingPoints.join('、')}。`);
      }
      promptParts.push('产品需自然融入画面，突出产品质感与卖点。');
      // 产品展示量化：产品类镜头要求产品占比 50%+
      const shotTypeLower = (shot.shotType || '').toLowerCase();
      const hasProductFocus = shotTypeLower.includes('产品') ||
        shotTypeLower.includes('特写') ||
        shotTypeLower.includes('展示') ||
        shotTypeLower.includes('product') ||
        shotTypeLower.includes('close-up') ||
        shotTypeLower.includes('closeup');
      if (hasProductFocus || !character) {
        promptParts.push('Product must occupy at least 50% of the frame. Show product details, texture, and quality clearly. Multiple angles if possible.');
      }
    }
    if (character && hasScriptCharacter && !hasExplicitCharacter) {
      // 自动建档人物模式：在 prompt 主体追加人物画像文字约束 + 神态要求
      const profile = character.characterProfile ?? {};
      const hasProfile = Object.keys(profile).some(
        (k: string) => {
          const v = profile[k];
          if (Array.isArray(v)) return v.length > 0;
          return v !== undefined && v !== null && v !== '';
        },
      );
      if (hasProfile) {
        const profileParts: string[] = [];
        if (typeof profile.age === 'string' && profile.age) profileParts.push(profile.age);
        if (typeof profile.gender === 'string' && profile.gender) profileParts.push(profile.gender);
        if (typeof profile.ethnicity === 'string' && profile.ethnicity) profileParts.push(profile.ethnicity);
        if (typeof profile.height === 'string' && profile.height) profileParts.push(profile.height);
        if (typeof profile.bodyType === 'string' && profile.bodyType) profileParts.push(profile.bodyType);
        if (typeof profile.hairStyle === 'string' && profile.hairStyle) profileParts.push(profile.hairStyle);
        if (typeof profile.hairColor === 'string' && profile.hairColor) profileParts.push(profile.hairColor);
        if (typeof profile.occupation === 'string' && profile.occupation) profileParts.push(profile.occupation);
        if (typeof profile.outfit === 'string' && profile.outfit) profileParts.push(profile.outfit);
        if (typeof profile.vibe === 'string' && profile.vibe) profileParts.push(profile.vibe);
        if (Array.isArray(profile.features) && profile.features.length > 0) {
          profileParts.push(profile.features.join(', '));
        }
        promptParts.push(`人物外貌特征需保持一致，人物描述：${profileParts.join(', ')}。`);
      } else {
        promptParts.push(`人物外貌特征需保持一致，人物描述：${character.description || character.name}。`);
      }
      promptParts.push('确保人物面部和身材与参考形象一致。');
      promptParts.push('Natural facial expression, energetic vibe, making eye contact with the camera.');
    } else if (character && hasExplicitCharacter) {
      // 手选人物模式：只加神态要求，不加人物画像文字（靠参考图保持一致）
      promptParts.push('确保人物面部和身材与参考形象一致。');
      promptParts.push('Natural facial expression, energetic vibe, making eye contact with the camera.');
    }

    // 国家段（localization）：把市场相关信息加进 prompt
    const localLines: string[] = [];
    if (localization.narrationLanguage) {
      localLines.push(`旁白语言：${localization.narrationLanguage}`);
    }
    if (localization.nationality) {
      localLines.push(`人物国籍：${localization.nationality}`);
    }
    if (localization.sceneStyle) {
      localLines.push(`场景风格：${localization.sceneStyle}`);
    }
    if (localization.subtitleLanguage) {
      localLines.push(`字幕语言：${localization.subtitleLanguage}`);
    }
    if (localLines.length > 0) {
      promptParts.push(`【市场本地化】${localLines.join('，')}。`);
    }
    promptParts.push('画面中不要出现任何文字、字母或符号。');

    const prompt = promptParts.join(' ');
    const targetSize = size || '1024x1792';
    const scriptName = `脚本 ${scriptRow.code}`;
    const shotLabel = shot.shotNo || `第${shotIndex + 1}镜`;
    const promptSummary = prompt.length > 80 ? `${prompt.slice(0, 80)}...` : prompt;

    try {
      const aiResult = await this.unifiedAiService.callImageGeneration(
        'image_storyboard',
        prompt,
        {
          size: targetSize,
          productCode: productCode || undefined,
          refType: 'script',
          refId: scriptRow.code,
          referenceImages: this.buildReferenceImagesForShot(productRefImages, characterImageUrls),
        },
      );
      if (!aiResult.success || !aiResult.result) {
        throw new BadRequestException(aiResult.message || '图片生成失败');
      }

      // P0 外链转存：AI 返回的是外部 URL 时先转存到平台永久存储
      let finalImageUrl: string = aiResult.result.url;
      if (this.mediaTransferService.isExternalUrl(finalImageUrl)) {
        const transferResult = await this.mediaTransferService.transferExternalImage(
          finalImageUrl,
          `storyboard_${scriptRow.code}_shot${shotIndex + 1}`,
        );
        if (transferResult?.downloadUrl) {
          finalImageUrl = transferResult.downloadUrl;
        } else {
          this.logger.warn(
            `[分镜图外链转存失败，保留原URL] script=${scriptRow.code} shot=${shotIndex + 1}`,
          );
        }
      }

      await this.updateShotsAtomically(scriptId, (currentShots: ScriptShot[]) =>
        currentShots.map((s: ScriptShot, idx: number) => {
          if (idx === shotIndex) {
            return {
              ...s,
              imageUrl: finalImageUrl,
              imageModel: aiResult.model ?? '',
              imageError: undefined,
            };
          }
          return s;
        }),
      );

      void this.operationLogService.create({
        module: '脚本库',
        action: '生成分镜图',
        targetType: '脚本',
        targetCode: scriptRow.code,
        targetName: scriptName,
        detail: `${shotLabel}：${promptSummary}`,
        status: 'success',
        operatorId,
      });

      return {
        success: true,
        imageUrl: finalImageUrl,
        model: aiResult.model ?? '',
        source: 'ai_generated',
      };
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : String(err);

      // ====== 内容安全错误自动降级 ======
      if (isContentSafetyError(errorMsg) && productMainImage && productCode) {
        await this.updateShotsAtomically(scriptId, (currentShots: ScriptShot[]) =>
          currentShots.map((s: ScriptShot, idx: number) => {
            if (idx === shotIndex) {
              return {
                ...s,
                imageUrl: productMainImage,
                imageModel: 'product_fallback',
                imageError: `内容安全拦截：${errorMsg}，已自动使用产品主图`,
              };
            }
            return s;
          }),
        );

        // 记录到错误记忆库（fire-and-forget，不阻塞主流程）
        void this.errorsService.create(
          {
            code: `storyboard_content_safety_${productCode}`,
            type: 'content_safety',
            description: `产品${product?.name || productCode}分镜图生成触发内容安全审核，已降级使用产品主图。错误信息：${errorMsg.slice(0, 500)}`,
            relatedProduct: productCode,
            stage: 'storyboard',
            taskType: 'image_generation',
            scope: 'auto_fallback',
            occurrenceCount: 1,
            errorCode: 'content_safety',
          },
          operatorId,
        ).catch((recordErr: unknown) => {
          this.logger.error(
            `记录内容安全错误失败: ${recordErr instanceof Error ? recordErr.message : String(recordErr)}`,
          );
        });

        void this.operationLogService.create({
          module: '脚本库',
          action: '生成分镜图',
          targetType: '脚本',
          targetCode: scriptRow.code,
          targetName: scriptName,
          detail: `${shotLabel}：内容安全拦截，已自动降级使用产品主图`,
          status: 'degraded',
          errorMessage: errorMsg,
          operatorId,
        });

        return {
          success: true,
          imageUrl: productMainImage,
          source: 'product_fallback',
          fallbackReason: 'content_safety_blocked',
          autoRecorded: true,
        };
      }

      // 非内容安全错误：保持原有失败逻辑
      await this.updateShotsAtomically(scriptId, (currentShots: ScriptShot[]) =>
        currentShots.map((s: ScriptShot, idx: number) => {
          if (idx === shotIndex) {
            return {
              ...s,
              imageUrl: undefined,
              imageModel: undefined,
              imageError: errorMsg,
            };
          }
          return s;
        }),
      );

      void this.operationLogService.create({
        module: '脚本库',
        action: '生成分镜图',
        targetType: '脚本',
        targetCode: scriptRow.code,
        targetName: scriptName,
        detail: `${shotLabel}：${promptSummary}`,
        status: 'failed',
        errorMessage: errorMsg,
        operatorId,
      });

      return {
        success: false,
        error: errorMsg,
      };
    }
  }

  // ====== TTS 语音合成 ======



  async generateTtsAudio(
    scriptId: string,
    operatorId: string,
    options?: {
      shotIndex?: number;
      language?: string;
      voice?: string;
      model?: string;
    },
  ): Promise<GenerateTtsResponse> {
    const isAdmin = await this.isAdmin();
    const whereConditions = [eq(scripts.id, scriptId)];
    if (!isAdmin) {
      whereConditions.push(sql`(${scripts.createdBy}).user_id = ${operatorId}`);
    }
    const scriptRows: ScriptRow[] = await this.db
      .select()
      .from(scripts)
      .where(and(...whereConditions))
      .limit(1);

    if (scriptRows.length === 0) {
      const exists = await this.db.select({ id: scripts.id }).from(scripts).where(eq(scripts.id, scriptId)).limit(1);
      if (exists.length === 0) throw new NotFoundException('脚本不存在');
      throw new ForbiddenException('无权修改该脚本');
    }

    const scriptRow = scriptRows[0];
    const shots: ScriptShot[] = scriptRow.shots as ScriptShot[];
    const localization = scriptRow.localization as Localization;

    const language = resolveTtsLanguage(localization, scriptRow.market, options?.language);
    const speed = parseSpeechRate(localization?.speechRate);
    const voice = options?.voice || undefined;

    // 确定要处理的镜头索引范围
    let targetIndices: number[] = [];
    if (options?.shotIndex !== undefined) {
      if (options.shotIndex < 0 || options.shotIndex >= shots.length) {
        throw new BadRequestException('分镜索引超出范围');
      }
      targetIndices = [options.shotIndex];
    } else {
      targetIndices = shots
        .map((_s: ScriptShot, i: number) => i)
        .filter((i: number) => {
          const s = shots[i];
          return s && s.dialogueOriginal && s.dialogueOriginal.trim().length > 0;
        });
    }

    if (targetIndices.length === 0) {
      return {
        success: false,
        error: '没有找到包含口播文本的镜头',
      };
    }

    // 跟踪每镜结果用于日志组装，写库走 updateShotAtomically 原子更新
    const shotResults = new Map<number, { audioUrl?: string; audioDuration?: number; audioModel?: string; audioError?: string; shotNo: string }>();
    let firstSuccess: GenerateTtsResponse | null = null;
    let lastError = '';
    let successCount = 0;

    for (const idx of targetIndices) {
      const shot = shots[idx];
      const text = (shot.dialogueOriginal || '').trim();

      if (!text) {
        continue;
      }

      const shotLabel = shot.shotNo || `第${idx + 1}镜`;

      try {
        const ttsResult = await this.unifiedAiService.callTts(
          'tts_script',
          text,
          {
            language,
            voice,
            model: options?.model,
            market: scriptRow.market || undefined,
            speed,
            refType: 'script',
            refId: scriptRow.code,
          },
        );

        if (!ttsResult.success || !ttsResult.result) {
          throw new BadRequestException(ttsResult.message || 'TTS 合成失败');
        }

        // 原子更新该镜的 TTS 字段
        await this.updateShotAtomically(scriptId, idx, {
          audioUrl: ttsResult.result.audioUrl,
          audioDuration: ttsResult.result.duration,
          audioModel: ttsResult.result.model,
          audioLanguage: language,
          audioError: undefined,
        });

        shotResults.set(idx, {
          audioUrl: ttsResult.result.audioUrl,
          audioDuration: ttsResult.result.duration,
          audioModel: ttsResult.result.model,
          shotNo: shot.shotNo || String(idx + 1),
        });

        successCount += 1;

        if (!firstSuccess) {
          firstSuccess = {
            success: true,
            audioUrl: ttsResult.result.audioUrl,
            duration: ttsResult.result.duration,
            language,
            model: ttsResult.result.model,
            shotNo: shot.shotNo,
          };
        }

        this.logger.log(
          `TTS 合成成功: 脚本 ${scriptRow.code} ${shotLabel}, 时长 ${ttsResult.result.duration.toFixed(2)}s, 模型 ${ttsResult.result.model}`,
        );
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        lastError = errorMsg;

        // 原子更新该镜的错误字段
        await this.updateShotAtomically(scriptId, idx, {
          audioError: errorMsg,
        });

        shotResults.set(idx, {
          audioError: errorMsg,
          shotNo: shot.shotNo || String(idx + 1),
        });

        this.logger.warn(
          `TTS 合成失败: 脚本 ${scriptRow.code} ${shotLabel}: ${errorMsg}`,
        );
      }
    }

    // 组装日志 detail：汇总镜号、语言、模型、时长、服务商
    const detailShots = targetIndices
      .map((idx: number) => {
        const result = shotResults.get(idx);
        if (result?.audioUrl) {
          return `${result.shotNo}（${result.audioDuration?.toFixed(2) ?? '-'}s）`;
        }
        return null;
      })
      .filter(Boolean)
      .join('、');
    const firstSuccessShot = firstSuccess
      ? shotResults.get(
          targetIndices.find((i: number) => {
            const r = shotResults.get(i);
            return r?.audioUrl === firstSuccess.audioUrl;
          }) ?? targetIndices[0],
        )
      : null;
    const detailModel = firstSuccessShot?.audioModel || options?.model || '默认';
    const detailProvider = firstSuccessShot?.audioModel
      ? (firstSuccessShot.audioModel.startsWith('tts-') ? 'OpenAI' : '智增增')
      : '-';
    const detail = targetIndices.length === 1
      ? `镜号：${detailShots || '-'}，语言：${language}，模型：${detailModel}，时长：${firstSuccess?.duration?.toFixed(2) ?? 0}s，服务商：${detailProvider}`
      : `共 ${targetIndices.length} 镜，成功 ${successCount} 镜，失败 ${targetIndices.length - successCount} 镜；语言：${language}，模型：${detailModel}，服务商：${detailProvider}；成功镜号：${detailShots || '-'}`;

    const scriptName = `脚本 ${scriptRow.code}`;
    void this.operationLogService.create({
      module: '脚本',
      action: 'TTS配音',
      targetType: '脚本',
      targetCode: scriptRow.code,
      targetName: scriptName,
      detail,
      status: successCount > 0 ? 'success' : 'failed',
      errorMessage: successCount === 0 ? lastError : '',
      operatorId,
    });

    if (firstSuccess) {
      // 如果是单镜头模式，返回该镜头结果；多镜头模式返回第一个成功镜头
      return firstSuccess;
    }

    return {
      success: false,
      error: lastError || '所有镜头 TTS 合成均失败',
    };
  }

  async batchGenerateTts(
    scriptId: string,
    operatorId: string,
    options?: {
      language?: string;
      voice?: string;
      model?: string;
    },
  ): Promise<BatchGenerateTtsResponse> {
    const isAdmin = await this.isAdmin();
    const whereConditions = [eq(scripts.id, scriptId)];
    if (!isAdmin) {
      whereConditions.push(sql`(${scripts.createdBy}).user_id = ${operatorId}`);
    }
    const scriptRows: ScriptRow[] = await this.db
      .select()
      .from(scripts)
      .where(and(...whereConditions))
      .limit(1);

    if (scriptRows.length === 0) {
      const exists = await this.db.select({ id: scripts.id }).from(scripts).where(eq(scripts.id, scriptId)).limit(1);
      if (exists.length === 0) throw new NotFoundException('脚本不存在');
      throw new ForbiddenException('无权修改该脚本');
    }

    const scriptRow = scriptRows[0];
    const shots: ScriptShot[] = scriptRow.shots as ScriptShot[];
    const localization = scriptRow.localization as Localization;

    const language = resolveTtsLanguage(localization, scriptRow.market, options?.language);
    const speed = parseSpeechRate(localization?.speechRate);
    const voice = options?.voice || undefined;

    const targetIndices = shots
      .map((_s: ScriptShot, i: number) => i)
      .filter((i: number) => {
        const s = shots[i];
        return s && s.dialogueOriginal && s.dialogueOriginal.trim().length > 0;
      });

    const resultItems: BatchGenerateTtsResponse['items'] = [];
    let successCount = 0;
    let failCount = 0;
    let firstAudioModel = '';

    for (const idx of targetIndices) {
      const shot = shots[idx];
      const text = (shot.dialogueOriginal || '').trim();
      const shotLabel = shot.shotNo || `第${idx + 1}镜`;

      if (!text) {
        resultItems.push({
          shotIndex: idx,
          shotNo: shot.shotNo || String(idx + 1),
          success: false,
          error: '无口播文本',
        });
        continue;
      }

      try {
        const ttsResult = await this.unifiedAiService.callTts(
          'tts_script',
          text,
          {
            language,
            voice,
            model: options?.model,
            market: scriptRow.market || undefined,
            speed,
            refType: 'script',
            refId: scriptRow.code,
          },
        );

        if (!ttsResult.success || !ttsResult.result) {
          throw new BadRequestException(ttsResult.message || 'TTS 合成失败');
        }

        // 原子更新该镜的 TTS 字段
        await this.updateShotAtomically(scriptId, idx, {
          audioUrl: ttsResult.result.audioUrl,
          audioDuration: ttsResult.result.duration,
          audioModel: ttsResult.result.model,
          audioLanguage: language,
          audioError: undefined,
        });

        if (!firstAudioModel) {
          firstAudioModel = ttsResult.result.model;
        }

        resultItems.push({
          shotIndex: idx,
          shotNo: shot.shotNo || String(idx + 1),
          success: true,
          audioUrl: ttsResult.result.audioUrl,
          duration: ttsResult.result.duration,
        });

        successCount += 1;

        this.logger.log(
          `TTS 批量合成成功: 脚本 ${scriptRow.code} ${shotLabel}, 时长 ${ttsResult.result.duration.toFixed(2)}s`,
        );
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : String(err);

        // 原子更新该镜的错误字段
        await this.updateShotAtomically(scriptId, idx, {
          audioError: errorMsg,
        });

        resultItems.push({
          shotIndex: idx,
          shotNo: shot.shotNo || String(idx + 1),
          success: false,
          error: errorMsg,
        });

        failCount += 1;

        this.logger.warn(
          `TTS 批量合成失败: 脚本 ${scriptRow.code} ${shotLabel}: ${errorMsg}`,
        );
      }
    }

    // 组装日志 detail：汇总镜号、语言、模型、时长、服务商
    const successItems = resultItems.filter((item) => item.success);
    const totalDuration = successItems.reduce((sum: number, item) => sum + (item.duration ?? 0), 0);
    const firstSuccessItem = successItems[0];
    const detailModel = firstAudioModel || options?.model || '默认';
    const detailProvider = firstAudioModel
      ? (firstAudioModel.startsWith('tts-') ? 'OpenAI' : '智增增')
      : '-';
    const shotLabels = successItems
      .map((item) => `${item.shotNo}（${item.duration?.toFixed(2) ?? '-'}s）`)
      .join('、');
    const detail = `共 ${targetIndices.length} 镜，成功 ${successCount} 镜，失败 ${failCount} 镜；语言：${language}，模型：${detailModel}，服务商：${detailProvider}，总时长：${totalDuration.toFixed(2)}s；成功镜号：${shotLabels || '-'}`;

    const scriptName = `脚本 ${scriptRow.code}`;
    void this.operationLogService.create({
      module: '脚本',
      action: 'TTS配音',
      targetType: '脚本',
      targetCode: scriptRow.code,
      targetName: scriptName,
      detail,
      status: failCount === 0 ? 'success' : 'failed',
      errorMessage: failCount > 0 ? `失败 ${failCount} 个镜头` : '',
      operatorId,
    });

    return { items: resultItems };
  }

  // ====== 爆款复刻一键任务 ======

  async startViralRecreation(
    videoUrl: string | undefined,
    videoFilePath: string | undefined,
    operatorId: string,
  ): Promise<{ taskId: string }> {
    if (!videoUrl && !videoFilePath) {
      throw new BadRequestException('请提供视频链接或上传视频文件');
    }

    const [inserted] = await this.db.insert(viralRecreationTasks)
      .values({
        status: 'pending',
        currentStage: 'uploading',
        stageProgress: 0,
        videoUrl: videoUrl || '',
        videoFilePath: videoFilePath || '',
        referenceVideoUrl: '',
        asrText: '',
        errorMessage: '',
      })
      .returning({ id: viralRecreationTasks.id });

    const taskId = inserted.id;

    void this.operationLogService.create({
      module: '脚本库',
      action: '爆款复刻一键任务创建',
      targetType: '任务',
      targetCode: taskId,
      targetName: '爆款复刻一键分析',
      detail: `创建一键分析任务`,
      status: 'success',
      operatorId,
    });

    void this.runViralRecreation(taskId, operatorId);

    return { taskId };
  }

  async getViralRecreationTask(taskId: string): Promise<ViralRecreationTask> {
    const rows = await this.db
      .select()
      .from(viralRecreationTasks)
      .where(eq(viralRecreationTasks.id, taskId))
      .limit(1);

    if (rows.length === 0) {
      throw new NotFoundException('任务不存在');
    }

    const row = rows[0];
    const analysis = row.analysisStructure as Record<string, unknown> | null;
    const matched = row.matchedProducts as MatchedProduct[];
    const generated = row.generatedScripts as BatchGenerateScriptItem[];

    const isStuck =
      row.status === 'pending' &&
      row.currentStage === 'uploading' &&
      Date.now() - row.createdAt.getTime() > 10 * 60 * 1000;

    return {
      id: row.id,
      status: row.status as ViralRecStatus,
      currentStage: row.currentStage as ViralRecStage,
      stageProgress: row.stageProgress,
      errorMessage: row.errorMessage,
      videoUrl: row.videoUrl,
      videoFilePath: row.videoFilePath,
      referenceVideoUrl: row.referenceVideoUrl,
      asrText: row.asrText,
      analysisStructure: analysis && Object.keys(analysis).length > 0
        ? normalizeVideoAnalysisStructure(analysis)
        : null,
      matchedProducts: matched || [],
      generatedScripts: generated || [],
      selectedProductIds: row.selectedProductIds || [],
      duration: Number(row.duration) || 0,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      isStuck,
    };
  }

  private async updateViralRecStage(
    taskId: string,
    stage: ViralRecStage,
    progress: number,
  ): Promise<void> {
    await this.db
      .update(viralRecreationTasks)
      .set({
        currentStage: stage,
        stageProgress: progress,
        status: 'running',
      })
      .where(eq(viralRecreationTasks.id, taskId));
  }

  private async runViralRecreation(taskId: string, operatorId: string): Promise<void> {
    try {
      const task = await this.getViralRecreationTask(taskId);
      const videoUrl = task.videoUrl || task.videoFilePath;

      if (!videoUrl) {
        throw new BadRequestException('视频地址不能为空');
      }

      let sourceVideoUrl = videoUrl;
      if (task.videoFilePath && !task.videoUrl) {
        try {
          const parsed = parseInternalFilePath(task.videoFilePath);
          if (!parsed) {
            throw new BadRequestException(
              `无法解析视频文件路径: ${task.videoFilePath.slice(0, 100)}`,
            );
          }
          sourceVideoUrl = await this.fileService
            .from(parsed.bucketId)
            .createSignedUrl(parsed.filePath, 3600);
        } catch (signError) {
          this.logger.warn(`视频签名失败: ${signError instanceof Error ? signError.message : String(signError)}`);
        }
      }

      // Stage 1: 抽帧
      await this.updateViralRecStage(taskId, 'frame_extraction', 15);
      const frameResult = await this.videoProcessingService.extractFramesAsBase64(
        sourceVideoUrl,
        8,
      ).catch(() => null);

      const frames: string[] = frameResult?.frames || [];
      if (frames.length === 0) {
        throw new BadRequestException('视频抽帧失败，请检查视频文件格式是否正确');
      }
      this.logger.log(`[${taskId}] 抽帧完成: ${frames.length} 帧`);

      // Stage 2: ASR 转写
      await this.updateViralRecStage(taskId, 'asr_transcription', 30);
      let asrResult: AsrResult | null = null;
      let asrText = '';

      try {
        const audioData = await this.videoProcessingService.extractAudioFromUrl(sourceVideoUrl);
        if (audioData?.audioBuffer && audioData.audioBuffer.length > 0 && audioData.hasAudio) {
          const asrAiResult = await this.unifiedAiService.callAsr(
            'asr_viral_recreation',
            audioData.audioBuffer,
            'mp3',
            { responseFormat: 'verbose_json' },
          );
          if (asrAiResult.success && asrAiResult.result) {
            asrResult = asrAiResult.result;
            asrText = asrResult.text || '';
            this.logger.log(`[${taskId}] ASR 完成: 语言=${asrResult.language || 'auto'}, 文本长度=${asrText.length}`);
          }
        }
      } catch (asrErr) {
        this.logger.warn(
          `[${taskId}] ASR 失败: ${asrErr instanceof Error ? asrErr.message : String(asrErr)}`,
        );
      }

      await this.db
        .update(viralRecreationTasks)
        .set({ asrText })
        .where(eq(viralRecreationTasks.id, taskId));

      // Stage 3: 视觉理解
      await this.updateViralRecStage(taskId, 'visual_analysis', 45);

      const analyzePrompt = [
        '你是一位资深短视频内容分析师，擅长拆解爆款带货视频的创意结构和转化逻辑。',
        '下面是从视频中抽取的若干关键帧（按时间顺序排列），请基于这些画面分析视频的整体结构。',
        '',
        '【分析说明】',
        '- 图片按时间顺序排列，代表视频的不同时间点',
        '- 请结合所有画面推断视频的叙事结构、镜头变化、产品展示方式',
        '- 如果有文字/字幕画面，请提取其中的关键信息',
        '',
        '【输出要求】',
        '必须输出合法的 JSON 对象，不要任何多余的文字、解释、标记或代码块。直接输出 JSON 对象本身。',
        'JSON 必须包含以下字段：',
        '1. hookType：钩子类型（字符串）',
        '2. overallStructure：整体结构（字符串）',
        '3. shotCount：镜头数量（字符串，如 "5"）',
        '4. lensLanguage：镜头语言（字符串）',
        '5. transitionStyle：转场风格（字符串）',
        '6. bgmStyle：BGM风格（字符串）',
        '7. sellingPoints：卖点顺序（字符串数组）',
        '8. painPoints：痛点切入（字符串数组）',
        '9. pacing：整体节奏（字符串）',
        '10. keyMoments：关键时间点（字符串数组）',
        '11. dialogueStyle：口播风格（字符串）',
        '12. callToAction：行动号召（字符串）',
        '13. shots：分镜拆解（数组）——每个节点包含 shotNo, duration, shotType, description, dialogueOriginal, dialogueChinese, subtitle',
        '14. fullNarration：完整口播文案（字符串）',
        '15. category：产品类目（字符串）',
        '16. targetMarket：目标市场（字符串）',
        '17. targetAudienceDesc：目标人群（字符串）',
        '18. usageScenario：使用场景（字符串）',
      ].join('\n');

      let enhancedPrompt = analyzePrompt;
      if (asrResult && asrText) {
        const asrSection = [
          '',
          '【视频口播转写（ASR）】',
          `检测语言：${asrResult.language || '自动检测'}`,
          '口播原文：',
          asrText,
        ];
        if (asrResult.segments && asrResult.segments.length > 0) {
          asrSection.push('');
          asrSection.push('分时段口播（带时间戳，单位：秒）：');
          asrResult.segments.forEach((seg) => {
            asrSection.push(`  [${seg.start.toFixed(1)}-${seg.end.toFixed(1)}] ${seg.text}`);
          });
        }
        asrSection.push('');
        asrSection.push('请结合口播原文内容和画面进行分析。各镜头的 dialogueOriginal 请填入对应时间段的口播原文，dialogueChinese 填入对应的中文翻译。');
        enhancedPrompt = [analyzePrompt, ...asrSection].join('\n');
      }

      const aiResult = await this.unifiedAiService.callVideoUnderstanding(
        'video_understanding_viral_recreation',
        frames,
        enhancedPrompt,
      );

      const rawText = aiResult.result?.text || '';
      if (!rawText) {
        throw new BadRequestException('视频理解模型返回内容为空');
      }

      // AI 返回文本解析出的 JSON 结构不确定，走 normalize 兜底补齐字段
      const rawStructure = extractJsonFromText(rawText);
      const structure = rawStructure ? normalizeVideoAnalysisStructure(rawStructure) : null;
      if (!structure) {
        throw new BadRequestException('视频理解结果解析失败，请重试');
      }

      if (asrResult) {
        structure.asrResult = asrResult;
        structure.narrationOriginal = asrText;
      }

      this.logger.log(`[${taskId}] 视觉分析完成, 类目=${structure.category}, 市场=${structure.targetMarket}`);

      await this.db
        .update(viralRecreationTasks)
        .set({
          // VideoAnalysisStructure → jsonb 列写入：结构兼容 TS 类型不互通
          analysisStructure: structure as unknown as Record<string, unknown>,
        })
        .where(eq(viralRecreationTasks.id, taskId));

      // Stage 4: 产品匹配
      await this.updateViralRecStage(taskId, 'product_matching', 65);

      const matchedProducts: MatchedProduct[] = await this.productMatcherService.matchProductsFromAnalysis(
        structure,
        { limit: 10, enableFallback: true },
      );

      this.logger.log(`[${taskId}] 产品匹配完成: ${matchedProducts.length} 个候选`);

      const topProductIds = matchedProducts.slice(0, 3).map((p) => p.productId);

      await this.db
        .update(viralRecreationTasks)
        .set({
          // MatchedProduct[] → jsonb 列写入：结构兼容 TS 类型不互通
          matchedProducts: matchedProducts as unknown as Record<string, unknown>[],
          selectedProductIds: topProductIds,
        })
        .where(eq(viralRecreationTasks.id, taskId));

      // Stage 5: 生成脚本（为 Top 3 产品生成）
      await this.updateViralRecStage(taskId, 'script_generation', 80);

      let generatedScripts: BatchGenerateScriptItem[] = [];

      if (matchedProducts.length > 0 && topProductIds.length > 0) {
        const batchResult = await this.batchAdaptFromVideo(
          topProductIds,
          structure,
          operatorId,
          sourceVideoUrl,
        );
        generatedScripts = batchResult.items;
      }

      this.logger.log(`[${taskId}] 脚本生成完成: ${generatedScripts.length} 条`);

      await this.db
        .update(viralRecreationTasks)
        .set({
          // BatchGenerateScriptItem[] → jsonb 列写入：结构兼容 TS 类型不互通
          generatedScripts: generatedScripts as unknown as Record<string, unknown>[],
          status: 'succeeded',
          stageProgress: 100,
          referenceVideoUrl: sourceVideoUrl,
        })
        .where(eq(viralRecreationTasks.id, taskId));

      void this.operationLogService.create({
        module: '脚本库',
        action: '爆款复刻一键任务成功',
        targetType: '任务',
        targetCode: taskId,
        targetName: '爆款复刻一键分析',
        detail: `一键分析完成：匹配 ${matchedProducts.length} 个产品，生成 ${generatedScripts.length} 条脚本`,
        status: 'success',
        operatorId,
      });
    } catch (error: unknown) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      this.logger.error(`[${taskId}] 一键任务失败: ${errorMsg}`);

      await this.db
        .update(viralRecreationTasks)
        .set({
          status: 'failed',
          errorMessage: errorMsg,
        })
        .where(eq(viralRecreationTasks.id, taskId));

      void this.operationLogService.create({
        module: '脚本库',
        action: '爆款复刻一键任务失败',
        targetType: '任务',
        targetCode: taskId,
        targetName: '爆款复刻一键分析',
        detail: `任务失败：${errorMsg}`,
        status: 'failed',
        errorMessage: errorMsg,
        operatorId,
      });
    }
  }

  async fillChineseTranslation(userId: string): Promise<{ total: number; translated: number; skipped: number }> {
    return this.scriptsLocalizeService.fillChineseTranslation(userId);
  }

  async batchLocalizeToVietnamese(userId: string): Promise<BatchLocalizeResult> {
    return this.scriptsLocalizeService.batchLocalizeToVietnamese(userId);
  }

  // ====== 批量翻译异步任务（转发到 ScriptsLocalizeService） ======

  startBatchLocalizeVietnamese(
    scriptIds: string[],
    userId: string,
  ): { taskId: string; total: number } {
    return this.scriptsLocalizeService.startBatchLocalizeVietnamese(scriptIds, userId);
  }

  getBatchLocalizeStatus(taskId: string): BatchTranslateTaskState | null {
    return this.scriptsLocalizeService.getBatchLocalizeStatus(taskId);
  }

  startFillChineseTranslation(userId: string): { taskId: string; total: number } {
    return this.scriptsLocalizeService.startFillChineseTranslation(userId);
  }

  getFillChineseTranslationStatus(taskId: string): BatchTranslateTaskState | null {
    return this.scriptsLocalizeService.getFillChineseTranslationStatus(taskId);
  }

  startBatchEnrich(userId: string): { taskId: string; total: number } {
    return this.scriptsLocalizeService.startBatchEnrich(userId);
  }

  getBatchEnrichStatus(taskId: string): BatchTranslateTaskState | null {
    return this.scriptsLocalizeService.getBatchEnrichStatus(taskId);
  }
}
