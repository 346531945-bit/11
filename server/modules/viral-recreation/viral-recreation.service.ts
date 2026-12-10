import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  type OnModuleInit,
} from '@nestjs/common';
import {
  DRIZZLE_DATABASE,
  type PostgresJsDatabase,
} from '@server/selfhosted/platform.module';
// eslint-disable-next-line import/no-extraneous-dependencies
import { PermissionService } from '@server/selfhosted/platform.module';
import { eq, inArray, sql, and, count, desc } from 'drizzle-orm';
import { viralRecreationTasks, products } from '@server/database/schema';
import { transformProductRow } from '@server/common/utils/product-transformer';
import { safeDateIso } from '@server/common/utils/date';
import { VIRAL_RECREATION } from '@server/common/constants';
import { TaskSchedulerService } from '@server/common/scheduler/task-scheduler.service';
import {
  normalizeMatchedProducts,
  normalizeVideoAnalysisStructure,
} from '@server/common/normalize/jsonb-normalize';
import { AiRouterService } from '../ai-service/ai-router.service';
import { OperationLogService } from '../operation-logs/operation-log.service';
import { ProductMatcherService } from '../scripts/product-matcher.service';
import { VideoTasksService } from '../video-tasks/video-tasks.service';
import { VideoStructureAnalyzerService } from '../video-analysis/video-structure-analyzer.service';
import { ScriptGeneratorService } from '../video-analysis/script-generator.service';
import {
  type BatchGenerateScriptItem,
  type ListResponse,
  type MatchedProduct,
  type Product,
  type VideoAnalysisStructure,
  type VideoTask,
  type ViralRecreationTask,
  type ViralRecStage,
  type ViralRecStatus,
  DEFAULT_MARKET,
  resolveMarket,
} from '@shared/api.interface';

