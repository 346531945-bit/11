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
  FileService,
} from '@server/selfhosted/platform.module';
// eslint-disable-next-line import/no-extraneous-dependencies
import { PermissionService } from '@server/selfhosted/platform.module';
import {
  and,
  asc,
  count,
  desc,
  eq,
  ilike,
  inArray,
  or,
  sql,
  getTableColumns,
} from 'drizzle-orm';
import {
  creatorAccounts,
  creativeVideos,
  creativeTrackingRuns,
} from '@server/database/schema';
import { CREATIVE_TRACKING } from '@server/common/constants';
import {
  CREATIVE_ANALYSIS_STATUSES,
  CREATIVE_RUN_STATUSES,
  CREATIVE_SCRIPT_STATUSES,
  CREATOR_PLATFORMS,
  type CreatorPlatform,
  type CreatorAccount,
  type CreativeVideo,
  type CreativeTrackingRun,
  type CreativeAnalysisStatus,
  type CreativeScriptStatus,
  type CreativeRunStatus,
  type CreateCreatorDto,
  type UpdateCreatorDto,
  type ImportResult,
  type BatchUpsertCreatorsResult,
  type MatchedProduct,
  type VideoAnalysisStructure,
  type MasterStructure,
  type Localization,
} from '@shared/api.interface';
import { ProductMatcherService } from '../scripts/product-matcher.service';
import { VideoStructureAnalyzerService } from '../video-analysis/video-structure-analyzer.service';
import { ScriptGeneratorService } from '../video-analysis/script-generator.service';
import { UnifiedAiService } from '../ai-service/unified-ai.service';
import { extractJsonFromText } from '@server/common/utils/json-extract.util';
import {
  extractPostgresErrorCode,
  PG_UNIQUE_VIOLATION,
} from '@server/common/utils/postgres-error';
import { ScriptsService } from '../scripts/scripts.service';
import { CreateScriptDto } from '../scripts/dto/create-script.dto';
import {
  normalizeMatchedProducts,
  normalizeVideoAnalysisStructure,
} from '@server/common/normalize/jsonb-normalize';

function formatDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parsePlatformAndVideoId(
  url: string,
  hintPlatform?: CreatorPlatform,
): { platform: CreatorPlatform; platformVideoId: string } {
  const lower = url.toLowerCase();
  let platform: CreatorPlatform = hintPlatform || 'other';

  if (!hintPlatform) {
    if (lower.includes('douyin.com')) {
      platform = 'douyin';
    } else if (lower.includes('tiktok.com')) {
      platform = 'tiktok';
    } else if (
      lower.includes('xiaohongshu.com') ||
      lower.includes('xhslink.com')
    ) {
      platform = 'xhs';
    } else if (lower.includes('instagram.com')) {
      platform = 'instagram';
    } else {
      platform = 'other';
    }
  }

  let platformVideoId = '';

  // 抖音：/video/ 后的数字 ID
  if (platform === 'douyin') {
    const m = url.match(/\/video\/(\d+)/);
    if (m) {
      platformVideoId = m[1];
    } else {
      const m2 = url.match(/aweme_id=(\d+)/);
      if (m2) {
        platformVideoId = m2[1];
      }
    }
  }

  // TikTok：/video/ 后的数字 ID
  if (platform === 'tiktok' && !platformVideoId) {
    const m = url.match(/\/video\/(\d+)/);
    if (m) platformVideoId = m[1];
  }

  // 小红书：/explore/ 后或 /discovery/item/ 后的 ID
  if (platform === 'xhs' && !platformVideoId) {
    const m = url.match(/\/explore\/([a-zA-Z0-9]+)/);
    if (m) platformVideoId = m[1];
    const m2 = url.match(/\/discovery\/item\/([a-zA-Z0-9]+)/);
    if (m2 && !platformVideoId) platformVideoId = m2[1];
  }

  // Instagram：/p/ 或 /reel/ /tv/ 后的短码
  if (platform === 'instagram' && !platformVideoId) {
    const m = url.match(/\/(?:p|reel|tv)\/([a-zA-Z0-9_-]+)/);
    if (m) platformVideoId = m[1];
  }

  // fallback：用 URL 本身做唯一标识（取 hash 缩减长度）
  if (!platformVideoId) {
    let hash = 0;
    for (let i = 0; i < url.length; i++) {
      hash = (hash * 31 + url.charCodeAt(i)) | 0;
    }
    platformVideoId = `url_${Math.abs(hash).toString(36)}_${url.length}`;
  }

  return { platform, platformVideoId };
}

