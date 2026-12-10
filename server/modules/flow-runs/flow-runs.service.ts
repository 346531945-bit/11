import { Inject, Injectable, Logger, NotFoundException, BadRequestException, ForbiddenException, OnModuleInit } from '@nestjs/common';
import { TaskSchedulerService } from '@server/common/scheduler/task-scheduler.service';
import { FLOW_RUN } from '@server/common/constants';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@server/selfhosted/platform.module';
import {
  characters,
  finalVideos,
  products,
  scripts,
  videoTasks,
} from '@server/database/schema';
import { flowRuns, flowRunShots } from './schema';
import { VideoTaskSseManager } from '../video-tasks/video-task.sse';
import { eq, and, desc, inArray, gte, lt, sql } from 'drizzle-orm';
import {
  FLOW_RUN_STATUSES,
  FLOW_RUN_STAGES,
  FLOW_SHOT_STATUSES,
  AI_TASK_TYPES,
  MARKETS,
} from '@shared/api.interface';
import type {
  FlowRun,
  FlowRunDetail,
  FlowRunShot,
  FlowRunStatus,
  FlowRunStage,
  FlowShotStatus,
  CreateFlowRunRequest,
  CreateFlowRunResponse,
  ScriptShot,
  ReferenceImageItem,
} from '@shared/api.interface';
import { CreateFlowRunDto } from './dto/create-flow-run.dto';
import { FlowRunListQueryDto } from './dto/flow-run-list-query.dto';

const MAX_CONCURRENT_SHOTS = 3;
const MAX_SHOTS_PER_RUN = 12;
const TASK_TYPE_STORYBOARD = 'video_generation_storyboard';