@Injectable()
export class ViralRecreationService implements OnModuleInit {
  private readonly logger = new Logger(ViralRecreationService.name);

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly aiRouterService: AiRouterService,
    private readonly operationLogService: OperationLogService,
    private readonly productMatcherService: ProductMatcherService,
    private readonly permissionService: PermissionService,
    private readonly videoTasksService: VideoTasksService,
    private readonly videoStructureAnalyzer: VideoStructureAnalyzerService,
    private readonly scriptGeneratorService: ScriptGeneratorService,
    private readonly taskScheduler: TaskSchedulerService,
  ) {}

  onModuleInit(): void {
    this.taskScheduler.registerTask(
      'viral-recreation-timeout-scan',
      VIRAL_RECREATION.TIMEOUT_SCAN_INTERVAL_MS,
      () => this.timeoutScan(),
    );
    this.logger.log(
      `[爆款复刻超时扫描] 已注册到调度器，间隔 ${VIRAL_RECREATION.TIMEOUT_SCAN_INTERVAL_MS / 1000 / 60} 分钟`,
    );
  }

  /**
   * 超时扫描：找出 pending/running 状态
   * 且 updated_at 超过 1 小时未更新的任务，标记为 failed
   * 单次最多处理 VIRAL_RECREATION.TIMEOUT_SCAN_LIMIT 条
   */
  private async timeoutScan(): Promise<void> {
    try {
      const timeoutThreshold = new Date(
        Date.now() - VIRAL_RECREATION.TIMEOUT_HOURS * 60 * 60 * 1000,
      );

      const rows = await this.db
        .select({
          id: viralRecreationTasks.id,
          status: viralRecreationTasks.status,
          errorMessage: viralRecreationTasks.errorMessage,
        })
        .from(viralRecreationTasks)
        .where(sql`${viralRecreationTasks.status} IN ('pending', 'running', 'asr_processing', 'analyzing', 'matching', 'script_generating')
          AND ${viralRecreationTasks.updatedAt} < ${timeoutThreshold.toISOString()}`)
        .limit(VIRAL_RECREATION.TIMEOUT_SCAN_LIMIT);

      if (rows.length === 0) return;

      let failedCount = 0;
      for (const row of rows) {
        try {
          const updated = await this.db
            .update(viralRecreationTasks)
            .set({
              status: 'failed',
              errorMessage:
                (row.errorMessage ? row.errorMessage + '\n' : '') +
                '任务超时自动终止（可重新提交）',
            })
              .where(sql`${viralRecreationTasks.id} = ${row.id}
                AND ${viralRecreationTasks.status} IN ('pending', 'running', 'asr_processing', 'analyzing', 'matching', 'script_generating')`)
              .returning({ id: viralRecreationTasks.id });

          if (updated.length > 0) {
            failedCount += 1;
            this.logger.warn(
              `[超时扫描] 爆款复刻任务 ${row.id} 状态 ${row.status} → failed`,
            );
          }
        } catch (rowErr: unknown) {
          this.logger.warn(
            `[超时扫描] 更新爆款复刻任务失败 id=${row.id}`,
            rowErr instanceof Error ? rowErr.message : String(rowErr),
          );
        }
      }

      if (failedCount > 0) {
        this.logger.log(
          `[超时扫描] 本次处理 ${rows.length} 条，标记失败 ${failedCount} 条`,
        );
      }
    } catch (error: unknown) {
      this.logger.error(
        '[超时扫描] 爆款复刻超时扫描执行失败',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  private toTaskResponse(row: typeof viralRecreationTasks.$inferSelect): ViralRecreationTask {
    const analysis = row.analysisStructure as Record<string, unknown> | null;
    const matched = row.matchedProducts as MatchedProduct[];
    const generated = row.generatedScripts as BatchGenerateScriptItem[];

    // 派生字段：status=pending 且 current_stage=uploading 且创建时间超过 10 分钟，视为卡住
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
      analysisStructure:
        analysis && Object.keys(analysis).length > 0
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

  /**
   * Safely convert a completedAt date to ISO string.
   * Works around customTimestamptz.fromDriver returning new Date(null)
   * when the DB column is NULL (which would show as 1970-01-01).
   */
  private safeCompletedAt(value: Date | null): string | undefined {
    return safeDateIso(value);
  }

  async createVideoTask(
    id: string,
    productId: string,
    userId: string,
    resolution?: string,
  ): Promise<VideoTask> {
    const task = await this.findOne(id, userId);
    if (task.status !== 'succeeded') {
      throw new BadRequestException('任务尚未完成分析，无法创建视频任务');
    }

    const scriptItem = task.generatedScripts.find(
      (s: BatchGenerateScriptItem) => s.productId === productId,
    );
    if (!scriptItem) {
      throw new BadRequestException('未找到对应产品的生成脚本');
    }

    const product = task.matchedProducts.find(
      (p: MatchedProduct) => p.productId === productId,
    );
    if (!product) {
      throw new BadRequestException('未找到匹配的产品信息');
    }

    const script = scriptItem.script;

    const mainRefImage = (product.refImages && Array.isArray(product.refImages) && product.refImages.length > 0)
      ? product.refImages[0]
      : (product.thumbnail || null);
    const refImages = mainRefImage
      ? [{ fileId: mainRefImage, localUrl: mainRefImage }]
      : [];
    const refVideos = task.videoUrl ? [task.videoUrl] : [];

    const prompt = script.fullNarration?.trim() || script.code || '';
    if (!prompt) {
      throw new BadRequestException('脚本内容为空，无法创建视频任务');
    }

    const route = this.aiRouterService.getTaskRoute('video_generation_viral_recreation');
    const model = route.defaultModel;

    // 从任务记录读取 market（存在 analysis_structure.market 软字段中），
    // 解析失败回落到默认 vn，保持与主向导一致的映射口径
    const analysisRaw = task.analysisStructure as unknown as (Record<string, unknown> | null);
    const taskMarket = analysisRaw?.market
      ? resolveMarket(String(analysisRaw.market))
      : DEFAULT_MARKET;

    // 走 VideoTasksService.create 统一入口：自动估算 estimatedPoints、处理 cost_logs 记账、
    // SSE 推送、taskNo 冲突重试、服务商失败自动回退备选等。
    // 注：当前爆款复刻脚本为即时生成（不落 scripts 表），所以不传 scriptId，
    // prompt 直接从脚本 narration 传入；scriptCode/scriptName 由 service 留空。
    const createdTask = await this.videoTasksService.create(
      {
        productId,
        model,
        duration: VIRAL_RECREATION.DEFAULT_VIDEO_DURATION,
        resolution: resolution || VIRAL_RECREATION.DEFAULT_VIDEO_RESOLUTION,
        aspectRatio: VIRAL_RECREATION.DEFAULT_VIDEO_ASPECT_RATIO,
        prompt,
        referenceImages: refImages.map((img: { fileId: string; localUrl: string }) => img.fileId),
        referenceVideos: refVideos,
        market: taskMarket,
        aiTaskType: 'video_generation_viral_recreation',
      },
      userId,
    );

    void this.operationLogService.create({
      module: '爆款复刻',
      action: '一键生成视频',
      targetType: '视频任务',
      targetCode: createdTask.taskNo,
      targetName: product.productName,
      detail: `从爆款复刻任务创建视频任务，脚本：${script.code || ''}，预估积分：${createdTask.estimatedPoints}`,
      status: 'success',
      operatorId: userId,
    });

    return createdTask;
  }

  async createTask(
    videoUrl: string,
    videoFilePath: string,
    userId: string,
    market?: string,
    duration?: number,
  ): Promise<ViralRecreationTask> {
    if (!videoUrl && !videoFilePath) {
      throw new BadRequestException('请提供视频链接或视频文件');
    }

    // market 存在 analysis_structure.market 软字段里，不落单独列
    const effectiveMarket = resolveMarket(market);
    const initialAnalysisStructure = { market: effectiveMarket };

    const [inserted] = await this.db
      .insert(viralRecreationTasks)
      .values({
        status: 'pending',
        currentStage: 'uploading',
        stageProgress: 0,
        videoUrl: videoUrl || '',
        videoFilePath: videoFilePath || '',
        referenceVideoUrl: '',
        asrText: '',
        analysisStructure: initialAnalysisStructure as Record<string, unknown>,
        matchedProducts: [],
        generatedScripts: [],
        selectedProductIds: [],
        duration: duration != null ? String(duration) : '0',
        errorMessage: '',
        createdBy: userId,
        updatedBy: userId,
      })
      .returning();

    const task = this.toTaskResponse(inserted);
    void this.operationLogService.create({
      module: '爆款复刻',
      action: '新增',
      targetType: '任务',
      targetCode: task.id,
      targetName: '爆款复刻任务',
      detail: '创建爆款复刻分析任务',
      status: 'success',
      operatorId: userId,
    });
    return task;
  }

  private async isAdmin(): Promise<boolean> {
    const permData = await this.permissionService.getUserPermissions({});
    if (!permData || !permData.roles || permData.roles.length === 0) return false;
    return permData.roles.includes('admin');
  }

  async list(
    userId: string,
    query: { page?: number; pageSize?: number; status?: string },
  ): Promise<ListResponse<ViralRecreationTask>> {
    const { page = 1, pageSize = 20, status } = query;
    const isAdmin = await this.isAdmin();
    const conditions = [];
    if (!isAdmin) conditions.push(eq(viralRecreationTasks.createdBy, userId));
    if (status) conditions.push(eq(viralRecreationTasks.status, status));

    const whereClause =
      conditions.length > 0 ? and(...conditions) : undefined;

    let rows: Array<typeof viralRecreationTasks.$inferSelect>;
    let totalResult: Array<{ count: number }>;
    try {
      [rows, totalResult] = await Promise.all([
        this.db
          .select()
          .from(viralRecreationTasks)
          .where(whereClause)
          .orderBy(desc(viralRecreationTasks.createdAt))
          .limit(pageSize)
          .offset((page - 1) * pageSize),
        whereClause
          ? this.db
              .select({ count: count() })
              .from(viralRecreationTasks)
              .where(whereClause)
          : this.db.select({ count: count() }).from(viralRecreationTasks),
      ]);
    } catch (error: unknown) {
      if (error instanceof HttpException) throw error;
      const msg = error instanceof Error ? error.message : String(error);
      this.logger.error(`爆款复刻列表查询失败: ${msg}`);
      throw new BadRequestException('数据加载失败，请稍后重试');
    }

    return {
      items: rows.map((row) => this.toTaskResponse(row)),
      total: totalResult[0]?.count ?? 0,
    };
  }

  async findOne(id: string, userId: string): Promise<ViralRecreationTask> {
    const isAdmin = await this.isAdmin();
    const conditions = [eq(viralRecreationTasks.id, id)];
    if (!isAdmin) conditions.push(eq(viralRecreationTasks.createdBy, userId));

    let rows: Array<typeof viralRecreationTasks.$inferSelect>;
    try {
      rows = await this.db
        .select()
        .from(viralRecreationTasks)
        .where(and(...conditions))
        .limit(1);
    } catch (error: unknown) {
      if (error instanceof HttpException) throw error;
      const msg = error instanceof Error ? error.message : String(error);
      this.logger.error(`爆款复刻详情查询失败 [${id}]: ${msg}`);
      throw new BadRequestException('数据加载失败，请稍后重试');
    }

    if (rows.length === 0) {
      throw new NotFoundException('任务不存在');
    }
    return this.toTaskResponse(rows[0]);
  }

  async remove(id: string, userId: string): Promise<{ success: true }> {
    const isAdmin = await this.isAdmin();
    const whereConditions = [eq(viralRecreationTasks.id, id)];
    if (!isAdmin) {
      whereConditions.push(sql`(${viralRecreationTasks.createdBy}).user_id = ${userId}`);
    }
    const rows = await this.db
      .select({
        id: viralRecreationTasks.id,
        status: viralRecreationTasks.status,
      })
      .from(viralRecreationTasks)
      .where(and(...whereConditions))
      .limit(1);

    if (rows.length === 0) {
      const exists = await this.db
        .select({ id: viralRecreationTasks.id })
        .from(viralRecreationTasks)
        .where(eq(viralRecreationTasks.id, id))
        .limit(1);
      if (exists.length === 0) throw new NotFoundException('爆款复刻任务不存在');
      throw new ForbiddenException('无权删除该爆款复刻任务');
    }

    const task = rows[0];
    if (task.status === 'pending' || task.status === 'running') {
      throw new ConflictException('任务进行中，无法删除');
    }

    const deleted = await this.db
      .delete(viralRecreationTasks)
      .where(eq(viralRecreationTasks.id, id))
      .returning({ id: viralRecreationTasks.id });

    if (deleted.length === 0) {
      throw new NotFoundException('爆款复刻任务不存在');
    }

    void this.operationLogService.create({
      module: '爆款复刻',
      action: '删除',
      targetType: '爆款复刻任务',
      targetCode: deleted[0].id,
      detail: '删除爆款复刻任务',
      status: 'success',
      operatorId: userId,
    });

    return { success: true };
  }

  async analyze(
    id: string,
    userId: string,
    options?: { asrModel?: string; videoUnderstandingModel?: string; scriptModel?: string },
  ): Promise<ViralRecreationTask> {
    const task = await this.findOne(id, userId);
    if (task.status === 'running') {
      throw new BadRequestException('任务正在分析中，请稍候');
    }
    if (task.status === 'succeeded') {
      const hasValidScripts =
        Array.isArray(task.generatedScripts) && task.generatedScripts.length > 0;
      if (hasValidScripts) {
        return task;
      }
      this.logger.warn(
        `[${id}] 检测到假成功任务（succeeded 但无脚本），允许重新分析`,
      );
    }

    // 同步入口先写一次状态，确保数据库可写再触发异步分析
    // 如果这次写入失败（如连接池打满），直接抛 400 返回可读错误，
    // 不会留下 status=pending 的僵尸任务让用户一直等
    try {
      await this.db
        .update(viralRecreationTasks)
        .set({
          status: 'running',
          currentStage: 'uploading',
          stageProgress: 5,
        })
        .where(eq(viralRecreationTasks.id, id));
    } catch (error: unknown) {
      if (error instanceof HttpException) throw error;
      const msg = error instanceof Error ? error.message : String(error);
      this.logger.error(`[${id}] 分析启动失败（数据库不可写）: ${msg}`);
      throw new BadRequestException('分析启动失败，请稍后重试');
    }

    void this.runFullAnalysis(id, userId, options);

    return this.findOne(id, userId);
  }

  private async updateStage(
    taskId: string,
    userId: string,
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

  private async runFullAnalysis(
    taskId: string,
    userId: string,
    modelOverrides?: { asrModel?: string; videoUnderstandingModel?: string; scriptModel?: string },
  ): Promise<void> {
    try {
      const task = await this.findOne(taskId, userId);

      // Step 0: 解析视频源（内部文件 → signed URL / 外部 URL 直连）
      const sourceVideoUrl = await this.videoStructureAnalyzer.resolveVideoSource(
        task.videoUrl,
        task.videoFilePath,
      );

      // Step 1-3: 抽帧 + ASR + 视觉分析（统一走公共服务）
      await this.updateStage(taskId, userId, 'frame_extraction', 15);
      const durationNum = Number(task.duration) || 0;
      const analysisResult = await this.videoStructureAnalyzer.analyze(
        sourceVideoUrl,
        {
          frameCount: VIRAL_RECREATION.EXTRACT_FRAME_COUNT,
          asrModel: modelOverrides?.asrModel,
          asrTaskType: 'asr_viral_recreation',
          videoUnderstandingModel: modelOverrides?.videoUnderstandingModel,
          videoUnderstandingTaskType: 'video_understanding_viral_recreation',
          textAnalysisTaskType: 'text_video_structure_text',
          duration: durationNum > 0 ? durationNum : undefined,
        },
        `[${taskId}] 爆款复刻`,
      );

      const { frames, asr, structure } = analysisResult;
      const asrText = asr.asrText;
      void frames; // frames 仅在分析时使用，不落库

      // 更新 ASR 文本 + 进度到 asr_transcription 阶段
      await this.updateStage(taskId, userId, 'asr_transcription', 30);
      await this.db
        .update(viralRecreationTasks)
        .set({ asrText })
        .where(eq(viralRecreationTasks.id, taskId));

      // 更新到视觉分析阶段 + 写入分析结构
      await this.updateStage(taskId, userId, 'visual_analysis', 45);
      this.logger.log(
        `[${taskId}] 视觉分析完成, 类目=${structure.category}, 市场=${structure.targetMarket}`,
      );
      // 合并 market 软字段，避免覆盖掉创建时写入的值
      const mergedStructure = normalizeVideoAnalysisStructure(structure) as unknown as Record<string, unknown>;
      const existingRaw = task.analysisStructure as unknown as (Record<string, unknown> | null);
      const existingMarket = existingRaw?.market;
      if (existingMarket && typeof existingMarket === 'string' && !mergedStructure.market) {
        mergedStructure.market = existingMarket;
      }
      await this.db
        .update(viralRecreationTasks)
        .set({
          analysisStructure: mergedStructure,
        })
        .where(eq(viralRecreationTasks.id, taskId));

      // Step 4: 产品匹配
      await this.updateStage(taskId, userId, 'product_matching', 65);
      const matchedProducts: MatchedProduct[] =
        await this.productMatcherService.matchProductsFromAnalysis(structure, { limit: VIRAL_RECREATION.MATCH_PRODUCT_LIMIT, enableFallback: true });
      this.logger.log(`[${taskId}] 产品匹配完成: ${matchedProducts.length} 个候选`);

      const topProductIds = matchedProducts
        .slice(0, VIRAL_RECREATION.TOP_PRODUCT_COUNT)
        .map((p) => p.productId);

      await this.db
        .update(viralRecreationTasks)
        .set({
          matchedProducts: normalizeMatchedProducts(matchedProducts),
          selectedProductIds: topProductIds,
        })
        .where(eq(viralRecreationTasks.id, taskId));

      // 强匹配为空且兜底也为空时才置失败
      if (matchedProducts.length === 0) {
        const noMatchError = '未匹配到合适的产品，无法生成脚本';
        await this.db
          .update(viralRecreationTasks)
          .set({
            status: 'failed',
            errorMessage: noMatchError,
            referenceVideoUrl: sourceVideoUrl,
          })
          .where(eq(viralRecreationTasks.id, taskId));

        void this.operationLogService.create({
          module: '爆款复刻',
          action: '爆款复刻分析',
          targetType: '任务',
          targetCode: taskId,
          targetName: '爆款复刻一键分析',
          detail: `任务失败：${noMatchError}`,
          status: 'failed',
          errorMessage: noMatchError,
          operatorId: userId,
        });
        return;
      }

      // Step 5: 生成对应市场语言的脚本（Top 3）
      await this.updateStage(taskId, userId, 'script_generation', 80);
      let generatedScripts: BatchGenerateScriptItem[] = [];
      let scriptGenError = '';
      try {
        const analysisRaw = task.analysisStructure as unknown as (Record<string, unknown> | null);
        const taskMarket = analysisRaw?.market
          ? resolveMarket(String(analysisRaw.market))
          : DEFAULT_MARKET;
        generatedScripts = await this.generateScriptsFromStructure(
          topProductIds,
          structure,
          userId,
          sourceVideoUrl,
          modelOverrides?.scriptModel,
          taskMarket,
        );
      } catch (genErr) {
        scriptGenError = genErr instanceof Error ? genErr.message : String(genErr);
        this.logger.warn(`[${taskId}] 脚本生成全部失败: ${scriptGenError}`);
      }
      this.logger.log(`[${taskId}] 脚本生成完成: ${generatedScripts.length} 条`);

      const allSucceeded = generatedScripts.length > 0;
      if (allSucceeded && matchedProducts.length === 0) {
        throw new InternalServerErrorException(
          '产物校验失败：脚本非空但产品匹配为空，状态不一致，请联系管理员排查',
        );
      }
      await this.db
        .update(viralRecreationTasks)
        .set({
          // BatchGenerateScriptItem 是名义 interface，drizzle jsonb 列接受 Record<string, unknown>[]，
          // 结构兼容但 TS 类型不互通，需 as unknown 中转；运行时 drizzle 会 JSON.stringify 写入
          generatedScripts: generatedScripts as unknown as Record<string, unknown>[],
          status: allSucceeded ? 'succeeded' : 'failed',
          stageProgress: allSucceeded ? 100 : 80,
          errorMessage: allSucceeded ? '' : `脚本生成失败：${scriptGenError || '未知错误'}`,
          referenceVideoUrl: sourceVideoUrl,
        })
        .where(eq(viralRecreationTasks.id, taskId));

      void this.operationLogService.create({
        module: '爆款复刻',
        action: '爆款复刻分析',
        targetType: '任务',
        targetCode: taskId,
        targetName: '爆款复刻一键分析',
        detail: allSucceeded
          ? `分析完成：匹配 ${matchedProducts.length} 个产品，生成 ${generatedScripts.length} 条脚本`
          : `任务失败：脚本生成失败（${scriptGenError || '未知错误'}）`,
        status: allSucceeded ? 'success' : 'failed',
        errorMessage: allSucceeded ? '' : scriptGenError,
        operatorId: userId,
      });
    } catch (error: unknown) {
      const errorMsg =
        error instanceof Error ? error.message : String(error);
      this.logger.error(`[${taskId}] 一键分析失败: ${errorMsg}`);

      // 两层兜底写失败状态：正常写 → 失败则 setTimeout 2s 后重试一次 → 还失败只打日志不阻塞
      const markFailed = async (): Promise<void> => {
        await this.db
          .update(viralRecreationTasks)
          .set({
            status: 'failed',
            errorMessage: errorMsg,
          })
          .where(eq(viralRecreationTasks.id, taskId));
      };

      try {
        await markFailed();
      } catch (writeErr: unknown) {
        const writeMsg =
          writeErr instanceof Error ? writeErr.message : String(writeErr);
        this.logger.warn(
          `[${taskId}] 失败状态写入失败，2s 后重试: ${writeMsg}`,
        );
        setTimeout(() => {
          markFailed().catch((retryErr: unknown) => {
            const retryMsg =
              retryErr instanceof Error ? retryErr.message : String(retryErr);
            this.logger.error(
              `[${taskId}] 失败状态重试写入仍失败，放弃: ${retryMsg}`,
            );
          });
        }, 2000);
      }

      void this.operationLogService.create({
        module: '爆款复刻',
        action: '爆款复刻分析',
        targetType: '任务',
        targetCode: taskId,
        targetName: '爆款复刻一键分析',
        detail: `任务失败：${errorMsg}`,
        status: 'failed',
        errorMessage: errorMsg,
        operatorId: userId,
      });
    }
  }

  async generateScriptFromTask(
    id: string,
    productId: string,
    userId: string,
    market?: string,
  ): Promise<ViralRecreationTask> {
    const task = await this.findOne(id, userId);
    if (!task.analysisStructure) {
      throw new BadRequestException('尚未完成视频结构分析，请先执行分析');
    }

    const productRows = await this.db
      .select()
      .from(products)
      .where(eq(products.id, productId))
      .limit(1);

    if (productRows.length === 0) {
      throw new NotFoundException('产品不存在');
    }

    const product = transformProductRow(productRows[0]);

    const sourceVideoUrl = await this.videoStructureAnalyzer.resolveVideoSource(
      task.videoUrl,
      task.videoFilePath,
    );

    // 优先用显式传入的 market，其次用任务记录里保存的，最后兜底默认
    const analysisRaw = task.analysisStructure as unknown as (Record<string, unknown> | null);
    const effectiveMarket = market
      ? resolveMarket(market)
      : analysisRaw?.market
        ? resolveMarket(String(analysisRaw.market))
        : DEFAULT_MARKET;

    // 重新生成并替换到 generatedScripts 中
    const scriptResult = await this.scriptGeneratorService.generateViralReplicationScript({
      product,
      structure: task.analysisStructure,
      referenceVideoUrl: sourceVideoUrl,
      market: effectiveMarket,
    });

    const newItem: BatchGenerateScriptItem = {
      productId: product.id,
      productCode: product.code,
      productName: product.name,
      script: scriptResult,
    };

    const existing = task.generatedScripts.filter(
      (s) => s.productId !== productId,
    );
    const updatedScripts = [newItem, ...existing];

    const updatedProductIds = [
      productId,
      ...task.selectedProductIds.filter((pid) => pid !== productId),
    ];

    await this.db
      .update(viralRecreationTasks)
      .set({
        // BatchGenerateScriptItem → jsonb 列写入，同上：结构兼容 TS 类型不互通
        generatedScripts: updatedScripts as unknown as Record<string, unknown>[],
        selectedProductIds: updatedProductIds,
      })
      .where(eq(viralRecreationTasks.id, id));

    return this.findOne(id, userId);
  }

  // ====== 脚本生成（调用公共 ScriptGeneratorService） ======

  private async generateScriptsFromStructure(
    productIds: string[],
    structure: VideoAnalysisStructure,
    operatorId: string,
    referenceVideoUrl?: string,
    scriptModel?: string,
    market?: string,
  ): Promise<BatchGenerateScriptItem[]> {
    const productRows = await this.db
      .select()
      .from(products)
      .where(inArray(products.id, productIds));

    if (productRows.length === 0) return [];
    void operatorId; // 预留参数，不传给公共服务

    const items: BatchGenerateScriptItem[] = [];
    const errors: string[] = [];
    for (const row of productRows) {
      const product = transformProductRow(row);
      try {
        const script = await this.scriptGeneratorService.generateViralReplicationScript({
          product,
          structure,
          referenceVideoUrl,
          market,
          modelOverride: scriptModel,
        });
        items.push({
          productId: product.id,
          productCode: product.code,
          productName: product.name,
          script,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        errors.push(`${product.name}(${product.code}): ${msg}`);
        this.logger.warn(
          `生成 ${product.code} 脚本失败: ${msg}`,
        );
      }
    }

    // 全部失败时抛出聚合错误，让上层知道全部失败
    if (items.length === 0 && errors.length > 0) {
      throw new BadGatewayException(
        `全部 ${errors.length} 个产品脚本生成失败：${errors.join('；')}`,
      );
    }

    return items;
  }
}
