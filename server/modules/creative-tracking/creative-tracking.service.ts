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
import { UnifiedAiService } from '../ai-service/unified-ai.service';
import { extractJsonFromText } from '@server/common/utils/json-extract.util';
import { join } from 'path';
import {
  normalizeMatchedProducts,
  normalizeVideoAnalysisStructure,
} from '@server/common/normalize/jsonb-normalize';
import {
  product as appProduct,
  bgm as appBgm,
  script as appScript,
} from '@server/database/schema_spec';
import { ScriptV2Service, HOOK_TYPE_OPTIONS } from '../script-v2/script-v2.service';

function formatDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** v2 分镜载荷（与 app.script_shot 字段对齐） */
interface RawV2Shot {
  shotNo: number;
  duration: number;
  sceneName: string;
  sceneDesc: string;
  shotSize: string;
  camera: string;
  transition: string;
  visualDesc: string;
  action: string;
  voiceTextCn: string;
  voiceTextLocal: string;
  stickerText: string;
  refNeed: string;
  sfx: string;
  postIntent: string;
}

/** v2 脚本主表载荷 */
interface ParsedV2Script {
  title: string;
  charDesc: string;
  styling: string;
  hookType: string;
  stressWords: string[];
  shots: RawV2Shot[];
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
    private readonly scriptV2Service: ScriptV2Service,
    private readonly videoStructureAnalyzer: VideoStructureAnalyzerService,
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