@Injectable()
export class CreativeTrackingService {
  private readonly logger = new Logger(CreativeTrackingService.name);

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly fileService: FileService,
    private readonly productMatcherService: ProductMatcherService,
    private readonly scriptsService: ScriptsService,
    private readonly videoStructureAnalyzer: VideoStructureAnalyzerService,
    private readonly scriptGeneratorService: ScriptGeneratorService,
    private readonly unifiedAiService: UnifiedAiService,
    private readonly permissionService: PermissionService,
  ) {}

  private async isAdmin(): Promise<boolean> {
    const permData = await this.permissionService.getUserPermissions({});
    if (!permData || !permData.roles || permData.roles.length === 0) return false;
    return permData.roles.includes('admin');
  }

  // ========== Creator Account ==========

  private toCreator(row: typeof creatorAccounts.$inferSelect): CreatorAccount {
    return {
      id: row.id,
      name: row.name,
      platform: row.platform as CreatorPlatform,
      profileUrl: row.profileUrl,
      accountType: row.accountType as CreatorAccount['accountType'],
      contentFocus: row.contentFocus,
      isEnabled: row.isEnabled,
      lastFetchedAt: row.lastFetchedAt
        ? row.lastFetchedAt.toISOString()
        : undefined,
      lastVideoCount: row.lastVideoCount,
      priority: row.priority,
      remark: row.remark,
      createdAt: row.createdAt.toISOString(),
    };
  }

  async listCreators(query: {
    page?: number;
    pageSize?: number;
    platform?: CreatorPlatform;
    isEnabled?: boolean;
    keyword?: string;
  }): Promise<{
    items: CreatorAccount[];
    total: number;
    page: number;
    pageSize: number;
  }> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const conditions = [];
    if (query.platform) {
      conditions.push(eq(creatorAccounts.platform, query.platform));
    }
    if (query.isEnabled !== undefined) {
      conditions.push(eq(creatorAccounts.isEnabled, query.isEnabled));
    }
    if (query.keyword) {
      conditions.push(ilike(creatorAccounts.name, `%${query.keyword}%`));
    }

    const whereClause =
      conditions.length > 0 ? and(...conditions) : undefined;

    const [rows, totalResult] = await Promise.all([
      this.db
        .select()
        .from(creatorAccounts)
        .where(whereClause)
        .orderBy(
          desc(creatorAccounts.priority),
          desc(creatorAccounts.createdAt),
        )
        .limit(pageSize)
        .offset((page - 1) * pageSize),
      this.db
        .select({ count: count() })
        .from(creatorAccounts)
        .where(whereClause),
    ]);

    return {
      items: rows.map((r) => this.toCreator(r)),
      total: Number(totalResult[0]?.count ?? 0),
      page,
      pageSize,
    };
  }

  async getCreator(id: string): Promise<CreatorAccount> {
    const rows = await this.db
      .select()
      .from(creatorAccounts)
      .where(eq(creatorAccounts.id, id))
      .limit(1);
    if (rows.length === 0) throw new NotFoundException('博主不存在');
    return this.toCreator(rows[0]);
  }

  async createCreator(
    dto: CreateCreatorDto,
    userId: string,
  ): Promise<CreatorAccount> {
    const [row] = await this.db
      .insert(creatorAccounts)
      .values({
        name: dto.name,
        platform: dto.platform,
        profileUrl: dto.profileUrl,
        accountType: dto.accountType,
        contentFocus: dto.contentFocus ?? '',
        isEnabled: dto.isEnabled ?? true,
        priority: dto.priority ?? 0,
        remark: dto.remark ?? '',
        createdBy: userId,
        updatedBy: userId,
      })
      .returning();
    return this.toCreator(row);
  }

  async updateCreator(
    id: string,
    dto: UpdateCreatorDto,
    userId: string,
  ): Promise<CreatorAccount> {
    const patch: Partial<typeof creatorAccounts.$inferInsert> = {};
    if (dto.name !== undefined) patch.name = dto.name;
    if (dto.platform !== undefined) patch.platform = dto.platform;
    if (dto.profileUrl !== undefined) patch.profileUrl = dto.profileUrl;
    if (dto.accountType !== undefined) patch.accountType = dto.accountType;
    if (dto.contentFocus !== undefined) patch.contentFocus = dto.contentFocus;
    if (dto.isEnabled !== undefined) patch.isEnabled = dto.isEnabled;
    if (dto.priority !== undefined) patch.priority = dto.priority;
    if (dto.remark !== undefined) patch.remark = dto.remark;

    if (Object.keys(patch).length === 0) {
      throw new BadRequestException('未提供可更新字段');
    }

    patch.updatedBy = userId;

    const [updated] = await this.db
      .update(creatorAccounts)
      .set(patch)
      .where(eq(creatorAccounts.id, id))
      .returning();
    if (!updated) throw new NotFoundException('博主不存在');
    return this.toCreator(updated);
  }

  async toggleCreator(
    id: string,
    isEnabled: boolean,
    userId: string,
  ): Promise<CreatorAccount> {
    const [updated] = await this.db
      .update(creatorAccounts)
      .set({ isEnabled, updatedBy: userId })
      .where(eq(creatorAccounts.id, id))
      .returning();
    if (!updated) throw new NotFoundException('博主不存在');
    return this.toCreator(updated);
  }

  async deleteCreator(id: string, userId: string): Promise<void> {
    const rows = await this.db
      .select({ id: creatorAccounts.id, createdBy: creatorAccounts.createdBy })
      .from(creatorAccounts)
      .where(eq(creatorAccounts.id, id))
      .limit(1);
    if (rows.length === 0) throw new NotFoundException('博主不存在');

    const isAdmin = await this.isAdmin();
    if (!isAdmin) {
      const createdByVal = rows[0].createdBy;
      if (createdByVal !== userId) {
        throw new ForbiddenException('无权删除该博主');
      }
    }

    const [deleted] = await this.db
      .delete(creatorAccounts)
      .where(eq(creatorAccounts.id, id))
      .returning({ id: creatorAccounts.id });
    if (!deleted) throw new NotFoundException('博主不存在');
  }

  async batchUpsertCreators(
    items: CreateCreatorDto[],
    userId: string,
  ): Promise<BatchUpsertCreatorsResult> {
    if (!items || items.length === 0) {
      throw new BadRequestException('请提供博主数据');
    }

    const result: BatchUpsertCreatorsResult = {
      total: items.length,
      created: 0,
      updated: 0,
      failed: 0,
      items: [],
      errors: [],
    };

    for (let i = 0; i < items.length; i += 1) {
      const dto = items[i];
      try {
        const existing = await this.db
          .select()
          .from(creatorAccounts)
          .where(
            and(
              eq(creatorAccounts.platform, dto.platform),
              or(
                eq(creatorAccounts.name, dto.name),
                eq(creatorAccounts.profileUrl, dto.profileUrl),
              ),
            ),
          )
          .limit(1);

        if (existing.length > 0) {
          const row = existing[0];
          const patch: Partial<typeof creatorAccounts.$inferInsert> = {
            name: dto.name,
            platform: dto.platform,
            profileUrl: dto.profileUrl,
            accountType: dto.accountType,
            contentFocus: dto.contentFocus ?? '',
            isEnabled: dto.isEnabled ?? true,
            priority: dto.priority ?? 0,
            remark: dto.remark ?? '',
            updatedBy: userId,
          };
          const [updated] = await this.db
            .update(creatorAccounts)
            .set(patch)
            .where(eq(creatorAccounts.id, row.id))
            .returning();
          result.items.push(this.toCreator(updated));
          result.updated += 1;
        } else {
          const [inserted] = await this.db
            .insert(creatorAccounts)
            .values({
              name: dto.name,
              platform: dto.platform,
              profileUrl: dto.profileUrl,
              accountType: dto.accountType,
              contentFocus: dto.contentFocus ?? '',
              isEnabled: dto.isEnabled ?? true,
              priority: dto.priority ?? 0,
              remark: dto.remark ?? '',
              createdBy: userId,
              updatedBy: userId,
            })
            .returning();
          result.items.push(this.toCreator(inserted));
          result.created += 1;
        }
      } catch (err) {
        result.failed += 1;
        result.errors.push({
          index: i,
          message: err instanceof Error ? err.message : String(err),
        });
      }
    }

    return result;
  }

  // ========== Video Import ==========

  async importVideosByUrl(
    urls: string[],
    creatorId: string | undefined,
    platformHint: CreatorPlatform | undefined,
    userId: string,
  ): Promise<ImportResult> {
    if (!urls || urls.length === 0) {
      throw new BadRequestException('请提供视频链接');
    }

    const today = formatDateStr(new Date());
    const result: ImportResult = {
      total: urls.length,
      imported: 0,
      skipped: 0,
      failed: 0,
      items: [],
      errors: [],
    };

    const toInsert: Array<{
      platformVideoId: string;
      platform: CreatorPlatform;
      videoUrl: string;
    }> = [];

    for (const url of urls) {
      try {
        const { platform, platformVideoId } = parsePlatformAndVideoId(
          url,
          platformHint,
        );
        // 查重：按 (platform, platform_video_id)
        const existing = await this.db
          .select({ id: creativeVideos.id })
          .from(creativeVideos)
          .where(
            and(
              eq(creativeVideos.platform, platform),
              eq(creativeVideos.platformVideoId, platformVideoId),
            ),
          )
          .limit(1);

        if (existing.length > 0) {
          result.skipped += 1;
          continue;
        }

        toInsert.push({ platformVideoId, platform, videoUrl: url });
      } catch (err) {
        result.failed += 1;
        result.errors.push({
          url,
          message: err instanceof Error ? err.message : String(err),
        });
      }
    }

    // 批量插入
    for (const item of toInsert) {
      const [row] = await this.db
        .insert(creativeVideos)
        .values({
          platformVideoId: item.platformVideoId,
          platform: item.platform,
          title: `导入视频 - ${item.platformVideoId.slice(0, 20)}`,
          videoUrl: item.videoUrl,
          videoFilePath: '',
          analysisStatus: 'pending',
          scriptStatus: 'none',
          asrText: '',
          creativeSummary: '',
          creatorId: creatorId ?? null,
          batchDate: today,
          errorMessage: '',
          createdBy: userId,
          updatedBy: userId,
        })
        .onConflictDoNothing({
          target: [creativeVideos.platform, creativeVideos.platformVideoId],
        })
        .returning();

      if (row) {
        result.imported += 1;
        result.items.push(this.toVideoSummary(row));
      } else {
        result.skipped += 1;
      }
    }

    return result;
  }

  async uploadVideo(
    fileBuffer: Buffer,
    fileName: string,
    contentType: string,
    creatorId: string | undefined,
    userId: string,
    duration = 0,
  ): Promise<ImportResult> {
    if (!fileBuffer || fileBuffer.length === 0) {
      throw new BadRequestException('文件为空');
    }

    // 上传到 FileService
    const uploadResult = await this.fileService.upload(fileBuffer, {
      fileName,
      contentType,
    });
    // FileService.upload 返回类型未在 SDK 类型中完全暴露，运行时返回 {bucket_id, file_path}
    const fileInfo = uploadResult as unknown as {
      bucket_id?: string;
      bucketId?: string;
      file_path?: string;
      filePath?: string;
    };
    const bucketId = fileInfo.bucket_id || fileInfo.bucketId || '';
    const filePath = fileInfo.file_path || fileInfo.filePath || '';
    if (!bucketId || !filePath) {
      throw new BadRequestException('文件上传失败，未返回有效路径');
    }

    const today = formatDateStr(new Date());
    const platformVideoId = `upload_${Date.now()}_${Math.random()
      .toString(36)
      .slice(2, 8)}`;

    const [row] = await this.db
      .insert(creativeVideos)
      .values({
        platformVideoId,
        platform: 'other',
        title: fileName || '上传视频',
        videoUrl: '',
        videoFilePath: `${bucketId}/${filePath}`,
        analysisStatus: 'pending',
        scriptStatus: 'none',
        asrText: '',
        creativeSummary: '',
        creatorId: creatorId ?? null,
        batchDate: today,
        duration: duration > 0 ? String(duration) : '0',
        errorMessage: '',
        createdBy: userId,
        updatedBy: userId,
      })
      .returning();

    return {
      total: 1,
      imported: 1,
      skipped: 0,
      failed: 0,
      items: [this.toVideoSummary(row)],
      errors: [],
    };
  }

  async uploadLocalVideo(
    fileBuffer: Buffer,
    fileName: string,
    contentType: string,
    platform: CreatorPlatform,
    platformVideoId: string,
    creatorAccountId: string | undefined,
    userId: string,
    duration = 0,
  ): Promise<CreativeVideo> {
    if (!fileBuffer || fileBuffer.length === 0) {
      throw new BadRequestException('文件为空');
    }
    if (!platformVideoId || platformVideoId.trim().length === 0) {
      throw new BadRequestException('请提供视频编号');
    }
    if (!platform) {
      throw new BadRequestException('请选择平台');
    }

    // 去重校验：platform + platformVideoId 联合唯一
    const existing = await this.db
      .select()
      .from(creativeVideos)
      .where(
        and(
          eq(creativeVideos.platform, platform),
          eq(creativeVideos.platformVideoId, platformVideoId),
        ),
      )
      .limit(1);
    if (existing.length > 0) {
      throw new BadRequestException('该平台下此视频编号已存在');
    }

    // 上传到 FileService
    const uploadResult = await this.fileService.upload(fileBuffer, {
      fileName,
      contentType,
    });
    const fileInfo = uploadResult as unknown as {
      bucket_id?: string;
      bucketId?: string;
      file_path?: string;
      filePath?: string;
    };
    const bucketId = fileInfo.bucket_id || fileInfo.bucketId || '';
    const filePath = fileInfo.file_path || fileInfo.filePath || '';
    if (!bucketId || !filePath) {
      throw new BadRequestException('文件上传失败，未返回有效路径');
    }

    const today = formatDateStr(new Date());
    const videoFilePath = `${bucketId}/${filePath}`;

    const [row] = await this.db
      .insert(creativeVideos)
      .values({
        platformVideoId,
        platform,
        title: fileName || '本地上传视频',
        videoUrl: '',
        videoFilePath,
        analysisStatus: 'pending',
        scriptStatus: 'none',
        asrText: '',
        isVisualOnly: false,
        creativeSummary: '',
        creatorId: creatorAccountId ?? null,
        batchDate: today,
        duration: duration > 0 ? String(duration) : '0',
        errorMessage: '',
        createdBy: userId,
        updatedBy: userId,
      })
      .returning();

    return this.toVideoSummary(row);
  }

  // ========== Video List / Detail ==========

  private toVideoSummary(
    row: typeof creativeVideos.$inferSelect & { creatorName?: string | null },
  ): CreativeVideo {
    const structure =
      (row.analysisStructure as Record<string, unknown>) || {};
    const matched = (row.matchedProducts as MatchedProduct[]) || [];
    const scriptIds = row.generatedScriptIds || [];

    return {
      id: row.id,
      creatorId: row.creatorId ?? undefined,
      creatorName: row.creatorName ?? '-',
      platformVideoId: row.platformVideoId,
      platform: row.platform as CreatorPlatform,
      title: row.title,
      videoUrl: row.videoUrl,
      videoFilePath: row.videoFilePath,
      contentType: row.contentType as CreativeVideo['contentType'],
      analysisStatus: row.analysisStatus as CreativeAnalysisStatus,
      scriptStatus: row.scriptStatus as CreativeScriptStatus,
      asrText: row.asrText,
      isVisualOnly: row.isVisualOnly,
      creativeSummary: row.creativeSummary,
      analysisStructure: normalizeVideoAnalysisStructure(structure),
      matchedProducts: matched,
      generatedScriptIds: scriptIds,
      errorMessage: row.errorMessage,
      retryCount: row.retryCount,
      batchDate: row.batchDate ? String(row.batchDate) : undefined,
      createdAt: row.createdAt.toISOString(),
    };
  }

  async listVideos(query: {
    page?: number;
    pageSize?: number;
    creatorId?: string;
    analysisStatus?: CreativeAnalysisStatus;
    scriptStatus?: CreativeScriptStatus;
    batchDate?: string;
    keyword?: string;
  }): Promise<{
    items: CreativeVideo[];
    total: number;
    page: number;
    pageSize: number;
  }> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const conditions = [];

    if (query.creatorId) {
      conditions.push(eq(creativeVideos.creatorId, query.creatorId));
    }
    if (query.analysisStatus) {
      conditions.push(
        eq(creativeVideos.analysisStatus, query.analysisStatus),
      );
    }
    if (query.scriptStatus) {
      conditions.push(eq(creativeVideos.scriptStatus, query.scriptStatus));
    }
    if (query.batchDate) {
      conditions.push(eq(creativeVideos.batchDate, query.batchDate));
    }
    if (query.keyword) {
      conditions.push(ilike(creativeVideos.title, `%${query.keyword}%`));
    }

    const whereClause =
      conditions.length > 0 ? and(...conditions) : undefined;

    const [rows, totalResult] = await Promise.all([
      this.db
        .select({
          ...getTableColumns(creativeVideos),
          creatorName: creatorAccounts.name,
        })
        .from(creativeVideos)
        .leftJoin(
          creatorAccounts,
          eq(creativeVideos.creatorId, creatorAccounts.id),
        )
        .where(whereClause)
        .orderBy(desc(creativeVideos.createdAt))
        .limit(pageSize)
        .offset((page - 1) * pageSize),
      this.db
        .select({ count: count() })
        .from(creativeVideos)
        .where(whereClause),
    ]);

    return {
      items: rows.map((r) => this.toVideoSummary(r)),
      total: Number(totalResult[0]?.count ?? 0),
      page,
      pageSize,
    };
  }

  async getVideo(id: string): Promise<CreativeVideo> {
    const rows = await this.db
      .select({
        ...getTableColumns(creativeVideos),
        creatorName: creatorAccounts.name,
      })
      .from(creativeVideos)
      .leftJoin(
        creatorAccounts,
        eq(creativeVideos.creatorId, creatorAccounts.id),
      )
      .where(eq(creativeVideos.id, id))
      .limit(1);
    if (rows.length === 0) throw new NotFoundException('视频不存在');
    return this.toVideoSummary(rows[0]);
  }

  async deleteVideo(id: string, userId: string): Promise<void> {
    const rows = await this.db
      .select({
        id: creativeVideos.id,
        analysisStatus: creativeVideos.analysisStatus,
        createdBy: creativeVideos.createdBy,
      })
      .from(creativeVideos)
      .where(eq(creativeVideos.id, id))
      .limit(1);
    if (rows.length === 0) throw new NotFoundException('视频不存在');

    if (rows[0].analysisStatus === 'analyzing') {
      throw new ConflictException('任务进行中，无法删除');
    }

    const isAdmin = await this.isAdmin();
    if (!isAdmin) {
      const createdByVal = rows[0].createdBy;
      if (createdByVal !== userId) {
        throw new ForbiddenException('无权删除该视频');
      }
    }

    const [deleted] = await this.db
      .delete(creativeVideos)
      .where(eq(creativeVideos.id, id))
      .returning({ id: creativeVideos.id });
    if (!deleted) throw new NotFoundException('视频不存在');
  }

  // ========== Analysis Trigger ==========

  async triggerAnalyze(
    id: string,
    userId: string,
    modelOverrides?: { asrModel?: string; videoUnderstandingModel?: string; scriptModel?: string },
  ): Promise<CreativeVideo> {
    const video = await this.getVideo(id);
    if (video.analysisStatus === 'analyzing') {
      throw new BadRequestException('视频正在分析中');
    }

    void this.analyzeVideo(id, userId, modelOverrides);
    return this.getVideo(id);
  }

  async batchAnalyze(
    ids: string[],
    userId: string,
    modelOverrides?: { asrModel?: string; videoUnderstandingModel?: string; scriptModel?: string },
  ): Promise<{
    total: number;
    submitted: number;
    skipped: number;
    failed: number;
  }> {
    if (!ids || ids.length === 0) {
      throw new BadRequestException('请选择要分析的视频');
    }

    let submitted = 0;
    let skipped = 0;
    let failed = 0;

    for (const id of ids) {
      try {
        const rows = await this.db
          .select({
            id: creativeVideos.id,
            analysisStatus: creativeVideos.analysisStatus,
          })
          .from(creativeVideos)
          .where(eq(creativeVideos.id, id))
          .limit(1);
        if (rows.length === 0) {
          failed += 1;
          continue;
        }
        if (rows[0].analysisStatus === 'analyzing') {
          skipped += 1;
          continue;
        }
        void this.analyzeVideo(id, userId, modelOverrides);
        submitted += 1;
      } catch {
        failed += 1;
      }
    }

    return { total: ids.length, submitted, skipped, failed };
  }

  async retryAnalyze(
    id: string,
    userId: string,
    modelOverrides?: { asrModel?: string; videoUnderstandingModel?: string; scriptModel?: string },
  ): Promise<CreativeVideo> {
    const [updated] = await this.db
      .update(creativeVideos)
      .set({
        analysisStatus: 'pending',
        errorMessage: '',
        retryCount: sql`${creativeVideos.retryCount} + 1`,
        updatedBy: userId,
      })
      .where(eq(creativeVideos.id, id))
      .returning();
    if (!updated) throw new NotFoundException('视频不存在');

    void this.analyzeVideo(id, userId, modelOverrides);
    return this.toVideoSummary(updated);
  }

  // ========== Core Analysis Pipeline ==========

  private async analyzeVideo(
    id: string,
    userId: string,
    modelOverrides?: { asrModel?: string; videoUnderstandingModel?: string; scriptModel?: string },
  ): Promise<void> {
    try {
      // Step 0: 设为 analyzing
      await this.db
        .update(creativeVideos)
        .set({
          analysisStatus: 'analyzing',
          errorMessage: '',
          updatedBy: userId,
        })
        .where(eq(creativeVideos.id, id));

      const videoRow = await this.db
        .select()
        .from(creativeVideos)
        .where(eq(creativeVideos.id, id))
        .limit(1);
      if (videoRow.length === 0) {
        throw new NotFoundException('视频不存在');
      }
      const video = videoRow[0];

      // Step 1: 获取源 URL
      const sourceUrl = await this.videoStructureAnalyzer.resolveVideoSource(
        video.videoUrl,
        video.videoFilePath,
      );

      // Step 2: 抽帧（走公共服务）
      let frames: string[] = [];
      let visualAvailable = true;
      let visualUnavailableReason = '';
      this.logger.log(`[creative-tracking][${id}] 开始抽帧`);
      try {
        const fallbackDur = Number(video.duration) || 0;
        frames = await this.videoStructureAnalyzer.extractFrames(
          sourceUrl,
          8,
          fallbackDur > 0 ? fallbackDur : undefined,
        );
        this.logger.log(
          `[creative-tracking][${id}] 抽帧完成: ${frames.length} 帧`,
        );
        if (frames.length === 0) {
          visualAvailable = false;
          visualUnavailableReason = '抽帧结果为空，仅做文本分析';
        }
      } catch (frameErr: unknown) {
        visualAvailable = false;
        const reason = frameErr instanceof Error ? frameErr.message : String(frameErr);
        visualUnavailableReason = `视觉抽帧不可用：${reason}，仅文本分析`;
        this.logger.warn(
          `[creative-tracking][${id}] 抽帧失败，降级为ASR-only: ${reason}`,
        );
      }

      // Step 3: ASR（走公共服务）
      this.logger.log(`[creative-tracking][${id}] 开始 ASR`);
      const asr = await this.videoStructureAnalyzer.transcribeAudio(sourceUrl, {
        model: modelOverrides?.asrModel,
        taskType: 'asr_creative_tracking',
      });
      const asrText = asr.asrText;
      const isVisualOnly = asr.asrStatus === 'no_audio';
      if (asr.asrStatus === 'success') {
        this.logger.log(
          `[creative-tracking][${id}] ASR 完成，长度=${asrText.length}`,
        );
      } else if (asr.asrStatus === 'no_audio') {
        this.logger.log(
          `[creative-tracking][${id}] 视频无音频轨道，标记纯视觉`,
        );
      } else {
        this.logger.warn(
          `[creative-tracking][${id}] ASR 失败: ${asr.asrError}`,
        );
      }

      // Step 4: 创意结构拆解 — 视觉可用时走多模态，否则纯文本 ASR 分析
      this.logger.log(
        `[creative-tracking][${id}] 开始创意结构拆解（${visualAvailable ? '视觉+文本' : '纯文本ASR'}）`,
      );
      let analysisStructure: VideoAnalysisStructure;
      if (visualAvailable) {
        const creativePrompt = [
          '你是一位资深短视频创意分析师，专注于创意结构拆解（钩子/节奏/叙事结构/视觉套路/转场/记忆点）。',
          '下面是从视频中抽取的若干关键帧（按时间顺序排列），请基于这些画面分析视频的整体创意结构。',
          '',
          '【重要规则】',
          '1. 只拆解创意结构，不要输出带货口播话术或产品推销文案。',
          '2. 重点分析：钩子设计、节奏把控、叙事逻辑、视觉套路、转场方式、记忆点。',
          '3. 必须输出合法的 JSON 对象，不要任何多余的文字、解释、标记或代码块。',
          '',
          '【JSON 字段要求】',
          'hookType：钩子类型（字符串）',
          'overallStructure：整体创意结构（字符串）',
          'creativeHighlights：创意亮点（字符串数组）',
          'pacing：整体节奏描述（字符串）',
          'keyMoments：关键时间点/记忆点（字符串数组）',
          'visualStyle：视觉风格（字符串）',
          'transitionStyle：转场风格（字符串）',
          'targetAudience：目标人群（字符串）',
          'usageScenario：使用场景（字符串）',
          'category：视频类目（字符串）',
          'shots：分镜拆解（数组）——每个元素包含 shotNo, duration, shotType, description, dialogueOriginal, dialogueChinese, subtitle',
          'fullNarration：完整口播文案（字符串，从 ASR 中提取或根据画面推断）',
        ].join('\n');

        let finalPrompt = creativePrompt;
        if (asrText) {
          finalPrompt += [
            '',
            '【视频口播转写（ASR）】',
            `口播原文：`,
            asrText,
            '',
            '请结合口播原文和画面一起分析。各镜头的 dialogueOriginal 填入对应口播原文，dialogueChinese 填入对应的中文翻译。',
          ].join('\n');
        }

        const rawStructure = await this.videoStructureAnalyzer.callVideoUnderstanding(
          frames,
          finalPrompt,
          { model: modelOverrides?.videoUnderstandingModel, taskType: 'video_understanding_creative_tracking' },
        );
        analysisStructure = rawStructure;
      } else {
        // 纯文本 ASR 降级路径
        if (!asrText) {
          throw new Error(
            `抽帧与ASR均不可用，无法分析。视觉原因：${visualUnavailableReason}`,
          );
        }
        const textPrompt = [
          '你是一位资深短视频创意分析师，专注于创意结构拆解（钩子/节奏/叙事结构/话术套路/转场/记忆点）。',
          '下面是从视频中提取的口播转写文本（ASR），请基于这段文案分析视频的整体创意结构。',
          '注意：由于视频抽帧不可用，你只能基于口播文本进行分析，请在分析中明确这一限制。',
          '',
          '【重要规则】',
          '1. 只拆解创意结构，不要输出带货口播话术或产品推销文案。',
          '2. 重点分析：钩子设计、节奏把控、叙事逻辑、话术结构、记忆点。',
          '3. 必须输出合法的 JSON 对象，不要任何多余的文字、解释、标记或代码块。',
          '',
          '【JSON 字段要求】',
          'hookType：钩子类型（字符串）',
          'overallStructure：整体创意结构（字符串）',
          'creativeHighlights：创意亮点（字符串数组）',
          'pacing：整体节奏描述（字符串）',
          'keyMoments：关键时间点/记忆点（字符串数组）',
          'visualStyle：视觉风格（字符串，纯文本分析时标注「不可用」）',
          'transitionStyle：转场风格（字符串，纯文本分析时标注「不可用」）',
          'targetAudience：目标人群（字符串）',
          'usageScenario：使用场景（字符串）',
          'category：视频类目（字符串）',
          'shots：分镜拆解（数组）——每个元素包含 shotNo, duration, shotType, description, dialogueOriginal, dialogueChinese, subtitle',
          'fullNarration：完整口播文案（字符串）',
          '',
          '【视频口播转写（ASR）】',
          asrText,
        ].join('\n');

        const aiResult = await this.unifiedAiService.callChat(
          'text_creative_tracking_analysis',
          [{ role: 'user', content: textPrompt }],
          { temperature: 0.3, model: modelOverrides?.scriptModel },
        );
        const rawText = aiResult.result?.text || '';
        if (!rawText) {
          throw new Error('纯文本创意分析返回内容为空');
        }
        const parsed = extractJsonFromText(rawText);
        const normalized = parsed ? normalizeVideoAnalysisStructure(parsed) : null;
        if (!normalized) {
          throw new Error('纯文本创意分析结果解析失败');
        }
        analysisStructure = normalized;
      }

      // 补充 ASR 信息到分析结构
      if (asr.asrResult) {
        analysisStructure.asrResult = asr.asrResult;
        analysisStructure.narrationOriginal = asrText;
      }

      this.logger.log(
        `[creative-tracking][${id}] 创意结构拆解完成, 类目=${analysisStructure.category as string}`,
      );

      // Step 5: 产品匹配
      const matchedProducts: MatchedProduct[] =
        await this.productMatcherService.matchProductsFromAnalysis(
          analysisStructure,
          { limit: 10, minScore: 40, enableFallback: true },
        );
      this.logger.log(
        `[creative-tracking][${id}] 产品匹配完成: ${matchedProducts.length} 个候选`,
      );

      // Step 6: 写入分析结果
      await this.db
        .update(creativeVideos)
        .set({
          analysisStatus: 'succeeded',
          asrText,
          isVisualOnly,
          analysisStructure: normalizeVideoAnalysisStructure(analysisStructure),
          matchedProducts: normalizeMatchedProducts(matchedProducts),
          errorMessage: '',
          updatedBy: userId,
        })
        .where(eq(creativeVideos.id, id));

      // Step 7: 触发脚本自动生成
      if (matchedProducts.length > 0) {
        void this.generateScriptForVideo(id, userId, modelOverrides?.scriptModel);
      } else {
        // 匹配不到产品时脚本状态保持 none，并给个提示
        await this.db
          .update(creativeVideos)
          .set({
            scriptStatus: 'none',
            errorMessage: '未匹配到合适的产品，跳过脚本生成',
            updatedBy: userId,
          })
          .where(eq(creativeVideos.id, id));
      }
    } catch (error: unknown) {
      const errorMsg =
        error instanceof Error ? error.message : String(error);
      this.logger.error(
        `[creative-tracking][${id}] 创意分析失败: ${errorMsg}`,
      );
      await this.db
        .update(creativeVideos)
        .set({
          analysisStatus: 'failed',
          errorMessage: `分析失败：${errorMsg}`,
        })
        .where(eq(creativeVideos.id, id));
    }
  }

  // ========== Script Generation ==========

  private async generateScriptForVideo(
    id: string,
    userId: string,
    scriptModel?: string,
  ): Promise<void> {
    try {
      await this.db
        .update(creativeVideos)
        .set({
          scriptStatus: 'generating',
          updatedBy: userId,
        })
        .where(eq(creativeVideos.id, id));

      const videoRow = await this.db
        .select()
        .from(creativeVideos)
        .where(eq(creativeVideos.id, id))
        .limit(1);
      if (videoRow.length === 0) return;
      const video = videoRow[0];

      const analysisStructure = normalizeVideoAnalysisStructure(
        video.analysisStructure,
      );
      const matchedProducts =
        (video.matchedProducts as MatchedProduct[]) || [];

      // 目标语言：创意采集固定为中文（后续如需加选择器再扩展）
      const targetLang = '中文';
      const targetTtsLang = 'zh';

      // 前 3 个产品的 productCode（仅货号，不带名称/分类/分数）
      const topProductCodes = matchedProducts
        .slice(0, 3)
        .map((p: MatchedProduct) => p.productCode);

      // 生成外部编号 CN-SHAPEWEAR-YYYYMMDD-seq
      const today = new Date();
      const todayStr = formatDateStr(today);
      const ymd = todayStr.replace(/-/g, '');

      // 按当日 scripts 表 externalCode 前缀计数，保证幂等并发安全（事务内读取可能同号，创建失败时重试）
      const scriptCountResult = await this.db.execute(sql<{ count: string }>`
        SELECT count(*) AS count
        FROM scripts
        WHERE localization::jsonb->>'externalCode' LIKE ${`CN-SHAPEWEAR-${ymd}-%`}
      `);
      const currentCount = Number(scriptCountResult[0]?.count ?? 0);
      const seq = currentCount + 1;
      const externalCode = `CN-SHAPEWEAR-${ymd}-${String(seq).padStart(3, '0')}`;

      const fixedNegativePrompts = [
        'ruler',
        'props',
        'decorations',
        'extra people',
        'chinese text watermark',
        'deformed limbs',
        'extra fingers',
        'distorted face',
        'text',
        'watermark',
        'logo',
      ];

      // 构造 prompt
      const systemPrompt = [
        '你是一位资深短视频创意脚本策划师，擅长将爆款视频的创意结构迁移到新产品上。',
        '你的任务是：基于提供的创意分析结构和匹配到的产品，生成一条中文塑身衣创意短视频脚本。',
        '',
        '【核心原则 - 必须严格遵守】',
        '1. 只做创意类短视频脚本，迁移视觉套路/叙事结构/钩子/反差/转场/记忆点。',
        '2. 禁止生硬的带货口播话术、硬广推销台词；要自然、像真实博主分享感受。',
        '3. 产品是塑身衣（shapewear / bodysuit），语言' + targetLang + '。',
        '4. 无口播的纯画面镜头，台词项标注「无口播/纯画面」，不要编造台词。',
        '',
        '【输出格式】必须输出合法 JSON，不要任何多余文字。JSON 包含以下字段：',
        '- title: 脚本标题（' + targetLang + '）',
        '- description: 脚本简述（中文）',
        '- hookType: 钩子类型',
        '- shotCount: 分镜数（数字，如 5）',
        '- category: 类目（如 "塑身衣"）',
        '- masterStructure: 整体结构对象 { hookType, overallStructure, shotCount, lensLanguage, transitionStyle, bgmStyle }',
        '- localization: 本地化对象 { narrationLanguage: "' + targetTtsLang + '", characterSetting, sceneStyle, voiceTimbre, subtitleStyle, speechRate, externalCode }',
        '- shots: 分镜数组（5-6 个分镜），每个分镜必须包含以下 9 项字段：',
        '  shotType: 镜头/机位',
        '  shotAngle: 景别',
        '  description: 画面描述（视觉细节）',
        '  action: 人物动作',
        '  expression: 人物表情',
        '  dialogueOriginal: 台词口播（' + targetLang + '，纯画面镜写「无口播/纯画面」）',
        '  dialogueChinese: 台词中文对照（纯画面镜写「无口播/纯画面」）',
        '  subtitle: 字幕（' + targetLang + '）',
        '  soundEffect: 音效（无则写「无」）',
        '  transition: 转场',
        '- fullNarration: 完整' + targetLang + '口播全文',
        '- negativePrompts: 负面提示词数组',
        '- callToAction: 行动号召（' + targetLang + '）',
        '- relatedProductCode: 第一个产品的货号',
        '',
        '【视频参数】',
        '- 语言：' + targetLang,
        '- 分镜数：5-6 镜',
        '',
        `【产品货号（前3个，仅SPU）】${topProductCodes.join('、') || '无'}`,
        `【外部编号】${externalCode}`,
      ].join('\n');

      const userPrompt = [
        '【创意分析结构】',
        JSON.stringify(analysisStructure, null, 2),
        '',
        '【匹配产品货号列表】',
        topProductCodes.length > 0
          ? topProductCodes.join('\n')
          : '无匹配产品',
        '',
        '请根据以上信息生成' + targetLang + '塑身衣创意脚本，严格按照格式输出 JSON。',
        '注意：只迁移创意结构和视觉套路，不写硬广，不输出产品名称、分类、成本等信息。',
      ].join('\n');

      // 调用公共脚本生成服务（自定义 prompt 模式）
      // AI 生成结果为自由结构 JSON，generateWithCustomPrompt 返回值泛型未精确限定，
      // 经字段级兜底（normalizeShots 等）后使用，此处断言标注已知形状
      const parsed = await this.scriptGeneratorService.generateWithCustomPrompt(
        [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        0.8,
        scriptModel,
      ) as unknown as {
        title: string;
        description: string;
        hookType: string;
        duration: string;
        category: string;
        masterStructure: MasterStructure;
        localization: Localization & { externalCode?: string };
        shots: Array<Record<string, unknown>>;
        fullNarration: string;
        negativePrompts: string[];
        callToAction: string;
        relatedProductCode: string;
      };

      // 分镜 9 项字段兜底补齐（走公共工具方法）
      const normalizedShots = this.scriptGeneratorService.normalizeShots(
        parsed.shots,
        {
          maxShots: 6,
          defaultShotType: '固定镜头',
          defaultShotAngle: '中景',
          defaultDuration: '5s',
          defaultAction: '自然站立',
          defaultExpression: '自然',
          defaultSoundEffect: '无',
          defaultTransition: '切',
          emptyDialogueLabel: '无口播/纯画面',
        },
      );

      // 负面提示词合并去重（走公共工具方法）
      const modelNegatives: string[] = Array.isArray(parsed.negativePrompts)
        ? parsed.negativePrompts.filter(
            (s: unknown): s is string => typeof s === 'string' && s.length > 0,
          )
        : [];
      const mergedNegatives = this.scriptGeneratorService.mergeNegativePrompts(
        modelNegatives,
        fixedNegativePrompts,
      );

      // 调用 ScriptsService.create 写入 scripts 表，externalCode 并发冲突时重试递增
      let currentSeq = seq;
      let currentExternalCode = externalCode;
      let createdScript: Awaited<ReturnType<typeof this.scriptsService.create>> | null = null;
      const maxRetries = 10;

      for (let attempt = 0; attempt < maxRetries; attempt += 1) {
        // 国家段：用 AI 返回值，无则留空/默认值；不记市场标签，不做市场绑定
        const rawLoc = parsed.localization ?? ({} as Localization);
        const localization: Localization & { externalCode?: string; subtitleAnimation?: string } = {
          narrationLanguage: typeof rawLoc.narrationLanguage === 'string' && rawLoc.narrationLanguage
            ? rawLoc.narrationLanguage
            : '中文',
          subtitleLanguage: typeof rawLoc.subtitleLanguage === 'string' && rawLoc.subtitleLanguage
            ? rawLoc.subtitleLanguage
            : '中文',
          nationality: typeof rawLoc.nationality === 'string' ? rawLoc.nationality : '',
          characterSetting: typeof rawLoc.characterSetting === 'string' ? rawLoc.characterSetting : '',
          sceneStyle: typeof rawLoc.sceneStyle === 'string' ? rawLoc.sceneStyle : '',
          voiceTimbre: typeof rawLoc.voiceTimbre === 'string' ? rawLoc.voiceTimbre : '',
          subtitleStyle: typeof rawLoc.subtitleStyle === 'string' ? rawLoc.subtitleStyle : '',
          speechRate: typeof rawLoc.speechRate === 'string' ? rawLoc.speechRate : '',
          subtitleAnimation: 'fade',
          highlights: Array.isArray(rawLoc.highlights)
            ? rawLoc.highlights.filter((s: unknown): s is string => typeof s === 'string')
            : [],
          stickers: Array.isArray(rawLoc.stickers) ? rawLoc.stickers : [],
          externalCode: currentExternalCode,
        };

        const createDto = {
          // source 字段在 CreateScriptDto 中是字面量联合类型，'creative_tracking'
          // 是合法值但 TS 因 DTO 内联联合推导不出，断言明确标注合法取值
          source: 'creative_tracking' as unknown as CreateScriptDto['source'],
          // 创意采集分析的是中文博主视频内容，market 固定为 cn 是合理硬编码
          market: 'cn',
          status: 'completed',
          title: parsed.title,
          description: parsed.description,
          category: parsed.category || '塑身衣',
          duration: parsed.duration || '35s',
          hookType: parsed.hookType,
          masterStructure: parsed.masterStructure,
          localization,
          shots: normalizedShots,
          fullNarration: parsed.fullNarration,
          negativePrompts: mergedNegatives,
          relatedProductCode:
            parsed.relatedProductCode || topProductCodes[0] || '',
          callToAction: parsed.callToAction || '',
          stickerConfig: {},
        } as unknown as CreateScriptDto & {
          callToAction?: string;
          stickerConfig?: Record<string, unknown>;
        };

        try {
          createdScript = await this.scriptsService.create(createDto, userId);
          break;
        } catch (insertErr: unknown) {
          const pgCode = extractPostgresErrorCode(insertErr);
          if (pgCode === PG_UNIQUE_VIOLATION) {
            const msg =
              insertErr instanceof Error ? insertErr.message : String(insertErr);
            if (msg.includes('external_code') || msg.includes('externalCode')) {
              currentSeq += 1;
              currentExternalCode = `CN-SHAPEWEAR-${ymd}-${String(currentSeq).padStart(3, '0')}`;
              this.logger.warn(
                `[creative-tracking][${id}] externalCode 冲突，重试: ${currentExternalCode} (attempt ${attempt + 1}/${maxRetries})`,
              );
              continue;
            }
          }
          throw insertErr;
        }
      }

      if (!createdScript) {
        throw new BadRequestException(
          `外部编号重试 ${maxRetries} 次仍冲突，请稍后重试`,
        );
      }

      // 追加 generated_script_ids
      await this.db
        .update(creativeVideos)
        .set({
          scriptStatus: 'succeeded',
          generatedScriptIds: sql`array_append(${creativeVideos.generatedScriptIds}, ${createdScript.id}::uuid)`,
          updatedBy: userId,
        })
        .where(eq(creativeVideos.id, id));

      this.logger.log(
        `[creative-tracking][${id}] 脚本生成成功: ${createdScript.code}`,
      );
    } catch (error: unknown) {
      const errorMsg =
        error instanceof Error ? error.message : String(error);
      this.logger.error(
        `[creative-tracking][${id}] 脚本生成失败: ${errorMsg}`,
      );
      await this.db
        .update(creativeVideos)
        .set({
          scriptStatus: 'failed',
          errorMessage: sql`${creativeVideos.errorMessage} || ${`\n脚本生成失败：${errorMsg}`}`,
        })
        .where(eq(creativeVideos.id, id));
    }
  }

  // ========== Runs / Batches ==========

  private toRun(row: typeof creativeTrackingRuns.$inferSelect): CreativeTrackingRun {
    const creatorResults =
      (row.creatorResults as CreativeTrackingRun['creatorResults']) || {};
    return {
      id: row.id,
      runDate: String(row.runDate),
      status: row.status as CreativeRunStatus,
      totalNewVideos: row.totalNewVideos,
      scriptsGenerated: row.scriptsGenerated,
      creatorResults,
      errorMessage: row.errorMessage,
      startedAt: row.startedAt ? row.startedAt.toISOString() : undefined,
      completedAt: row.completedAt ? row.completedAt.toISOString() : undefined,
      createdAt: row.createdAt.toISOString(),
    };
  }

  async listRuns(query: {
    page?: number;
    pageSize?: number;
  }): Promise<{
    items: CreativeTrackingRun[];
    total: number;
    page: number;
    pageSize: number;
  }> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;

    const [rows, totalResult] = await Promise.all([
      this.db
        .select()
        .from(creativeTrackingRuns)
        .orderBy(desc(creativeTrackingRuns.runDate))
        .limit(pageSize)
        .offset((page - 1) * pageSize),
      this.db.select({ count: count() }).from(creativeTrackingRuns),
    ]);

    return {
      items: rows.map((r) => this.toRun(r)),
      total: Number(totalResult[0]?.count ?? 0),
      page,
      pageSize,
    };
  }

  async getRun(id: string): Promise<CreativeTrackingRun> {
    const rows = await this.db
      .select()
      .from(creativeTrackingRuns)
      .where(eq(creativeTrackingRuns.id, id))
      .limit(1);
    if (rows.length === 0) throw new NotFoundException('批次不存在');
    return this.toRun(rows[0]);
  }

  async runDaily(userId: string): Promise<CreativeTrackingRun> {
    const today = formatDateStr(new Date());

    // 幂等：同日已存在 completed 的直接返回
    const existing = await this.db
      .select()
      .from(creativeTrackingRuns)
      .where(eq(creativeTrackingRuns.runDate, today))
      .limit(1);

    if (existing.length > 0) {
      const run = existing[0];
      // completed 状态 → 直接返回
      if (run.status === 'completed') {
        return this.toRun(run);
      }
      // failed 或其他状态 → 更新为 running 重新开始
      const [updated] = await this.db
        .update(creativeTrackingRuns)
        .set({
          status: 'running',
          errorMessage: '',
          startedAt: new Date(),
          completedAt: null,
          updatedBy: userId,
        })
        .where(eq(creativeTrackingRuns.id, run.id))
        .returning();
      void this.processDailyRun(updated.id, userId);
      return this.toRun(updated);
    }

    // 新建 running 批次
    const [row] = await this.db
      .insert(creativeTrackingRuns)
      .values({
        runDate: today,
        status: 'running',
        totalNewVideos: 0,
        scriptsGenerated: 0,
        creatorResults: {},
        errorMessage: '',
        startedAt: new Date(),
        createdBy: userId,
        updatedBy: userId,
      })
      .onConflictDoNothing({ target: [creativeTrackingRuns.runDate] })
      .returning();

    if (row) {
      void this.processDailyRun(row.id, userId);
      return this.toRun(row);
    }

    // 并发插入冲突 → 重新读
    const rows = await this.db
      .select()
      .from(creativeTrackingRuns)
      .where(eq(creativeTrackingRuns.runDate, today))
      .limit(1);
    if (rows.length === 0) {
      throw new BadRequestException('创建每日批次失败');
    }
    void this.processDailyRun(rows[0].id, userId);
    return this.toRun(rows[0]);
  }

  /**
   * 异步处理当日批次：扫描 pending 视频并逐条提交分析
   */
  private async processDailyRun(runId: string, userId: string): Promise<void> {
    try {
      // 收集所有 pending 的视频 ID
      const pendingRows = await this.db
        .select({ id: creativeVideos.id })
        .from(creativeVideos)
        .where(eq(creativeVideos.analysisStatus, 'pending'))
        .orderBy(asc(creativeVideos.createdAt))
        .limit(200);

      let totalNew = 0;
      let scriptsGenerated = 0;

      // 并发池：限制同时处理的任务数，避免连接池打满
      const concurrency = CREATIVE_TRACKING.DAILY_BATCH_CONCURRENCY;
      let index = 0;

      const processOne = async (row: { id: string }): Promise<void> => {
        try {
          await this.analyzeVideo(row.id, userId);
          totalNew += 1;
          // 分析完成后统计生成的脚本数（通过回查）
          const updated = await this.db
            .select({
              generatedScriptIds: creativeVideos.generatedScriptIds,
            })
            .from(creativeVideos)
            .where(eq(creativeVideos.id, row.id))
            .limit(1);
          if (updated[0]?.generatedScriptIds?.length) {
            scriptsGenerated += updated[0].generatedScriptIds.length;
          }
        } catch {
          // 单条失败不中断整体批次
        }
      };

      const worker = async (): Promise<void> => {
        while (index < pendingRows.length) {
          const currentIndex = index++;
          await processOne(pendingRows[currentIndex]);
        }
      };

      const workerCount = Math.min(concurrency, pendingRows.length);
      const workers = Array.from({ length: workerCount }, () => worker());
      await Promise.all(workers);

      // 更新批次状态为 completed
      await this.db
        .update(creativeTrackingRuns)
        .set({
          status: 'completed',
          totalNewVideos: totalNew,
          scriptsGenerated,
          completedAt: new Date(),
          updatedBy: userId,
        })
        .where(eq(creativeTrackingRuns.id, runId));
    } catch (error: unknown) {
      this.logger.error('每日批次处理失败', error);
      await this.db
        .update(creativeTrackingRuns)
        .set({
          status: 'failed',
          errorMessage:
            error instanceof Error ? error.message : '未知错误',
          completedAt: new Date(),
          updatedBy: userId,
        })
        .where(eq(creativeTrackingRuns.id, runId));
    }
  }
}