@Injectable()
export class FlowRunsService implements OnModuleInit {
  private readonly logger = new Logger(FlowRunsService.name);
  private runningRuns = new Map<string, { activeCount: number; queue: string[]; canceled: boolean }>();

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly sseManager: VideoTaskSseManager,
    private readonly taskScheduler: TaskSchedulerService,
  ) {}

  async onModuleInit(): Promise<void> {
    this.taskScheduler.registerTask(
      'flow-run-timeout-scan',
      FLOW_RUN.TIMEOUT_SCAN_INTERVAL_MS,
      () => this.timeoutScan(),
    );
    this.logger.log(
      `[flow-runs 超时扫描] 已注册到调度器，间隔 ${FLOW_RUN.TIMEOUT_SCAN_INTERVAL_MS / 1000 / 60} 分钟`,
    );

    void this.recoverStuckRuns();
  }

  private async recoverStuckRuns(): Promise<void> {
    try {
      this.logger.log('[启动恢复] 扫描卡住的 flow_run 任务...');

      const stuckGeneratingRows = await this.db
        .select({
          id: flowRuns.id,
          runNo: flowRuns.runNo,
        })
        .from(flowRuns)
        .where(eq(flowRuns.status, 'generating'));

      if (stuckGeneratingRows.length === 0) {
        this.logger.log('[启动恢复] 无卡住的生成中任务');
        return;
      }

      let recovered = 0;
      for (const row of stuckGeneratingRows) {
        try {
          const allShots = await this.db
            .select()
            .from(flowRunShots)
            .where(eq(flowRunShots.runId, row.id));

          const terminal = allShots.filter(
            (s: unknown) => ['succeeded', 'failed'].includes((s as { status: string }).status),
          ).length;

          if (terminal < allShots.length) {
            this.logger.log(
              `[启动恢复] 跳过 run ${row.runNo}：仍有 ${allShots.length - terminal} 个分镜非终态`,
            );
            continue;
          }

          const succeeded = allShots.filter(
            (s: unknown) => (s as { status: string }).status === 'succeeded',
          ).length;
          const failed = allShots.length - succeeded;
          const isDryRun = allShots.some((s: unknown) => {
            const vtId = (s as { videoTaskId?: string }).videoTaskId;
            return vtId && vtId.startsWith('dry-');
          });

          this.logger.log(
            `[启动恢复] 续跑 run ${row.runNo}：${succeeded}成功/${failed}失败，dryRun=${isDryRun}`,
          );
          void this.continueFlowAfterShots(row.id, 'recovery', isDryRun);
          recovered += 1;
        } catch (rowErr: unknown) {
          this.logger.warn(
            `[启动恢复] 处理 run 失败 id=${row.id}`,
            rowErr instanceof Error ? rowErr.message : String(rowErr),
          );
        }
      }

      this.logger.log(`[启动恢复] 完成，共续跑 ${recovered} 个卡住任务`);
    } catch (error: unknown) {
      this.logger.error(
        '[启动恢复] flow_run 启动恢复执行失败',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  async create(dto: CreateFlowRunDto, userId: string, dryRunOverride = false): Promise<CreateFlowRunResponse> {
    const {
      scriptId,
      shotNos,
      resolution = '720p',
      aspectRatio = '9:16',
      duration = '4s',
      market = 'vn',
      dryRun: dtoDryRun = false,
    } = dto;
    const dryRun = dtoDryRun || dryRunOverride;

    if (!MARKETS.includes(market as typeof MARKETS[number])) {
      throw new BadRequestException('不支持的市场');
    }

    const scriptRows = await this.db
      .select()
      .from(scripts)
      .where(and(eq(scripts.id, scriptId)))
      .limit(1);
    if (scriptRows.length === 0) {
      throw new NotFoundException('脚本不存在');
    }
    const script = scriptRows[0];

    // 读取 product 和 character 信息用于落库
    let productRow: { code: string; name: string } | null = null;
    let characterRow: { name: string } | null = null;

    let shots: ScriptShot[] = [];
    try {
      const parsed = (script as unknown as { shots?: ScriptShot[] }).shots;
      if (Array.isArray(parsed)) {
        shots = parsed;
      }
    } catch {
      shots = [];
    }

    if (shots.length === 0) {
      throw new BadRequestException('脚本没有分镜数据');
    }

    let selectedShots = shots;
    if (shotNos && shotNos.length > 0) {
      selectedShots = shots.filter((s: ScriptShot) => shotNos.includes(s.shotNo));
      if (selectedShots.length === 0) {
        throw new BadRequestException('未找到匹配的分镜');
      }
    }

    if (selectedShots.length > MAX_SHOTS_PER_RUN) {
      throw new BadRequestException(`单次最多生成 ${MAX_SHOTS_PER_RUN} 个分镜`);
    }

    const runNo = await this.generateRunNo();

    const paramsHash = this.computeParamsHash({
      scriptId,
      productId: dto.productId,
      characterId: dto.characterId,
      market,
      resolution,
      aspectRatio,
      duration,
      stylePrompt: dto.stylePrompt,
      shotNos: selectedShots.map((s: ScriptShot) => s.shotNo).sort().join(','),
    });

    const existingRun = await this.findExistingRun(scriptId, paramsHash, userId);
    if (existingRun) {
      return {
        runId: existingRun.id,
        runNo: existingRun.runNo,
        totalShots: existingRun.totalShots,
      };
    }

    let productId = dto.productId;
    let characterId = dto.characterId;

    if (!productId && (script as unknown as { relatedProductCode?: string }).relatedProductCode) {
      const prodRows = await this.db
        .select({ id: products.id })
        .from(products)
        .where(eq(products.code, (script as unknown as { relatedProductCode: string }).relatedProductCode))
        .limit(1);
      if (prodRows.length > 0) {
        productId = prodRows[0].id;
      }
    }

    if (!characterId && (script as unknown as { characterId?: string }).characterId) {
      characterId = (script as unknown as { characterId: string }).characterId;
    }

    const shotOrderArr = selectedShots.map((s: ScriptShot) => s.shotNo);

    if (productId) {
      const prodRows = await this.db
        .select({ code: products.code, name: products.name })
        .from(products)
        .where(eq(products.id, productId))
        .limit(1);
      if (prodRows.length > 0) {
        productRow = prodRows[0];
      }
    }

    if (characterId) {
      const charRows = await this.db
        .select({ name: characters.name })
        .from(characters)
        .where(eq(characters.id, characterId))
        .limit(1);
      if (charRows.length > 0) {
        characterRow = charRows[0];
      }
    }

    const inserted = await this.db
      .insert(flowRuns)
      .values({
        runNo,
        scriptId,
        scriptCode: (script as unknown as { code?: string }).code,
        scriptName: (script as unknown as { title?: string }).title,
        productId,
        productCode: productRow?.code,
        productName: productRow?.name,
        characterId,
        characterName: characterRow?.name,
        market,
        status: 'queued',
        currentStage: 'prompt_assembly',
        stageProgress: 0,
        totalProgress: 0,
        totalShots: selectedShots.length,
        completedShots: 0,
        failedShots: 0,
        shotOrder: shotOrderArr,
        selectedShotNos: shotOrderArr,
        resolution,
        aspectRatio,
        duration,
        stylePrompt: dto.stylePrompt,
        bgmEnabled: dto.bgmEnabled ?? false,
        subtitleEnabled: dto.showChineseSubtitle ?? true,
        autoGenerateTitle: dto.autoGenerateTitle ?? true,
        paramsHash,
      } as any)
      .returning({ id: flowRuns.id, runNo: flowRuns.runNo });

    const runId = inserted[0].id;

    const shotInserts = selectedShots.map((shot: ScriptShot) => ({
      runId,
      shotNo: shot.shotNo,
      status: 'pending' as FlowShotStatus,
      duration: shot.duration,
      storyboardImageUrl: (shot as unknown as { imageUrl?: string }).imageUrl,
    }));

    await this.db
      .insert(flowRunShots)
      .values(shotInserts as any);

    void this.startOrchestration(runId, userId, dto, dryRun);

    return {
      runId,
      runNo,
      totalShots: selectedShots.length,
    };
  }

  async list(query: FlowRunListQueryDto, userId: string) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 10;
    const offset = (page - 1) * pageSize;

    const conditions = [];
    if (query.scriptId) {
      conditions.push(eq(flowRuns.scriptId, query.scriptId));
    }
    if (query.status) {
      conditions.push(eq(flowRuns.status, query.status));
    }

    const baseQuery = conditions.length > 0
      ? this.db.select().from(flowRuns).where(and(...conditions))
      : this.db.select().from(flowRuns);

    const [countResult, rows] = await Promise.all([
      this.db
        .select({ count: this.db.$count(flowRuns, conditions.length > 0 ? and(...conditions) : undefined) })
        .from(flowRuns),
      baseQuery
        .orderBy(desc(flowRuns.createdAt))
        .limit(pageSize)
        .offset(offset),
    ]);

    const items: FlowRun[] = await Promise.all(
      rows.map(async (row: unknown) => this.mapToFlowRun(row as Record<string, unknown>)),
    );

    const total = Number(countResult[0]?.count ?? 0);

    return { items, total, page, pageSize };
  }

  async detail(id: string, userId: string): Promise<FlowRunDetail> {
    const rows = await this.db
      .select()
      .from(flowRuns)
      .where(eq(flowRuns.id, id))
      .limit(1);
    if (rows.length === 0) {
      throw new NotFoundException('编排任务不存在');
    }
    const run = await this.mapToFlowRun(rows[0] as Record<string, unknown>);
    return { ...run, shots: run.shots };
  }

  async retryShot(runId: string, shotNo: string, userId: string, dryRun = false): Promise<void> {
    const runRows = await this.db
      .select()
      .from(flowRuns)
      .where(eq(flowRuns.id, runId))
      .limit(1);
    if (runRows.length === 0) {
      throw new NotFoundException('编排任务不存在');
    }

    const shotRows = await this.db
      .select()
      .from(flowRunShots)
      .where(and(
        eq(flowRunShots.runId, runId),
        eq(flowRunShots.shotNo, shotNo),
      ))
      .limit(1);
    if (shotRows.length === 0) {
      throw new NotFoundException('分镜不存在');
    }

    const shot = shotRows[0] as unknown as { status: string };
    if (shot.status === 'processing' || shot.status === 'queued') {
      throw new BadRequestException('该分镜正在生成中，无法重试');
    }

    await this.db
      .update(flowRunShots)
      .set({
        status: 'pending',
        errorMessage: null,
        completedAt: null,
        startedAt: null,
      } as any)
      .where(and(
        eq(flowRunShots.runId, runId),
        eq(flowRunShots.shotNo, shotNo),
      ));

    await this.reactivateRun(runId, userId, dryRun);
  }

  async cancel(id: string, userId: string): Promise<void> {
    const runRows = await this.db
      .select()
      .from(flowRuns)
      .where(eq(flowRuns.id, id))
      .limit(1);
    if (runRows.length === 0) {
      throw new NotFoundException('编排任务不存在');
    }

    const run = runRows[0] as unknown as { status: string };
    const terminalStatuses = ['succeeded', 'failed', 'canceled'];
    if (terminalStatuses.includes(run.status)) {
      return;
    }

    await this.db
      .update(flowRuns)
      .set({
        status: 'canceled',
        errorMessage: '用户取消',
      } as any)
      .where(eq(flowRuns.id, id));

    const state = this.runningRuns.get(id);
    if (state) {
      state.canceled = true;
    }

    this.pushRunUpdate(id, userId);
  }

  private async startOrchestration(
    runId: string,
    userId: string,
    dto: CreateFlowRunDto,
    dryRun: boolean,
  ): Promise<void> {
    try {
      await this.db
        .update(flowRuns)
        .set({
          status: 'prompting',
          currentStage: 'prompt_assembly',
          stageProgress: 20,
          totalProgress: 4,
          updatedAt: new Date(),
        } as any)
        .where(eq(flowRuns.id, runId));
      this.pushRunUpdate(runId, userId);

      const shots = await this.assembleAllShotPrompts(runId, userId);

      await this.db
        .update(flowRuns)
        .set({
          status: 'generating',
          currentStage: 'shot_generation',
          stageProgress: 0,
          totalProgress: Math.round((1 / 5) * 10000) / 100,
          updatedAt: new Date(),
        } as any)
        .where(eq(flowRuns.id, runId));
      this.pushRunUpdate(runId, userId);

      await this.processShotsConcurrently(runId, userId, shots, dryRun);

      const runAfter = await this.detail(runId, userId);
      if (runAfter.status === 'canceled') {
        return;
      }

      if (runAfter.failedShots > 0 && runAfter.completedShots === 0) {
        const failedShotRows = await this.db
          .select()
          .from(flowRunShots)
          .where(and(
            eq(flowRunShots.runId, runId),
            eq(flowRunShots.status, 'failed'),
          ))
          .limit(1);
        const firstError = failedShotRows[0]
          ? (failedShotRows[0] as { errorMessage?: string }).errorMessage || '未知错误'
          : '未知错误';

        await this.db
          .update(flowRuns)
          .set({
            status: 'failed',
            errorMessage: `所有分镜生成失败: ${firstError}`,
            updatedAt: new Date(),
          } as any)
          .where(eq(flowRuns.id, runId));
        this.pushRunUpdate(runId, userId);
        return;
      }

      await this.db
        .update(flowRuns)
        .set({
          status: 'editing',
          currentStage: 'video_editing',
          stageProgress: 0,
          totalProgress: Math.round((2 / 5) * 10000) / 100,
          updatedAt: new Date(),
        } as any)
        .where(eq(flowRuns.id, runId));
      this.pushRunUpdate(runId, userId);

      const finalVideoId = await this.triggerEditing(runId, userId, dto, dryRun);

      await this.db
        .update(flowRuns)
        .set({
          finalVideoId,
          status: 'titling',
          currentStage: 'title_generation',
          stageProgress: 0,
          totalProgress: Math.round((3 / 5) * 10000) / 100,
          updatedAt: new Date(),
        } as any)
        .where(eq(flowRuns.id, runId));
      this.pushRunUpdate(runId, userId);

      if (dto.autoGenerateTitle !== false) {
        await this.triggerTitleGeneration(runId, userId, dryRun);
      }

      await this.db
        .update(flowRuns)
        .set({
          status: 'succeeded',
          currentStage: 'completed',
          stageProgress: 100,
          totalProgress: 100,
          updatedAt: new Date(),
        } as any)
        .where(eq(flowRuns.id, runId));
      this.pushRunUpdate(runId, userId);
    } catch (error) {
      this.logger.error(`编排任务失败 ${runId}`, error instanceof Error ? error.stack : String(error));
      await this.db
        .update(flowRuns)
        .set({
          status: 'failed',
          errorMessage: error instanceof Error ? error.message : String(error),
        } as any)
        .where(eq(flowRuns.id, runId));
      this.pushRunUpdate(runId, userId);
    } finally {
      this.runningRuns.delete(runId);
    }
  }

  private async assembleAllShotPrompts(runId: string, userId: string): Promise<FlowRunShot[]> {
    const runRows = await this.db
      .select()
      .from(flowRuns)
      .where(eq(flowRuns.id, runId))
      .limit(1);
    const run = runRows[0] as unknown as {
      scriptId: string;
      productId?: string;
      characterId?: string;
      market: string;
      stylePrompt?: string;
      duration: string;
      resolution: string;
      aspectRatio: string;
      totalShots: number;
      shotOrder?: string[];
    };

    const [scriptRow, productImages, characterImages] = await Promise.all([
      this.db.select().from(scripts).where(eq(scripts.id, run.scriptId)).limit(1),
      run.productId ? this.getProductReferenceImages(run.productId) : Promise.resolve([]),
      run.characterId ? this.getCharacterReferenceImages(run.characterId) : Promise.resolve([]),
    ]);

    const script = scriptRow[0] as unknown as Record<string, unknown>;
    const shots: ScriptShot[] = ((script.shots as ScriptShot[]) || []).filter(
      (s: ScriptShot) => {
        if (!run.shotOrder || run.shotOrder.length === 0) return true;
        return run.shotOrder.includes(s.shotNo);
      },
    );

    const shotRows = await this.db
      .select()
      .from(flowRunShots)
      .where(eq(flowRunShots.runId, runId))
      .orderBy(flowRunShots.shotNo);

    for (let i = 0; i < shotRows.length; i++) {
      const shotRow = shotRows[i] as unknown as { shotNo: string; id: string };
      const shotData = shots.find((s: ScriptShot) => s.shotNo === shotRow.shotNo);
      if (!shotData) continue;

      const prompt = this.buildShotPrompt(shotData, {
        productImages,
        characterImages,
        stylePrompt: run.stylePrompt,
        market: run.market,
        shotIndex: i + 1,
        totalShots: run.totalShots,
      });

      const referenceImages: ReferenceImageItem[] = [
        ...productImages.map((img: ReferenceImageItem) => ({ ...img, category: 'product' as const })),
        ...characterImages.map((img: ReferenceImageItem) => ({ ...img, category: 'character' as const })),
      ];

      await this.db
        .update(flowRunShots)
        .set({
          prompt,
          referenceImages: referenceImages as unknown as Record<string, unknown>[],
        } as any)
        .where(eq(flowRunShots.id, shotRow.id));

      const progress = Math.round(((i + 1) / shotRows.length) * 10000) / 100;
      await this.db
        .update(flowRuns)
        .set({ stageProgress: progress } as any)
        .where(eq(flowRuns.id, runId));
    }

    const updatedShots = await this.db
      .select()
      .from(flowRunShots)
      .where(eq(flowRunShots.runId, runId))
      .orderBy(flowRunShots.shotNo);

    return updatedShots.map((s: unknown) => this.mapToFlowRunShot(s as Record<string, unknown>));
  }

  private buildShotPrompt(
    shot: ScriptShot,
    ctx: {
      productImages: ReferenceImageItem[];
      characterImages: ReferenceImageItem[];
      stylePrompt?: string;
      market: string;
      shotIndex: number;
      totalShots: number;
    },
  ): string {
    const parts: string[] = [];

    parts.push(`镜头 ${ctx.shotIndex}/${ctx.totalShots}：${shot.description || shot.shotNo}`);

    if (shot.action) {
      parts.push(`动作：${shot.action}`);
    }
    if (shot.expression) {
      parts.push(`表情：${shot.expression}`);
    }

    const dialogueKey = ctx.market === 'cn' ? 'dialogueChinese' : 'dialogueOriginal';
    const dialogue = (shot as unknown as Record<string, string>)[dialogueKey];
    if (dialogue) {
      parts.push(`台词：${dialogue}`);
    }

    if (shot.shotType) {
      parts.push(`景别：${shot.shotType}`);
    }
    if (shot.shotAngle) {
      parts.push(`镜头角度：${shot.shotAngle}`);
    }

    if (ctx.stylePrompt) {
      parts.push(`画面风格：${ctx.stylePrompt}`);
    }

    if (ctx.market === 'vn') {
      parts.push('语言/场景：越南语市场，越南本土场景');
    } else if (ctx.market === 'th') {
      parts.push('语言/场景：泰语市场，泰国本土场景');
    } else if (ctx.market === 'id') {
      parts.push('语言/场景：印尼语市场，印尼本土场景');
    }

    if (ctx.productImages.length > 0) {
      parts.push(`参考产品图：${ctx.productImages.length} 张（见 reference_images）`);
    }
    if (ctx.characterImages.length > 0) {
      parts.push(`参考人物图：${ctx.characterImages.length} 张（见 reference_images），保持人物形象一致性`);
    }

    return parts.join('\n');
  }

  private async getProductReferenceImages(productId: string): Promise<ReferenceImageItem[]> {
    const rows = await this.db
      .select()
      .from(products)
      .where(eq(products.id, productId))
      .limit(1);
    if (rows.length === 0) return [];

    const product = rows[0];
    const refImgs = Array.isArray(product.refImages) ? (product.refImages as string[]) : [];
    if (refImgs.length === 0) {
      return [];
    }

    return refImgs
      .filter((url: string) => url && typeof url === 'string')
      .slice(0, 6)
      .map((url: string, idx: number) => ({
        fileId: `prod-${idx}`,
        localUrl: url,
        category: 'product' as const,
        label: `产品图${idx + 1}`,
      }));
  }

  private async getCharacterReferenceImages(characterId: string): Promise<ReferenceImageItem[]> {
    const rows = await this.db
      .select()
      .from(characters)
      .where(eq(characters.id, characterId))
      .limit(1);
    if (rows.length === 0) return [];

    const char = rows[0] as unknown as {
      frontImageUrl?: string;
      sideImageUrl?: string;
      backImageUrl?: string;
      avatar?: string;
      threeViewImageUrl?: string;
    };

    const images: ReferenceImageItem[] = [];
    if (char.frontImageUrl) {
      images.push({ fileId: 'char-front', localUrl: char.frontImageUrl, category: 'character', label: '正面' });
    }
    if (char.sideImageUrl) {
      images.push({ fileId: 'char-side', localUrl: char.sideImageUrl, category: 'character', label: '侧面' });
    }
    if (char.backImageUrl) {
      images.push({ fileId: 'char-back', localUrl: char.backImageUrl, category: 'character', label: '背面' });
    }
    if (char.avatar && images.length === 0) {
      images.push({ fileId: 'char-avatar', localUrl: char.avatar, category: 'character', label: '头像' });
    }
    if (char.threeViewImageUrl) {
      images.push({ fileId: 'char-3view', localUrl: char.threeViewImageUrl, category: 'character', label: '三视图' });
    }

    return images.slice(0, 4);
  }

  private async processShotsConcurrently(
    runId: string,
    userId: string,
    shots: FlowRunShot[],
    dryRun: boolean,
  ): Promise<void> {
    const pendingShots = [...shots];
    let activeCount = 0;
    const state = { canceled: false };
    this.runningRuns.set(runId, { activeCount: 0, queue: [], canceled: false });

    const processNext = async (): Promise<void> => {
      const runState = this.runningRuns.get(runId);
      if (!runState || runState.canceled) {
        state.canceled = true;
        return;
      }

      while (activeCount < MAX_CONCURRENT_SHOTS && pendingShots.length > 0 && !state.canceled) {
        const shot = pendingShots.shift()!;
        activeCount++;

        this.processSingleShot(runId, userId, shot.id, dryRun)
          .then(() => {
            activeCount--;
            return processNext();
          })
          .catch((err: Error) => {
            this.logger.error(`分镜处理异常 ${shot.id}`, err.stack);
            activeCount--;
            return processNext();
          });
      }
    };

    await processNext();

    while (activeCount > 0 && !state.canceled) {
      await new Promise<void>((resolve: () => void) => setTimeout(resolve, 1000));
      const runState = this.runningRuns.get(runId);
      if (runState?.canceled) {
        state.canceled = true;
      }
    }
  }

  private async processSingleShot(
    runId: string,
    userId: string,
    shotId: string,
    dryRun: boolean,
  ): Promise<void> {
    const shotRows = await this.db
      .select()
      .from(flowRunShots)
      .where(eq(flowRunShots.id, shotId))
      .limit(1);
    if (shotRows.length === 0) return;

    const shot = shotRows[0] as unknown as {
      id: string;
      shotNo: string;
      status: string;
      prompt?: string;
      storyboardImageUrl?: string;
      duration?: string;
      referenceImages?: unknown;
    };

    if (shot.status === 'succeeded') return;
    if (shot.status !== 'pending') return;

    await this.db
      .update(flowRunShots)
      .set({
        status: 'processing',
        startedAt: new Date(),
      } as any)
      .where(eq(flowRunShots.id, shotId));

    await this.updateRunProgress(runId, userId);
    this.pushRunUpdate(runId, userId);

    try {
      const runRows = await this.db
        .select()
        .from(flowRuns)
        .where(eq(flowRuns.id, runId))
        .limit(1);
      const run = runRows[0] as unknown as {
        scriptId: string;
        productId?: string;
        characterId?: string;
        market: string;
        resolution: string;
        aspectRatio: string;
        duration: string;
      };

      let videoTaskId: string;

      if (dryRun) {
        await new Promise<void>((resolve: () => void) => setTimeout(resolve, 2000 + Math.random() * 2000));

        const mockInsert = await this.db
          .insert(videoTasks)
          .values({
            taskNo: `DRY-${Date.now()}-${shot.shotNo}`,
            taskType: 'video',
            status: 'succeeded',
            provider: 'dry-run',
            model: 'dry-run-model',
            providerTaskId: `dry-${shotId}`,
            productCode: null,
            productName: 'Dry Run Product',
            scriptCode: null,
            scriptName: 'Dry Run Script',
            characterId: run.characterId || null,
            characterName: '',
            prompt: shot.prompt || '',
            referenceImages: '[]',
            referenceVideos: '[]',
            duration: run.duration,
            resolution: run.resolution,
            aspectRatio: run.aspectRatio,
            estimatedPoints: 0,
            pointsCharged: 0,
            resultUrl: '',
            thumbnailUrl: '',
            errorMessage: '',
            shotNo: shot.shotNo,
            storyboardImageUrl: shot.storyboardImageUrl || '',
            market: run.market,
            source: 'production',
            aiTaskType: TASK_TYPE_STORYBOARD,
          } as any)
          .returning({ id: videoTasks.id });

        videoTaskId = mockInsert[0].id;
      } else {
        const createDto = {
          scriptId: run.scriptId,
          productId: run.productId,
          characterId: run.characterId,
          model: this.resolveModelForTask(TASK_TYPE_STORYBOARD),
          duration: run.duration,
          resolution: run.resolution,
          aspectRatio: run.aspectRatio,
          prompt: shot.prompt,
          referenceImageMeta: shot.referenceImages as ReferenceImageItem[],
          storyboardImageUrl: shot.storyboardImageUrl,
          shotNo: shot.shotNo,
          market: run.market,
          aiTaskType: TASK_TYPE_STORYBOARD,
          source: 'production',
        };

        const createdRows = await this.db
          .insert(videoTasks)
          .values({
            taskNo: `VT-${Date.now()}-${shot.shotNo}`,
            taskType: 'video',
            status: 'queued',
            provider: 'pending',
            model: createDto.model,
            providerTaskId: '',
            productCode: null,
            productName: '',
            scriptCode: null,
            scriptName: '',
            characterId: createDto.characterId || null,
            characterName: '',
            prompt: createDto.prompt || '',
            referenceImages: JSON.stringify(createDto.referenceImageMeta || []),
            referenceVideos: '[]',
            duration: createDto.duration,
            resolution: createDto.resolution,
            aspectRatio: createDto.aspectRatio,
            estimatedPoints: 0,
            pointsCharged: 0,
            resultUrl: '',
            thumbnailUrl: '',
            errorMessage: '',
            shotNo: createDto.shotNo || '',
            storyboardImageUrl: createDto.storyboardImageUrl || '',
            market: createDto.market || 'vn',
            source: createDto.source || 'production',
            aiTaskType: createDto.aiTaskType || TASK_TYPE_STORYBOARD,
          } as any)
          .returning({ id: videoTasks.id });

        videoTaskId = createdRows[0].id;
      }

      await this.db
        .update(flowRunShots)
        .set({
          videoTaskId,
          status: 'succeeded',
          completedAt: new Date(),
        } as any)
        .where(eq(flowRunShots.id, shotId));

      await this.db
        .update(flowRuns)
        .set({
          completedShots: sql<number>`${flowRuns.completedShots} + 1`,
        } as any)
        .where(eq(flowRuns.id, runId));
    } catch (error) {
      this.logger.error(`分镜生成失败 ${shotId}`, error instanceof Error ? error.stack : String(error));
      await this.db
        .update(flowRunShots)
        .set({
          status: 'failed',
          errorMessage: error instanceof Error ? error.message : String(error),
          completedAt: new Date(),
        } as any)
        .where(eq(flowRunShots.id, shotId));

      await this.db
        .update(flowRuns)
        .set({
          failedShots: sql<number>`${flowRuns.failedShots} + 1`,
        } as any)
        .where(eq(flowRuns.id, runId));
    }

    await this.updateRunProgress(runId, userId);
    this.pushRunUpdate(runId, userId);
  }

  private resolveModelForTask(taskType: string): string {
    return 'default-model';
  }

  private async triggerEditing(
    runId: string,
    userId: string,
    dto: CreateFlowRunDto,
    dryRun: boolean,
  ): Promise<string> {
    const runRows = await this.db
      .select()
      .from(flowRuns)
      .where(eq(flowRuns.id, runId))
      .limit(1);
    const run = runRows[0] as unknown as {
      scriptId: string;
      market: string;
      finalVideoId?: string;
    };

    const scriptRows = await this.db
      .select()
      .from(scripts)
      .where(eq(scripts.id, run.scriptId))
      .limit(1);
    const script = scriptRows[0] as unknown as { code: string; title: string };

    const shotRows = await this.db
      .select()
      .from(flowRunShots)
      .where(and(
        eq(flowRunShots.runId, runId),
        eq(flowRunShots.status, 'succeeded'),
      ))
      .orderBy(flowRunShots.shotNo);

    const shotNos = shotRows.map((s: unknown) => (s as { shotNo: string }).shotNo);

    const taskNo = `FV-${Date.now()}`;
    const shotMaterials = shotRows.map((s: unknown) => {
      const shot = s as { shotNo: string; videoTaskId?: string; duration?: string };
      return {
        shotNo: shot.shotNo,
        videoTaskId: shot.videoTaskId || '',
        videoUrl: '',
        audioUrl: '',
        subtitle: '',
        subtitleChinese: '',
        duration: shot.duration || '4s',
        audioDuration: 0,
        status: 'missing_video' as const,
      };
    });

    const inserted = await this.db
      .insert(finalVideos)
      .values({
        taskNo,
        productCode: dto.productId ? null : null,
        productName: '',
        scriptCode: script.code,
        scriptName: script.title,
        characterId: dto.characterId || null,
        characterName: '',
        status: dryRun ? 'succeeded' : 'queued',
        progress: 0,
        totalShots: shotRows.length,
        resolution: dto.resolution || '720p',
        aspectRatio: dto.aspectRatio || '9:16',
        duration: '',
        fileSize: 0,
        resultUrl: '',
        thumbnailUrl: '',
        showChineseSubtitle: dto.showChineseSubtitle ?? false,
        bgmEnabled: dto.bgmEnabled ?? false,
        transitionStyle: dto.transitionStyle || 'fade',
        subtitleStyle: dto.subtitleStyle || 'simple',
        enableKenBurns: dto.enableKenBurns ?? false,
        colorPreset: dto.colorPreset || 'none',
        showStickers: dto.showStickers ?? false,
        shotMaterials: shotMaterials as unknown as Record<string, unknown>[],
        precheckDetail: {
          passed: false,
          totalShots: shotRows.length,
          readyShots: 0,
          missingVideoShots: shotNos,
          missingAudioShots: shotNos,
          missingSubtitleShots: [],
          resolutionMismatch: [],
          aspectRatioMismatch: [],
          warnings: ['编排模式占位，待真实视频生成后填充'],
        } as unknown as Record<string, unknown>,
        market: run.market,
        presetName: dto.presetName || 'default',
        bgmUrl: '',
        errorMessage: '',
        coverType: 'auto',
        coverCustomUrl: '',
        coverAiText: '',
        publishTitle: '',
        publishCaption: '',
        publishHashtags: [],
      } as any)
      .returning({ id: finalVideos.id });

    return inserted[0].id;
  }

  private async triggerTitleGeneration(
    runId: string,
    userId: string,
    dryRun: boolean,
  ): Promise<void> {
    if (dryRun) {
      const runRows = await this.db
        .select()
        .from(flowRuns)
        .where(eq(flowRuns.id, runId))
        .limit(1);
      const run = runRows[0] as unknown as { finalVideoId?: string };

      if (run.finalVideoId) {
        await this.db
          .update(finalVideos)
          .set({
            publishTitle: '[Dry Run] 爆款产品推荐 - 限时优惠',
            publishCaption: '[Dry Run] 这是一条模拟生成的发布文案，包含产品卖点和吸引用户的话术。',
            publishHashtags: ['好物推荐', '限时优惠', '爆款产品'] as unknown as string[],
          } as any)
          .where(eq(finalVideos.id, run.finalVideoId));
      }
      return;
    }

    this.logger.log(`触发标题生成 runId=${runId}`);
  }

  private async reactivateRun(runId: string, userId: string, dryRun: boolean): Promise<void> {
    const runRows = await this.db
      .select()
      .from(flowRuns)
      .where(eq(flowRuns.id, runId))
      .limit(1);
    if (runRows.length === 0) return;

    const run = runRows[0] as unknown as { status: string };
    if (['succeeded', 'failed', 'canceled'].includes(run.status)) {
      await this.db
        .update(flowRuns)
        .set({
          status: 'generating',
          currentStage: 'shot_generation',
          errorMessage: null,
        } as any)
        .where(eq(flowRuns.id, runId));
    }

    const pendingRows = await this.db
      .select()
      .from(flowRunShots)
      .where(and(
        eq(flowRunShots.runId, runId),
        eq(flowRunShots.status, 'pending'),
      ));

    const shotsToProcess = pendingRows.map((s: unknown) => this.mapToFlowRunShot(s as Record<string, unknown>));

    if (shotsToProcess.length > 0) {
      void (async () => {
        try {
          this.logger.log(`[reactivateRun] 开始处理分镜 runId=${runId} count=${shotsToProcess.length}`);
          await this.processShotsConcurrently(runId, userId, shotsToProcess, dryRun);
          this.logger.log(`[reactivateRun] 分镜处理完成，更新进度 runId=${runId}`);
          await this.updateRunProgress(runId, userId);
          this.pushRunUpdate(runId, userId);
          this.logger.log(`[reactivateRun] 推进后续阶段 runId=${runId}`);
          await this.continueFlowAfterShots(runId, userId, dryRun);
          this.logger.log(`[reactivateRun] 全部完成 runId=${runId}`);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          this.logger.error(
            `[reactivateRun] 编排续跑异常 runId=${runId}`,
            err instanceof Error ? err.stack : String(err),
          );
        }
      })();
    } else {
      void this.continueFlowAfterShots(runId, userId, dryRun);
    }
  }

  private async continueFlowAfterShots(
    runId: string,
    userId: string,
    dryRun: boolean,
  ): Promise<void> {
    this.logger.log(`[continueFlowAfterShots] 开始 runId=${runId} dryRun=${dryRun}`);
    const runRows = await this.db
      .select()
      .from(flowRuns)
      .where(eq(flowRuns.id, runId))
      .limit(1);
    if (runRows.length === 0) {
      this.logger.log(`[continueFlowAfterShots] run不存在，退出`);
      return;
    }

    const run = runRows[0] as unknown as {
      status: string;
      scriptId: string;
      productId?: string;
      characterId?: string;
      market: string;
      resolution: string;
      aspectRatio: string;
      bgmEnabled: boolean;
      autoGenerateTitle: boolean;
    };

    this.logger.log(`[continueFlowAfterShots] run状态=${run.status}`);
    if (run.status === 'canceled' || run.status === 'succeeded' || run.status === 'failed') {
      this.logger.log(`[continueFlowAfterShots] 终态，直接退出`);
      return;
    }

    const allShots = await this.db
      .select()
      .from(flowRunShots)
      .where(eq(flowRunShots.runId, runId));

    const total = allShots.length;
    const succeeded = allShots.filter(
      (s: unknown) => (s as { status: string }).status === 'succeeded',
    ).length;
    const failed = allShots.filter(
      (s: unknown) => (s as { status: string }).status === 'failed',
    ).length;

    this.logger.log(`[continueFlowAfterShots] 分镜统计: total=${total} succeeded=${succeeded} failed=${failed}`);
    if (failed > 0 && succeeded === 0) {
      await this.db
        .update(flowRuns)
        .set({
          status: 'failed',
          errorMessage: '所有分镜生成失败',
          updatedAt: new Date(),
        } as any)
        .where(eq(flowRuns.id, runId));
      this.pushRunUpdate(runId, userId);
      return;
    }

    if (failed > 0) {
      this.logger.log(`[continueFlowAfterShots] 有失败分镜，等待重试`);
      return;
    }

    if (succeeded < total) {
      this.logger.log(`[continueFlowAfterShots] 仍有分镜在处理中`);
      return;
    }

    this.logger.log(`[continueFlowAfterShots] 全部分镜完成，推进到剪辑阶段`);
    try {
      await this.db
        .update(flowRuns)
        .set({
          status: 'editing',
          currentStage: 'video_editing',
          stageProgress: 0,
          totalProgress: Math.round((2 / 5) * 10000) / 100,
          updatedAt: new Date(),
        } as any)
        .where(eq(flowRuns.id, runId));
      this.pushRunUpdate(runId, userId);

      const pseudoDto = {
        productId: run.productId,
        characterId: run.characterId,
        resolution: run.resolution,
        aspectRatio: run.aspectRatio,
        showChineseSubtitle: false,
        bgmEnabled: run.bgmEnabled,
        transitionStyle: 'fade',
        subtitleStyle: 'simple',
        enableKenBurns: false,
        colorPreset: 'none',
        showStickers: false,
        presetName: 'default',
      };

      const finalVideoId = await this.triggerEditing(runId, userId, pseudoDto as CreateFlowRunDto, dryRun);

      await this.db
        .update(flowRuns)
        .set({
          finalVideoId,
          status: 'titling',
          currentStage: 'title_generation',
          stageProgress: 0,
          totalProgress: Math.round((3 / 5) * 10000) / 100,
          updatedAt: new Date(),
        } as any)
        .where(eq(flowRuns.id, runId));
      this.pushRunUpdate(runId, userId);

      if (run.autoGenerateTitle !== false) {
        await this.triggerTitleGeneration(runId, userId, dryRun);
      }

      await this.db
        .update(flowRuns)
        .set({
          status: 'succeeded',
          currentStage: 'completed',
          stageProgress: 100,
          totalProgress: 100,
          updatedAt: new Date(),
        } as any)
        .where(eq(flowRuns.id, runId));
      this.pushRunUpdate(runId, userId);
    } catch (error) {
      this.logger.error(
        `编排重试续跑失败 ${runId}`,
        error instanceof Error ? error.stack : String(error),
      );
      await this.db
        .update(flowRuns)
        .set({
          status: 'failed',
          errorMessage: error instanceof Error ? error.message : String(error),
          updatedAt: new Date(),
        } as any)
        .where(eq(flowRuns.id, runId));
      this.pushRunUpdate(runId, userId);
    } finally {
      this.runningRuns.delete(runId);
    }
  }

  private async updateRunProgress(runId: string, userId: string): Promise<void> {
    const shotRows = await this.db
      .select()
      .from(flowRunShots)
      .where(eq(flowRunShots.runId, runId));

    const total = shotRows.length;
    const completed = shotRows.filter((s: unknown) => (s as { status: string }).status === 'succeeded').length;
    const failed = shotRows.filter((s: unknown) => (s as { status: string }).status === 'failed').length;
    const processing = shotRows.filter((s: unknown) => (s as { status: string }).status === 'processing').length;

    const stageProgress = total > 0 ? Math.round(((completed + failed) / total) * 10000) / 100 : 0;

    await this.db
      .update(flowRuns)
      .set({
        completedShots: completed,
        failedShots: failed,
        stageProgress,
        updatedAt: new Date(),
      } as any)
      .where(eq(flowRuns.id, runId));
  }

  private pushRunUpdate(runId: string, userId: string): void {
    try {
      this.sseManager.broadcastUpdate(userId, {
        type: 'flow_run_update',
        runId,
        timestamp: Date.now(),
      });
    } catch (error) {
      this.logger.warn('SSE推送失败', error instanceof Error ? error.message : String(error));
    }
  }

  private async findExistingRun(
    scriptId: string,
    paramsHash: string,
    userId: string,
  ): Promise<{ id: string; runNo: string; totalShots: number } | null> {
    const rows = await this.db
      .select({
        id: flowRuns.id,
        runNo: flowRuns.runNo,
        totalShots: flowRuns.totalShots,
      })
      .from(flowRuns)
      .where(and(
        eq(flowRuns.scriptId, scriptId),
        eq(flowRuns.paramsHash, paramsHash),
      ))
      .limit(1);

    return rows.length > 0 ? rows[0] as unknown as { id: string; runNo: string; totalShots: number } : null;
  }

  private computeParamsHash(params: Record<string, string | undefined>): string {
    const str = Object.keys(params).sort().map((k: string) => `${k}=${params[k] || ''}`).join('&');
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      hash = ((hash << 5) - hash) + str.charCodeAt(i);
      hash |= 0;
    }
    return Math.abs(hash).toString(36).padStart(10, '0');
  }

  private async generateRunNo(): Promise<string> {
    const ts = Date.now().toString(36).toUpperCase();
    const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
    return `FLOW-${ts}-${rand}`;
  }

  private async mapToFlowRun(row: Record<string, unknown>): Promise<FlowRun> {
    const shotRows = await this.db
      .select()
      .from(flowRunShots)
      .where(eq(flowRunShots.runId, row.id as string))
      .orderBy(flowRunShots.shotNo);

    return {
      id: row.id as string,
      runNo: row.runNo as string,
      scriptId: row.scriptId as string,
      productId: row.productId as string | undefined,
      characterId: row.characterId as string | undefined,
      market: row.market as string,
      status: row.status as FlowRunStatus,
      currentStage: row.currentStage as FlowRunStage,
      stageProgress: Number(row.stageProgress ?? 0),
      totalProgress: Number(row.totalProgress ?? 0),
      totalShots: Number(row.totalShots ?? 0),
      completedShots: Number(row.completedShots ?? 0),
      failedShots: Number(row.failedShots ?? 0),
      shotOrder: (row.shotOrder as string[]) || [],
      resolution: row.resolution as string,
      aspectRatio: row.aspectRatio as string,
      duration: row.duration as string | undefined,
      stylePrompt: row.stylePrompt as string | undefined,
      autoGenerateTitle: Boolean(row.autoGenerateTitle),
      finalVideoId: row.finalVideoId as string | undefined,
      errorMessage: row.errorMessage as string | undefined,
      shots: shotRows.map((s: unknown) => this.mapToFlowRunShot(s as Record<string, unknown>)),
      createdAt: new Date((row._createdAt as Date) || new Date()).toISOString(),
      updatedAt: new Date((row._updatedAt as Date) || new Date()).toISOString(),
    };
  }

  private mapToFlowRunShot(row: Record<string, unknown>): FlowRunShot {
    return {
      id: row.id as string,
      runId: row.runId as string,
      shotNo: row.shotNo as string,
      status: row.status as FlowShotStatus,
      videoTaskId: row.videoTaskId as string | undefined,
      prompt: row.prompt as string | undefined,
      referenceImages: (row.referenceImages as ReferenceImageItem[]) || [],
      storyboardImageUrl: row.storyboardImageUrl as string | undefined,
      duration: row.duration as string | undefined,
      errorMessage: row.errorMessage as string | undefined,
      startedAt: row.startedAt ? new Date(row.startedAt as Date).toISOString() : undefined,
      completedAt: row.completedAt ? new Date(row.completedAt as Date).toISOString() : undefined,
      createdAt: new Date((row._createdAt as Date) || new Date()).toISOString(),
      updatedAt: new Date((row._updatedAt as Date) || new Date()).toISOString(),
    };
  }

  // ====== 超时扫描 ======

  /**
   * 扫描 queued/generating/editing/titling 状态且超时未更新的任务，标记为 failed
   * - queued 超过 30 分钟未启动 → 排队超时
   * - generating/editing/titling 超过 60 分钟无更新 → 阶段超时
   * 单次最多处理 FLOW_RUN.TIMEOUT_SCAN_LIMIT 条
   */
  private async timeoutScan(): Promise<void> {
    try {
      const queuedThreshold = new Date(
        Date.now() - FLOW_RUN.QUEUED_TIMEOUT_MINUTES * 60 * 1000,
      );
      const activeThreshold = new Date(
        Date.now() - FLOW_RUN.GENERATING_TIMEOUT_MINUTES * 60 * 1000,
      );

      const rows = await this.db
        .select({
          id: flowRuns.id,
          status: flowRuns.status,
          errorMessage: flowRuns.errorMessage,
        })
        .from(flowRuns)
        .where(sql`(
            ${flowRuns.status} = 'queued'
            AND ${flowRuns.createdAt} < ${queuedThreshold.toISOString()}
          ) OR (
            ${flowRuns.status} IN ('generating', 'editing', 'titling', 'prompting')
            AND ${flowRuns.updatedAt} < ${activeThreshold.toISOString()}
          )`)
        .limit(FLOW_RUN.TIMEOUT_SCAN_LIMIT);

      if (rows.length === 0) return;

      let failedCount = 0;
      for (const row of rows) {
        try {
          let reason: string;
          if (row.status === 'queued') {
            reason = '排队超时未启动（系统自动终止）';
          } else if (row.status === 'prompting') {
            reason = '提示词组装阶段超时无进展（系统自动终止）';
          } else if (row.status === 'editing') {
            reason = '视频剪辑阶段超时无进展（系统自动终止）';
          } else if (row.status === 'titling') {
            reason = '标题生成阶段超时无进展（系统自动终止）';
          } else {
            reason = '生成阶段超时无进展（系统自动终止）';
          }
          const updated = await this.db
            .update(flowRuns)
            .set({
              status: 'failed',
              errorMessage:
                (row.errorMessage ? row.errorMessage + '\n' : '') + reason,
            })
            .where(sql`${flowRuns.id} = ${row.id}
              AND ${flowRuns.status} IN ('queued', 'generating', 'editing', 'titling', 'prompting')`)
            .returning({ id: flowRuns.id });

          if (updated.length > 0) {
            failedCount += 1;
            this.logger.warn(
              `[超时扫描] flow_run 任务 ${row.id} 状态 ${row.status} → failed: ${reason}`,
            );
          }
        } catch (rowErr: unknown) {
          this.logger.warn(
            `[超时扫描] 更新 flow_run 失败 id=${row.id}`,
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
        '[超时扫描] flow_run 超时扫描执行失败',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}