  /** 本地盘 `/uploads/...` 静态路径转抽帧/ASR 可读取的绝对路径；有 bucket 时保留对象存储写法 */
  private resolveLocalFilePath(filePath: string, bucketId: string): string {
    if (bucketId) return `${bucketId}/${filePath}`;
    if (filePath.startsWith('/uploads/')) {
      const root = process.env.UPLOAD_DIR || join(process.cwd(), 'uploads');
      return join(root, filePath.slice('/uploads/'.length));
    }
    return filePath;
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
    if (!filePath) {
      throw new BadRequestException('文件上传失败，未返回有效路径');
    }
    const videoFilePath = this.resolveLocalFilePath(filePath, bucketId);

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
        videoFilePath,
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
    if (!filePath) {
      throw new BadRequestException('文件上传失败，未返回有效路径');
    }
    const videoFilePath = this.resolveLocalFilePath(filePath, bucketId);

    const today = formatDateStr(new Date());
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

  // ========== Script Generation（落 app.script + app.script_shot，与脚本库 v2 同构） ==========

  /** 钩子类型归一化：把模型自由文本映射到 v2 钩子字典，命中不了默认「效果展示」 */
  private normalizeHookType(raw: string): string {
    const text = (raw || '').trim();
    if (!text) return '效果展示';
    if ((HOOK_TYPE_OPTIONS as readonly string[]).includes(text)) return text;
    const rules: Array<[RegExp, string]> = [
      [/痛点|烦恼|困扰|尴尬|勒痕|卷边|闷热|赘肉|小肚腩/, '痛点'],
      [/对比|前后|反差|左右|同款对照/, '对比'],
      [/提问|吗\?|么\?|怎么|为什么|如何|要不要/, '提问'],
      [/场景|代入|日常|居家|出门|穿搭|通勤/, '场景代入'],
      [/价格|优惠|便宜|划算|价位|性价比/, '价格'],
      [/反常识|颠覆|居然|竟然|没想到|原来是/, '反常识'],
      [/数字|多少|百分比|几斤|厘米|分钟/, '数字'],
      [/悬念|秘密|隐藏|真相|揭秘|别划走/, '悬念'],
      [/出镜|真人|本人|博主本人/, '真人出镜'],
      [/奇幻|超现实|梦境/, '超现实奇幻'],
      [/定格/, '定格奇观'],
      [/换装|变装/, '创意换装'],
      [/证言|测评|反馈|买家|评价|口碑|亲测/, '人物证言'],
      [/挑战|健身|打卡/, '健身挑战'],
      [/萌宠|宠物|猫咪|狗狗/, '萌宠趣味'],
      [/视觉|冲击|惊艳|特写奇观/, '视觉冲击'],
      [/购物|货架|下单|橱窗/, '购物场景创意'],
      [/街头|路人|街拍/, '街头奇观'],
      [/奇观|演示|展示|上身|效果/, '效果展示'],
    ];
    for (const [re, label] of rules) {
      if (re.test(text)) return label;
    }
    return '效果展示';
  }

  /** 校验 v2 分镜硬规则，返回不合格原因；全部通过返回 null */
  private validateV2Shots(shots: RawV2Shot[]): string | null {
    if (!Array.isArray(shots) || shots.length < 4) {
      return `分镜不能少于 4 镜（当前 ${Array.isArray(shots) ? shots.length : 0} 镜）`;
    }
    if (shots.length > 6) return `分镜不能多于 6 镜（当前 ${shots.length} 镜）`;
    for (let i = 0; i < shots.length; i += 1) {
      const s = shots[i];
      const no = Number(s.shotNo) || i + 1;
      const dur = Number(s.duration);
      if (!Number.isFinite(dur) || dur <= 0) return `第 ${no} 镜时长必须大于 0`;
      if (dur > 5) return `第 ${no} 镜时长不能超过 5 秒（当前 ${dur}s）`;
      if (!String(s.sceneName || '').trim()) return `第 ${no} 镜场景名不能为空`;
      if (!String(s.voiceTextCn || '').trim()) return `第 ${no} 镜中文口播不能为空`;
      if (!String(s.voiceTextLocal || '').trim()) return `第 ${no} 镜越南语口播不能为空`;
      const sticker = String(s.stickerText || '').trim();
      if (/[\s,，、;；]/.test(sticker)) {
        return `第 ${no} 镜贴纸只能一个关键词，不能含空格或逗号`;
      }
    }
    return null;
  }

  /** 归一化模型返回的 v2 脚本载荷，补齐兜底字段 */
  private normalizeParsedScript(json: Record<string, unknown>): ParsedV2Script {
    const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
    const title = str(json.title);
    const charDesc = str(json.charDesc) || str(json.characterSetting) ||
      '25–30 岁越南本地女性，微胖身形，腰腹与大腿允许自然轮廓，严禁孕肚；自然淡妆，搭配素色贴身连衣裙与浅色家居上衣；场景为居家卧室与穿衣镜前；服装、道具与背景均无品牌、Logo、水印或文字标识。';
    const styling = str(json.styling) || str(json.sceneStyle) ||
      '居家卧室与穿衣镜前场景，素色贴身连衣裙搭配浅色家居上衣，自然光，干净无杂物背景。';
    const hookType = str(json.hookType);
    const rawWords = Array.isArray(json.stressWords) ? json.stressWords : [];
    const stressWords = rawWords
      .filter((w): w is string => typeof w === 'string' && w.trim().length > 0)
      .map((w) => w.trim())
      .slice(0, 6);

    const rawShots = Array.isArray(json.shots) ? json.shots : [];
    const shots: RawV2Shot[] = rawShots.slice(0, 6).map((raw, idx) => {
      const o = (raw ?? {}) as Record<string, unknown>;
      const durNum = Number(o.duration);
      const duration = Number.isFinite(durNum) && durNum > 0 ? durNum : 3.5;
      const fallback = (v: unknown, dft: string) => {
        const t = typeof v === 'string' ? v.trim() : '';
        return t || dft;
      };
      return {
        shotNo: idx + 1,
        duration: duration > 5 ? 5 : duration,
        sceneName: fallback(o.sceneName, `场景 ${idx + 1}`),
        sceneDesc: fallback(o.sceneDesc, ''),
        shotSize: fallback(o.shotSize, '中景'),
        camera: fallback(o.camera, '平视固定'),
        transition: fallback(o.transition, '切'),
        visualDesc: fallback(o.visualDesc, fallback(o.description, '')),
        action: fallback(o.action, '自然站立，看向镜头'),
        voiceTextCn: fallback(o.voiceTextCn, fallback(o.voiceTextChinese, '')),
        voiceTextLocal: fallback(o.voiceTextLocal, fallback(o.voiceTextVi, '')),
        stickerText: fallback(o.stickerText, ''),
        refNeed: fallback(o.refNeed, ''),
        sfx: fallback(o.sfx, fallback(o.soundEffect, '无')),
        postIntent: fallback(o.postIntent, ''),
      };
    });

    return { title, charDesc, styling, hookType, stressWords, shots };
  }

  /** 构造中越双语 v2 脚本生成 prompt */
  private buildBilingualScriptMessages(
    productCtx: {
      sku: string;
      productName: string;
      category: string;
      matchScore: number;
      sellingPoints: string[];
      painPoints: string[];
      usageScenario: string;
      targetAudience: string;
      referenceNarration: string;
      referenceStructure: string;
      referenceHook: string;
    },
    structure: VideoAnalysisStructure,
    correctionReason: string,
  ): Array<{ role: 'system' | 'user'; content: string }> {
    const hookDict = HOOK_TYPE_OPTIONS.join('/');
    const systemPrompt = [
      '你是资深越南市场短视频脚本策划师，负责把采集到的爆款创意结构迁移到指定塑身衣产品上，产出可直接进入生产线的中越双语脚本。',
      '',
      '【硬性规则】',
      '1. 产出中越双语：每镜 voiceTextCn 为中文母版口播，voiceTextLocal 为对应越南语口播；不得只给一种语言。',
      '2. 脚本不引用人物库，人物设定写在 charDesc 里；charDesc、styling 必须非空。',
      '3. hookType 必须从以下字典里选一个最贴近的：' + hookDict + '。',
      '4. 分镜 4–6 镜，单镜时长 2.5–5 秒；贴纸 stickerText 只能是单个词组，不含空格、逗号、顿号、分号。',
      '5. 只迁移创意结构、节奏与视觉套路，不写硬广推销台词；自然像真实博主分享感受。',
      '6. 人物为 25–30 岁越南本地微胖女性，允许腰腹大腿自然轮廓，严禁孕肚；不展示私密部位；画面不出现品牌、Logo、水印、文字标识。',
      '7. 只输出合法 JSON 对象，不要 Markdown 代码块、不要解释文字。',
      '',
      '【JSON 输出字段】',
      '- title: 中文脚本标题（产品卖点 + 越南市场，不超过 30 字）',
      '- charDesc: 人物设定文本（年龄、身形、妆容、发型、穿搭、场景，非空）',
      '- styling: 造型与场景描述（非空）',
      '- hookType: 字典内的钩子类型',
      '- stressWords: 3–6 个中文关键词（数组）',
      '- shots: 分镜数组，每镜字段：',
      '  shotNo(镜号,从1递增) / duration(秒,2.5–5) / sceneName(场景名) / sceneDesc(场景描述) / shotSize(景别) / camera(机位) / transition(转场) / visualDesc(画面描述) / action(人物动作) / voiceTextCn(中文口播) / voiceTextLocal(越南语口播) / stickerText(单个贴纸词组,可空) / refNeed(素材缺口说明) / sfx(音效) / postIntent(镜头意图)',
    ].join('\n');

    const userPrompt = [
      '【目标产品】',
      `货号：${productCtx.sku}`,
      `品名：${productCtx.productName}`,
      `类目：${productCtx.category}`,
      `匹配分：${productCtx.matchScore ?? '-'}`,
      productCtx.sellingPoints.length ? `卖点：${productCtx.sellingPoints.join('、')}` : '',
      productCtx.painPoints.length ? `痛点：${productCtx.painPoints.join('、')}` : '',
      productCtx.usageScenario ? `使用场景：${productCtx.usageScenario}` : '',
      productCtx.targetAudience ? `目标人群：${productCtx.targetAudience}` : '',
      '',
      '【参考视频创意结构】',
      productCtx.referenceHook ? `钩子：${productCtx.referenceHook}` : '',
      productCtx.referenceStructure ? `整体结构：${productCtx.referenceStructure}` : '',
      structure.pacing ? `节奏：${structure.pacing}` : '',
      structure.transitionStyle ? `转场：${structure.transitionStyle}` : '',
      structure.keyMoments?.length ? `记忆点：${structure.keyMoments.join('、')}` : '',
      productCtx.referenceNarration ? `参考口播：${productCtx.referenceNarration}` : '',
      '',
      '【要求】基于以上信息生成一条 4–6 镜的中越双语越南市场脚本，严格按上述 JSON 字段输出。',
      correctionReason ? `【上一轮不合格，需修正】${correctionReason}` : '',
    ].filter((line) => line !== '').join('\n');

    return [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ];
  }

  private async generateScriptForVideo(
    id: string,
    userId: string,
    scriptModel?: string,
  ): Promise<void> {
    const markDone = async (status: 'none' | 'failed', reason: string) => {
      await this.db
        .update(creativeVideos)
        .set({ scriptStatus: status, errorMessage: reason, updatedBy: userId })
        .where(eq(creativeVideos.id, id));
    };

    try {
      await this.db
        .update(creativeVideos)
        .set({ scriptStatus: 'generating', updatedBy: userId })
        .where(eq(creativeVideos.id, id));

      const videoRow = await this.db
        .select()
        .from(creativeVideos)
        .where(eq(creativeVideos.id, id))
        .limit(1);
      if (videoRow.length === 0) return;
      const video = videoRow[0];

      const analysisStructure = normalizeVideoAnalysisStructure(video.analysisStructure);
      const matchedProducts = (video.matchedProducts as MatchedProduct[]) || [];

      // 1) 产品匹配：无候选或货号在产品库不存在 → 不生成
      if (matchedProducts.length === 0) {
        await markDone('none', '未匹配到产品，请先在产品库建档后再生成脚本');
        return;
      }
      const top = matchedProducts[0];
      const sku = (top.productCode || '').trim();
      if (!sku) {
        await markDone('none', '未匹配到有效产品货号，请先在产品库建档');
        return;
      }
      const [productRow] = await this.db
        .select({
          sku: appProduct.sku,
          productName: appProduct.productName,
          categoryCode: appProduct.categoryCode,
        })
        .from(appProduct)
        .where(and(eq(appProduct.sku, sku), eq(appProduct.isDeleted, false)))
        .limit(1);
      if (!productRow) {
        await markDone('none', `未匹配到产品，请先在产品库建档（货号 ${sku} 不存在或已下架）`);
        return;
      }

      const productCtx = {
        sku: productRow.sku,
        productName: productRow.productName,
        category: productRow.categoryCode,
        matchScore: top.matchScore,
        sellingPoints: analysisStructure.sellingPoints || [],
        painPoints: analysisStructure.painPoints || [],
        usageScenario: analysisStructure.usageScenario || '',
        targetAudience: analysisStructure.targetAudienceDesc || '',
        referenceNarration: analysisStructure.fullNarration || video.asrText || '',
        referenceStructure: analysisStructure.overallStructure || '',
        referenceHook: analysisStructure.hookType || '',
      };

      // 2) 调 LLM 生成中越双语 v2 脚本；硬规则不合格重试一次
      let parsed: ParsedV2Script | null = null;
      let lastReason = '';
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const messages = this.buildBilingualScriptMessages(
          productCtx,
          analysisStructure,
          attempt > 0 ? lastReason : '',
        );
        const aiResult = await this.unifiedAiService.callChat(
          'text_viral_custom_prompt',
          messages,
          { temperature: 0.8, model: scriptModel },
        );
        const rawText = aiResult.result?.text || '';
        if (!rawText) throw new BadRequestException('脚本生成模型返回为空');
        const parsedJson = extractJsonFromText(rawText);
        if (!parsedJson) throw new BadRequestException('脚本生成结果解析失败');
        parsed = this.normalizeParsedScript(parsedJson);
        const reason = this.validateV2Shots(parsed.shots);
        if (!reason) break;
        lastReason = reason;
        this.logger.warn(
          `[creative-tracking][${id}] 脚本第 ${attempt + 1} 轮校验不合格: ${reason}`,
        );
      }
      if (!parsed) throw new BadRequestException('脚本生成结果为空');
      // 贴纸缺省用品类关键词兜底（单个词组，不含空格/分隔符），保证分镜 18 列均有值
      const defaultSticker = productRow.categoryCode || '塑身裤';
      for (const shot of parsed.shots) {
        if (!shot.stickerText.trim()) shot.stickerText = defaultSticker;
      }
      const shotReason = this.validateV2Shots(parsed.shots);
      if (shotReason) throw new BadRequestException(`分镜校验未通过：${shotReason}`);

      // 3) 默认 BGM：取库内第一个未停用 BGM
      const [bgmRow] = await this.db
        .select({ bgmId: appBgm.bgmId })
        .from(appBgm)
        .where(eq(appBgm.isDeleted, false))
        .orderBy(asc(appBgm.bgmId))
        .limit(1);
      const bgmId = bgmRow?.bgmId || 'BGM-005';

      // 4) 落 v2 主表 → 分镜整表写入 → root_script_id 自指
      const createBody = {
        title: parsed.title || `${productRow.productName}·创意采集脚本`,
        sku: productRow.sku,
        countryCode: 'vn',
        langCode: 'vi',
        voiceCode: 'vi-VN-HoaiMyNeural',
        speed: '1.0',
        styling: parsed.styling,
        bgmId,
        hookType: this.normalizeHookType(parsed.hookType),
        charDesc: parsed.charDesc,
        source: '创意采集',
        status: '草稿',
        qualityScore: 5,
        stressWords: parsed.stressWords.join('、'),
        refVideoUrl: video.videoUrl || video.videoFilePath || null,
      };
      const created = await this.scriptV2Service.create(createBody);
      await this.scriptV2Service.replaceShots(created.scriptId, parsed.shots);
      await this.db
        .update(appScript)
        .set({ rootScriptId: created.scriptId })
        .where(eq(appScript.scriptId, created.scriptId));

      // 5) 回写视频记录（v2 script_id 为字符串编号，进文本数组）
      await this.db
        .update(creativeVideos)
        .set({
          scriptStatus: 'succeeded',
          generatedScriptIds: sql`array_append(${creativeVideos.generatedScriptIds}, ${created.scriptId}::text)`,
          errorMessage: '',
          updatedBy: userId,
        })
        .where(eq(creativeVideos.id, id));

      this.logger.log(
        `[creative-tracking][${id}] 脚本生成成功: ${created.scriptId}（sku=${productRow.sku}，分镜 ${parsed.shots.length}）`,
      );
    } catch (error: unknown) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      this.logger.error(`[creative-tracking][${id}] 脚本生成失败: ${errorMsg}`);
      await markDone('failed', `脚本生成失败：${errorMsg}`);
    }
  }


  // ========== Runs / Batches ==========

  /** 按批次日期回查视频记录，统计分析 / 脚本成功失败条数与耗时 */
  private async enrichRun(row: typeof creativeTrackingRuns.$inferSelect): Promise<CreativeTrackingRun> {
    const creatorResults =
      (row.creatorResults as CreativeTrackingRun['creatorResults']) || {};
    const runDate = String(row.runDate);
    const rows = await this.db
      .select({
        analysisStatus: creativeVideos.analysisStatus,
        scriptStatus: creativeVideos.scriptStatus,
      })
      .from(creativeVideos)
      .where(eq(creativeVideos.batchDate, runDate));

    const analysisSucceeded = rows.filter((r) => r.analysisStatus === 'succeeded').length;
    const analysisFailed = rows.filter((r) => r.analysisStatus === 'failed').length;
    const scriptSucceeded = rows.filter((r) => r.scriptStatus === 'succeeded').length;
    const scriptFailed = rows.filter((r) => r.scriptStatus === 'failed').length;

    let durationSec: number | null = null;
    if (row.startedAt && row.completedAt) {
      durationSec = Math.max(0, Math.round((row.completedAt.getTime() - row.startedAt.getTime()) / 1000));
    }

    return {
      id: row.id,
      runDate,
      status: row.status as CreativeRunStatus,
      totalNewVideos: row.totalNewVideos,
      scriptsGenerated: row.scriptsGenerated,
      creatorResults,
      errorMessage: row.errorMessage,
      startedAt: row.startedAt ? row.startedAt.toISOString() : undefined,
      completedAt: row.completedAt ? row.completedAt.toISOString() : undefined,
      createdAt: row.createdAt.toISOString(),
      analysisSucceeded,
      analysisFailed,
      scriptSucceeded,
      scriptFailed,
      durationSec,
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

    const items = await Promise.all(rows.map((r) => this.enrichRun(r)));
    return {
      items,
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
    return this.enrichRun(rows[0]);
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
        return this.enrichRun(run);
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
      return this.enrichRun(updated);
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
      return this.enrichRun(row);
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
    return this.enrichRun(rows[0]);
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
