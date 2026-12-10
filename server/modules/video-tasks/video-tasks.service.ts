import {
  Injectable,
  Inject,
  Logger,
  NotFoundException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@server/selfhosted/platform.module';
// eslint-disable-next-line import/no-extraneous-dependencies
import { PermissionService } from '@server/selfhosted/platform.module';
import { videoTasks, products, scripts, characters, hookVariants, customModels, costLogs, consistencyChecks, productImageSetItems, finalVideos, viralRecreationTasks } from '@server/database/schema';
import { eq, and, gte, lt, ilike, or, desc, like, sql, inArray } from 'drizzle-orm';
import type { PgTable, PgColumn } from 'drizzle-orm/pg-core';
import { count, sum } from 'drizzle-orm';
import { buildIlikePattern } from '@server/common/utils/escape-like';
import type {
  VideoTask,
  VideoTaskStatus,
  VideoTaskListQuery,
  VideoTaskEstimateRequest,
  VideoTaskEstimateResponse,
  ListResponse,
  ReferenceImageItem,
  VideoTaskStats,
  BatchCreateVideoTasksRequest,
  BatchCreateVideoTasksResponse,
  BatchCreateVideoTasksResultItem,
  BatchVideoTaskStatusResponse,
  BatchOperationResponse,
  BatchOperationError,
  VideoTaskSource,
  VideoModelOption,
  ConsistencyCheckSummary,
} from '@shared/api.interface';
import {
  MARKET_LANGUAGES,
  VIDEO_TASK_STATUSES,
  isVideoTaskStatus,
  type AiTaskType,
  VIDEO_TASK_STATUS_LABELS,
  VIDEO_TASK_SOURCES,
  isVideoTaskSource,
  resolveMarket,
  DEFAULT_MARKET,
} from '@shared/api.interface';
import { CreateVideoTaskDto } from './dto/create-video-task.dto';
import { UnifiedAiService } from '../ai-service/unified-ai.service';
import { AiRouterService } from '../ai-service/ai-router.service';
import { ModelRegistryService } from '../ai-service/model-registry.service';
import { AiCacheService } from '../ai-service/ai-cache.service';
import { VideoProcessingService } from '../ai-service/video-processing.service';
import { OperationLogService } from '../operation-logs/operation-log.service';
import { CostLogsService } from '../cost-stats/cost-logs.service';
import { MediaTransferService } from '@server/common/utils/media-transfer.service';
import { VideoTaskSseManager } from './video-task.sse';
import { TaskSchedulerService } from '@server/common/scheduler/task-scheduler.service';
import { ConsistencyCheckService } from '../consistency-check/consistency-check.service';
import {
  parseReferenceImages,
  parseStringArray,
} from '@server/common/schemas/jsonb-schemas';
import { safeDateIso } from '@server/common/utils/date';
import { validateReferenceAssets } from '@server/common/utils/asset-validation';
import { SYSTEM, VIDEO_TASKS } from '@server/common/constants';
import {
  extractPostgresErrorCode,
  PG_UNIQUE_VIOLATION,
} from '@server/common/utils/postgres-error';
import { extractUserIdFromProfile } from '@server/common/utils/user-profile';

const TERMINAL_STATUSES: readonly VideoTaskStatus[] = [
  'succeeded',
  'failed',
  'canceled',
] as const;

@Injectable()
export class VideoTasksService {
  private readonly logger = new Logger(VideoTasksService.name);

  /**
   * 单任务刷新锁：防止同一任务并发 refresh 导致重复 tryFallbackOnFailure 二次提交
   * key = taskId, value = Promise<当前刷新结果>
   */
  private readonly refreshLocks = new Map<string, Promise<VideoTask>>();

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly unifiedAiService: UnifiedAiService,
    private readonly aiRouterService: AiRouterService,
    private readonly modelRegistryService: ModelRegistryService,
    private readonly aiCacheService: AiCacheService,
    private readonly videoProcessingService: VideoProcessingService,
    private readonly operationLogService: OperationLogService,
    private readonly costLogService: CostLogsService,
    private readonly sseManager: VideoTaskSseManager,
    private readonly permissionService: PermissionService,
    private readonly taskScheduler: TaskSchedulerService,
    private readonly consistencyCheckService: ConsistencyCheckService,
    private readonly mediaTransferService: MediaTransferService,
  ) {}

  onModuleInit(): void {
    this.taskScheduler.registerTask(
      'video-task-polling',
      VIDEO_TASKS.POLL_INTERVAL_MS,
      () => this.handlePollingTick(),
    );
    this.logger.log(
      `[定时轮询] 已注册到调度器，间隔 ${VIDEO_TASKS.POLL_INTERVAL_MS / 1000}s`,
    );
  }

  private async getModelRate(model: string): Promise<number> {
    const rows = await this.db
      .select({ billingRate: customModels.billingRate })
      .from(customModels)
      .where(eq(customModels.modelId, model))
      .limit(1);
    if (rows.length === 0 || rows[0].billingRate === null || rows[0].billingRate === undefined) {
      return 1;
    }
    return Number(rows[0].billingRate);
  }

  private parseDurationSeconds(duration: string): number {
    const match = duration.match(/^(\d+)\s*s?$/i);
    if (match) return Number(match[1]);
    const num = Number(duration);
    if (!Number.isNaN(num) && num > 0) return num;
    return 30;
  }

  // 视频时长向上取整到服务商档位（4/6/8/15/20/30 秒）
  // 预估和实扣使用同一口径，避免少扣费
  private roundUpDurationToTier(seconds: number): number {
    const tiers = VIDEO_TASKS.DURATION_TIERS;
    for (const t of tiers) {
      if (seconds <= t) return t;
    }
    return tiers[tiers.length - 1];
  }

  /**
   * 获取指定视频模型支持的时长档位（秒），升序排列
   */
  getVideoDurationTiers(model: string, displayName?: string): number[] {
    return this.modelRegistryService.getVideoDurationTiers(model, displayName);
  }

  getVideoDurationBounds(model: string, displayName?: string): { minDuration: number; maxDuration: number } {
    return this.modelRegistryService.getVideoDurationBounds(model, displayName);
  }

  /**
   * 校验视频时长是否在模型支持区间内，超限时抛出 BadRequestException
   * 优先用 displayName 解析时长（与前端 /models/:modelId/duration-bounds 同一套逻辑）
   */
  private validateVideoDuration(
    durationSeconds: number,
    model: string,
    displayName?: string,
  ): void {
    const { minDuration, maxDuration } =
      this.modelRegistryService.getVideoDurationBounds(model, displayName);
    if (durationSeconds < minDuration || durationSeconds > maxDuration) {
      throw new BadRequestException(
        `时长 ${durationSeconds} 秒超出模型 ${displayName || model} 支持范围（${minDuration}-${maxDuration} 秒）`,
      );
    }
  }

  private async generateTaskNo(): Promise<string> {
    const now = new Date();
    const year = String(now.getFullYear()).slice(-2);
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const datePart = `${year}${month}${day}`;
    const prefix = `VIDEOTASK-${datePart}-`;

    const result = await this.db
      .select({ taskNo: videoTasks.taskNo })
      .from(videoTasks)
      .where(like(videoTasks.taskNo, `${prefix}%`))
      .orderBy(desc(videoTasks.taskNo))
      .limit(1);

    let seq = 1;
    if (result.length > 0 && result[0].taskNo) {
      const parts = result[0].taskNo.split('-');
      const lastSeq = Number(parts[parts.length - 1]);
      if (!Number.isNaN(lastSeq)) {
        seq = lastSeq + 1;
      }
    }
    return `${prefix}${String(seq).padStart(3, '0')}`;
  }

  private rowToVideoTask(
    row: typeof videoTasks.$inferSelect & { scriptTitle?: string | null },
  ): VideoTask {
    const baseRow = row as typeof videoTasks.$inferSelect;
    const refImages: ReferenceImageItem[] = parseReferenceImages(baseRow.referenceImages);
    const refVideos: string[] = parseStringArray(baseRow.referenceVideos);

    const status = isVideoTaskStatus(baseRow.status) ? baseRow.status : 'queued';

    // scriptName 兜底链路：
    // 1. 数据库 script_name 非空直接用
    // 2. 有 script_code 时用 left join 得到的脚本 title
    // 3. 无脚本但有 product_name 时，用产品名 +「直连出片」
    // 4. 都没有时，用「未命名任务」兜底
    let displayScriptName: string = baseRow.scriptName;
    if (!displayScriptName) {
      if (baseRow.scriptCode && row.scriptTitle) {
        displayScriptName = row.scriptTitle;
      } else if (baseRow.productName) {
        displayScriptName = `${baseRow.productName} · 直连出片`;
      } else {
        displayScriptName = '未命名任务';
      }
    }

    return {
      id: baseRow.id,
      taskNo: baseRow.taskNo,
      taskType: baseRow.taskType as VideoTask['taskType'],
      status,
      source: (isVideoTaskSource(baseRow.source) ? baseRow.source : 'production') as VideoTaskSource,
      provider: baseRow.provider,
      providerConfigId: baseRow.providerConfigId ?? undefined,
      model: baseRow.model,
      modelDisplayName: baseRow.model,
      providerTaskId: baseRow.providerTaskId,
      productCode: baseRow.productCode,
      productName: baseRow.productName,
      scriptCode: baseRow.scriptCode,
      scriptName: displayScriptName,
      characterId: baseRow.characterId ?? undefined,
      characterName: baseRow.characterName,
      prompt: row.prompt,
      referenceImages: refImages,
      referenceVideos: refVideos,
      duration: row.duration,
      resolution: row.resolution,
      aspectRatio: row.aspectRatio,
      estimatedPoints: row.estimatedPoints,
      pointsCharged: row.pointsCharged,
      resultUrl: row.resultUrl,
      thumbnailUrl: row.thumbnailUrl,
      errorMessage: row.errorMessage,
      shotNo: row.shotNo,
      storyboardImageUrl: row.storyboardImageUrl,
      market: row.market,
      createdBy: extractUserIdFromProfile(row.createdBy),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      completedAt: safeDateIso(row.completedAt),
      resultUnavailable: this.isPresignedUrlExpired(baseRow.resultUrl),
    };
  }

  /**
   * 判断预签名 URL 是否已过期（含 X-Amz-Expires 参数）
   * 非预签名 URL 返回 false
   */
  private isPresignedUrlExpired(url: string): boolean {
    if (!url) return false;
    if (!url.includes('X-Amz-Expires') && !url.includes('r2.cloudflarestorage.com')) {
      return false;
    }
    try {
      const urlObj = new URL(url);
      const amzDate = urlObj.searchParams.get('X-Amz-Date');
      const expiresStr = urlObj.searchParams.get('X-Amz-Expires');
      if (!amzDate || !expiresStr) {
        // 有预签名特征但无过期参数，保守认为可用
        return false;
      }
      const expires = Number(expiresStr);
      if (!Number.isFinite(expires) || expires <= 0) return false;
      // X-Amz-Date 格式: YYYYMMDDTHHMMSSZ
      const year = Number(amzDate.slice(0, 4));
      const month = Number(amzDate.slice(4, 6)) - 1;
      const day = Number(amzDate.slice(6, 8));
      const hour = Number(amzDate.slice(9, 11));
      const minute = Number(amzDate.slice(11, 13));
      const second = Number(amzDate.slice(13, 15));
      const startTime = Date.UTC(year, month, day, hour, minute, second);
      if (Number.isNaN(startTime)) return false;
      const expireTime = startTime + expires * 1000;
      return Date.now() > expireTime;
    } catch {
      return false;
    }
  }

  /**
   * 判断 URL 是否是预签名 URL（服务商返回的临时链接，需要转存为永久链接）
   * 已废弃：请使用 needsTransfer 判断
   */
  private isPresignedUrl(url: string): boolean {
    return this.needsTransfer(url);
  }

  /**
   * 判断是否是需要转存的外部 http/https 结果链接（比 isPresignedUrl 覆盖更广）。
   * - 已在平台存储（内部相对路径 /app/.../storage/object/）→ false
   * - 预签名特征（X-Amz-Expires 或 r2.cloudflarestorage.com）→ true
   * - 包含已知临时域名特征 → true
   * - 其他 http/https → 也转存（保守策略：凡外部结果 URL 一律转存）
   * - 非 http/https、data URL、内部路径 → false
   */
  needsTransfer(url: string): boolean {
    if (!url) return false;

    // 平台内部路径：无需转存
    if (this.mediaTransferService.isPlatformUrl(url)) return false;
    if (url.startsWith('data:')) return false;

    if (!/^https?:\/\//i.test(url)) return false;

    // 预签名特征
    if (url.includes('X-Amz-Expires') || url.includes('r2.cloudflarestorage.com')) {
      return true;
    }

    // 已知临时域名特征（host 包含匹配，小写比较）
    const lower = url.toLowerCase();
    const tempDomainPatterns = [
      'zhiyingai',
      'zhiyingai.xyz',
      'wuyeai',
      'wuyeai.cn',
      'lingjing',
      'ljvideo',
      'zengzenzen',
      'zhizengzeng',
      'zzz-ai',
    ];
    for (const pattern of tempDomainPatterns) {
      if (lower.includes(pattern)) {
        return true;
      }
    }

    // 保守策略：所有外部 http/https 结果 URL 都转存
    return true;
  }

  private isTerminalStatus(status: VideoTaskStatus): boolean {
    return TERMINAL_STATUSES.includes(status);
  }

  /**
   * 批量填充 modelDisplayName：根据 providerConfigId + model 查询 custom_models 表的 display_name
   * 查不到时保持原值（= model，兜底）
   */
  private async fillModelDisplayNames(tasks: VideoTask[]): Promise<VideoTask[]> {
    if (tasks.length === 0) return tasks;

    // 收集所有 (providerConfigId, model) 组合，去重
    const pairs = new Map<string, { configId: string; model: string }>();
    for (const t of tasks) {
      if (!t.providerConfigId || !t.model) continue;
      const key = `${t.providerConfigId}|${t.model.toLowerCase()}`;
      if (!pairs.has(key)) {
        pairs.set(key, { configId: t.providerConfigId, model: t.model });
      }
    }

    if (pairs.size === 0) return tasks;

    const pairList = Array.from(pairs.values());
    const configIds = [...new Set(pairList.map((p) => p.configId))];

    // 批量查询 custom_models 表的 display_name
    const rows = await this.db
      .select({
        configId: customModels.configId,
        modelId: customModels.modelId,
        displayName: customModels.displayName,
      })
      .from(customModels)
      .where(and(
        inArray(customModels.configId, configIds),
        eq(customModels.status, 'active'),
      ));

    const displayNameMap = new Map<string, string>();
    for (const row of rows) {
      if (row.displayName) {
        const key = `${row.configId}|${row.modelId.toLowerCase()}`;
        displayNameMap.set(key, row.displayName);
      }
    }

    // 回填
    return tasks.map((t) => {
      if (!t.providerConfigId || !t.model) return t;
      const key = `${t.providerConfigId}|${t.model.toLowerCase()}`;
      const dn = displayNameMap.get(key);
      if (dn) {
        return { ...t, modelDisplayName: dn };
      }
      return t;
    });
  }

  /**
   * 批量回填最近一次一致性自查摘要（按 scriptCode 关联）
   * 查询失败时降级为不回填，不影响主列表
   */
  private async fillLastConsistencyChecks(tasks: VideoTask[]): Promise<VideoTask[]> {
    if (tasks.length === 0) return tasks;

    const scriptCodes = [...new Set(tasks.map((t) => t.scriptCode).filter((c) => c))];
    if (scriptCodes.length === 0) return tasks;

    try {
      // 1. 通过 scripts.code → scripts.id 映射
      const scriptRows = await this.db
        .select({ id: scripts.id, code: scripts.code })
        .from(scripts)
        .where(inArray(scripts.code, scriptCodes));

      if (scriptRows.length === 0) return tasks;

      const scriptIdToCode = new Map<string, string>();
      const scriptIds: string[] = [];
      for (const r of scriptRows) {
        scriptIdToCode.set(r.id, r.code);
        scriptIds.push(r.id);
      }

      // 2. 用 ROW_NUMBER() 取每个 script_id 最新一条自查
      const scriptIdsSql = sql.join(
        scriptIds.map((id) => sql`${id}::uuid`),
        sql`, `,
      );
      type CheckRow = {
        id: string;
        script_id: string;
        overall_score: number;
        character_consistency_score: number;
        product_consistency_score: number;
        script_alignment_score: number;
        image_quality_score: number;
        status: string;
        detail: unknown;
        _created_at: Date;
      };
      const query = sql`
        SELECT id, script_id, overall_score, character_consistency_score,
               product_consistency_score, script_alignment_score,
               image_quality_score, status, detail, _created_at
        FROM (
          SELECT cc.id, cc.script_id, cc.overall_score, cc.character_consistency_score,
                 cc.product_consistency_score, cc.script_alignment_score,
                 cc.image_quality_score, cc.status, cc.detail, cc._created_at,
                 ROW_NUMBER() OVER (PARTITION BY cc.script_id ORDER BY cc._created_at DESC) AS rn
          FROM consistency_checks cc
          WHERE cc.script_id = ANY(ARRAY[${scriptIdsSql}])
        ) sub
        WHERE rn = 1
      `;
      const result = await this.db.execute(query);
      const checkRows = (result as unknown) as CheckRow[];

      const codeToSummary = new Map<string, ConsistencyCheckSummary>();
      for (const row of checkRows) {
        const code = scriptIdToCode.get(row.script_id);
        if (!code) continue;
        const detail = (row.detail && typeof row.detail === 'object')
          ? (row.detail as Record<string, unknown>)
          : {};
        const checkLevelRaw = detail.checkLevel;
        const checkLevel: 'image' | 'video' =
          checkLevelRaw === 'image' || checkLevelRaw === 'video' ? checkLevelRaw : 'image';
        const summary: ConsistencyCheckSummary = {
          id: row.id,
          overallScore: Number(row.overall_score),
          characterConsistencyScore: Number(row.character_consistency_score),
          productConsistencyScore: Number(row.product_consistency_score),
          scriptAlignmentScore: Number(row.script_alignment_score),
          imageQualityScore: Number(row.image_quality_score),
          status: row.status as ConsistencyCheckSummary['status'],
          checkLevel,
          canSubmit: Boolean(detail.canSubmit),
          createdAt: new Date(row._created_at).toISOString(),
        };
        if (typeof detail.videoConsistencyScore === 'number') {
          summary.videoConsistencyScore = detail.videoConsistencyScore;
        }
        codeToSummary.set(code, summary);
      }

      return tasks.map((t) => {
        const summary = t.scriptCode ? codeToSummary.get(t.scriptCode) : undefined;
        if (!summary) return t;
        return { ...t, lastConsistencyCheck: summary };
      });
    } catch (err) {
      this.logger.warn(
        `[VideoTasks] 回填一致性自查摘要失败，跳过: ${err instanceof Error ? err.message : String(err)}`,
        err instanceof Error ? err.stack : undefined,
      );
      return tasks;
    }
  }

  private async isAdmin(): Promise<boolean> {
    const permData = await this.permissionService.getUserPermissions({});
    if (!permData || !permData.roles || permData.roles.length === 0) return false;
    return permData.roles.includes('admin');
  }

  async stats(userId: string): Promise<VideoTaskStats> {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const isAdmin = await this.isAdmin();
    const ownerFilter = isAdmin
      ? sql.raw('1=1')
      : sql`(${videoTasks.createdBy}).user_id = ${userId}`;

    const byStatus = await this.db
      .select({
        status: videoTasks.status,
        count: count(),
      })
      .from(videoTasks)
      .where(ownerFilter)
      .groupBy(videoTasks.status);

    const statusMap = new Map<string, number>();
    for (const row of byStatus) {
      statusMap.set(row.status, Number(row.count));
    }

    const todayConditions = [gte(videoTasks.createdAt, startOfDay)];
    if (ownerFilter) todayConditions.push(ownerFilter);
    const todayResult = await this.db
      .select({ count: count() })
      .from(videoTasks)
      .where(and(...todayConditions));

    const totalResult = await this.db
      .select({ total: sum(videoTasks.pointsCharged) })
      .from(videoTasks)
      .where(ownerFilter);

    const totalPointsRaw = totalResult[0]?.total;
    let totalPoints = 0;
    if (totalPointsRaw !== null && totalPointsRaw !== undefined) {
      totalPoints = Number(totalPointsRaw);
    }

    return {
      todayCount: Number(todayResult[0]?.count ?? 0),
      processingCount: statusMap.get('processing') ?? 0,
      succeededCount: statusMap.get('succeeded') ?? 0,
      failedCount: statusMap.get('failed') ?? 0,
      queuedCount: statusMap.get('queued') ?? 0,
      totalPoints,
    };
  }

  async remove(id: string, userId: string): Promise<void> {
    const rows = await this.db
      .select({
        taskNo: videoTasks.taskNo,
        productName: videoTasks.productName,
        createdBy: videoTasks.createdBy,
        status: videoTasks.status,
      })
      .from(videoTasks)
      .where(eq(videoTasks.id, id))
      .limit(1);
    if (rows.length === 0) {
      throw new NotFoundException('视频任务不存在');
    }
    const task = rows[0];

    const status = isVideoTaskStatus(task.status) ? task.status : 'queued';
    if (status === 'queued' || status === 'processing') {
      throw new ConflictException('任务进行中，无法删除');
    }

    const isAdmin = await this.isAdmin();
    if (!isAdmin) {
      const createdByUserId = extractUserIdFromProfile(task.createdBy);
      if (createdByUserId !== userId) {
        throw new ForbiddenException('无权删除该视频任务');
      }
    }

    await this.db.delete(videoTasks).where(eq(videoTasks.id, id));

    await this.operationLogService.create({
      module: 'AI视频制作',
      action: '删除视频任务',
      targetType: '视频任务',
      targetCode: task.taskNo,
      targetName: task.productName,
      detail: '任务已删除',
      operatorId: userId,
    });
  }

  /**
   * 根据 api_config 的 provider_type 字段解析为 provider 类型字符串
   * 用于将 providerConfigId 转换为 video_tasks.provider 字段的取值
   */
  private async resolveProviderTypeByConfigId(configId: string): Promise<string> {
    try {
      const config = await this.aiCacheService.getConfigById(configId);
      return (config.providerType as string) || 'provider_a';
    } catch {
      return 'provider_a';
    }
  }

  /**
   * 根据 api_config ID 解析服务商类型和平台名称
   * 用于费用记录和统计展示
   */
  private async resolveProviderInfoByConfigId(
    configId: string,
  ): Promise<{ providerType: string; platform: string }> {
    try {
      const config = await this.aiCacheService.getConfigById(configId);
      return {
        providerType: (config.providerType as string) || 'provider_a',
        platform: config.platform || '未知',
      };
    } catch {
      return { providerType: 'provider_a', platform: '未知' };
    }
  }

  /**
   * 从任务行读取 AI 任务类型（ai_task_type 列，默认 video_generation）
   * 用于驱动 UnifiedAiService 的任务绑定与回退链
   */
  private resolveAiTaskType(taskRow: typeof videoTasks.$inferSelect): string {
    return (taskRow as typeof videoTasks.$inferSelect & { aiTaskType?: string }).aiTaskType
      ?? 'video_generation';
  }

  private async recordCostLogForVideoSuccess(
    taskRow: typeof videoTasks.$inferSelect,
    costInfo?: {
      recordType?: 'estimated' | 'actual';
      rawCredits?: string;
      rawAmount?: number;
      currency?: string;
      rawReceipt?: Record<string, unknown>;
    },
  ): Promise<void> {
    const finalPoints = taskRow.pointsCharged || taskRow.estimatedPoints || 0;
    const provConfigId = taskRow.providerConfigId || '';
    let provName = taskRow.provider;
    if (provConfigId) {
      try {
        const info = await this.resolveProviderInfoByConfigId(provConfigId);
        provName = info.platform || provName;
      } catch {
        // 反查失败时用 provider 字段兜底
      }
    }
    await this.costLogService.record({
      taskType: 'video_generation',
      capability: 'video_generation',
      providerId: provConfigId || undefined,
      providerName: provName,
      model: taskRow.model || undefined,
      refType: 'video_task',
      refId: taskRow.id,
      quantity: 1,
      points: finalPoints,
      status: 'success',
      recordType: costInfo?.recordType ?? 'estimated',
      rawCredits: costInfo?.rawCredits,
      rawAmount: costInfo?.rawAmount,
      currency: costInfo?.currency ?? 'POINTS',
      rawReceipt: costInfo?.rawReceipt,
    });
    this.logger.log(
      `[费用记账成功] videoTaskId=${taskRow.id} taskNo=${taskRow.taskNo} ` +
      `provider=${provName} model=${taskRow.model} points=${finalPoints} ` +
      `recordType=${costInfo?.recordType ?? 'estimated'}`,
    );
  }

  /**
   * 幂等写入费用日志：同 refId + recordType 已有记录时跳过，避免多副本重复扣费。
   */
  private async recordCostLogIfNotExists(
    taskRow: typeof videoTasks.$inferSelect,
    recordType: 'estimated' | 'actual',
    costInfo?: {
      recordType?: 'estimated' | 'actual';
      rawCredits?: string;
      rawAmount?: number;
      currency?: string;
      rawReceipt?: Record<string, unknown>;
    },
  ): Promise<void> {
    const existing = await this.db
      .select({ id: costLogs.id })
      .from(costLogs)
      .where(and(
        eq(costLogs.refType, 'video_task'),
        eq(costLogs.refId, taskRow.id),
        eq(costLogs.recordType, recordType),
      ))
      .limit(1);
    if (existing.length > 0) {
      this.logger.warn(
        `[费用记账幂等跳过] videoTaskId=${taskRow.id} recordType=${recordType} 已存在`,
      );
      return;
    }
    await this.recordCostLogForVideoSuccess(taskRow, costInfo);
  }

  /**
   * 在事务内校验视频任务的归属权与状态合法性。
   * 校验通过返回任务行，不通过抛出对应异常。
   */
  private async validateOwnershipAndStatus(
    tx: PostgresJsDatabase,
    id: string,
    userId: string,
    isAdmin: boolean,
    allowedStatuses: readonly VideoTaskStatus[],
    forbiddenMessage: string,
  ): Promise<typeof videoTasks.$inferSelect> {
    const rows = await tx
      .select()
      .from(videoTasks)
      .where(eq(videoTasks.id, id))
      .limit(1);
    if (rows.length === 0) {
      throw new NotFoundException('视频任务不存在');
    }
    const taskRow = rows[0];
    if (!isAdmin) {
      const createdByUserId = extractUserIdFromProfile(taskRow.createdBy);
      if (createdByUserId !== userId) {
        throw new ForbiddenException(forbiddenMessage);
      }
    }
    const currentStatus = isVideoTaskStatus(taskRow.status) ? taskRow.status : 'queued';
    if (!allowedStatuses.includes(currentStatus)) {
      throw new ConflictException(`当前状态不可执行该操作`);
    }
    return taskRow;
  }

  /**
   * 事务内版本：检查视频任务被引用情况。
   */
  private async checkVideoTaskReferencesTx(
    tx: PostgresJsDatabase,
    id: string,
  ): Promise<{ hookVariants: number; total: number }> {
    const [hookVariantsCount] = await Promise.all([
      tx
        .select({ count: count() })
        .from(hookVariants)
        .where(eq(hookVariants.videoTaskId, id))
        .then((r) => r[0]?.count ?? 0),
    ]);

    return {
      hookVariants: hookVariantsCount,
      total: hookVariantsCount,
    };
  }

  private async checkVideoTaskReferences(id: string): Promise<{
    hookVariants: number;
    total: number;
  }> {
    const [hookVariantsCount] = await Promise.all([
      this.db
        .select({ count: count() })
        .from(hookVariants)
        .where(eq(hookVariants.videoTaskId, id))
        .then((r) => r[0]?.count ?? 0),
    ]);

    return {
      hookVariants: hookVariantsCount,
      total: hookVariantsCount,
    };
  }

  async list(
    query: VideoTaskListQuery,
    userId: string,
  ): Promise<ListResponse<VideoTask>> {
    const page = query.page ?? 1;
    const pageSize = Math.min(query.pageSize ?? 20, 100);

    const whereConditions = [];
    const isAdmin = await this.isAdmin();
    if (!isAdmin) {
      whereConditions.push(sql`(${videoTasks.createdBy}).user_id = ${userId}`);
    }
    if (query.source && isVideoTaskSource(query.source)) {
      whereConditions.push(eq(videoTasks.source, query.source));
    }
    if (query.status && isVideoTaskStatus(query.status)) {
      whereConditions.push(eq(videoTasks.status, query.status));
    }
    if (query.productCode) {
      whereConditions.push(eq(videoTasks.productCode, query.productCode));
    }
    if (query.scriptCode) {
      whereConditions.push(eq(videoTasks.scriptCode, query.scriptCode));
    }
    if (query.keyword) {
      const kw = buildIlikePattern(query.keyword);
      whereConditions.push(
        or(
          ilike(videoTasks.taskNo, kw),
          ilike(videoTasks.productName, kw),
          ilike(videoTasks.scriptName, kw),
        ),
      );
    }
    if (query.startDate) {
      whereConditions.push(gte(videoTasks.createdAt, new Date(query.startDate)));
    }
    if (query.endDate) {
      const end = new Date(query.endDate);
      end.setHours(23, 59, 59, 999);
      whereConditions.push(lt(videoTasks.createdAt, end));
    }

    const where = whereConditions.length > 0 ? and(...whereConditions) : undefined;

    const [rows, totalResult] = await Promise.all([
      this.db
        .select({
          id: videoTasks.id,
          taskNo: videoTasks.taskNo,
          taskType: videoTasks.taskType,
          status: videoTasks.status,
          source: videoTasks.source,
          provider: videoTasks.provider,
          providerConfigId: videoTasks.providerConfigId,
          model: videoTasks.model,
          providerTaskId: videoTasks.providerTaskId,
          productCode: videoTasks.productCode,
          productName: videoTasks.productName,
          scriptCode: videoTasks.scriptCode,
          scriptName: videoTasks.scriptName,
          characterId: videoTasks.characterId,
          characterName: videoTasks.characterName,
          prompt: videoTasks.prompt,
          referenceImages: videoTasks.referenceImages,
          referenceVideos: videoTasks.referenceVideos,
          duration: videoTasks.duration,
          resolution: videoTasks.resolution,
          aspectRatio: videoTasks.aspectRatio,
          estimatedPoints: videoTasks.estimatedPoints,
          pointsCharged: videoTasks.pointsCharged,
          resultUrl: videoTasks.resultUrl,
          thumbnailUrl: videoTasks.thumbnailUrl,
          errorMessage: videoTasks.errorMessage,
          shotNo: videoTasks.shotNo,
          storyboardImageUrl: videoTasks.storyboardImageUrl,
          market: videoTasks.market,
          createdBy: videoTasks.createdBy,
          createdAt: videoTasks.createdAt,
          updatedAt: videoTasks.updatedAt,
          completedAt: videoTasks.completedAt,
          updatedBy: videoTasks.updatedBy,
          scriptTitle: scripts.title,
        })
        .from(videoTasks)
        .leftJoin(scripts, eq(videoTasks.scriptCode, scripts.code))
        .where(where)
        .orderBy(desc(videoTasks.createdAt))
        .limit(pageSize)
        .offset((page - 1) * pageSize),
      this.db
        .select({ count: count() })
        .from(videoTasks)
        .where(where),
    ]);

    let items: VideoTask[] = rows.map(
      (row) => this.rowToVideoTask(row as unknown as typeof videoTasks.$inferSelect & { scriptTitle?: string | null }),
    );

    items = await this.fillModelDisplayNames(items);
    items = await this.fillLastConsistencyChecks(items);

    const total = Number(totalResult[0]?.count ?? 0);
    return { items, total };
  }

  async detail(
    id: string,
    userId?: string,
  ): Promise<VideoTask> {
    const rows = await this.db
      .select({
        id: videoTasks.id,
        taskNo: videoTasks.taskNo,
        taskType: videoTasks.taskType,
        status: videoTasks.status,
        source: videoTasks.source,
        provider: videoTasks.provider,
        providerConfigId: videoTasks.providerConfigId,
        model: videoTasks.model,
        providerTaskId: videoTasks.providerTaskId,
        productCode: videoTasks.productCode,
        productName: videoTasks.productName,
        scriptCode: videoTasks.scriptCode,
        scriptName: videoTasks.scriptName,
        characterId: videoTasks.characterId,
        characterName: videoTasks.characterName,
        prompt: videoTasks.prompt,
        referenceImages: videoTasks.referenceImages,
        referenceVideos: videoTasks.referenceVideos,
        duration: videoTasks.duration,
        resolution: videoTasks.resolution,
        aspectRatio: videoTasks.aspectRatio,
        estimatedPoints: videoTasks.estimatedPoints,
        pointsCharged: videoTasks.pointsCharged,
        resultUrl: videoTasks.resultUrl,
        thumbnailUrl: videoTasks.thumbnailUrl,
        errorMessage: videoTasks.errorMessage,
        shotNo: videoTasks.shotNo,
        storyboardImageUrl: videoTasks.storyboardImageUrl,
        market: videoTasks.market,
        createdBy: videoTasks.createdBy,
        createdAt: videoTasks.createdAt,
        updatedAt: videoTasks.updatedAt,
        completedAt: videoTasks.completedAt,
        scriptTitle: scripts.title,
      })
      .from(videoTasks)
      .leftJoin(scripts, eq(videoTasks.scriptCode, scripts.code))
      .where(eq(videoTasks.id, id))
      .limit(1);
    if (rows.length === 0) {
      throw new NotFoundException('视频任务不存在');
    }
    const isAdmin = await this.isAdmin();
    if (userId && !isAdmin) {
      const row = rows[0];
      const createdByUserId = extractUserIdFromProfile(row.createdBy);
      if (createdByUserId !== userId) {
        throw new ForbiddenException('无权查看该视频任务');
      }
    }
    return this.fillModelDisplayNames([this.rowToVideoTask(
      rows[0] as unknown as typeof videoTasks.$inferSelect & { scriptTitle?: string | null },
    )]).then((arr) => arr[0]);
  }

  async getModels(): Promise<{ models: VideoModelOption[] }> {
    const binding = await this.unifiedAiService.getTaskBinding('video_generation_storyboard');
    const models: VideoModelOption[] = [];
    if (binding.primaryProviderId && binding.primaryModel) {
      models.push({
        model: binding.primaryModel,
        displayName: binding.primaryModel,
        providerId: binding.primaryProviderId,
        providerName: binding.primaryProviderName,
        isPrimary: true,
      });
    }
    (binding.fallbackProviders ?? [])
      .sort((a, b) => a.priority - b.priority)
      .forEach((fb) => {
        if (fb.providerId && fb.model) {
          models.push({
            model: fb.model,
            displayName: fb.model,
            providerId: fb.providerId,
            providerName: fb.providerName,
            isPrimary: false,
          });
        }
      });

    // 批量查询 displayName
    if (models.length > 0) {
      const providerIds = models.map((m) => m.providerId);
      const dnRows = await this.db
        .select({
          configId: customModels.configId,
          modelId: customModels.modelId,
          displayName: customModels.displayName,
        })
        .from(customModels)
        .where(and(
          inArray(customModels.configId, providerIds),
          eq(customModels.status, 'active'),
        ));
      const dnMap = new Map<string, string>();
      for (const row of dnRows) {
        if (row.displayName) {
          dnMap.set(`${row.configId}|${row.modelId.toLowerCase()}`, row.displayName);
        }
      }
      for (const m of models) {
        const key = `${m.providerId}|${m.model.toLowerCase()}`;
        const dn = dnMap.get(key);
        if (dn) m.displayName = dn;
      }
    }

    return { models };
  }

  async estimate(dto: VideoTaskEstimateRequest): Promise<VideoTaskEstimateResponse> {
    const supportedModels = this.aiRouterService.getModelsByTask('video_generation_storyboard');
    const modelSupported = supportedModels.includes(dto.model);

    if (!modelSupported) {
      return {
        estimatedPoints: 0,
        modelSupported: false,
        message: `不支持的模型：${dto.model}`,
      };
    }

    const seconds = this.parseDurationSeconds(dto.duration);
    const billableSeconds = this.roundUpDurationToTier(seconds);
    const rate = await this.getModelRate(dto.model);
    const estimatedPoints = billableSeconds * rate;

    return {
      estimatedPoints,
      modelSupported: true,
    };
  }

  async create(dto: CreateVideoTaskDto, userId: string): Promise<VideoTask> {
    // ===== 素材前置校验（数量/格式），失败直接抛 400，不发给服务商 =====
    const assetCheck = validateReferenceAssets({
      referenceImages: dto.referenceImages ?? [],
      referenceVideos: dto.referenceVideos ?? [],
    });
    if (!assetCheck.valid) {
      throw new BadRequestException(
        `素材校验不通过：${assetCheck.errors.join('；')}`,
      );
    }

    const productRows = dto.productId
      ? await this.db
        .select({
          id: products.id,
          code: products.code,
          name: products.name,
          uniqueSellingPoint: products.uniqueSellingPoint,
          refImages: products.refImages,
        })
        .from(products)
        .where(eq(products.id, dto.productId))
        .limit(1)
      : [];
    if (dto.productId && productRows.length === 0) {
      throw new BadRequestException('产品不存在');
    }
    const product = productRows.length > 0
      ? productRows[0]
      : { id: '', code: '', name: '', uniqueSellingPoint: '', refImages: '' as unknown as string[] };

    let scriptCode: string | null = null;
    let scriptName = '';
    let scriptNarration = '';
    let scriptMasterStructure: Record<string, unknown> | null = null;
    let scriptShots: Record<string, unknown>[] | null = null;
    let scriptLocalization: Record<string, unknown> | null = null;
    let scriptStickerConfig: Record<string, unknown> | null = null;
    if (dto.scriptId) {
      const scriptRows = await this.db
        .select({
          id: scripts.id,
          code: scripts.code,
          title: scripts.title,
          fullNarration: scripts.fullNarration,
          masterStructure: scripts.masterStructure,
          shots: scripts.shots,
          localization: scripts.localization,
          stickerConfig: scripts.stickerConfig,
        })
        .from(scripts)
        .where(eq(scripts.id, dto.scriptId))
        .limit(1);
      if (scriptRows.length === 0) {
        throw new BadRequestException('脚本不存在');
      }
      const script = scriptRows[0];
      scriptCode = script.code;
      scriptName = script.title;
      scriptNarration = script.fullNarration;
      scriptMasterStructure = (script.masterStructure as Record<string, unknown> | null) ?? null;
      scriptShots = (script.shots as Record<string, unknown>[] | null) ?? null;
      scriptLocalization = (script.localization as Record<string, unknown> | null) ?? null;
      scriptStickerConfig = (script.stickerConfig as Record<string, unknown> | null) ?? null;
    }

    let characterName = '';
    let characterImageUrls: string[] = [];
    let characterIsAutoGenerated = false;
    let characterProfile: Record<string, unknown> | null = null;
    let characterDescription = '';
    if (dto.characterId) {
      const charRows = await this.db
        .select({
          id: characters.id,
          name: characters.name,
          avatar: characters.avatar,
          frontImageUrl: characters.frontImageUrl,
          sideImageUrl: characters.sideImageUrl,
          backImageUrl: characters.backImageUrl,
          threeViewImageUrl: characters.threeViewImageUrl,
          source: characters.source,
          characterProfile: characters.characterProfile,
          description: characters.description,
        })
        .from(characters)
        .where(eq(characters.id, dto.characterId))
        .limit(1);
      if (charRows.length === 0) {
        throw new BadRequestException('人物形象不存在');
      }
      const char = charRows[0];
      characterName = char.name;
      characterIsAutoGenerated = char.source === 'ai_generated';
      characterProfile = (char.characterProfile as Record<string, unknown> | null) ?? null;
      characterDescription = char.description || '';
      const charImgSeen = new Set<string>();
      const charImgUrls: string[] = [];
      const pushImg = (url: string | undefined | null): void => {
        const u = String(url ?? '').trim();
        if (u && !charImgSeen.has(u)) {
          charImgSeen.add(u);
          charImgUrls.push(u);
        }
      };
      pushImg(char.frontImageUrl);
      pushImg(char.sideImageUrl);
      pushImg(char.backImageUrl);
      pushImg(char.threeViewImageUrl);
      pushImg(char.avatar);
      characterImageUrls = charImgUrls;
    }

    const taskNo = await this.generateTaskNo();

    let prompt = dto.prompt?.trim();
    if (!prompt) {
      // 有脚本时：组装更丰富的 prompt（国家段 + 内容段 + fullNarration 兜底）
      if (dto.scriptId && scriptShots && scriptShots.length > 0) {
        const promptLines: string[] = [];

        // 国家段：旁白语言 + 场景风格 + 字幕语言 + 国籍 + 音色 + 字幕样式 + 字幕动画 + 语速 + 重点词高亮
        if (scriptLocalization) {
          const locParts: string[] = [];
          const narLang = String(scriptLocalization.narrationLanguage ?? '');
          const sceneStyle = String(scriptLocalization.sceneStyle ?? '');
          const subLang = String(scriptLocalization.subtitleLanguage ?? '');
          const nationality = String(scriptLocalization.nationality ?? '');
          const voiceTimbre = String(scriptLocalization.voiceTimbre ?? '');
          const subtitleStyle = String(scriptLocalization.subtitleStyle ?? '');
          const subtitleAnimation = String(scriptLocalization.subtitleAnimation ?? '');
          const speechRate = String(scriptLocalization.speechRate ?? '');
          const highlights = scriptLocalization.highlights;
          const stickers = scriptLocalization.stickers;
          if (narLang) locParts.push(`旁白语言：${narLang}`);
          if (sceneStyle) locParts.push(`场景风格：${sceneStyle}`);
          if (subLang) locParts.push(`字幕语言：${subLang}`);
          if (nationality) locParts.push(`人物国籍：${nationality}`);
          if (voiceTimbre) locParts.push(`配音音色：${voiceTimbre}`);
          if (subtitleStyle) locParts.push(`字幕样式：${subtitleStyle}`);
          if (subtitleAnimation) locParts.push(`字幕动画：${subtitleAnimation}`);
          if (speechRate) locParts.push(`语速：${speechRate}`);
          if (Array.isArray(highlights) && highlights.length > 0) {
            locParts.push(`重点词高亮：${highlights.join('、')}`);
          }
          const hasStickers = Array.isArray(stickers) && stickers.length > 0;
          if (hasStickers) {
            const stickerDesc = stickers
              .map((s: unknown) => {
                const sticker = s as Record<string, unknown>;
                const type = String(sticker.type ?? '');
                const text = String(sticker.text ?? '');
                const position = String(sticker.position ?? '');
                const parts: string[] = [];
                if (type) parts.push(type);
                if (text) parts.push(`「${text}」`);
                if (position) parts.push(`位置${position}`);
                return parts.join(' ');
              })
              .filter(Boolean);
            if (stickerDesc.length > 0) {
              locParts.push(`贴纸：${stickerDesc.join('；')}`);
            }
          }
          if (!hasStickers && scriptStickerConfig) {
            const scKeys = Object.keys(scriptStickerConfig).filter(
              (k: string) => {
                const v = scriptStickerConfig[k];
                return v !== undefined && v !== null && v !== '';
              },
            );
            if (scKeys.length > 0) {
              locParts.push(`贴纸类型：${scKeys.join('、')}`);
            }
          }
          if (locParts.length > 0) {
            promptLines.push(`【市场本地化】${locParts.join('，')}。`);
          }
        }

    // 人物段：自动建档人物加画像文字（作为生成人物形象的依据），手选人物只靠参考图
        if (dto.characterId && characterImageUrls.length > 0) {
          if (characterIsAutoGenerated) {
            const profileParts: string[] = [];
            if (characterProfile && typeof characterProfile === 'object') {
              const p = characterProfile;
              const stringFields = ['age', 'gender', 'ethnicity', 'height', 'bodyType', 'hairStyle', 'hairColor', 'occupation', 'outfit', 'vibe'] as const;
              for (const f of stringFields) {
                if (typeof p[f] === 'string' && p[f].trim()) {
                  profileParts.push(p[f].trim());
                }
              }
              if (Array.isArray(p.features)) {
                const featureStrs = p.features
                  .filter((v: unknown) => typeof v === 'string' && v.trim())
                  .map((v: string) => v.trim());
                if (featureStrs.length > 0) {
                  profileParts.push(featureStrs.join('、'));
                }
              }
            }
            if (profileParts.length === 0 && characterDescription) {
              profileParts.push(characterDescription);
            }
            if (profileParts.length > 0) {
              promptLines.push(`【人物画像】${profileParts.join('，')}。请严格保持此人物形象一致。`);
            }
          }
        }
        if (product.uniqueSellingPoint) {
          promptLines.push(`核心卖点：${product.uniqueSellingPoint}。`);
        }

        // 整体结构 / 镜头语言 / 转场风格
        if (scriptMasterStructure) {
          const ms = scriptMasterStructure;
          const overallStructure = String(ms.overallStructure ?? '');
          const lensLanguage = String(ms.lensLanguage ?? '');
          const transitionStyle = String(ms.transitionStyle ?? '');
          const bgmStyle = String(ms.bgmStyle ?? '');
          const structureParts: string[] = [];
          if (overallStructure) structureParts.push(`整体结构：${overallStructure}`);
          if (lensLanguage) structureParts.push(`镜头语言：${lensLanguage}`);
          if (transitionStyle) structureParts.push(`转场风格：${transitionStyle}`);
          if (bgmStyle) structureParts.push(`BGM 风格：${bgmStyle}`);
          if (structureParts.length > 0) {
            promptLines.push(`【整体结构】${structureParts.join('；')}。`);
          }
        }

        // 逐镜描述和台词
        promptLines.push('【分镜描述】');
        for (const shot of scriptShots) {
          const shotNo = String(shot.shotNo ?? '');
          const description = String(shot.description ?? '');
          const dialogue = String(shot.dialogueOriginal ?? '');
          const shotParts: string[] = [];
          if (shotNo) shotParts.push(`第${shotNo}镜`);
          if (description) shotParts.push(description);
          if (dialogue) shotParts.push(`台词：${dialogue}`);
          if (shotParts.length > 0) {
            promptLines.push(`- ${shotParts.join('，')}`);
          }
        }

        // fullNarration 兜底
        if (scriptNarration?.trim()) {
          promptLines.push('');
          promptLines.push(`【完整旁白】${scriptNarration.trim()}`);
        }

        prompt = promptLines.join('\n');
      } else if (scriptNarration?.trim()) {
        prompt = scriptNarration.trim();
      } else {
        prompt = `${product.name} ${product.uniqueSellingPoint || ''}`.trim();
      }
    }
    if (!prompt) {
      throw new BadRequestException('无法生成视频提示词，请提供 prompt 或脚本');
    }

    const aiTaskType = dto.aiTaskType ?? 'video_generation';
    const route = this.aiRouterService.getTaskRoute(aiTaskType as AiTaskType);
    const initialModel = dto.model || route.defaultModel;

    const durationSeconds = this.parseDurationSeconds(dto.duration);

    const refImageItems: (string | ReferenceImageItem)[] = dto.referenceImageMeta?.length
      ? (dto.referenceImageMeta as unknown as ReferenceImageItem[])
      : (dto.referenceImages ?? []);

    const productRefImgArr = parseStringArray(product.refImages);
    const seenRef = new Set<string>();
    const allRefImages: ReferenceImageItem[] = [];
    for (const url of productRefImgArr) {
      if (url && !seenRef.has(url)) {
        seenRef.add(url);
        allRefImages.push({ fileId: url, localUrl: url, category: 'product' });
      }
    }
    // 人物参考图（多视图：正面/侧面/背面/三视图/头像，去空去重）
    for (const url of characterImageUrls) {
      if (url && !seenRef.has(url)) {
        seenRef.add(url);
        allRefImages.push({ fileId: url, localUrl: url, category: 'character' });
      }
    }
    for (const item of refImageItems) {
      const normalized: ReferenceImageItem = typeof item === 'string'
        ? { fileId: item, localUrl: item }
        : { fileId: item.fileId || item.localUrl, localUrl: item.localUrl, category: item.category, label: item.label, note: item.note, refIndex: item.refIndex };
      const url = normalized.localUrl;
      if (url && !seenRef.has(url)) {
        seenRef.add(url);
        allRefImages.push(normalized);
      }
    }

    // 多镜衔接：非首镜带上上一镜结果视频作为参考
    let refVideoUrls: string[] = dto.referenceVideos ?? [];
    const shotNoNum = dto.shotNo ? Number(dto.shotNo) : NaN;
    if (!Number.isNaN(shotNoNum) && shotNoNum > 1 && dto.scriptId) {
      const prevShotNo = String(shotNoNum - 1);
      const prevTaskRows = await this.db
        .select({
          resultUrl: videoTasks.resultUrl,
          status: videoTasks.status,
        })
        .from(videoTasks)
        .where(and(
          eq(videoTasks.scriptCode, scriptCode),
          eq(videoTasks.shotNo, prevShotNo),
          eq(videoTasks.status, 'succeeded'),
        ))
        .orderBy(desc(videoTasks.completedAt))
        .limit(1);
      if (prevTaskRows.length > 0 && prevTaskRows[0].resultUrl) {
        refVideoUrls = [...refVideoUrls, prevTaskRows[0].resultUrl];
      }
    }

    // 非首镜 prompt 加衔接引导
    let finalPrompt = prompt;
    if (!Number.isNaN(shotNoNum) && shotNoNum > 1) {
      finalPrompt = `${prompt} 请与前一个镜头的人物、场景、服装保持一致，自然衔接。`;
    }

    // 首镜钩子：TikTok 前 3 秒留人法则
    const isFirstShot = Number.isNaN(shotNoNum) || shotNoNum === 1;
    if (isFirstShot) {
      finalPrompt = `IMPORTANT: This is the OPENING shot of a TikTok video. The first 3 seconds MUST hook viewers immediately. Start with the most dramatic, eye-catching moment — no slow build-up, no warm-up. Grab attention from frame one. ${finalPrompt}`;
    }

    // 运镜稳定性 + 产品动态展示（所有镜头统一追加）
    finalPrompt = `${finalPrompt} Show the product from multiple angles, close-up details, demonstrate usage and features dynamically. Technical requirements: stable shot, smooth camera movement, no shaking, professional cinematography, vibrant colors.`;

    // 市场/语言指示（在 prompt 前追加，影响输出语言与本地化风格）
    if (dto.market) {
      const langName = MARKET_LANGUAGES[dto.market] || dto.market;
      finalPrompt = `【输出语言：${langName}】${finalPrompt}`;
    }

    // 校验时长是否在模型支持范围内
    // 先查模型 displayName，与前端 bounds 接口使用同一套判定逻辑
    let modelDisplayNameForValidation: string | undefined;
    if (dto.providerConfigId) {
      try {
        const modelRows = await this.db
          .select({ displayName: customModels.displayName })
          .from(customModels)
          .where(and(
            eq(customModels.configId, dto.providerConfigId),
            eq(customModels.modelId, initialModel),
            eq(customModels.status, 'active'),
          ))
          .limit(1);
        if (modelRows.length > 0 && modelRows[0].displayName) {
          modelDisplayNameForValidation = modelRows[0].displayName;
        }
      } catch {
        // 查不到 displayName 时降级用纯 model ID 判定
      }
    }
    this.validateVideoDuration(durationSeconds, initialModel, modelDisplayNameForValidation);

    const generationResult = await this.unifiedAiService.callVideoGeneration(
      aiTaskType as AiTaskType,
      {
        prompt: finalPrompt,
        model: initialModel,
        duration: durationSeconds,
        aspectRatio: dto.aspectRatio,
        resolution: dto.resolution,
        referenceImages: allRefImages.map((img) => img.localUrl),
        referenceVideos: refVideoUrls,
      },
      dto.providerConfigId,
    );

    if (!generationResult.success || !generationResult.result) {
      throw new BadRequestException(generationResult.message || '视频生成提交失败');
    }

    const providerResult = {
      taskId: generationResult.result.taskId,
      status: generationResult.result.status,
    };

    // ===== 关键：落库必须用实际命中并成功提交的模型和服务商 =====
    // UnifiedAiService.callWithFallback 回退后返回的 model / providerConfigId
    // 才是真正提交任务的模型，否则 refresh 时用主服务商查备选的 taskId 必然 404
    const actualModel = generationResult.model || initialModel;
    const actualProviderConfigId = generationResult.providerConfigId || '';
    const actualProvider = actualProviderConfigId
      ? await this.resolveProviderTypeByConfigId(actualProviderConfigId)
      : route.provider;

    // ===== 服务商调用成功后的容错保护 =====
    // estimate / db.insert / opLog / SSE 任何一步失败，都不应该让用户看到 500
    // 因为服务商已经扣费、任务已在生成中
    let estimated = 0;
    try {
      estimated = (await this.estimate({
        model: actualModel,
        duration: dto.duration,
        resolution: dto.resolution,
        aspectRatio: dto.aspectRatio,
      })).estimatedPoints;
    } catch (estimateErr) {
      this.logger.warn(
        `[视频任务预估积分失败] model=${actualModel} duration=${dto.duration}, ` +
        `providerTaskId=${providerResult.taskId}`,
        estimateErr instanceof Error ? estimateErr.stack : undefined,
      );
      // 降级：预估失败不阻塞主流程，estimated 保持 0
    }

    const statusValue = isVideoTaskStatus(providerResult.status)
      ? providerResult.status
      : 'queued';

    const refImagesArr = allRefImages;

    const refVideosArr = refVideoUrls;

    // ---- 落库：taskNo 唯一约束冲突时最多重试 2 次 ----
    let currentTaskNo = taskNo;
    let inserted: typeof videoTasks.$inferSelect[] = [];
    let insertSucceeded = false;
    let lastInsertError: unknown = null;

    for (let attempt = 0; attempt < 3 && !insertSucceeded; attempt += 1) {
      try {
        inserted = await this.db
          .insert(videoTasks)
          .values({
            taskNo: currentTaskNo,
            taskType: 'video',
            status: statusValue,
            source: dto.source ?? 'production',
            provider: actualProvider,
            providerConfigId: actualProviderConfigId || undefined,
            model: actualModel,
            providerTaskId: providerResult.taskId,
            productCode: product.code || null,
            productName: product.name || '',
            scriptCode,
            scriptName,
            characterId: dto.characterId ?? null,
            characterName,
            prompt: finalPrompt,
            // referenceImages / referenceVideos 是 jsonb 列（drizzle 映射为 unknown），
            // 写入对象数组，结构与 parseReferenceImages 解析格式对齐
            referenceImages: refImagesArr as unknown as typeof videoTasks.$inferInsert['referenceImages'],
            referenceVideos: refVideosArr as unknown as typeof videoTasks.$inferInsert['referenceVideos'],
            duration: dto.duration,
            resolution: dto.resolution,
            aspectRatio: dto.aspectRatio,
            estimatedPoints: estimated,
            pointsCharged: 0,
            resultUrl: '',
            thumbnailUrl: '',
            errorMessage: '',
            shotNo: dto.shotNo ?? '',
            storyboardImageUrl: dto.storyboardImageUrl ?? '',
            market: (() => {
              const m = resolveMarket(dto.market);
              if (!dto.market) {
                this.logger.warn(`[video-task] market 未传入，兜底使用默认市场 ${DEFAULT_MARKET}`);
              }
              return m;
            })(),
          })
          .returning();
        insertSucceeded = true;
        if (aiTaskType !== 'video_generation' && inserted.length > 0) {
          await this.db.execute(sql`
            UPDATE video_tasks SET ai_task_type = ${aiTaskType} WHERE id = ${inserted[0].id}
          `);
        }
      } catch (insertErr) {
        const pgCode = extractPostgresErrorCode(insertErr);
        if (pgCode === PG_UNIQUE_VIOLATION && attempt < 2) {
          // taskNo 冲突，重新生成再试
          this.logger.warn(
            `[视频任务落库冲突] taskNo=${currentTaskNo} 唯一约束冲突，第 ${attempt + 1} 次重试`,
          );
          currentTaskNo = await this.generateTaskNo();
          continue;
        }
        // 其他错误或重试耗尽 → 跳出循环，走降级路径
        lastInsertError = insertErr;
        this.logger.error(
          `[视频任务落库失败] 服务商任务已提交，providerTaskId=${providerResult.taskId} ` +
          `model=${actualModel} productCode=${product.code} ` +
          `pgCode=${pgCode ?? 'unknown'} attempt=${attempt + 1}`,
          insertErr instanceof Error ? insertErr.stack : undefined,
          'VideoTasksService.create',
        );
        break;
      }
    }

    // ---- 落库成功 → 正常返回 ----
    if (insertSucceeded && inserted.length > 0) {
      const [task] = await this.fillModelDisplayNames([this.rowToVideoTask(inserted[0])]);

      if (task.status === 'succeeded') {
        void this.recordCostLogIfNotExists(inserted[0], 'estimated').catch((logErr: unknown) => {
          this.logger.error(
            `[费用日志写入失败-create] taskId=${task.id}`,
            logErr instanceof Error ? logErr.stack : undefined,
          );
        });
      }

      // opLog / SSE 失败不影响主流程
      void this.operationLogService.create({
        module: 'AI视频制作',
        action: '提交视频任务',
        targetType: '视频任务',
        targetCode: currentTaskNo,
        targetName: product.name,
        detail: `模型：${actualModel}，时长：${dto.duration}，分辨率：${dto.resolution}`,
        operatorId: userId,
      }).catch((opErr: unknown) => {
        this.logger.error(
          `[操作日志写入失败] taskNo=${currentTaskNo}`,
          opErr instanceof Error ? opErr.stack : undefined,
        );
      });

      try {
        const payload = {
          taskId: task.id,
          status: task.status,
          progress: 0,
          resultUrl: task.resultUrl,
          thumbnailUrl: task.thumbnailUrl,
          errorMessage: task.errorMessage,
          updatedAt: task.updatedAt,
        };
        this.sseManager.publish(task.id, payload);
        this.sseManager.broadcastUpdate(userId, payload);
      } catch (sseErr) {
        this.logger.warn(
          `[SSE 推送失败] taskId=${task.id}`,
          sseErr instanceof Error ? sseErr.stack : undefined,
        );
      }

      return task;
    }

    // ===== 落库失败降级：构造虚拟任务返回，不让用户感知 500 =====
    const nowIso = new Date().toISOString();
    const virtualTask: VideoTask = {
      id: '',
      taskNo: currentTaskNo,
      taskType: 'video',
      status: 'processing',
      provider: actualProvider,
      providerConfigId: actualProviderConfigId || undefined,
      model: actualModel,
      modelDisplayName: actualModel,
      providerTaskId: providerResult.taskId,
      productCode: product.code,
      productName: product.name,
      scriptCode,
      scriptName,
      characterId: dto.characterId,
      characterName: characterName ?? '',
      prompt: finalPrompt,
      referenceImages: refImagesArr,
      referenceVideos: refVideosArr,
      duration: dto.duration,
      resolution: dto.resolution,
      aspectRatio: dto.aspectRatio,
      estimatedPoints: estimated,
      pointsCharged: 0,
      resultUrl: '',
      thumbnailUrl: '',
      errorMessage: lastInsertError instanceof Error ? `DB_INSERT_FAILED: ${lastInsertError.message}` : (lastInsertError ? String(lastInsertError) : ''),
      shotNo: dto.shotNo ?? '',
      storyboardImageUrl: dto.storyboardImageUrl ?? '',
      market: (() => {
        const m = resolveMarket(dto.market);
        if (!dto.market) {
          this.logger.warn(`[video-task] market 未传入，兜底使用默认市场 ${DEFAULT_MARKET}`);
        }
        return m;
      })(),
      source: dto.source ?? 'production',
      createdBy: userId,
      createdAt: nowIso,
      updatedAt: nowIso,
      completedAt: undefined,
    };

    // 记录操作日志（标记为异常）
    void this.operationLogService.create({
      module: 'AI视频制作',
      action: '提交视频任务',
      targetType: '视频任务',
      targetCode: currentTaskNo,
      targetName: product.name,
      detail: `服务商任务已提交(providerTaskId=${providerResult.taskId})，但本地落库失败，已降级返回`,
      status: 'failed',
      errorMessage: '视频任务落库失败，服务商任务已提交，请联系管理员核查',
      operatorId: userId,
    }).catch(() => {
      // opLog 失败也吞掉，不再冒泡
    });

    return virtualTask;
  }

  async batchCreateVideoTasks(
    dto: BatchCreateVideoTasksRequest,
    userId: string,
  ): Promise<BatchCreateVideoTasksResponse> {
    const { scriptIds, productId, characterId, model, duration, resolution, aspectRatio } = dto;

    if (!scriptIds || scriptIds.length === 0) {
      throw new BadRequestException('请至少选择一个脚本');
    }

    const results: BatchCreateVideoTasksResultItem[] = [];
    const taskNos: string[] = [];

    // ===== 批量查询所有脚本（替代循环内单条查询 N+1）=====
    const allScripts = await this.db
      .select({
        id: scripts.id,
        code: scripts.code,
        relatedProductCode: scripts.relatedProductCode,
      })
      .from(scripts)
      .where(inArray(scripts.id, scriptIds));
    const scriptMap = new Map<string, typeof allScripts[number]>();
    for (const s of allScripts) {
      scriptMap.set(s.id, s);
    }

    // ===== 批量查询需要关联的产品（替代循环内单条查询 N+1）=====
    const productCodeToIdMap = new Map<string, string>();
    if (!productId) {
      const neededCodes = allScripts
        .map((s) => s.relatedProductCode)
        .filter((c): c is string => Boolean(c));
      if (neededCodes.length > 0) {
        const prodRows = await this.db
          .select({ id: products.id, code: products.code })
          .from(products)
          .where(inArray(products.code, neededCodes));
        for (const p of prodRows) {
          productCodeToIdMap.set(p.code, p.id);
        }
      }
    }

    for (const scriptId of scriptIds) {
      try {
        const scriptRow = scriptMap.get(scriptId);
        if (!scriptRow) {
          results.push({
            scriptId,
            status: 'failed',
            error: '脚本不存在',
          });
          continue;
        }

        // 找产品：优先用传入的 productId，否则按脚本的 relatedProductCode 从批量结果里取
        let effectiveProductId = productId;
        if (!effectiveProductId && scriptRow.relatedProductCode) {
          effectiveProductId = productCodeToIdMap.get(scriptRow.relatedProductCode);
        }

        if (!effectiveProductId) {
          results.push({
            scriptId,
            status: 'failed',
            error: '未找到关联产品，请指定 productId',
          });
          continue;
        }

        const task = await this.create({
          productId: effectiveProductId,
          scriptId,
          characterId,
          model: model ?? 'wan3.0-video',
          duration: duration ?? '4s',
          resolution: resolution ?? '720p',
          aspectRatio: aspectRatio ?? '9:16',
        }, userId);

        results.push({
          scriptId,
          taskNo: task.taskNo,
          status: task.status === 'succeeded' ? 'success' : task.status === 'failed' ? 'failed' : 'queued',
        });
        if (task.taskNo) {
          taskNos.push(task.taskNo);
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        results.push({
          scriptId,
          status: 'failed',
          error: message,
        });
      }
    }

    const successCount = results.filter(
      (r: BatchCreateVideoTasksResultItem) => r.status !== 'failed',
    ).length;
    const failedCount = results.length - successCount;

    void this.operationLogService.create({
      module: 'AI视频制作',
      action: '批量创建视频任务',
      targetType: '脚本',
      targetCode: `${scriptIds.length}个脚本`,
      targetName: `${successCount}成功${failedCount}失败`,
      detail: `批量创建视频任务：共${scriptIds.length}个，成功${successCount}个，失败${failedCount}个`,
      status: failedCount === 0 ? 'success' : 'failed',
      errorMessage: failedCount > 0
        ? results
          .filter((r: BatchCreateVideoTasksResultItem) => r.status === 'failed')
          .map((r: BatchCreateVideoTasksResultItem) => `${r.scriptId}: ${r.error ?? ''}`)
          .slice(0, 5)
          .join('；')
        : '',
      operatorId: userId,
    });

    return {
      submitted: scriptIds.length,
      taskNos,
      results,
    };
  }

  async batchStatusByTaskNos(taskNos: string[], userId: string): Promise<BatchVideoTaskStatusResponse> {
    if (!taskNos || taskNos.length === 0) {
      return { items: [] };
    }

    const whereConditions = [inArray(videoTasks.taskNo, taskNos)];
    const isAdmin = await this.isAdmin();
    if (!isAdmin) {
      whereConditions.push(sql`(${videoTasks.createdBy}).user_id = ${userId}`);
    }
    const where = and(...whereConditions);

    const rows = await this.db
      .select()
      .from(videoTasks)
      .where(where)
      .orderBy(desc(videoTasks.createdAt));

    const items: VideoTask[] = await this.fillModelDisplayNames(
      rows.map((row) => this.rowToVideoTask(row)),
    );
    return { items };
  }

  async refresh(id: string, userId: string): Promise<VideoTask> {
    // ===== 权限校验：先做归属检查，再拿锁 =====
    const rows = await this.db
      .select()
      .from(videoTasks)
      .where(eq(videoTasks.id, id))
      .limit(1);
    if (rows.length === 0) {
      throw new NotFoundException('视频任务不存在');
    }
    const isAdmin = await this.isAdmin();
    if (!isAdmin) {
      if (rows[0].createdBy !== userId) {
        throw new ForbiddenException('无权操作该视频任务');
      }
    }

    // ===== 并发控制：同一任务同时只允许一个 refresh 在执行 =====
    // 防止并发刷新导致 tryFallbackOnFailure 重复提交，服务商侧重复扣费
    const refreshPromise = this.refreshWithLock(id, userId);
    return refreshPromise;
  }

  /**
   * 共享的带锁刷新入口：手动 refresh 和定时轮询都走这里，
   * 确保同一任务不会并发进入回退逻辑导致重复提交。
   */
  private refreshWithLock(id: string, operatorId: string): Promise<VideoTask> {
    const existing = this.refreshLocks.get(id);
    if (existing) {
      return existing;
    }

    const refreshPromise = this.refreshTaskInternal(id, operatorId).finally(() => {
      this.refreshLocks.delete(id);
    });
    this.refreshLocks.set(id, refreshPromise);
    return refreshPromise;
  }

  private async refreshTaskInternal(
    id: string,
    operatorId: string,
  ): Promise<VideoTask> {
    const rows = await this.db
      .select()
      .from(videoTasks)
      .where(eq(videoTasks.id, id))
      .limit(1);
    if (rows.length === 0) {
      throw new NotFoundException('视频任务不存在');
    }
    const taskRow = rows[0];
    const currentStatus = isVideoTaskStatus(taskRow.status)
      ? taskRow.status
      : 'queued';

    // 非进行中状态直接返回，不再调用服务商
    if (currentStatus !== 'queued' && currentStatus !== 'processing') {
      return this.rowToVideoTask(taskRow);
    }

    if (!taskRow.providerTaskId) {
      return this.rowToVideoTask(taskRow);
    }

    const aiTaskTypeForRow = this.resolveAiTaskType(taskRow);
    const binding = await this.unifiedAiService.getTaskBinding(aiTaskTypeForRow as AiTaskType);
    // 用任务记录中存储的 model 反查，而不是用主模型，确保回退后能正确查询状态
    const allCandidates: { providerId: string; model: string; priority: number }[] = [];
    if (binding.primaryProviderId && binding.primaryModel) {
      allCandidates.push({
        providerId: binding.primaryProviderId,
        model: binding.primaryModel,
        priority: 0,
      });
    }
    const allFallbacks = binding.fallbackProviders ?? [];
    allFallbacks
      .sort((a: { priority: number }, b: { priority: number }) => a.priority - b.priority)
      .forEach((fb: { providerId: string; model: string; priority: number }) => {
        allCandidates.push({
          providerId: fb.providerId,
          model: fb.model,
          priority: fb.priority + 1,
        });
      });
    const currentCandidate = allCandidates.find((c) => c.model === taskRow.model);
    const providerConfigId = currentCandidate?.providerId ?? binding.primaryProviderId;

    const providerResult = await this.unifiedAiService.getVideoStatus(
      aiTaskTypeForRow as AiTaskType,
      taskRow.providerTaskId,
      providerConfigId,
    );

    const newStatus = isVideoTaskStatus(providerResult.status)
      ? providerResult.status
      : currentStatus;

    const patch: Partial<typeof videoTasks.$inferInsert> = {};

    if (newStatus !== currentStatus) {
      patch.status = newStatus;
    }

    if (newStatus === 'succeeded') {
      if (providerResult.resultUrl) {
        patch.resultUrl = providerResult.resultUrl;
      }
      const thumb = (providerResult as { thumbnailUrl?: string }).thumbnailUrl;
      if (thumb && !taskRow.thumbnailUrl) {
        patch.thumbnailUrl = thumb;
      }
      patch.completedAt = new Date();

      // pointsCharged: actual 时用实扣解析值回填，否则保持 estimatedPoints
      const recordType = (providerResult as { recordType?: 'estimated' | 'actual' }).recordType;
      if (recordType === 'actual') {
        // 实扣：保留已计算的 estimatedPoints 作为参考，但 pointsCharged 用预估（我们的积分单位）
        // rawCredits 在 cost_logs 表里单独记录服务商原始点数
        if (!taskRow.pointsCharged || taskRow.pointsCharged === 0) {
          patch.pointsCharged = taskRow.estimatedPoints || 0;
        }
      } else {
        // 预估：按 estimatedPoints 计算
        if (!taskRow.pointsCharged || taskRow.pointsCharged === 0) {
          patch.pointsCharged = taskRow.estimatedPoints || 0;
        }
      }
    } else if (newStatus === 'failed') {
      // ====== 失败时自动尝试下一个备选服务商 ======
      // 注意：tryFallbackOnFailure 内部会校验当前模型是否是最后一个备选，
      // 加上外层的 refreshLocks 保证同一任务不会并发进入回退逻辑
      const fallbackResult = await this.tryFallbackOnFailure(
        id,
        taskRow,
        providerResult.errorMessage ?? '服务商返回失败状态',
        operatorId,
      );
      if (fallbackResult.switched) {
        // 已切换到备选服务商并重试，直接返回新任务状态
        return fallbackResult.task;
      }
      // 没有备选了，标记为失败终态
      if (providerResult.errorMessage) {
        patch.errorMessage = this.appendErrorHistory(
          taskRow.errorMessage || '',
          providerResult.errorMessage,
        );
      }
      patch.completedAt = new Date();
    }

    let updatedRow = taskRow;
    let statusActuallyChanged = false;

    if (Object.keys(patch).length > 0) {
      const updated = await this.db
        .update(videoTasks)
        .set(patch)
        .where(and(
          eq(videoTasks.id, id),
          eq(videoTasks.status, currentStatus),
        ))
        .returning();

      if (updated.length === 0) {
        this.logger.warn(
          `[refresh 乐观锁冲突] taskId=${id} 状态已从 ${currentStatus} 变更，跳过本次更新`,
        );
        const freshRows = await this.db
          .select()
          .from(videoTasks)
          .where(eq(videoTasks.id, id))
          .limit(1);
        return this.rowToVideoTask(freshRows[0] ?? taskRow);
      }

      updatedRow = updated[0];
      statusActuallyChanged = newStatus !== currentStatus;

      if (statusActuallyChanged) {
        void this.operationLogService.create({
          module: 'AI视频制作',
          action: '状态变更',
          targetType: '视频任务',
          targetCode: taskRow.taskNo,
          targetName: taskRow.productName,
          detail: `状态：${VIDEO_TASK_STATUS_LABELS[currentStatus]} → ${VIDEO_TASK_STATUS_LABELS[newStatus]}${
            providerResult.errorMessage ? `，错误：${providerResult.errorMessage}` : ''
          }`,
          operatorId,
        }).catch((opErr: unknown) => {
          this.logger.warn(
            `[操作日志写入失败] refresh taskId=${id}`,
            opErr instanceof Error ? opErr.stack : undefined,
          );
        });
      }
    }

    // ===== 任务成功时写入费用日志（幂等：已存在同 refId + recordType 的记录则跳过） =====
    if (newStatus === 'succeeded' && statusActuallyChanged) {
      const recordType = (providerResult as { recordType?: 'estimated' | 'actual' }).recordType
        ?? 'estimated';
      const costInfo = {
        recordType: (providerResult as { recordType?: 'estimated' | 'actual' }).recordType,
        rawCredits: (providerResult as { rawCredits?: string }).rawCredits,
        rawAmount: (providerResult as { rawAmount?: number }).rawAmount,
        currency: (providerResult as { currency?: string }).currency,
        rawReceipt: (providerResult as { rawReceipt?: Record<string, unknown> }).rawReceipt,
      };
      void this.recordCostLogIfNotExists(updatedRow, recordType, costInfo).catch((logErr: unknown) => {
        this.logger.error(
          `[费用日志写入失败-refresh] videoTaskId=${id}`,
          logErr instanceof Error ? logErr.stack : undefined,
        );
      });

      // 成功后异步转存视频到平台永久存储 + 提取缩略图（fire-and-forget，不阻塞返回）
      const resultUrlForPersist = (updatedRow as typeof videoTasks.$inferSelect).resultUrl;
      const thumbUrlForPersist = (updatedRow as typeof videoTasks.$inferSelect).thumbnailUrl;
      if (resultUrlForPersist) {
        void this.persistVideoAssets(
          id,
          resultUrlForPersist,
          thumbUrlForPersist ?? '',
          (updatedRow as typeof videoTasks.$inferSelect).taskNo ?? '',
        );
      }

      // 成功后触发 video 级别一致性检查（fire-and-forget，不阻塞主流程）
      const source = (updatedRow as typeof videoTasks.$inferSelect).source;
      const taskScriptCode = (updatedRow as typeof videoTasks.$inferSelect).scriptCode;
      const hasScript = !!taskScriptCode;
      if (source === 'production' || hasScript) {
        void (async () => {
          try {
            let scriptIdForCheck: string | null = null;
            if (taskScriptCode) {
              const sRows = await this.db
                .select({ id: scripts.id })
                .from(scripts)
                .where(eq(scripts.code, taskScriptCode))
                .limit(1);
              if (sRows.length > 0) {
                scriptIdForCheck = sRows[0].id;
              }
            }
            if (scriptIdForCheck) {
              const charId = (updatedRow as typeof videoTasks.$inferSelect).characterId;
              await this.consistencyCheckService.runConsistencyCheck(
                scriptIdForCheck,
                operatorId,
                charId ?? undefined,
                'video',
              );
            }
          } catch (ccErr) {
            this.logger.warn(
              `[一致性检查触发失败] videoTaskId=${id}`,
              ccErr instanceof Error ? ccErr.stack : undefined,
            );
          }
        })();
      }
    }

    const result = this.rowToVideoTask(updatedRow);

    // SSE 推送状态变更
    if (statusActuallyChanged || Object.keys(patch).length > 0) {
      const payload = {
        taskId: result.id,
        status: result.status,
        progress: result.status === 'succeeded' ? 100 : 0,
        resultUrl: result.resultUrl,
        thumbnailUrl: result.thumbnailUrl,
        errorMessage: result.errorMessage,
        updatedAt: result.updatedAt,
      };
      this.sseManager.publish(id, payload);
      const ownerUserId = extractUserIdFromProfile(taskRow.createdBy);
      if (ownerUserId) {
        this.sseManager.broadcastUpdate(ownerUserId, payload);
      }
    }

    return result;
  }

  /**
   * 视频任务成功后异步转存 + 抽缩略图（fire-and-forget）
   * - 预签名 URL → 转存为平台永久存储 URL
   * - 无缩略图时 → 提取首帧上传
   * 每步独立 try/catch，失败不影响任务状态，仅记录 warn 日志
   */
  async persistVideoAssets(
    taskId: string,
    resultUrl: string,
    currentThumbnailUrl: string,
    taskNo: string,
  ): Promise<void> {
    let finalResultUrl = resultUrl;

    // 第一步：如果 resultUrl 是外部临时 URL，转存为平台永久存储
    if (this.needsTransfer(resultUrl)) {
      try {
        const uploadResult = await this.videoProcessingService.fetchAndUploadVideo(
          resultUrl,
          `${taskNo}.mp4`,
        );
        if (uploadResult.downloadUrl) {
          finalResultUrl = uploadResult.downloadUrl;
          await this.db
            .update(videoTasks)
            .set({ resultUrl: uploadResult.downloadUrl })
            .where(eq(videoTasks.id, taskId));
          this.logger.log(
            `[视频转存成功] taskId=${taskId}, taskNo=${taskNo}, size=${uploadResult.fileSize}`,
          );
          // SSE 推送 resultUrl 更新
          this.sseManager.publish(taskId, {
            taskId,
            resultUrl: uploadResult.downloadUrl,
          });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.logger.warn(
          `[视频转存失败，保留原URL] taskId=${taskId}, taskNo=${taskNo}, error=${msg}`,
        );
      }
    }

    // 第二步：如果 thumbnailUrl 为空，提取首帧缩略图
    if (!currentThumbnailUrl) {
      try {
        const thumbResult = await this.videoProcessingService.extractFirstFrameAndUpload(
          finalResultUrl,
          `${taskNo}_thumb`,
        );
        if (thumbResult?.downloadUrl) {
          await this.db
            .update(videoTasks)
            .set({ thumbnailUrl: thumbResult.downloadUrl })
            .where(eq(videoTasks.id, taskId));
          this.logger.log(
            `[缩略图生成成功] taskId=${taskId}, taskNo=${taskNo}`,
          );
          this.sseManager.publish(taskId, {
            taskId,
            thumbnailUrl: thumbResult.downloadUrl,
          });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.logger.warn(
          `[缩略图生成失败，不影响主流程] taskId=${taskId}, taskNo=${taskNo}, error=${msg}`,
        );
      }
    }
  }

  /**
   * 批量修复历史预签名 URL 任务：扫描 succeeded 且 result_url 为预签名的任务，触发转存+抽帧
   * 返回修复的任务数量与结果
   */
  async repairPresignedUrls(userId: string): Promise<{
    total: number;
    triggered: number;
    alreadyPermanent: number;
  }> {
    const rows = await this.db
      .select({
        id: videoTasks.id,
        taskNo: videoTasks.taskNo,
        resultUrl: videoTasks.resultUrl,
        thumbnailUrl: videoTasks.thumbnailUrl,
      })
      .from(videoTasks)
      .where(eq(videoTasks.status, 'succeeded'));

    let triggered = 0;
    let alreadyPermanent = 0;

    for (const row of rows) {
      if (!row.resultUrl) continue;
      const needsTransferUrl = this.needsTransfer(row.resultUrl);
      const needsThumb = !row.thumbnailUrl;

      if (!needsTransferUrl && !needsThumb) {
        alreadyPermanent += 1;
        continue;
      }

      if (needsTransferUrl) {
        void this.persistVideoAssets(
          row.id,
          row.resultUrl,
          row.thumbnailUrl ?? '',
          row.taskNo ?? '',
        );
        triggered += 1;
      }
    }

    return {
      total: rows.length,
      triggered,
      alreadyPermanent,
    };
  }

  /**
   * 批量补救：全表扫描外链图片/视频 URL，转存到平台永久存储。
   * 扫描范围（P0）：
   * 1. products.ref_images (jsonb string[])
   * 2. characters - front_image_url / side_image_url / back_image_url / three_view_image_url / avatar
   * 3. scripts.shots - 遍历 shots jsonb 数组的 imageUrl 字段
   * 4. product_image_set_items - result_url / composite_result_url / reference_image_urls (jsonb)
   * 5. hook_variants - image_url
   * 6. video_tasks - result_url / thumbnail_url / storyboard_image_url
   * 7. final_videos - result_url / thumbnail_url / cover_custom_url
   * 8. viral_recreation_tasks - video_url / reference_video_url
   *
   * 转存失败保留原 URL，记入失败清单，不阻断整体流程。
   */
  async repairExternalMedia(): Promise<{
    total: number;
    successCount: number;
    failCount: number;
    failures: Array<{
      table: string;
      field: string;
      id: string;
      url: string;
      reason: string;
    }>;
  }> {
    const failures: Array<{
      table: string;
      field: string;
      id: string;
      url: string;
      reason: string;
    }> = [];
    let total = 0;
    let successCount = 0;
    let failCount = 0;

    try {
    const BATCH_SIZE = 100;

    const handleFailure = (
      table: string,
      field: string,
      id: string,
      url: string,
      reason: string,
    ): void => {
      failCount += 1;
      failures.push({ table, field, id, url, reason });
      this.logger.warn(
        `[外链补救失败] table=${table} field=${field} id=${id} reason=${reason}`,
      );
    };

    const handleSuccess = (): void => {
      successCount += 1;
    };

    // 通用：字符串字段转存
    const processStringField = async (
      table: string,
      tableSchema: PgTable,
      idCol: PgColumn,
      fieldCol: PgColumn,
      fieldName: string,
      fileNamePrefix: string,
    ): Promise<void> => {
      let offset = 0;
      while (true) {
        const rows = await this.db
          .select({ id: idCol, value: fieldCol })
          .from(tableSchema)
          .where(sql`${fieldCol} IS NOT NULL AND ${fieldCol} <> ''`)
          .orderBy(idCol)
          .limit(BATCH_SIZE)
          .offset(offset);

        if (rows.length === 0) break;
        offset += rows.length;

        for (const row of rows) {
          const url = String((row as { value?: string | null }).value ?? '');
          if (!this.mediaTransferService.isExternalUrl(url)) continue;
          total += 1;
          const rowId = String((row as { id: string }).id);
          const fileName = `${fileNamePrefix}_${rowId}_${fieldName}`;
          const result = await this.mediaTransferService.transferExternalImage(url, fileName);
          if (result?.downloadUrl) {
            try {
              await this.db
                .update(tableSchema)
                .set({ [fieldName]: result.downloadUrl } as Record<string, string>)
                .where(eq(idCol as never, rowId));
              handleSuccess();
            } catch (err) {
              handleFailure(
                table,
                fieldName,
                rowId,
                url,
                err instanceof Error ? err.message : String(err),
              );
            }
          } else {
            handleFailure(table, fieldName, rowId, url, 'transferExternalImage 返回 null');
          }
        }
      }
    };

    // 1. products.ref_images (jsonb string[])
    {
      let offset = 0;
      while (true) {
        const rows = await this.db
          .select({ id: products.id, refImages: products.refImages })
          .from(products)
          .where(sql`${products.refImages}::text <> '[]'::text`)
          .orderBy(products.id)
          .limit(BATCH_SIZE)
          .offset(offset);

        if (rows.length === 0) break;
        offset += rows.length;

        for (const row of rows) {
          const images = (row.refImages as unknown as string[]) ?? [];
          let changed = false;
          const newImages: string[] = [...images];

          for (let i = 0; i < newImages.length; i += 1) {
            const url = newImages[i];
            if (!this.mediaTransferService.isExternalUrl(url)) continue;
            total += 1;
            const result = await this.mediaTransferService.transferExternalImage(
              url,
              `product_ref_${row.id}_${i}`,
            );
            if (result?.downloadUrl) {
              newImages[i] = result.downloadUrl;
              changed = true;
              handleSuccess();
            } else {
              handleFailure('products', 'refImages', row.id, url, '转存失败');
            }
          }

          if (changed) {
            try {
              await this.db
                .update(products)
                .set({ refImages: newImages as unknown as typeof products.$inferInsert.refImages })
                .where(eq(products.id, row.id));
            } catch (err) {
              handleFailure(
                'products',
                'refImages',
                row.id,
                '',
                err instanceof Error ? err.message : String(err),
              );
            }
          }
        }
      }
    }

    // 2. characters 表
    const charFieldList: Array<{ col: typeof characters.frontImageUrl; name: string }> = [
      { col: characters.frontImageUrl, name: 'frontImageUrl' },
      { col: characters.sideImageUrl, name: 'sideImageUrl' },
      { col: characters.backImageUrl, name: 'backImageUrl' },
      { col: characters.threeViewImageUrl, name: 'threeViewImageUrl' },
      { col: characters.avatar, name: 'avatar' },
    ];
    for (const f of charFieldList) {
      await processStringField(
        'characters',
        characters as unknown as PgTable,
        characters.id as unknown as PgColumn,
        f.col as unknown as PgColumn,
        f.name,
        'character',
      );
    }

    // 3. scripts.shots 数组的 imageUrl
    {
      let offset = 0;
      while (true) {
        const rows = await this.db
          .select({ id: scripts.id, shots: scripts.shots })
          .from(scripts)
          .where(sql`${scripts.shots}::text <> '[]'::text`)
          .orderBy(scripts.id)
          .limit(BATCH_SIZE)
          .offset(offset);

        if (rows.length === 0) break;
        offset += rows.length;

        for (const row of rows) {
          const shots = (row.shots as unknown as Array<{ imageUrl?: string; [k: string]: unknown }>) ?? [];
          let changed = false;

          for (let i = 0; i < shots.length; i += 1) {
            const shot = shots[i];
            const url = shot.imageUrl || '';
            if (!this.mediaTransferService.isExternalUrl(url)) continue;
            total += 1;
            const result = await this.mediaTransferService.transferExternalImage(
              url,
              `script_shot_${row.id}_${i}`,
            );
            if (result?.downloadUrl) {
              shot.imageUrl = result.downloadUrl;
              changed = true;
              handleSuccess();
            } else {
              handleFailure('scripts.shots', 'imageUrl', row.id, url, '转存失败');
            }
          }

          if (changed) {
            try {
              await this.db
                .update(scripts)
                .set({ shots: shots as unknown as typeof scripts.$inferInsert.shots })
                .where(eq(scripts.id, row.id));
            } catch (err) {
              handleFailure(
                'scripts',
                'shots',
                row.id,
                '',
                err instanceof Error ? err.message : String(err),
              );
            }
          }
        }
      }
    }

    // 4. product_image_set_items - result_url / composite_result_url / reference_image_urls
    await processStringField(
      'product_image_set_items',
      productImageSetItems as unknown as PgTable,
      productImageSetItems.id as unknown as PgColumn,
      productImageSetItems.resultUrl as unknown as PgColumn,
      'resultUrl',
      'product_set_item',
    );
    await processStringField(
      'product_image_set_items',
      productImageSetItems as unknown as PgTable,
      productImageSetItems.id as unknown as PgColumn,
      productImageSetItems.compositeResultUrl as unknown as PgColumn,
      'compositeResultUrl',
      'product_set_item',
    );
    // reference_image_urls (jsonb string[])
    {
      let offset = 0;
      while (true) {
        const rows = await this.db
          .select({
            id: productImageSetItems.id,
            referenceImageUrls: productImageSetItems.referenceImageUrls,
          })
          .from(productImageSetItems)
          .where(sql`${productImageSetItems.referenceImageUrls}::text <> '[]'::text`)
          .orderBy(productImageSetItems.id)
          .limit(BATCH_SIZE)
          .offset(offset);

        if (rows.length === 0) break;
        offset += rows.length;

        for (const row of rows) {
          const urls = (row.referenceImageUrls as unknown as string[]) ?? [];
          let changed = false;
          const newUrls: string[] = [...urls];

          for (let i = 0; i < newUrls.length; i += 1) {
            const url = newUrls[i];
            if (!this.mediaTransferService.isExternalUrl(url)) continue;
            total += 1;
            const result = await this.mediaTransferService.transferExternalImage(
              url,
              `set_item_ref_${row.id}_${i}`,
            );
            if (result?.downloadUrl) {
              newUrls[i] = result.downloadUrl;
              changed = true;
              handleSuccess();
            } else {
              handleFailure(
                'product_image_set_items',
                'referenceImageUrls',
                row.id,
                url,
                '转存失败',
              );
            }
          }

          if (changed) {
            try {
              await this.db
                .update(productImageSetItems)
                .set({
                  referenceImageUrls:
                    newUrls as unknown as typeof productImageSetItems.$inferInsert.referenceImageUrls,
                })
                .where(eq(productImageSetItems.id, row.id));
            } catch (err) {
              handleFailure(
                'product_image_set_items',
                'referenceImageUrls',
                row.id,
                '',
                err instanceof Error ? err.message : String(err),
              );
            }
          }
        }
      }
    }

    // 5. hook_variants.image_url
    await processStringField(
      'hook_variants',
      hookVariants as unknown as PgTable,
      hookVariants.id as unknown as PgColumn,
      hookVariants.imageUrl as unknown as PgColumn,
      'imageUrl',
      'hook_variant',
    );

    // 6. video_tasks - result_url / thumbnail_url / storyboard_image_url
    // result_url 优先复用 persistVideoAssets（带抽缩略图逻辑），其余字段用通用转存
    {
      let offset = 0;
      while (true) {
        const rows = await this.db
          .select({
            id: videoTasks.id,
            taskNo: videoTasks.taskNo,
            resultUrl: videoTasks.resultUrl,
            thumbnailUrl: videoTasks.thumbnailUrl,
            storyboardImageUrl: videoTasks.storyboardImageUrl,
          })
          .from(videoTasks)
          .where(sql`
            (${videoTasks.resultUrl} IS NOT NULL AND ${videoTasks.resultUrl} <> '')
            OR (${videoTasks.storyboardImageUrl} IS NOT NULL AND ${videoTasks.storyboardImageUrl} <> '')
          `)
          .orderBy(videoTasks.id)
          .limit(BATCH_SIZE)
          .offset(offset);

        if (rows.length === 0) break;
        offset += rows.length;

        for (const row of rows) {
          // resultUrl：走 persistVideoAssets（带转存+抽帧），但只在需要转存时触发
          if (row.resultUrl && this.needsTransfer(row.resultUrl)) {
            total += 1;
            // fire-and-wait：补救接口要同步等结果
            try {
              await this.persistVideoAssets(
                row.id,
                row.resultUrl,
                row.thumbnailUrl ?? '',
                row.taskNo ?? '',
              );
              // 简单判定：persistVideoAssets 内部失败会记日志，这里保守记成功（因为 URL 仍存在）
              // 重新查一下确认是否已转存
              const recheck = await this.db
                .select({ resultUrl: videoTasks.resultUrl })
                .from(videoTasks)
                .where(eq(videoTasks.id, row.id))
                .limit(1);
              const newUrl = recheck[0]?.resultUrl ?? '';
              if (!this.needsTransfer(newUrl) && this.mediaTransferService.isPlatformUrl(newUrl)) {
                handleSuccess();
              } else {
                handleFailure('video_tasks', 'resultUrl', row.id, row.resultUrl, 'persistVideoAssets 后仍为外链');
              }
            } catch (err) {
              handleFailure(
                'video_tasks',
                'resultUrl',
                row.id,
                row.resultUrl,
                err instanceof Error ? err.message : String(err),
              );
            }
          }

          // storyboardImageUrl：通用转存
          const storyboardUrl = row.storyboardImageUrl ?? '';
          if (this.mediaTransferService.isExternalUrl(storyboardUrl)) {
            total += 1;
            const result = await this.mediaTransferService.transferExternalImage(
              storyboardUrl,
              `video_storyboard_${row.id}`,
            );
            if (result?.downloadUrl) {
              try {
                await this.db
                  .update(videoTasks)
                  .set({ storyboardImageUrl: result.downloadUrl })
                  .where(eq(videoTasks.id, row.id));
                handleSuccess();
              } catch (err) {
                handleFailure(
                  'video_tasks',
                  'storyboardImageUrl',
                  row.id,
                  storyboardUrl,
                  err instanceof Error ? err.message : String(err),
                );
              }
            } else {
              handleFailure(
                'video_tasks',
                'storyboardImageUrl',
                row.id,
                storyboardUrl,
                '转存失败',
              );
            }
          }
        }
      }
    }

    // 7. final_videos - result_url / thumbnail_url / cover_custom_url
    await processStringField(
      'final_videos',
      finalVideos as unknown as PgTable,
      finalVideos.id as unknown as PgColumn,
      finalVideos.resultUrl as unknown as PgColumn,
      'resultUrl',
      'final_video',
    );
    await processStringField(
      'final_videos',
      finalVideos as unknown as PgTable,
      finalVideos.id as unknown as PgColumn,
      finalVideos.thumbnailUrl as unknown as PgColumn,
      'thumbnailUrl',
      'final_video',
    );
    await processStringField(
      'final_videos',
      finalVideos as unknown as PgTable,
      finalVideos.id as unknown as PgColumn,
      finalVideos.coverCustomUrl as unknown as PgColumn,
      'coverCustomUrl',
      'final_video_cover',
    );

    // 7b. final_videos - shot_materials[].videoUrl / audioUrl (jsonb 数组)
    {
      let offset = 0;
      while (true) {
        const rows = await this.db
          .select({ id: finalVideos.id, shotMaterials: finalVideos.shotMaterials })
          .from(finalVideos)
          .where(sql`${finalVideos.shotMaterials}::text <> '[]'::text`)
          .orderBy(finalVideos.id)
          .limit(BATCH_SIZE)
          .offset(offset);

        if (rows.length === 0) break;
        offset += rows.length;

        for (const row of rows) {
          const shots = (row.shotMaterials as unknown as Array<{ videoUrl?: string; audioUrl?: string; [k: string]: unknown }>) ?? [];
          let changed = false;

          for (let i = 0; i < shots.length; i += 1) {
            const shot = shots[i];

            if (shot.videoUrl && this.mediaTransferService.isExternalUrl(shot.videoUrl)) {
              total += 1;
              const result = await this.mediaTransferService.transferExternalMedia(
                shot.videoUrl,
                `final_shot_${row.id}_${i}_video`,
                'video',
              );
              if (result?.downloadUrl) {
                shot.videoUrl = result.downloadUrl;
                changed = true;
                handleSuccess();
              } else {
                handleFailure('final_videos.shotMaterials', 'videoUrl', row.id, shot.videoUrl, '转存失败');
              }
            }

            if (shot.audioUrl && this.mediaTransferService.isExternalUrl(shot.audioUrl)) {
              total += 1;
              const result = await this.mediaTransferService.transferExternalMedia(
                shot.audioUrl,
                `final_shot_${row.id}_${i}_audio`,
                'audio',
              );
              if (result?.downloadUrl) {
                shot.audioUrl = result.downloadUrl;
                changed = true;
                handleSuccess();
              } else {
                handleFailure('final_videos.shotMaterials', 'audioUrl', row.id, shot.audioUrl, '转存失败');
              }
            }
          }

          if (changed) {
            try {
              await this.db
                .update(finalVideos)
                .set({ shotMaterials: shots as unknown as typeof finalVideos.$inferInsert.shotMaterials })
                .where(eq(finalVideos.id, row.id));
            } catch (err) {
              handleFailure(
                'final_videos',
                'shotMaterials',
                row.id,
                '',
                err instanceof Error ? err.message : String(err),
              );
            }
          }
        }
      }
    }

    // 8. viral_recreation_tasks - video_url / reference_video_url
    await processStringField(
      'viral_recreation_tasks',
      viralRecreationTasks as unknown as PgTable,
      viralRecreationTasks.id as unknown as PgColumn,
      viralRecreationTasks.videoUrl as unknown as PgColumn,
      'videoUrl',
      'viral_recreation_video',
    );
    await processStringField(
      'viral_recreation_tasks',
      viralRecreationTasks as unknown as PgTable,
      viralRecreationTasks.id as unknown as PgColumn,
      viralRecreationTasks.referenceVideoUrl as unknown as PgColumn,
      'referenceVideoUrl',
      'viral_recreation_ref',
    );

    this.logger.log(
      `[外链批量补救完成] total=${total} success=${successCount} fail=${failCount}`,
    );

    return { total, successCount, failCount, failures };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.error(`[外链批量补救] 顶层异常: ${msg}`, err instanceof Error ? err.stack : undefined);
      return { total, successCount, failCount, failures: [...failures, { table: '__global__', field: '', id: '', url: '', reason: msg }] };
    }
  }

  async cancel(id: string, userId: string): Promise<VideoTask> {
    const rows = await this.db
      .select()
      .from(videoTasks)
      .where(eq(videoTasks.id, id))
      .limit(1);
    if (rows.length === 0) {
      throw new NotFoundException('视频任务不存在');
    }
    const isAdmin = await this.isAdmin();
    if (!isAdmin) {
      if (rows[0].createdBy !== userId) {
        throw new ForbiddenException('无权取消该视频任务');
      }
    }
    const taskRow = rows[0];
    const currentStatus = isVideoTaskStatus(taskRow.status)
      ? taskRow.status
      : 'queued';

    if (currentStatus !== 'queued' && currentStatus !== 'processing') {
      throw new ConflictException('当前状态不可取消');
    }

    if (!taskRow.providerTaskId) {
      const updated = await this.db
        .update(videoTasks)
        .set({
          status: 'canceled',
          completedAt: new Date(),
        })
        .where(eq(videoTasks.id, id))
        .returning();

      await this.operationLogService.create({
        module: 'AI视频制作',
        action: '取消视频任务',
        targetType: '视频任务',
        targetCode: taskRow.taskNo,
        targetName: taskRow.productName,
        detail: '无服务商任务ID，直接取消',
        operatorId: userId,
      });

      const canceledTask = this.rowToVideoTask(updated[0]);

      const payload = {
        taskId: canceledTask.id,
        status: canceledTask.status,
        progress: 0,
        resultUrl: canceledTask.resultUrl,
        thumbnailUrl: canceledTask.thumbnailUrl,
        errorMessage: canceledTask.errorMessage,
        updatedAt: canceledTask.updatedAt,
      };

      // SSE 推送状态变更
      this.sseManager.publish(id, payload);
      this.sseManager.broadcastUpdate(userId, payload);

      return canceledTask;
    }

    const cancelAiTaskType = this.resolveAiTaskType(taskRow);
    const binding = await this.unifiedAiService.getTaskBinding(cancelAiTaskType as AiTaskType);
    const canceled = await this.unifiedAiService.cancelVideoGeneration(
      taskRow.providerTaskId,
      binding.primaryProviderId,
    );

    if (!canceled) {
      throw new ConflictException('服务商暂不支持取消该任务');
    }

    const updated = await this.db
      .update(videoTasks)
      .set({
        status: 'canceled',
        completedAt: new Date(),
      })
      .where(eq(videoTasks.id, id))
      .returning();

    const canceledTask = this.rowToVideoTask(updated[0]);

    await this.operationLogService.create({
      module: 'AI视频制作',
      action: '取消视频任务',
      targetType: '视频任务',
      targetCode: taskRow.taskNo,
      targetName: taskRow.productName,
      detail: '已向服务商发起取消',
      operatorId: userId,
    });

    const payload = {
      taskId: canceledTask.id,
      status: canceledTask.status,
      progress: 0,
      resultUrl: canceledTask.resultUrl,
      thumbnailUrl: canceledTask.thumbnailUrl,
      errorMessage: canceledTask.errorMessage,
      updatedAt: canceledTask.updatedAt,
    };

    // SSE 推送状态变更
    this.sseManager.publish(id, payload);
    this.sseManager.broadcastUpdate(userId, payload);

    return canceledTask;
  }

  /**
   * 追加错误到错误历史，保留最近 3 条。
   * 格式：`[2026-01-01T00:00:00.000Z] 错误信息1\n[2026-01-02T00:00:00.000Z] 错误信息2`
   */
  private appendErrorHistory(currentError: string, newError: string): string {
    if (!newError.trim()) return currentError;
    const timestamped = `[${new Date().toISOString()}] ${newError.trim()}`;
    if (!currentError) return timestamped;
    // 按行分割，保留最近 2 条历史 + 1 条新的 = 总共 3 条
    const lines = currentError.split('\n').filter((l: string) => l.trim());
    const recent = lines.slice(-2);
    return [...recent, timestamped].join('\n');
  }

  async retry(id: string, userId: string): Promise<VideoTask> {
    const rows = await this.db
      .select()
      .from(videoTasks)
      .where(eq(videoTasks.id, id))
      .limit(1);
    if (rows.length === 0) {
      throw new NotFoundException('视频任务不存在');
    }
    const isAdmin = await this.isAdmin();
    if (!isAdmin) {
      if (rows[0].createdBy !== userId) {
        throw new ForbiddenException('无权重试该视频任务');
      }
    }
    const original = rows[0];
    const originalStatus = isVideoTaskStatus(original.status)
      ? original.status
      : 'queued';

    if (originalStatus !== 'failed' && originalStatus !== 'canceled') {
      throw new ConflictException('只有失败或已取消的任务才能重试');
    }

    const newTaskNo = await this.generateTaskNo();

    // 保留原始错误信息作为历史（作为新任务的 errorMessage 前缀）
    const previousError = original.errorMessage || '';

    const refImages = parseReferenceImages(original.referenceImages)
      .map((item) => item.localUrl)
      .filter(Boolean);
    const refVideos = parseStringArray(original.referenceVideos);

    const durationSeconds = this.parseDurationSeconds(original.duration);

    // 校验时长是否在模型支持范围内
    this.validateVideoDuration(durationSeconds, original.model);

    const originalAiTaskType = this.resolveAiTaskType(original);
    const generationResult = await this.unifiedAiService.callVideoGeneration(
      originalAiTaskType as AiTaskType,
      {
        prompt: original.prompt,
        model: original.model,
        duration: durationSeconds,
        aspectRatio: original.aspectRatio,
        referenceImages: refImages,
        referenceVideos: refVideos,
      },
      undefined,
      { refType: 'video_task', refId: id },
    );

    if (!generationResult.success || !generationResult.result) {
      throw new BadRequestException(generationResult.message || '视频生成提交失败');
    }

    const providerResult = {
      taskId: generationResult.result.taskId,
      status: generationResult.result.status,
    };

    // ===== 关键：落库必须用实际命中的模型和服务商 =====
    const actualModel = generationResult.model || original.model;
    const actualProviderConfigId = generationResult.providerConfigId || '';
    const actualProvider = actualProviderConfigId
      ? await this.resolveProviderTypeByConfigId(actualProviderConfigId)
      : original.provider;

    // ===== 服务商调用成功后的容错保护（同 create 逻辑）=====
    let estimated = 0;
    try {
      estimated = (await this.estimate({
        model: actualModel,
        duration: original.duration,
        resolution: original.resolution,
        aspectRatio: original.aspectRatio,
      })).estimatedPoints;
    } catch (estimateErr) {
      this.logger.warn(
        `[视频任务重试-预估积分失败] model=${actualModel} ` +
        `providerTaskId=${providerResult.taskId}`,
        estimateErr instanceof Error ? estimateErr.stack : undefined,
      );
    }

    const newStatus = isVideoTaskStatus(providerResult.status)
      ? providerResult.status
      : 'queued';

    // ---- 落库：taskNo 唯一约束冲突时最多重试 2 次 ----
    let currentTaskNo = newTaskNo;
    let inserted: typeof videoTasks.$inferSelect[] = [];
    let insertSucceeded = false;

    for (let attempt = 0; attempt < 3 && !insertSucceeded; attempt += 1) {
      try {
        inserted = await this.db
          .insert(videoTasks)
          .values({
            taskNo: currentTaskNo,
            taskType: original.taskType,
            status: newStatus,
            provider: actualProvider,
            providerConfigId: actualProviderConfigId || undefined,
            model: actualModel,
            providerTaskId: providerResult.taskId,
            productCode: original.productCode,
            productName: original.productName,
            scriptCode: original.scriptCode,
            scriptName: original.scriptName,
            characterId: original.characterId,
            characterName: original.characterName,
            prompt: original.prompt,
            referenceImages: original.referenceImages,
            referenceVideos: original.referenceVideos,
            duration: original.duration,
            resolution: original.resolution,
            aspectRatio: original.aspectRatio,
            estimatedPoints: estimated,
            pointsCharged: 0,
            resultUrl: '',
            thumbnailUrl: '',
            // 保留之前的错误历史，便于追溯
            errorMessage: previousError,
            shotNo: original.shotNo ?? '',
            storyboardImageUrl: original.storyboardImageUrl ?? '',
            market: (() => {
              const m = resolveMarket(original.market);
              if (!original.market) {
                this.logger.warn(`[video-task] market 未传入，兜底使用默认市场 ${DEFAULT_MARKET}`);
              }
              return m;
            })(),
          })
          .returning();
        insertSucceeded = true;
        if (originalAiTaskType !== 'video_generation' && inserted.length > 0) {
          await this.db.execute(sql`
            UPDATE video_tasks SET ai_task_type = ${originalAiTaskType} WHERE id = ${inserted[0].id}
          `);
        }
      } catch (insertErr) {
        const pgCode = extractPostgresErrorCode(insertErr);
        if (pgCode === PG_UNIQUE_VIOLATION && attempt < 2) {
          this.logger.warn(
            `[视频任务重试-落库冲突] taskNo=${currentTaskNo} 唯一约束冲突，第 ${attempt + 1} 次重试`,
          );
          currentTaskNo = await this.generateTaskNo();
          continue;
        }
        this.logger.error(
          `[视频任务重试-落库失败] 服务商任务已提交，` +
          `providerTaskId=${providerResult.taskId} ` +
          `model=${actualModel} originalTaskNo=${original.taskNo} ` +
          `pgCode=${pgCode ?? 'unknown'} attempt=${attempt + 1}`,
          insertErr instanceof Error ? insertErr.stack : undefined,
          'VideoTasksService.retry',
        );
        break;
      }
    }

    // ---- 落库成功 → 正常返回 ----
    if (insertSucceeded && inserted.length > 0) {
      const newTask = this.rowToVideoTask(inserted[0]);

      void this.operationLogService.create({
        module: 'AI视频制作',
        action: '重试视频任务',
        targetType: '视频任务',
        targetCode: currentTaskNo,
        targetName: original.productName,
        detail: `基于原任务 ${original.taskNo} 重试；之前错误: ${previousError ? previousError.split('\n').length + ' 条历史' : '无'}`,
        operatorId: userId,
      }).catch((opErr: unknown) => {
        this.logger.error(
          `[操作日志写入失败] retry taskNo=${currentTaskNo}`,
          opErr instanceof Error ? opErr.stack : undefined,
        );
      });

      try {
        const payload = {
          taskId: newTask.id,
          status: newTask.status,
          progress: 0,
          resultUrl: newTask.resultUrl,
          thumbnailUrl: newTask.thumbnailUrl,
          errorMessage: newTask.errorMessage,
          updatedAt: newTask.updatedAt,
        };
        this.sseManager.publish(newTask.id, payload);
        this.sseManager.broadcastUpdate(userId, payload);
      } catch (sseErr) {
        this.logger.warn(
          `[SSE 推送失败] retry taskId=${newTask.id}`,
          sseErr instanceof Error ? sseErr.stack : undefined,
        );
      }

      return newTask;
    }

    // ===== 落库失败降级：构造虚拟任务返回 =====
    const refImagesFallback: ReferenceImageItem[] = parseReferenceImages(original.referenceImages);
    const refVideosFallback: string[] = parseStringArray(original.referenceVideos);
    const nowIso = new Date().toISOString();

    const virtualTask: VideoTask = {
      id: '',
      taskNo: currentTaskNo,
      taskType: original.taskType as VideoTask['taskType'],
      status: 'processing',
      provider: actualProvider,
      providerConfigId: actualProviderConfigId || undefined,
      model: actualModel,
      providerTaskId: providerResult.taskId,
      productCode: original.productCode,
      productName: original.productName,
      scriptCode: original.scriptCode,
      scriptName: original.scriptName,
      characterId: original.characterId ?? undefined,
      characterName: original.characterName,
      prompt: original.prompt,
      referenceImages: refImagesFallback,
      referenceVideos: refVideosFallback,
      duration: original.duration,
      resolution: original.resolution,
      aspectRatio: original.aspectRatio,
      estimatedPoints: estimated,
      pointsCharged: 0,
      resultUrl: '',
      thumbnailUrl: '',
      errorMessage: previousError,
      shotNo: original.shotNo ?? '',
      storyboardImageUrl: original.storyboardImageUrl ?? '',
      market: (() => {
        const m = resolveMarket(original.market);
        if (!original.market) {
          this.logger.warn(`[video-task] market 未传入，兜底使用默认市场 ${DEFAULT_MARKET}`);
        }
        return m;
      })(),
      source: isVideoTaskSource(original.source) ? original.source : 'production',
      createdBy: userId,
      createdAt: nowIso,
      updatedAt: nowIso,
      completedAt: undefined,
    };

    void this.operationLogService.create({
      module: 'AI视频制作',
      action: '重试视频任务',
      targetType: '视频任务',
      targetCode: currentTaskNo,
      targetName: original.productName,
      detail: `服务商任务已提交(providerTaskId=${providerResult.taskId})，但本地落库失败，已降级返回；基于原任务 ${original.taskNo}`,
      status: 'failed',
      errorMessage: '视频任务重试落库失败，服务商任务已提交，请联系管理员核查',
      operatorId: userId,
    }).catch(() => {
      // 吞掉 opLog 错误
    });

    return virtualTask;
  }

  /**
   * 轮询刷新检测到任务失败时，检查是否有未尝试的备选服务商。
   * 如果有则切换到下一个备选并重试（类似创建阶段的回退逻辑）。
   * 返回 switched=true 表示已切换并重试，调用方应直接返回新任务；
   * 返回 switched=false 表示没有可切换的备选，按原失败逻辑处理。
   */
  private async tryFallbackOnFailure(
    id: string,
    taskRow: typeof videoTasks.$inferSelect,
    errorMessage: string,
    userId: string,
  ): Promise<{ switched: boolean; task: VideoTask }> {
    try {
      const fallbackAiTaskType = this.resolveAiTaskType(taskRow);
      const binding = await this.unifiedAiService.getTaskBinding(fallbackAiTaskType as AiTaskType);
      const candidates: { providerId: string; model: string; priority: number }[] = [];

      if (binding.primaryProviderId && binding.primaryModel) {
        candidates.push({
          providerId: binding.primaryProviderId,
          model: binding.primaryModel,
          priority: 0,
        });
      }
      const fallbacks = binding.fallbackProviders ?? [];
      fallbacks
        .sort((a: { priority: number }, b: { priority: number }) => a.priority - b.priority)
        .forEach((fb: { providerId: string; model: string; priority: number }) => {
          candidates.push({
            providerId: fb.providerId,
            model: fb.model,
            priority: fb.priority + 1,
          });
        });

      // 找到当前模型在候选列表中的位置
      const currentModel = taskRow.model;
      const currentIdx = candidates.findIndex((c) => c.model === currentModel);

      // 当前模型不在列表中，或已经是最后一个 → 没有备选可切
      if (currentIdx === -1 || currentIdx >= candidates.length - 1) {
        return { switched: false, task: this.rowToVideoTask(taskRow) };
      }

      // 取下一个备选
      const nextCandidate = candidates[currentIdx + 1];
      this.logger.log(
        `[视频任务失败回退] 任务 ${taskRow.taskNo} 从 ${currentModel} 回退到 ${nextCandidate.model}，原因: ${errorMessage}`,
      );

      // 解析参考图/视频（复用共享解析函数）
      const refImages = parseReferenceImages(taskRow.referenceImages)
        .map((item) => item.localUrl)
        .filter(Boolean);
      const refVideos = parseStringArray(taskRow.referenceVideos);

      const durationSeconds = this.parseDurationSeconds(taskRow.duration);

      // 校验时长是否在备选模型支持范围内
      this.validateVideoDuration(durationSeconds, nextCandidate.model);

      // 用下一个备选模型重新提交生成请求
      const generationResult = await this.unifiedAiService.callVideoGeneration(
        fallbackAiTaskType as AiTaskType,
        {
          prompt: taskRow.prompt,
          model: nextCandidate.model,
          duration: durationSeconds,
          aspectRatio: taskRow.aspectRatio,
          referenceImages: refImages,
          referenceVideos: refVideos,
        },
        undefined,
        { refType: 'video_task', refId: id },
      );

      if (!generationResult.success || !generationResult.result) {
        // 备选也失败了，记录日志，返回 switched=false 让原逻辑继续标记失败
        this.logger.warn(
          `[视频任务失败回退] 备选 ${nextCandidate.model} 也提交失败: ${generationResult.message}`,
        );
        return { switched: false, task: this.rowToVideoTask(taskRow) };
      }

      const newProviderTaskId = generationResult.result.taskId;
      const newStatus = isVideoTaskStatus(generationResult.result.status)
        ? generationResult.result.status
        : 'processing';

      // ===== 关键：用实际命中的模型落库，而不是 nextCandidate.model =====
      // callWithFallback 内部可能继续跳过若干候选，实际成功的模型可能不同
      const actualModel = generationResult.model || nextCandidate.model;
      const actualProviderConfigId = generationResult.providerConfigId || '';
      const actualProvider = actualProviderConfigId
        ? await this.resolveProviderTypeByConfigId(actualProviderConfigId)
        : taskRow.provider;

      // 更新当前任务记录：切换到新服务商/模型，重置结果字段
      const updated = await this.db
        .update(videoTasks)
        .set({
          status: newStatus,
          provider: actualProvider,
          providerConfigId: actualProviderConfigId || undefined,
          model: actualModel,
          providerTaskId: newProviderTaskId,
          resultUrl: '',
          thumbnailUrl: '',
          // 回退时保留之前的错误历史
          errorMessage: this.appendErrorHistory(taskRow.errorMessage || '', errorMessage),
          completedAt: null,
          updatedAt: new Date(),
        })
        .where(eq(videoTasks.id, id))
        .returning();

      const switchedTask = this.rowToVideoTask(updated[0]);

      // 记录操作日志
      void this.operationLogService.create({
        module: 'AI调用',
        action: '回退切换',
        targetType: 'video_generation',
        targetCode: taskRow.taskNo,
        targetName: taskRow.productName,
        detail: `任务 ${taskRow.taskNo}: 从 ${currentModel} 回退到 ${actualModel}，原因: ${errorMessage}`,
        status: 'degraded',
        errorMessage,
        operatorId: userId,
      }).catch((opErr: unknown) => {
        this.logger.warn(
          `[操作日志写入失败] fallback taskId=${id}`,
          opErr instanceof Error ? opErr.stack : undefined,
        );
      });

      // SSE 推送状态变更
      const payload = {
        taskId: switchedTask.id,
        status: switchedTask.status,
        progress: 0,
        resultUrl: switchedTask.resultUrl,
        thumbnailUrl: switchedTask.thumbnailUrl,
        errorMessage: switchedTask.errorMessage,
        updatedAt: switchedTask.updatedAt,
      };
      this.sseManager.publish(id, payload);
      this.sseManager.broadcastUpdate(userId, payload);

      return { switched: true, task: switchedTask };
    } catch (err) {
      // 回退过程出错：记录日志，返回 switched=false 让原逻辑继续标记失败
      this.logger.error(
        `[视频任务失败回退] 回退过程异常: ${err instanceof Error ? err.message : String(err)}`,
        err instanceof Error ? err.stack : undefined,
      );
      return { switched: false, task: this.rowToVideoTask(taskRow) };
    }
  }

  private async handlePollingTick(): Promise<void> {
    await this.pollPendingTasks();
  }

  /**
   * 扫描所有进行中的视频任务，向服务商查询最新状态并更新。
   * 超过 2 小时仍未更新的任务标记为超时失败。
   * 每次最多处理 VIDEO_TASKS.POLL_BATCH_SIZE 条，按创建时间升序（先提交先刷新）。
   */
  async pollPendingTasks(): Promise<{
    scanned: number;
    statusChanged: number;
    timedOut: number;
  }> {
    const now = new Date();
    const timeoutThreshold = new Date(now.getTime() - VIDEO_TASKS.TIMEOUT_HOURS * 60 * 60 * 1000);

    const rows = await this.db
      .select()
      .from(videoTasks)
      .where(or(
        eq(videoTasks.status, 'queued'),
        eq(videoTasks.status, 'processing'),
      ))
      .orderBy(videoTasks.createdAt)
      .limit(VIDEO_TASKS.POLL_BATCH_SIZE);

    if (rows.length === 0) {
      return { scanned: 0, statusChanged: 0, timedOut: 0 };
    }

    let statusChanged = 0;
    let timedOut = 0;

    for (const row of rows) {
      try {
        // 超时保护：更新时间超过 2 小时仍在 queued/processing → 标记失败
        if (row.updatedAt < timeoutThreshold) {
          const currentStatus = isVideoTaskStatus(row.status) ? row.status : 'queued';
          const timeoutPatch: Partial<typeof videoTasks.$inferInsert> = {
            status: 'failed',
            errorMessage: this.appendErrorHistory(
              row.errorMessage || '',
              '任务超时自动终止（可重新提交）',
            ),
            completedAt: now,
          };
          const updated = await this.db
            .update(videoTasks)
            .set(timeoutPatch)
            .where(eq(videoTasks.id, row.id))
            .returning();

          if (updated.length > 0) {
            timedOut += 1;
            statusChanged += 1;
            this.logger.warn(
              `[定时轮询-超时] 任务 ${row.taskNo} 更新超过 ${VIDEO_TASKS.TIMEOUT_HOURS} 小时，` +
              `状态 ${currentStatus} → failed`,
            );

            void this.operationLogService.create({
              module: 'AI视频制作',
              action: '状态变更',
              targetType: '视频任务',
              targetCode: row.taskNo,
              targetName: row.productName,
              detail: `状态：${VIDEO_TASK_STATUS_LABELS[currentStatus]} → failed，原因：生成超时（系统自动标记）`,
              operatorId: SYSTEM.OPERATOR_ID,
            }).catch((opErr: unknown) => {
              this.logger.error(
                `[操作日志写入失败] pollTimeout taskNo=${row.taskNo}`,
                opErr instanceof Error ? opErr.stack : undefined,
              );
            });

            const result = this.rowToVideoTask(updated[0]);
            const payload = {
              taskId: result.id,
              status: result.status,
              progress: 0,
              resultUrl: result.resultUrl,
              thumbnailUrl: result.thumbnailUrl,
              errorMessage: result.errorMessage,
              updatedAt: result.updatedAt,
            };
            this.sseManager.publish(result.id, payload);
            const ownerUserId = extractUserIdFromProfile(row.createdBy);
            if (ownerUserId) {
              this.sseManager.broadcastUpdate(ownerUserId, payload);
            }
          }
          continue;
        }

        // 正常刷新：向服务商查询状态
        // 定时轮询走与手动 refresh 同一套锁机制，避免并发重复提交
        const beforeStatus = isVideoTaskStatus(row.status) ? row.status : 'queued';
        const result = await this.refreshWithLock(row.id, SYSTEM.OPERATOR_ID);
        if (result.status !== beforeStatus) {
          statusChanged += 1;
        }
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        this.logger.error(
          `[定时轮询] 刷新任务 ${row.taskNo} 失败: ${errMsg}`,
          err instanceof Error ? err.stack : undefined,
        );

        // 任务在服务商侧不存在且已创建超过 30 分钟 → 提前判失败，不用等 2 小时
        const notFoundKeywords = ['没有找到该任务', '不存在', 'not found', 'NOT_FOUND', '404'];
        const isNotFound = notFoundKeywords.some((kw: string) => errMsg.includes(kw));
        const ageMs = now.getTime() - new Date(row.createdAt).getTime();
        if (isNotFound && ageMs > 30 * 60 * 1000) {
          try {
            const notFoundPatch: Partial<typeof videoTasks.$inferInsert> = {
              status: 'failed',
              errorMessage: this.appendErrorHistory(
                row.errorMessage || '',
                `服务商查询不到该任务（${errMsg}），任务可能未成功提交`,
              ),
              completedAt: now,
            };
            const nfUpdated = await this.db
              .update(videoTasks)
              .set(notFoundPatch)
              .where(eq(videoTasks.id, row.id))
              .returning();
            if (nfUpdated.length > 0) {
              timedOut += 1;
              statusChanged += 1;
              this.logger.warn(
                `[定时轮询-任务不存在] ${row.taskNo} 服务商侧查无此任务，` +
                `创建超过 30 分钟，自动标记 failed`,
              );
              void this.operationLogService.create({
                module: 'AI视频制作',
                action: '状态变更',
                targetType: '视频任务',
                targetCode: row.taskNo,
                targetName: row.productName,
                detail: '状态 → failed，原因：服务商侧查无此任务，可能提交未成功（系统自动标记）',
                operatorId: SYSTEM.OPERATOR_ID,
              }).catch((opErr: unknown) => {
                this.logger.error(
                  `[操作日志写入失败] pollNotFound taskNo=${row.taskNo}`,
                  opErr instanceof Error ? opErr.stack : undefined,
                );
              });
              const nfResult = this.rowToVideoTask(nfUpdated[0]);
              this.sseManager.publish(nfResult.id, {
                taskId: nfResult.id,
                status: nfResult.status,
                progress: 0,
                resultUrl: nfResult.resultUrl,
                thumbnailUrl: nfResult.thumbnailUrl,
                errorMessage: nfResult.errorMessage,
                updatedAt: nfResult.updatedAt,
              });
            }
          } catch (nfErr) {
            this.logger.error(
              `[定时轮询-任务不存在] 标记失败异常 ${row.taskNo}: ${nfErr instanceof Error ? nfErr.message : String(nfErr)}`,
            );
          }
        }
      }
    }

    this.logger.log(
      `[定时轮询] 完成：扫描 ${rows.length} 条，状态变更 ${statusChanged} 条，` +
      `超时失败 ${timedOut} 条`,
    );

    return {
      scanned: rows.length,
      statusChanged,
      timedOut,
    };
  }

  async batchCancel(ids: string[], userId: string): Promise<BatchOperationResponse> {
    if (ids.length === 0) {
      return { successCount: 0, failCount: 0, errors: [] };
    }
    const uniqueIds = [...new Set(ids)];
    const isAdmin = await this.isAdmin();

    const errors: BatchOperationError[] = [];
    let successCount = 0;

    for (const id of uniqueIds) {
      try {
        // 事务 1：校验归属 + 状态，读取任务信息
        const taskRow = await this.db.transaction(async (tx) => {
          const row = await this.validateOwnershipAndStatus(
            tx,
            id,
            userId,
            isAdmin,
            ['queued', 'processing'],
            '无权取消该视频任务',
          );
          return row;
        });

        // 外部 API 调用：在事务外执行（如有服务商任务 ID）
        if (taskRow.providerTaskId) {
          const batchCancelAiTaskType = this.resolveAiTaskType(taskRow);
          const binding = await this.unifiedAiService.getTaskBinding(batchCancelAiTaskType as AiTaskType);
          const canceled = await this.unifiedAiService.cancelVideoGeneration(
            taskRow.providerTaskId,
            binding.primaryProviderId,
          );
          if (!canceled) {
            throw new ConflictException('服务商暂不支持取消该任务');
          }
        }

        // 事务 2：更新数据库状态
        await this.db.transaction(async (tx) => {
          // 重新校验状态，防止并发变更
          const current = await tx
            .select({ status: videoTasks.status })
            .from(videoTasks)
            .where(eq(videoTasks.id, id))
            .limit(1);
          if (current.length === 0) {
            throw new NotFoundException('视频任务不存在');
          }
          const status = isVideoTaskStatus(current[0].status) ? current[0].status : 'queued';
          if (status !== 'queued' && status !== 'processing') {
            throw new ConflictException('当前状态不可取消');
          }
          await tx
            .update(videoTasks)
            .set({
              status: 'canceled',
              completedAt: new Date(),
            })
            .where(eq(videoTasks.id, id));
        });

        // 操作日志与 SSE（副作用，事务外 fire-and-forget）
        void this.operationLogService.create({
          module: 'AI视频制作',
          action: '取消视频任务',
          targetType: '视频任务',
          targetCode: taskRow.taskNo,
          targetName: taskRow.productName,
          detail: taskRow.providerTaskId ? '已向服务商发起取消' : '无服务商任务ID，直接取消',
          operatorId: userId,
        }).catch((err) => {
          this.logger.warn(`记录取消操作日志失败 taskId=${id}`, err instanceof Error ? err.message : String(err));
        });

        const payload = {
          taskId: id,
          status: 'canceled',
          progress: 0,
          resultUrl: '',
          thumbnailUrl: '',
          errorMessage: '',
          updatedAt: new Date().toISOString(),
        };
        this.sseManager.publish(id, payload);
        this.sseManager.broadcastUpdate(userId, payload);

        successCount += 1;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        errors.push({ id, message });
      }
    }

    const failCount = errors.length;

    void this.operationLogService.create({
      module: 'AI视频制作',
      action: '批量取消视频任务',
      targetType: '视频任务',
      targetCode: `${uniqueIds.length}个任务`,
      targetName: `${successCount}成功${failCount}失败`,
      detail: `批量取消视频任务：共${uniqueIds.length}个，成功${successCount}个，失败${failCount}个`,
      status: failCount === 0 ? 'success' : 'failed',
      errorMessage: failCount > 0
        ? errors.slice(0, 5).map((e: BatchOperationError) => `${e.id}: ${e.message}`).join('；')
        : '',
      operatorId: userId,
    });

    return { successCount, failCount, errors };
  }

  async batchRetry(ids: string[], userId: string): Promise<BatchOperationResponse> {
    if (ids.length === 0) {
      return { successCount: 0, failCount: 0, errors: [] };
    }
    const uniqueIds = [...new Set(ids)];
    const isAdmin = await this.isAdmin();

    const errors: BatchOperationError[] = [];
    let successCount = 0;

    for (const id of uniqueIds) {
      try {
        // 事务 1：校验归属 + 状态，读取原始任务数据
        const original = await this.db.transaction(async (tx) => {
          const row = await this.validateOwnershipAndStatus(
            tx,
            id,
            userId,
            isAdmin,
            ['failed', 'canceled'],
            '无权重试该视频任务',
          );
          return row;
        });

        const previousError = original.errorMessage || '';
        const refImages = parseReferenceImages(original.referenceImages)
          .map((item) => item.localUrl)
          .filter(Boolean);
        const refVideos = parseStringArray(original.referenceVideos);
        const durationSeconds = this.parseDurationSeconds(original.duration);

        // 校验时长是否在模型支持范围内
        this.validateVideoDuration(durationSeconds, original.model);

        // 外部 API 调用：在事务外执行
        const batchRetryAiTaskType = this.resolveAiTaskType(original);
        const generationResult = await this.unifiedAiService.callVideoGeneration(
          batchRetryAiTaskType as AiTaskType,
          {
            prompt: original.prompt,
            model: original.model,
            duration: durationSeconds,
            aspectRatio: original.aspectRatio,
            referenceImages: refImages,
            referenceVideos: refVideos,
          },
          undefined,
          { refType: 'video_task', refId: id },
        );

        if (!generationResult.success || !generationResult.result) {
          throw new BadRequestException(generationResult.message || '视频生成提交失败');
        }

        const providerTaskId = generationResult.result.taskId;
        const providerStatus = generationResult.result.status;
        const actualModel = generationResult.model || original.model;
        const actualProviderConfigId = generationResult.providerConfigId || '';
        const actualProvider = actualProviderConfigId
          ? await this.resolveProviderTypeByConfigId(actualProviderConfigId)
          : original.provider;

        // 预估积分（非关键路径，失败降级为 0）
        let estimated = 0;
        try {
          estimated = (await this.estimate({
            model: actualModel,
            duration: original.duration,
            resolution: original.resolution,
            aspectRatio: original.aspectRatio,
          })).estimatedPoints;
        } catch {
          // 预估失败不阻塞
        }

        const newStatus = isVideoTaskStatus(providerStatus) ? providerStatus : 'queued';

        // 事务 2：生成 taskNo + 插入新任务（含 taskNo 冲突重试）
        let currentTaskNo: string = '';
        let newTaskId: string = '';
        await this.db.transaction(async (tx) => {
          // 重新校验原始任务状态，防止并发
          const current = await tx
            .select({ status: videoTasks.status })
            .from(videoTasks)
            .where(eq(videoTasks.id, id))
            .limit(1);
          if (current.length === 0) {
            throw new NotFoundException('视频任务不存在');
          }
          const st = isVideoTaskStatus(current[0].status) ? current[0].status : 'queued';
          if (st !== 'failed' && st !== 'canceled') {
            throw new ConflictException('只有失败或已取消的任务才能重试');
          }

          // taskNo 冲突最多重试 2 次（在事务内，冲突则事务回滚后外层再抛）
          let inserted: typeof videoTasks.$inferSelect[] = [];
          let insertSucceeded = false;
          let taskNo = await this.generateTaskNo();

          for (let attempt = 0; attempt < 3 && !insertSucceeded; attempt += 1) {
            try {
              inserted = await tx
                .insert(videoTasks)
                .values({
                  taskNo,
                  taskType: original.taskType,
                  status: newStatus,
                  provider: actualProvider,
                  providerConfigId: actualProviderConfigId || undefined,
                  model: actualModel,
                  providerTaskId,
                  productCode: original.productCode,
                  productName: original.productName,
                  scriptCode: original.scriptCode,
                  scriptName: original.scriptName,
                  characterId: original.characterId,
                  characterName: original.characterName,
                  prompt: original.prompt,
                  referenceImages: original.referenceImages,
                  referenceVideos: original.referenceVideos,
                  duration: original.duration,
                  resolution: original.resolution,
                  aspectRatio: original.aspectRatio,
                  estimatedPoints: estimated,
                  pointsCharged: 0,
                  resultUrl: '',
                  thumbnailUrl: '',
                  errorMessage: previousError,
                  shotNo: original.shotNo ?? '',
                  storyboardImageUrl: original.storyboardImageUrl ?? '',
                  market: (() => {
                    const m = resolveMarket(original.market);
                    if (!original.market) {
                      this.logger.warn(`[video-task] market 未传入，兜底使用默认市场 ${DEFAULT_MARKET}`);
                    }
                    return m;
                  })(),
                })
                .returning();
              insertSucceeded = true;
              if (batchRetryAiTaskType !== 'video_generation' && inserted.length > 0) {
                await tx.execute(sql`
                  UPDATE video_tasks SET ai_task_type = ${batchRetryAiTaskType} WHERE id = ${inserted[0].id}
                `);
              }
              currentTaskNo = taskNo;
            } catch (insertErr) {
              const pgCode = extractPostgresErrorCode(insertErr);
              if (pgCode === PG_UNIQUE_VIOLATION && attempt < 2) {
                this.logger.warn(
                  `[批量重试-taskNo冲突] taskNo=${taskNo}，第 ${attempt + 1} 次重试`,
                );
                taskNo = await this.generateTaskNo();
                continue;
              }
              throw insertErr;
            }
          }

          if (!insertSucceeded || inserted.length === 0) {
            throw new BadRequestException('视频任务重试落库失败');
          }
          newTaskId = inserted[0].id;
          currentTaskNo = inserted[0].taskNo;
        });

        // 操作日志 + SSE（副作用，事务外）
        void this.operationLogService.create({
          module: 'AI视频制作',
          action: '重试视频任务',
          targetType: '视频任务',
          targetCode: currentTaskNo,
          targetName: original.productName,
          detail: `基于原任务 ${original.taskNo} 重试；之前错误: ${previousError ? previousError.split('\n').length + ' 条历史' : '无'}`,
          operatorId: userId,
        }).catch((err) => {
          this.logger.warn(`记录重试操作日志失败 taskId=${newTaskId}`, err instanceof Error ? err.message : String(err));
        });

        try {
          const payload = {
            taskId: newTaskId,
            status: newStatus,
            progress: 0,
            resultUrl: '',
            thumbnailUrl: '',
            errorMessage: previousError,
            updatedAt: new Date().toISOString(),
          };
          this.sseManager.publish(newTaskId, payload);
          this.sseManager.broadcastUpdate(userId, payload);
        } catch {
          // SSE 失败不影响结果
        }

        successCount += 1;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        errors.push({ id, message });
      }
    }

    const failCount = errors.length;

    void this.operationLogService.create({
      module: 'AI视频制作',
      action: '批量重试视频任务',
      targetType: '视频任务',
      targetCode: `${uniqueIds.length}个任务`,
      targetName: `${successCount}成功${failCount}失败`,
      detail: `批量重试视频任务：共${uniqueIds.length}个，成功${successCount}个，失败${failCount}个`,
      status: failCount === 0 ? 'success' : 'failed',
      errorMessage: failCount > 0
        ? errors.slice(0, 5).map((e: BatchOperationError) => `${e.id}: ${e.message}`).join('；')
        : '',
      operatorId: userId,
    });

    return { successCount, failCount, errors };
  }

  async batchRemove(ids: string[], userId: string): Promise<BatchOperationResponse> {
    if (ids.length === 0) {
      return { successCount: 0, failCount: 0, errors: [] };
    }
    const uniqueIds = [...new Set(ids)];
    const isAdmin = await this.isAdmin();

    const errors: BatchOperationError[] = [];
    let successCount = 0;

    for (const id of uniqueIds) {
      try {
        // 单个任务的删除操作整体包裹在事务内：
        // 校验状态 → 校验归属 → 校验引用 → 删除，原子完成
        const taskInfo = await this.db.transaction(async (tx) => {
          const rows = await tx
            .select({
              id: videoTasks.id,
              taskNo: videoTasks.taskNo,
              productName: videoTasks.productName,
              createdBy: videoTasks.createdBy,
              status: videoTasks.status,
            })
            .from(videoTasks)
            .where(eq(videoTasks.id, id))
            .limit(1);
          if (rows.length === 0) {
            throw new NotFoundException('视频任务不存在');
          }
          const row = rows[0];
          const rowStatus = isVideoTaskStatus(row.status) ? row.status : 'queued';
          if (rowStatus === 'queued' || rowStatus === 'processing') {
            throw new ConflictException('任务进行中，无法删除');
          }
          if (!isAdmin) {
            const createdByUserId = extractUserIdFromProfile(row.createdBy);
            if (createdByUserId !== userId) {
              throw new ForbiddenException('无权删除该视频任务');
            }
          }

          const deleted = await tx
            .delete(videoTasks)
            .where(eq(videoTasks.id, id))
            .returning({ taskNo: videoTasks.taskNo, productName: videoTasks.productName });
          if (deleted.length === 0) {
            throw new NotFoundException('视频任务不存在');
          }
          return { taskNo: deleted[0].taskNo, productName: deleted[0].productName };
        });

        // 操作日志（副作用，事务外 fire-and-forget）
        void this.operationLogService.create({
          module: 'AI视频制作',
          action: '删除视频任务',
          targetType: '视频任务',
          targetCode: taskInfo.taskNo,
          targetName: taskInfo.productName,
          detail: '任务已删除',
          operatorId: userId,
        }).catch((err) => {
          this.logger.warn(`记录删除操作日志失败 taskId=${id}`, err instanceof Error ? err.message : String(err));
        });

        successCount += 1;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        errors.push({ id, message });
      }
    }

    const failCount = errors.length;

    void this.operationLogService.create({
      module: 'AI视频制作',
      action: '批量删除视频任务',
      targetType: '视频任务',
      targetCode: `${uniqueIds.length}个任务`,
      targetName: `${successCount}成功${failCount}失败`,
      detail: `批量删除视频任务：共${uniqueIds.length}个，成功${successCount}个，失败${failCount}个`,
      status: failCount === 0 ? 'success' : 'failed',
      errorMessage: failCount > 0
        ? errors.slice(0, 5).map((e: BatchOperationError) => `${e.id}: ${e.message}`).join('；')
        : '',
      operatorId: userId,
    });

    return { successCount, failCount, errors };
  }
}
