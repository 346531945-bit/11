import {
  BadGatewayException,
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleInit,
} from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@server/selfhosted/platform.module';
import { eq, sql } from 'drizzle-orm';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { bundle } from '@remotion/bundler';
import { renderMedia, selectComposition } from '@remotion/renderer';
import { execFile } from 'child_process';
import { createServer } from 'http';
import { createReadStream, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'fs';
import { promisify } from 'util';
import { join } from 'path';
import { finalVideos, scripts, videoTasks } from '@server/database/schema';
import { resolveMarket, MARKET_TTS_LANGUAGES, normalizeLanguageCode } from '@shared/api.interface';
import type {
  FinalVideoStatus,
  FinalVideoShotMaterial,
  FinalVideoPrecheckDetail,
  ScriptShot,
} from '@shared/api.interface';
import { FinalVideosCrudService } from './final-videos-crud.service';
import { OperationLogService } from '../operation-logs/operation-log.service';
import { ConsistencyCheckService } from '../consistency-check/consistency-check.service';
import { FileService } from '@server/selfhosted/platform.module';
import { normalizeLocalization } from '@server/common/normalize/jsonb-normalize';
import { FINAL_VIDEO, SYSTEM } from '@server/common/constants';
import { TaskSchedulerService } from '@server/common/scheduler/task-scheduler.service';

const execFileAsync = promisify(execFile);

type StickerItem = {
  type: 'price' | 'badge' | 'bubble';
  text: string;
  position: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'center';
  startFrame?: number;
  durationFrames?: number;
};

const RESOLUTION_DIMENSIONS: Record<string, { width: number; height: number }> = {
  '480p': { width: 480, height: 854 },
  '720p': { width: 720, height: 1280 },
  '768p': { width: 768, height: 1344 },
  '1080p': { width: 1080, height: 1920 },
};

function getResolutionDimensions(resolution: string): { width: number; height: number } {
  return RESOLUTION_DIMENSIONS[resolution] ?? RESOLUTION_DIMENSIONS['720p'];
}

const MAX_RENDER_CONCURRENCY = 1;
const MAX_QUEUE_SIZE = 5;
const QUEUE_CANCEL_CHECK_INTERVAL_MS = 2000;

@Injectable()
export class FinalVideosRendererService implements OnModuleInit {
  private readonly logger = new Logger(FinalVideosRendererService.name);
  private readonly renderCancelCallbacks = new Map<string, () => void>();
  private readonly lastProgressMap = new Map<string, number>();

  // ====== 全局渲染队列（信号量） ======
  private runningCount = 0;
  private readonly renderQueue: Array<{
    taskId: string;
    resolve: () => void;
  }> = [];

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly crudService: FinalVideosCrudService,
    private readonly httpService: HttpService,
    private readonly fileService: FileService,
    private readonly operationLogService: OperationLogService,
    private readonly consistencyCheckService: ConsistencyCheckService,
    private readonly taskScheduler: TaskSchedulerService,
  ) {}

  onModuleInit(): void {
    this.taskScheduler.registerTask(
      'final-videos-timeout-scan',
      FINAL_VIDEO.TIMEOUT_SCAN_INTERVAL_MS,
      () => this.timeoutScan(),
    );
    this.logger.log(
      `[超时扫描] 已注册到调度器，间隔 ${FINAL_VIDEO.TIMEOUT_SCAN_INTERVAL_MS / 1000 / 60} 分钟`,
    );
  }

  /**
   * 超时扫描：找出 queued/prechecking/processing 且 updated_at 超过 4 小时未更新的任务，标记为 failed
   * 单次最多处理 FINAL_VIDEO.TIMEOUT_SCAN_LIMIT 条，避免一次更新太多行
   */
  private async timeoutScan(): Promise<void> {
    try {
      const timeoutThreshold = new Date(
        Date.now() - FINAL_VIDEO.TIMEOUT_HOURS * 60 * 60 * 1000,
      );

      const rows = await this.db
        .select({
          id: finalVideos.id,
          taskNo: finalVideos.taskNo,
          status: finalVideos.status,
          errorMessage: finalVideos.errorMessage,
        })
        .from(finalVideos)
        .where(sql`${finalVideos.status} IN ('queued', 'prechecking', 'processing')
          AND ${finalVideos.updatedAt} < ${timeoutThreshold.toISOString()}`)
        .limit(FINAL_VIDEO.TIMEOUT_SCAN_LIMIT);

      if (rows.length === 0) return;

      let failedCount = 0;
      for (const row of rows) {
        try {
          const updated = await this.db
            .update(finalVideos)
            .set({
              status: 'failed',
              errorMessage:
                (row.errorMessage ? row.errorMessage + '\n' : '') +
                '任务超时自动终止（可重新提交）',
              completedAt: new Date(),
            })
            .where(sql`${finalVideos.id} = ${row.id}
              AND ${finalVideos.status} IN ('queued', 'prechecking', 'processing')`)
            .returning({ id: finalVideos.id });

          if (updated.length > 0) {
            failedCount += 1;
            // 清理内存引用
            this.renderCancelCallbacks.delete(row.id);
            this.lastProgressMap.delete(row.id);
            this.logger.warn(
              `[超时扫描] 成片任务 ${row.taskNo} 状态 ${row.status} → failed`,
            );
          }
        } catch (rowErr: unknown) {
          this.logger.warn(
            `[超时扫描] 更新成片任务失败 taskId=${row.id}`,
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
        '[超时扫描] 成片任务超时扫描执行失败',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  // ====== 公共方法 ======

  /**
   * 获取渲染队列当前状态（供健康检查接口使用）
   */
  getRenderQueueStatus(): {
    running: number;
    queued: number;
    maxConcurrency: number;
    maxQueueSize: number;
  } {
    return {
      running: this.runningCount,
      queued: this.renderQueue.length,
      maxConcurrency: MAX_RENDER_CONCURRENCY,
      maxQueueSize: MAX_QUEUE_SIZE,
    };
  }

  /**
   * 从 DB 实时读取最新状态，判断任务是否已被取消/终态
   * 每次进入新阶段前都要调用，不能用内存中的旧状态
   */
  private async checkCanceled(taskId: string): Promise<boolean> {
    return this.crudService.isTerminalStatus(taskId);
  }

  /**
   * 尝试进入渲染队列。
   * - 若当前运行数 < 最大并发：立即进入，返回 true
   * - 若队列已满：返回 false（调用方应拒绝任务）
   * - 否则进入排队等待，期间每 2s 检查是否被取消；
   *   若被取消则从队列中移除并返回 false，轮到时返回 true
   */
  private async enterRenderQueue(taskId: string): Promise<boolean> {
    if (this.runningCount < MAX_RENDER_CONCURRENCY) {
      this.runningCount += 1;
      this.logger.log(
        `[${taskId}] 进入渲染（并发 ${this.runningCount}/${MAX_RENDER_CONCURRENCY}）`,
      );
      return true;
    }

    if (this.renderQueue.length >= MAX_QUEUE_SIZE) {
      this.logger.warn(
        `[${taskId}] 渲染队列已满（${MAX_QUEUE_SIZE}），拒绝入队`,
      );
      return false;
    }

    // 入队等待
    let resolveWait: (() => void) | null = null;
    const waitPromise = new Promise<void>((resolve) => {
      resolveWait = resolve;
    });
    const queueItem = { taskId, resolve: resolveWait as () => void };
    this.renderQueue.push(queueItem);
    const queuePos = this.renderQueue.length;
    this.logger.log(
      `[${taskId}] 加入渲染队列，当前排队 ${queuePos}/${MAX_QUEUE_SIZE}`,
    );

    // 周期性检查是否被取消
    let canceled = false;
    const cancelCheckTimer = setInterval(async () => {
      if (await this.checkCanceled(taskId)) {
        canceled = true;
        // 从队列中移除
        const idx = this.renderQueue.indexOf(queueItem);
        if (idx !== -1) {
          this.renderQueue.splice(idx, 1);
        }
        this.logger.log(
          `[${taskId}] 排队期间任务被取消，从队列移除`,
        );
        clearInterval(cancelCheckTimer);
        resolveWait?.();
      }
    }, QUEUE_CANCEL_CHECK_INTERVAL_MS);

    await waitPromise;
    clearInterval(cancelCheckTimer);

    if (canceled) {
      return false;
    }

    // 轮到了，runningCount 在 releaseRenderQueue 里不会自己 +1，
    // 需要在轮到时把占用算上。实际由 releaseRenderQueue 触发下一个时 +1。
    // 这里既然 resolveWait 被 releaseRenderQueue 调用，说明 runningCount 已腾位，
    // 我们需要在 releaseRenderQueue 里把下一个任务的 runningCount +1。
    // 因此 enterRenderQueue 里被唤醒时 runningCount 已经被 releaseRenderQueue 加好了。
    return true;
  }

  /**
   * 释放一个渲染槽位，唤醒队列中等待的下一个任务（若有）
   */
  private releaseRenderQueue(): void {
    if (this.renderQueue.length > 0) {
      const next = this.renderQueue.shift()!;
      // runningCount 保持不变（释放一个、消耗一个），并发数不变
      this.logger.log(
        `[${next.taskId}] 队列轮到，开始渲染（并发 ${this.runningCount}/${MAX_RENDER_CONCURRENCY}）`,
      );
      next.resolve();
    } else {
      this.runningCount = Math.max(0, this.runningCount - 1);
      this.logger.verbose(
        `释放渲染槽位，当前并发 ${this.runningCount}/${MAX_RENDER_CONCURRENCY}`,
      );
    }
  }

  /**
   * 启动成片渲染任务（异步 fire-and-forget）
   */
  async processTask(taskId: string, userId: string): Promise<void> {
    let enteredQueue = false;
    try {
      // 原子抢占：只有 status=queued 的任务能进入 prechecking，防止并发双请求双跑
      const acquired = await this.crudService.tryAcquireTask(taskId);
      if (!acquired) {
        this.logger.warn(`[${taskId}] 任务已被抢占或已终态，跳过 processTask`);
        return;
      }

      // 抢占成功后，进入全局渲染队列（precheck 之前）
      const canProceed = await this.enterRenderQueue(taskId);
      if (!canProceed) {
        // 队列已满 → 直接 fail；或已被取消 → 不覆盖状态（已终态）
        // 这里分两种情况：
        // 1) 队列满被拒 → 任务还在 prechecking，需要 fail 掉
        // 2) 排队中被取消 → 任务已是终态，checkCanceled 返回 true
        if (await this.checkCanceled(taskId)) {
          this.logger.log(`[${taskId}] 排队期间已取消，不进入渲染`);
          return;
        }
        const failMsg = `渲染队列已满，请稍后再试（当前排队上限 ${MAX_QUEUE_SIZE} 个）`;
        await this.crudService.failTask(taskId, failMsg);
        this.lastProgressMap.delete(taskId);
        const row = await this.crudService.getCurrentRow(taskId);
        void this.operationLogService.create({
          module: 'final_video',
          action: 'fail',
          targetType: 'final_video',
          targetCode: row?.taskNo ?? '',
          targetName: `${row?.scriptCode ?? ''}成片`,
          detail: failMsg,
          status: 'failed',
          errorMessage: failMsg,
          operatorId: userId,
        });
        return;
      }
      enteredQueue = true;

      const precheckResult = await this.precheck(taskId);

      if (!precheckResult.precheckDetail.passed) {
        const parts: string[] = [];
        if (precheckResult.precheckDetail.missingVideoShots.length > 0) {
          parts.push(`缺少视频的镜头：${precheckResult.precheckDetail.missingVideoShots.join(', ')}`);
        }
        if (precheckResult.precheckDetail.missingAudioShots.length > 0) {
          parts.push(`缺少配音的镜头：${precheckResult.precheckDetail.missingAudioShots.join(', ')}`);
        }
        const missingList = parts.length > 0 ? parts.join('；') : '素材不完整';
        await this.crudService.failTask(
          taskId,
          `预检失败：缺少分镜视频或配音素材，无法生成成片。${missingList}`,
        );
        this.lastProgressMap.delete(taskId);
        return;
      }

      // 预检通过，更新进度到 10%
      await this.crudService.updateStatus(taskId, 'prechecking', 10);

      // 进入 processing 前再次检查是否被取消
      if (await this.checkCanceled(taskId)) {
        this.logger.log(`[${taskId}] 预检后任务已被取消，停止处理`);
        this.lastProgressMap.delete(taskId);
        return;
      }

      const current = await this.crudService.getCurrentRow(taskId);

      // 剪辑阶段
      await this.crudService.updateStatus(taskId, 'processing', 10);

      await this.editVideo(taskId, precheckResult);

      // 渲染完成后再检查一次，防止渲染期间被取消
      if (await this.checkCanceled(taskId)) {
        this.logger.log(`[${taskId}] 渲染期间任务已被取消，不写成功状态`);
        return;
      }

      await this.succeedTaskDbOnly(taskId);

      void this.operationLogService.create({
        module: 'final_video',
        action: 'succeed',
        targetType: 'final_video',
        targetCode: current?.taskNo ?? '',
        targetName: `${current?.scriptCode ?? ''}成片`,
        detail: `成片任务完成`,
        status: 'success',
        operatorId: userId,
      });

      // 成片完成后触发最终一致性检查（fire-and-forget，不阻塞主流程）
      if (current?.scriptCode) {
        void (async () => {
          try {
            const sRows = await this.db
              .select({ id: scripts.id })
              .from(scripts)
              .where(eq(scripts.code, current.scriptCode))
              .limit(1);
            if (sRows.length > 0) {
              await this.consistencyCheckService.runConsistencyCheck(
                sRows[0].id,
                userId,
                current.characterId ?? undefined,
                'video',
              );
            }
          } catch (ccErr) {
            this.logger.warn(
              `[成片一致性检查触发失败] taskId=${taskId}`,
              ccErr instanceof Error ? ccErr.stack : undefined,
            );
          }
        })();
      }
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      // 如果任务已被取消，不覆盖为 failed 状态
      if (await this.checkCanceled(taskId)) {
        this.logger.log(`[${taskId}] 任务已取消，捕获异常但不覆盖状态: ${errorMessage}`);
        this.lastProgressMap.delete(taskId);
        return;
      }
      this.logger.error(`成片任务处理失败: ${taskId}`, errorMessage);
      try {
        await this.crudService.failTask(taskId, errorMessage);
        this.lastProgressMap.delete(taskId);
        const row = await this.crudService.getCurrentRow(taskId);
        void this.operationLogService.create({
          module: 'final_video',
          action: 'fail',
          targetType: 'final_video',
          targetCode: row?.taskNo ?? '',
          targetName: `${row?.scriptCode ?? ''}成片`,
          detail: `成片任务失败：${errorMessage}`,
          status: 'failed',
          errorMessage,
          operatorId: userId,
        });
      } catch (updateErr) {
        this.logger.error('更新失败状态失败', updateErr instanceof Error ? updateErr.stack : String(updateErr));
      }
    } finally {
      if (enteredQueue) {
        this.releaseRenderQueue();
        enteredQueue = false;
      }
    }
  }

  /**
   * 取消正在进行的渲染
   */
  cancelRender(taskId: string): void {
    const cancelCallback = this.renderCancelCallbacks.get(taskId);
    if (cancelCallback) {
      try {
        cancelCallback();
      } catch (abortErr) {
        this.logger.warn(
          `取消渲染进程失败: ${taskId}`,
          abortErr instanceof Error ? abortErr.message : String(abortErr),
        );
      }
      this.renderCancelCallbacks.delete(taskId);
    }
    this.lastProgressMap.delete(taskId);
  }

  // ====== 预检逻辑 ======

  private async precheck(taskId: string): Promise<{
    precheckDetail: FinalVideoPrecheckDetail;
    shotMaterials: FinalVideoShotMaterial[];
    stickers: StickerItem[];
    callToAction: string;
    subtitleLanguage: string;
  }> {
    const row = await this.crudService.getCurrentRow(taskId);
    if (!row) throw new NotFoundException('任务不存在');

    // 查脚本
    const scriptRows = await this.db
      .select()
      .from(scripts)
      .where(eq(scripts.code, row.scriptCode))
      .limit(1);
    if (scriptRows.length === 0) {
      throw new BadRequestException('脚本不存在');
    }
    const script = scriptRows[0];

    let scriptShots: ScriptShot[] = [];
    try {
      const raw = script.shots as unknown;
      if (Array.isArray(raw)) {
        scriptShots = raw as ScriptShot[];
      }
    } catch (err) {
      this.logger.error('解析脚本分镜失败', err instanceof Error ? err.stack : String(err));
      scriptShots = [];
    }

    const scriptLoc = normalizeLocalization(script.localization);
    const highlights = scriptLoc.highlights ?? [];
    const rawStickers = scriptLoc.stickers;
    const stickers: StickerItem[] = Array.isArray(rawStickers)
      ? rawStickers
          .filter((s: unknown): s is Record<string, unknown> =>
            s !== null && typeof s === 'object',
          )
          .map((s): StickerItem => {
            const rawType = String(s.type ?? '').toLowerCase();
            const validTypes: StickerItem['type'][] = ['price', 'badge', 'bubble'];
            const type = validTypes.includes(rawType as StickerItem['type'])
              ? (rawType as StickerItem['type'])
              : 'badge';
            const rawPos = String(s.position ?? '').toLowerCase();
            const validPositions: StickerItem['position'][] = [
              'top-left', 'top-right', 'bottom-left', 'bottom-right', 'center',
            ];
            const position = validPositions.includes(rawPos as StickerItem['position'])
              ? (rawPos as StickerItem['position'])
              : 'top-right';
            return {
              type,
              text: String(s.text ?? ''),
              position,
              startFrame: typeof s.startFrame === 'number' ? s.startFrame : 5,
              durationFrames:
                typeof s.durationFrames === 'number' ? s.durationFrames : 90,
            };
          })
      : [];
    const callToAction = script.callToAction ?? '';

    // 过滤出 shotNo 是数字的镜头
    let numberedShots = scriptShots
      .filter((s: ScriptShot) => /^\d+$/.test(s.shotNo))
      .sort((a: ScriptShot, b: ScriptShot) => Number(a.shotNo) - Number(b.shotNo));

    // 如果指定了 shotOrder，只保留指定的分镜，并按 shotOrder 排序
    const orderVal = row.shotOrder;
    if (orderVal && typeof orderVal === 'string' && orderVal.length > 0) {
      const orderList = orderVal.split(',').map((s: string) => s.trim()).filter(Boolean);
      const shotMap = new Map(numberedShots.map((s: ScriptShot) => [s.shotNo, s]));
      const filtered = orderList
        .map((no: string) => shotMap.get(no))
        .filter((s: ScriptShot | undefined): s is ScriptShot => s !== undefined);
      if (filtered.length > 0) {
        numberedShots = filtered;
      }
    }

    // 查找该脚本下所有视频任务
    const videoTaskRows = await this.db
      .select()
      .from(videoTasks)
      .where(eq(videoTasks.scriptCode, row.scriptCode));

    const videoTaskMap = new Map<string, typeof videoTasks.$inferSelect>();
    for (const vt of videoTaskRows) {
      const existing = videoTaskMap.get(vt.shotNo);
      if (!existing) {
        videoTaskMap.set(vt.shotNo, vt);
        continue;
      }
      if (existing.status === 'succeeded' && vt.status === 'succeeded') {
        if (vt.updatedAt > existing.updatedAt) {
          videoTaskMap.set(vt.shotNo, vt);
        }
        continue;
      }
      if (existing.status === 'succeeded') continue;
      if (vt.status === 'succeeded') {
        videoTaskMap.set(vt.shotNo, vt);
        continue;
      }
      if (vt.updatedAt > existing.updatedAt) {
        videoTaskMap.set(vt.shotNo, vt);
      }
    }

    const shotMaterials: FinalVideoShotMaterial[] = [];
    const missingVideoShots: string[] = [];
    const missingAudioShots: string[] = [];
    const missingSubtitleShots: string[] = [];
    const resolutionMismatch: string[] = [];
    const aspectRatioMismatch: string[] = [];
    const warnings: string[] = [];
    let readyShots = 0;

    const targetResolution = row.resolution || '720p';
    const targetRatio = '9:16';

    for (const shot of numberedShots) {
      const vt = videoTaskMap.get(shot.shotNo);
      const hasVideo = vt?.status === 'succeeded' && vt?.resultUrl && vt.resultUrl.length > 0;
      const hasAudio = shot.audioUrl
        ? shot.audioUrl.length > 0
        : false;
      const subtitleText = shot.subtitle && shot.subtitle.length > 0
        ? shot.subtitle
        : shot.dialogueOriginal || '';
      const hasSubtitle = subtitleText.length > 0;
      if (!hasSubtitle) {
        missingSubtitleShots.push(shot.shotNo);
      }

      // ScriptShot 名义 interface，运行时 shots 元素可能含 stickers 扩展字段，
      // 从脚本库 localization.stickers 按镜透传过来时在此读取
      const shotStickersRaw = (shot as unknown as Record<string, unknown>).stickers;
      const shotStickers: StickerItem[] = Array.isArray(shotStickersRaw)
        ? shotStickersRaw
            .filter((s: unknown): s is Record<string, unknown> =>
              s !== null && typeof s === 'object',
            )
            .map((s): StickerItem => {
              const rawType = String(s.type ?? '').toLowerCase();
              const validTypes: StickerItem['type'][] = ['price', 'badge', 'bubble'];
              const type = validTypes.includes(rawType as StickerItem['type'])
                ? (rawType as StickerItem['type'])
                : 'badge';
              const rawPos = String(s.position ?? '').toLowerCase();
              const validPositions: StickerItem['position'][] = [
                'top-left', 'top-right', 'bottom-left', 'bottom-right', 'center',
              ];
              const position = validPositions.includes(rawPos as StickerItem['position'])
                ? (rawPos as StickerItem['position'])
                : 'top-right';
              return {
                type,
                text: String(s.text ?? ''),
                position,
                startFrame: typeof s.startFrame === 'number' ? s.startFrame : 5,
                durationFrames:
                  typeof s.durationFrames === 'number' ? s.durationFrames : 90,
              };
            })
        : [];

      let status: FinalVideoShotMaterial['status'] = 'ready';
      if (!hasVideo) {
        status = 'missing_video';
        missingVideoShots.push(shot.shotNo);
      } else if (!hasAudio) {
        status = 'missing_audio';
        missingAudioShots.push(shot.shotNo);
      } else {
        readyShots += 1;
      }

      if (hasVideo && vt) {
        if (vt.resolution !== targetResolution) {
          resolutionMismatch.push(shot.shotNo);
        }
        if (vt.aspectRatio !== targetRatio) {
          aspectRatioMismatch.push(shot.shotNo);
        }
      }

      shotMaterials.push({
        shotNo: shot.shotNo,
        videoTaskId: vt?.id ?? '',
        videoUrl: vt?.resultUrl ?? '',
        audioUrl: shot.audioUrl ?? '',
        subtitle: subtitleText,
        subtitleChinese: shot.dialogueChinese,
        duration: shot.duration,
        audioDuration: Number(shot.audioDuration ?? 0),
        status,
        highlights,
        stickers: shotStickers,
      });
    }

    if (resolutionMismatch.length > 0) {
      warnings.push(`以下镜头分辨率不一致，将自动归一化：${resolutionMismatch.join(', ')}`);
    }
    if (aspectRatioMismatch.length > 0) {
      warnings.push(`以下镜头比例不一致，将自动归一化：${aspectRatioMismatch.join(', ')}`);
    }

    const passed = missingVideoShots.length === 0 && missingAudioShots.length === 0;

    const precheckDetail: FinalVideoPrecheckDetail = {
      passed,
      totalShots: numberedShots.length,
      readyShots,
      missingVideoShots,
      missingAudioShots,
      missingSubtitleShots,
      resolutionMismatch,
      aspectRatioMismatch,
      warnings,
    };

    // 保存预检结果
    await this.db
      .update(finalVideos)
      .set({
        // FinalVideoPrecheckDetail → jsonb 列写入：结构兼容 TS 类型不互通
        precheckDetail: precheckDetail as unknown as Record<string, unknown>,
        // FinalVideoShotMaterial[] → jsonb 列写入：结构兼容 TS 类型不互通
        shotMaterials: shotMaterials as unknown as Record<string, unknown>[],
        totalShots: numberedShots.length,
      })
      .where(eq(finalVideos.id, taskId));

    return { precheckDetail, shotMaterials, stickers, callToAction, subtitleLanguage: normalizeLanguageCode(scriptLoc.subtitleLanguage, MARKET_TTS_LANGUAGES[resolveMarket(script.market)]) };
  }

  // ====== 三段式剪辑：FFmpeg 预处理 → Remotion 渲染 → FFmpeg 收尾 ======

  private async editVideo(
    taskId: string,
    precheckResult: {
      precheckDetail: FinalVideoPrecheckDetail;
      shotMaterials: FinalVideoShotMaterial[];
      stickers: StickerItem[];
      callToAction: string;
      subtitleLanguage: string;
    },
  ): Promise<void> {
    const row = await this.crudService.getCurrentRow(taskId);
    if (!row) throw new NotFoundException('任务不存在');

    const {
      shotMaterials,
      precheckDetail: _precheckDetail,
      stickers: scriptStickers,
      callToAction: scriptCallToAction,
      subtitleLanguage,
    } = precheckResult;
    const totalShots = shotMaterials.length;
    if (totalShots === 0) throw new BadRequestException('没有可用的镜头素材');

    const editConfig = {
      bgmTrackId: row.bgmTrackId ?? undefined,
      bgmVolume: row.bgmVolume !== null && row.bgmVolume !== undefined ? Number(row.bgmVolume) : undefined,
      subtitleStyle: this.normalizeSubtitleStyle(row.subtitleStyle),
      shotOrder: row.shotOrder ?? undefined,
    };

    let orderedMaterials = [...shotMaterials];
    if (editConfig.shotOrder && typeof editConfig.shotOrder === 'string' && editConfig.shotOrder.length > 0) {
      const orderList = editConfig.shotOrder.split(',').map((s: string) => s.trim()).filter(Boolean);
      const materialMap = new Map(shotMaterials.map((m) => [m.shotNo, m]));
      const reordered = orderList
        .map((no: string) => materialMap.get(no))
        .filter((m: FinalVideoShotMaterial | undefined): m is FinalVideoShotMaterial => m !== undefined);
      if (reordered.length > 0) {
        orderedMaterials = reordered;
      }
    }

    const workDir = join('/tmp/final-videos', taskId);
    mkdirSync(workDir, { recursive: true });

    const fps = 30;
    const { width, height } = getResolutionDimensions(row.resolution || '720p');
    const timing: Record<string, number> = {};

    let assetServer: { server: ReturnType<typeof createServer>; port: number } | null = null;

    try {
      // ===== 阶段 0：素材独立转存 =====
      // 将 shot_materials 中外部服务商的临时视频/音频 URL 转存为平台存储，
      // 解耦对上游 video_tasks.result_url 的依赖，避免链接过期 404。
      // 转存失败记 warn，保留原 URL，不阻断成片生成流程。
      try {
        const currentRow = await this.crudService.getCurrentRow(taskId);
        if (currentRow && currentRow.shotMaterials) {
          const currentShots = this.crudService.parseShotMaterialsForUpgrade(
            currentRow.shotMaterials,
          );
          const hasExternal = currentShots.some((s: FinalVideoShotMaterial) =>
            this.isExternalHttpUrl(s.videoUrl) || this.isExternalHttpUrl(s.audioUrl),
          );
          if (hasExternal) {
            this.logger.log(`[${taskId}] 开始转存外部素材（阶段0）`);
            const reuploadedShots = await this.reuploadExternalShotMaterials(
              currentShots,
              workDir,
              taskId,
            );
            if (reuploadedShots) {
              await this.db
                .update(finalVideos)
                .set({
                  shotMaterials: reuploadedShots as unknown as Record<string, unknown>[],
                })
                .where(eq(finalVideos.id, taskId));
              this.logger.log(`[${taskId}] 外部素材转存完成，已写入 shot_materials`);
            }
          }
        }
      } catch (reuploadErr) {
        this.logger.warn(
          `[${taskId}] 外部素材转存失败，保留原 URL: ${
            reuploadErr instanceof Error ? reuploadErr.message : String(reuploadErr)
          }`,
        );
      }

      // ===== 阶段 1：FFmpeg 预处理 =====
      // 进入预处理阶段前检查是否已被取消
      if (await this.checkCanceled(taskId)) {
        this.logger.log(`[${taskId}] 预处理前任务已被取消`);
        return;
      }

      await this.crudService.updateProgress(taskId, 2);
      this.logger.log(`[${taskId}] 阶段1：FFmpeg 下载与预处理 ${totalShots} 个镜头`);
      const stage1Start = Date.now();

      const preparedShots: { index: number; videoPath: string; audioPath: string; durationSec: number }[] = [];
      for (let i = 0; i < totalShots; i++) {
        const shot = orderedMaterials[i];
        const idx = i + 1;
        const videoUrl = shot.videoUrl;
        const audioUrl = shot.audioUrl;

        const rawVideoPath = join(workDir, `raw_${idx}.mp4`);
        const normVideoPath = join(workDir, `norm_${idx}.mp4`);
        const audioPath = join(workDir, `audio_${idx}.mp3`);
        const mixedAudioPath = join(workDir, `mixed_${idx}.m4a`);

        await this.downloadFile(videoUrl, rawVideoPath, 120000);
        if (audioUrl) {
          await this.downloadFile(audioUrl, audioPath, 15000);
        }

        await this.normalizeShotVideo(rawVideoPath, normVideoPath, width, height, fps);

        const durationSec = shot.audioDuration > 0 ? shot.audioDuration : 3;
        if (audioUrl) {
          await this.normalizeAudio(audioPath, mixedAudioPath, durationSec);
        } else {
          await this.generateSilentAudio(mixedAudioPath, durationSec);
        }

        preparedShots.push({ index: idx, videoPath: normVideoPath, audioPath: mixedAudioPath, durationSec });
        const progress = 2 + Math.floor(((i + 1) / totalShots) * 28);
        await this.crudService.updateProgress(taskId, progress);
      }
      timing.preprocess = Date.now() - stage1Start;
      this.logger.log(`[${taskId}] 阶段1完成，耗时 ${timing.preprocess}ms`);

      // 进入 Remotion 渲染前检查是否已被取消（bundle 前）
      if (await this.checkCanceled(taskId)) {
        this.logger.log(`[${taskId}] 预处理完成后任务已被取消，跳过 bundle 与渲染`);
        return;
      }

      // ===== 阶段 2：Remotion 主体渲染 =====
      await this.crudService.updateProgress(taskId, 30);
      this.logger.log(`[${taskId}] 阶段2：Remotion 渲染主体视频`);
      const stage2Start = Date.now();

      assetServer = await this.startAssetServer(workDir);
      const assetBaseUrl = `http://127.0.0.1:${assetServer.port}`;

      const entryPoint = join(process.cwd(), 'remotion', 'index.tsx');
      const publicDir = join(process.cwd(), 'remotion', 'public');

      // bundle 前再检查一次
      if (await this.checkCanceled(taskId)) {
        this.logger.log(`[${taskId}] bundle 前任务已被取消`);
        return;
      }

      const bundled = await bundle({ entryPoint, publicDir });

      const remotionShots = preparedShots.map((s, i) => ({
        shotNo: orderedMaterials[i].shotNo,
        videoTaskId: orderedMaterials[i].videoTaskId,
        videoUrl: `${assetBaseUrl}/norm_${s.index}.mp4`,
        audioUrl: `${assetBaseUrl}/mixed_${s.index}.m4a`,
        subtitle: orderedMaterials[i].subtitle,
        subtitleChinese: orderedMaterials[i].subtitleChinese,
        duration: orderedMaterials[i].duration,
        audioDuration: s.durationSec,
        status: orderedMaterials[i].status,
        subtitleStyle: (editConfig.subtitleStyle as string) ?? 'simple',
        highlights: orderedMaterials[i].highlights ?? [],
      }));

      const finalBgmVolume = typeof editConfig.bgmVolume === 'number' ? editConfig.bgmVolume : 0.3;
      const finalBgmTrackId = editConfig.bgmTrackId ?? 'upbeat-pop';
      const finalTransitionStyle = (row.transitionStyle ?? 'fade') as
        | 'none'
        | 'fade'
        | 'dissolve'
        | 'zoom'
        | 'push-left'
        | 'slide-up'
        | 'slide-down'
        | 'blur-fade'
        | 'glitch';

      const shouldShowStickers = row.showStickers !== false;
      const compositionConfig = {
        shots: remotionShots,
        showChineseSubtitle: row.showChineseSubtitle ?? true,
        width,
        height,
        fps,
        hasIntro: false,
        hasOutro: false,
        brandName: '',
        bgmEnabled: row.bgmEnabled ?? true,
        bgmTrackId: finalBgmTrackId,
        bgmVolume: finalBgmVolume,
        bgmDucking: row.bgmDucking ?? true,
        transitionStyle: finalTransitionStyle,
        subtitleAnimation: row.subtitleAnimation ?? 'fade',
        subtitleStyle: (row.subtitleStyle as 'simple' | 'darkbg') ?? 'simple',
        enableKenBurns: row.enableKenBurns ?? true,
        colorPreset: row.colorPreset ?? 'vivid',
        stickers: shouldShowStickers ? scriptStickers : [],
        showProgressBar: row.showProgressBar ?? false,
        showBrandWatermark: row.showBrandWatermark ?? false,
        crf: row.crf ?? 20,
        subtitlePosition: row.subtitlePosition ?? 'bottom',
        subtitleHighlightColor: row.subtitleHighlightColor ?? 'gold',
        ttsVoiceId: row.ttsVoiceId ?? undefined,
        callToAction: scriptCallToAction,
        subtitleLanguage,
      };

      // selectComposition 前检查是否已被取消
      if (await this.checkCanceled(taskId)) {
        this.logger.log(`[${taskId}] selectComposition 前任务已被取消`);
        return;
      }

      const composition = await selectComposition({
        serveUrl: bundled,
        id: 'FinalVideo',
        inputProps: { config: compositionConfig },
      });

      const rawOutputPath = join(workDir, 'raw_output.mp4');
      let renderCancel: (() => void) | null = null;
      const cancelSignal = (callback: () => void): void => {
        renderCancel = callback;
      };
      this.renderCancelCallbacks.set(taskId, () => {
        if (renderCancel) {
          renderCancel();
        }
      });

      const finalCrf = row.crf ?? 20;
      try {
        await renderMedia({
          composition,
          serveUrl: bundled,
          codec: 'h264',
          crf: finalCrf,
          outputLocation: rawOutputPath,
          inputProps: { config: compositionConfig },
          cancelSignal,
          onProgress: ({ progress }) => {
            const mapped = 30 + Math.floor(progress * 50);
            const last = this.lastProgressMap.get(taskId);
            if (last !== undefined && mapped - last < FINAL_VIDEO.PROGRESS_THRESHOLD) {
              return;
            }
            this.lastProgressMap.set(taskId, mapped);
            void this.crudService.updateProgress(taskId, mapped);
          },
          videoBitrate: undefined,
        });
      } finally {
        this.renderCancelCallbacks.delete(taskId);
      }

      timing.remotion = Date.now() - stage2Start;
      this.logger.log(`[${taskId}] 阶段2完成，耗时 ${timing.remotion}ms，总帧数 ${composition.durationInFrames}`);

      // 进入收尾阶段前检查是否已被取消（上传前）
      if (await this.checkCanceled(taskId)) {
        this.logger.log(`[${taskId}] 渲染完成后任务已被取消，跳过收尾与上传`);
        return;
      }

      // ===== 阶段 3：FFmpeg 收尾 =====
      await this.crudService.updateProgress(taskId, 82);
      this.logger.log(`[${taskId}] 阶段3：FFmpeg 压缩转码与校验`);
      const stage3Start = Date.now();

      const finalCrfForCompress = row.crf ?? 20;
      const outputPath = join(workDir, 'output.mp4');
      await this.compressVideo(rawOutputPath, outputPath, finalCrfForCompress);
      timing.compress = Date.now() - stage3Start;

      await this.crudService.updateProgress(taskId, 90);
      await this.generateThumbnail(outputPath, workDir);

      const probeResult = await this.probeVideo(outputPath);
      timing.postprocess = Date.now() - stage3Start;
      this.logger.log(
        `[${taskId}] 阶段3完成，压缩 ${timing.compress}ms，总 ${timing.postprocess}ms；` +
        `probe: ${probeResult.width}x${probeResult.height} ${probeResult.fps}fps ${probeResult.duration}s ${probeResult.videoCodec}/${probeResult.audioCodec}`,
      );

      // 上传前再检查一次，防止压缩期间被取消
      if (await this.checkCanceled(taskId)) {
        this.logger.log(`[${taskId}] 压缩完成后任务已被取消，跳过上传`);
        return;
      }

      // ===== 上传 =====
      await this.crudService.updateProgress(taskId, 95);
      this.logger.log(`[${taskId}] 上传结果`);
      const { resultUrl, thumbnailUrl, duration, fileSize } = await this.uploadResults(
        outputPath,
        workDir,
        row.taskNo,
        probeResult,
      );

      await this.db
        .update(finalVideos)
        .set({ resultUrl, thumbnailUrl, duration, fileSize })
        .where(eq(finalVideos.id, taskId));

      // ====== 一致性检查 ======
      this.lastProgressMap.delete(taskId);
      this.logger.log(
        `[${taskId}] 成片任务完成 | 预处理:${Math.round(timing.preprocess / 1000)}s ` +
          `渲染:${Math.round(timing.remotion / 1000)}s ` +
          `收尾:${Math.round(timing.postprocess / 1000)}s ` +
          `总:${Math.round((timing.preprocess + timing.remotion + timing.postprocess) / 1000)}s`,
      );
    } catch (err) {
      this.lastProgressMap.delete(taskId);
      throw err;
    } finally {
      if (assetServer) {
        try {
          assetServer.server.close();
        } catch (closeErr) {
          this.logger.warn('关闭 assetServer 失败', closeErr instanceof Error ? closeErr.message : String(closeErr));
        }
      }
      this.renderCancelCallbacks.delete(taskId);
      // 清理临时文件
      try {
        if (existsSync(workDir)) {
          rmSync(workDir, { recursive: true, force: true });
          this.logger.log(`[${taskId}] 临时文件已清理: ${workDir}`);
        }
      } catch (cleanupErr) {
        this.logger.warn(
          `清理临时文件失败: ${workDir}`,
          cleanupErr instanceof Error ? cleanupErr.message : String(cleanupErr),
        );
      }
    }
  }

  // ====== 内部辅助方法（纯函数） ======

  private normalizeSubtitleStyle(scriptValue: string | null | undefined): 'simple' | 'darkbg' | undefined {
    if (!scriptValue) return undefined;
    const v = scriptValue.toLowerCase().trim();
    if (v === 'simple' || v === 'darkbg') return v;
    const map: Record<string, 'simple' | 'darkbg'> = {
      '默认': 'simple',
      '简洁': 'simple',
      '黑底': 'darkbg',
      '深色背景': 'darkbg',
    };
    return map[v] ?? undefined;
  }

  // ====== 仅更新 succeeded 状态（result 字段已在 editVideo 中单独更新） ======

  private async succeedTaskDbOnly(taskId: string): Promise<void> {
    // 终态保护：已取消/已失败/已成功的任务不能再改状态
    if (await this.checkCanceled(taskId)) return;
    await this.db
      .update(finalVideos)
      .set({
        status: 'succeeded',
        progress: 100,
        completedAt: new Date(),
      })
      .where(eq(finalVideos.id, taskId));
  }

  // ====== P1-2：成片素材解耦 ======

  /**
   * 判断 URL 是否为外部 http(s) URL（非平台内部相对路径）
   * data URL 不视为外部 URL（不过期，不需转存）
   */
  private isExternalHttpUrl(url: string): boolean {
    if (!url) return false;
    if (url.startsWith('data:')) return false;
    if (url.startsWith('http://') || url.startsWith('https://')) return true;
    return false;
  }

  /**
   * 从 URL 推断文件名后缀
   */
  private inferExtensionFromUrl(url: string): string {
    try {
      const urlObj = new URL(url);
      const pathname = urlObj.pathname;
      const lastDot = pathname.lastIndexOf('.');
      if (lastDot > 0 && lastDot < pathname.length - 1) {
        const ext = pathname.slice(lastDot).toLowerCase();
        if (ext.length <= 6) return ext;
      }
    } catch {
      // 无效 URL，尝试从末尾截取
    }
    return '';
  }

  /**
   * 将单个外部 URL 下载并转存到平台存储
   * 成功返回平台 downloadURL，失败返回原 URL
   */
  private async reuploadExternalUrl(
    url: string,
    workDir: string,
    taskId: string,
    kind: 'video' | 'audio',
    shotNo: string,
  ): Promise<string> {
    if (!this.isExternalHttpUrl(url)) {
      return url;
    }

    const ext = this.inferExtensionFromUrl(url);
    const defaultExt = kind === 'video' ? '.mp4' : '.mp3';
    const fileExt = ext || defaultExt;
    const fileName = `shot_${shotNo}_${kind}${fileExt}`;
    const tempPath = join(workDir, fileName);

    try {
      this.logger.log(
        `[${taskId}] 转存 ${kind} 素材: shot=${shotNo}, url=${url.slice(0, 80)}`,
      );

      // 下载到临时文件（复用已有的 downloadFile 方法）
      await this.downloadFile(url, tempPath, kind === 'video' ? 120000 : 30000);

      // 读取并上传到平台存储
      const buffer = readFileSync(tempPath);

      const contentType = kind === 'video' ? 'video/mp4' : 'audio/mpeg';
      const uploadMeta = await this.fileService.upload(buffer, {
        fileName,
        contentType,
        upsert: false,
      });

      if (!uploadMeta.downloadURL) {
        throw new BadRequestException('上传后未返回 downloadURL');
      }

      this.logger.log(
        `[${taskId}] 转存成功: shot=${shotNo}, kind=${kind}, size=${buffer.length}`,
      );
      return uploadMeta.downloadURL;
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      this.logger.warn(
        `[${taskId}] shot_${shotNo} ${kind} 素材转存失败，保留原 URL: ${errMsg}`,
      );
      return url;
    } finally {
      // 清理临时文件
      try {
        if (existsSync(tempPath)) {
          rmSync(tempPath, { force: true });
        }
      } catch {
        // 清理失败不影响主流程
      }
    }
  }

  /**
   * 批量转存 shotMaterials 中的外部视频/音频素材
   * 所有 URL 并发转存，但限制并发数（避免打满连接池）
   * 返回更新后的 shotMaterials 数组（无变化返回 undefined）
   */
  private async reuploadExternalShotMaterials(
    shots: FinalVideoShotMaterial[],
    workDir: string,
    taskId: string,
  ): Promise<FinalVideoShotMaterial[] | undefined> {
    if (!shots || shots.length === 0) return undefined;

    // 检查是否有需要转存的素材
    const hasExternal = shots.some((s: FinalVideoShotMaterial) =>
      this.isExternalHttpUrl(s.videoUrl) || this.isExternalHttpUrl(s.audioUrl),
    );
    if (!hasExternal) {
      this.logger.log(`[${taskId}] shot_materials 无外部 URL，跳过转存`);
      return undefined;
    }

    // 逐个转存（控制并发，避免同时下载大文件占满内存）
    const updatedShots: FinalVideoShotMaterial[] = [];
    for (const shot of shots) {
      let newVideoUrl = shot.videoUrl;
      let newAudioUrl = shot.audioUrl;

      if (this.isExternalHttpUrl(shot.videoUrl)) {
        newVideoUrl = await this.reuploadExternalUrl(
          shot.videoUrl,
          workDir,
          taskId,
          'video',
          shot.shotNo || 'unknown',
        );
      }

      if (this.isExternalHttpUrl(shot.audioUrl)) {
        newAudioUrl = await this.reuploadExternalUrl(
          shot.audioUrl,
          workDir,
          taskId,
          'audio',
          shot.shotNo || 'unknown',
        );
      }

      if (newVideoUrl !== shot.videoUrl || newAudioUrl !== shot.audioUrl) {
        updatedShots.push({ ...shot, videoUrl: newVideoUrl, audioUrl: newAudioUrl });
      } else {
        updatedShots.push(shot);
      }
    }

    return updatedShots;
  }

  // ===== 阶段 1：FFmpeg 预处理方法 =====

  private async downloadFile(url: string, destPath: string, timeoutMs = 120000): Promise<void> {
    if (!url || url.length === 0) throw new BadRequestException('下载链接为空');
    const response = await firstValueFrom(
      this.httpService.get(url, { responseType: 'arraybuffer', timeout: timeoutMs }),
    );
    const buffer = Buffer.from(response.data as ArrayBuffer);
    writeFileSync(destPath, buffer);
  }

  private async normalizeShotVideo(
    inputPath: string,
    outputPath: string,
    width: number,
    height: number,
    fps: number,
  ): Promise<void> {
    if (!existsSync(inputPath)) throw new NotFoundException(`视频文件不存在: ${inputPath}`);
    const vf = `scale=${width}:${height}:force_original_aspect_ratio=decrease,` +
      `pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,setsar=1`;
    await execFileAsync('ffmpeg', [
      '-i', inputPath,
      '-vf', vf,
      '-r', String(fps),
      '-an',
      '-c:v', 'libx264',
      '-preset', 'fast',
      '-crf', '18',
      '-pix_fmt', 'yuv420p',
      '-y',
      outputPath,
    ], { timeout: FINAL_VIDEO.FFMPEG_NORMALIZE_VIDEO_TIMEOUT_MS });
  }

  private async normalizeAudio(
    inputPath: string,
    outputPath: string,
    targetDuration: number,
  ): Promise<void> {
    const probe = await this.probeAudio(inputPath);
    const atempo = probe.duration > 0 ? probe.duration / targetDuration : 1;
    const safeAtempo = Math.max(0.5, Math.min(2.0, atempo));

    await execFileAsync('ffmpeg', [
      '-i', inputPath,
      '-filter:a', `atempo=${safeAtempo.toFixed(3)},loudnorm=I=-16:TP=-1.5:LRA=11`,
      '-ac', '2',
      '-ar', '44100',
      '-c:a', 'aac',
      '-b:a', '192k',
      '-t', String(targetDuration),
      '-f', 'ipod',
      '-y',
      outputPath,
    ], { timeout: FINAL_VIDEO.FFMPEG_NORMALIZE_AUDIO_TIMEOUT_MS });
  }

  private async generateSilentAudio(outputPath: string, duration: number): Promise<void> {
    await execFileAsync('ffmpeg', [
      '-f', 'lavfi',
      '-i', `anullsrc=r=44100:cl=stereo:duration=${duration.toFixed(3)}`,
      '-c:a', 'aac',
      '-b:a', '192k',
      '-f', 'ipod',
      '-y',
      outputPath,
    ], { timeout: FINAL_VIDEO.FFMPEG_SILENT_AUDIO_TIMEOUT_MS });
  }

  // ===== 阶段 3：FFmpeg 收尾方法 =====

  private async compressVideo(inputPath: string, outputPath: string, crf = 20): Promise<void> {
    await execFileAsync('ffmpeg', [
      '-i', inputPath,
      '-c:v', 'libx264',
      '-preset', 'slow',
      '-crf', String(crf),
      '-pix_fmt', 'yuv420p',
      '-profile:v', 'high',
      '-level', '4.0',
      '-c:a', 'aac',
      '-b:a', '192k',
      '-movflags', '+faststart',
      '-y',
      outputPath,
    ], { timeout: FINAL_VIDEO.FFMPEG_COMPRESS_TIMEOUT_MS });
  }

  private async generateThumbnail(videoPath: string, workDir: string): Promise<void> {
    const thumbPath = join(workDir, 'thumbnail.jpg');
    try {
      await execFileAsync('ffmpeg', [
        '-i', videoPath,
        '-ss', '00:00:01',
        '-vframes', '1',
        '-q:v', '4',
        '-y',
        thumbPath,
      ], { timeout: FINAL_VIDEO.FFMPEG_THUMBNAIL_TIMEOUT_MS });
    } catch (err) {
      this.logger.warn('生成缩略图失败，将无缩略图', err instanceof Error ? err.message : String(err));
    }
  }

  private async probeVideo(filePath: string): Promise<{
    width: number;
    height: number;
    fps: number;
    duration: number;
    videoCodec: string;
    audioCodec: string;
    fileSize: number;
  }> {
    const { stdout } = await execFileAsync('ffprobe', [
      '-v', 'error',
      '-show_entries', 'stream=width,height,r_frame_rate,codec_name,duration,codec_type',
      '-show_entries', 'format=duration,size',
      '-of', 'json',
      filePath,
    ], { timeout: FINAL_VIDEO.FFPROBE_VIDEO_TIMEOUT_MS });

    const parsed = JSON.parse(stdout);
    const streams = parsed.streams || [];
    const vStream = streams.find((s: { codec_type?: string }) => s.codec_type === 'video') || {};
    const aStream = streams.find((s: { codec_type?: string }) => s.codec_type === 'audio') || {};
    const format = parsed.format || {};

    const [num, den] = (vStream.r_frame_rate || '25/1').split('/').map(Number);
    const fps = den > 0 ? num / den : 25;

    return {
      width: Number(vStream.width) || 0,
      height: Number(vStream.height) || 0,
      fps: Math.round(fps * 100) / 100,
      duration: Number(format.duration || vStream.duration || 0),
      videoCodec: vStream.codec_name || 'unknown',
      audioCodec: aStream.codec_name || 'none',
      fileSize: Number(format.size) || 0,
    };
  }

  private async startAssetServer(workDir: string): Promise<{ server: ReturnType<typeof createServer>; port: number }> {
    const server = createServer((req, res) => {
      const url = req.url || '/';
      const filePath = join(workDir, url);
      if (!existsSync(filePath)) {
        res.writeHead(404);
        res.end('Not Found');
        return;
      }
      res.writeHead(200);
      createReadStream(filePath).pipe(res);
    });
    return new Promise((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const address = server.address();
        const port = typeof address === 'object' && address ? address.port : 0;
        resolve({ server, port });
      });
    });
  }

  private async probeAudio(filePath: string): Promise<{ duration: number; codec: string }> {
    try {
      const { stdout } = await execFileAsync('ffprobe', [
        '-v', 'error',
        '-show_entries', 'format=duration',
        '-select_streams', 'a:0',
        '-show_entries', 'stream=codec_name,duration',
        '-of', 'json',
        filePath,
      ], { timeout: FINAL_VIDEO.FFPROBE_AUDIO_TIMEOUT_MS });
      const parsed = JSON.parse(stdout);
      const stream = parsed.streams?.[0] || {};
      const format = parsed.format || {};
      return {
        duration: Number(format.duration || stream.duration || 0),
        codec: stream.codec_name || 'unknown',
      };
    } catch (err) {
      this.logger.error('probeAudioDuration 失败，返回 0', err instanceof Error ? err.stack : String(err));
      return { duration: 0, codec: 'unknown' };
    }
  }

  private async uploadResults(
    videoPath: string,
    workDir: string,
    taskNo: string,
    probeResult: { duration: number; fileSize: number },
  ): Promise<{
    resultUrl: string;
    thumbnailUrl: string;
    duration: string;
    fileSize: number;
  }> {
    const thumbPath = join(workDir, 'thumbnail.jpg');

    const totalSec = Math.round(probeResult.duration);
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    const duration = `${m}:${String(s).padStart(2, '0')}`;

    const fileSize = probeResult.fileSize || (() => {
      try { return statSync(videoPath).size; } catch { return 0; }
    })();

    let resultUrl = videoPath;
    let thumbnailUrl = thumbPath;
    try {
      const videoBuffer = readFileSync(videoPath);
      const videoMeta = await this.fileService.upload(videoBuffer, {
        fileName: `${taskNo}.mp4`,
        contentType: 'video/mp4',
        upsert: false,
      });
      resultUrl = videoMeta.downloadURL;

      try {
        const thumbBuffer = readFileSync(thumbPath);
        const thumbMeta = await this.fileService.upload(thumbBuffer, {
          fileName: `${taskNo}_thumb.jpg`,
          contentType: 'image/jpeg',
          upsert: false,
        });
        thumbnailUrl = thumbMeta.downloadURL;
      } catch (err) {
        this.logger.error('上传缩略图失败', err instanceof Error ? err.stack : String(err));
        thumbnailUrl = '';
      }
    } catch (uploadError) {
      const msg = uploadError instanceof Error ? uploadError.message : String(uploadError);
      this.logger.error(
        `上传成片到存储失败: ${msg}`,
      );
      // 上传失败必须抛错，让主流程将任务标为 failed，
      // 禁止把 resultUrl 保留为本地 /tmp 路径后仍标 succeeded。
      throw new BadGatewayException(`成片上传云存储失败：${msg}`);
    }

    return { resultUrl, thumbnailUrl, duration, fileSize };
  }
}
