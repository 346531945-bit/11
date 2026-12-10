import {
  Controller,
  Get,
  Post,
  Delete,
  Body,
  Param,
  Query,
  Req,
  Res,
  ParseUUIDPipe,
} from '@nestjs/common';
import { Can, NeedLogin } from '@server/selfhosted/platform.module';
import type { Request, Response } from 'express';
import { VideoTasksService } from './video-tasks.service';
import { VideoTaskSseManager } from './video-task.sse';
import { VideoTaskListQueryDto } from './dto/video-task-list-query.dto';
import { CreateVideoTaskDto } from './dto/create-video-task.dto';
import { BatchCreateVideoTasksDto } from './dto/batch-create-video-tasks.dto';
import { BatchIdsDto } from './dto/batch-ids.dto';
import { VideoTaskEstimateDto } from './dto/video-task-estimate.dto';
import type {
  VideoTask,
  VideoTaskListQuery,
  VideoTaskEstimateResponse,
  ListResponse,
  VideoTaskStats,
  BatchCreateVideoTasksResponse,
  BatchVideoTaskStatusResponse,
  BatchOperationResponse,
  VideoModelsResponse,
  VideoModelDurationTiersResponse,
  VideoModelDurationBoundsResponse,
} from '@shared/api.interface';

@Controller('api/video-tasks')
@NeedLogin()
export class VideoTasksController {
  constructor(
    private readonly videoTasksService: VideoTasksService,
    private readonly sseManager: VideoTaskSseManager,
  ) {}

  @Can('read', 'VideoProduction')
  @Get('stats')
  async stats(@Req() req: Request): Promise<VideoTaskStats> {
    const { userId } = req.userContext;
    return this.videoTasksService.stats(userId);
  }

  @Can('read', 'VideoProduction')
  @Get()
  async list(
    @Req() req: Request,
    @Query() query: VideoTaskListQueryDto,
  ): Promise<ListResponse<VideoTask>> {
    const { userId } = req.userContext;
    return this.videoTasksService.list(query as VideoTaskListQuery, userId);
  }

  @Can('read', 'VideoProduction')
  @Get('models')
  async getModels(): Promise<VideoModelsResponse> {
    return this.videoTasksService.getModels();
  }

  @Can('read', 'VideoProduction')
  @Get('models/:modelId/duration-tiers')
  async getModelDurationTiers(
    @Param('modelId') modelId: string,
    @Query('displayName') displayName?: string,
  ): Promise<VideoModelDurationTiersResponse> {
    const tiers = this.videoTasksService.getVideoDurationTiers(modelId, displayName);
    return { tiers };
  }

  @Can('read', 'VideoProduction')
  @Get('models/:modelId/duration-bounds')
  async getModelDurationBounds(
    @Param('modelId') modelId: string,
    @Query('displayName') displayName?: string,
  ): Promise<VideoModelDurationBoundsResponse> {
    const bounds = this.videoTasksService.getVideoDurationBounds(modelId, displayName);
    return bounds;
  }

  /**
   * 用户级 SSE：一个连接推送当前用户所有视频任务的状态变更
   * 用于任务列表页实时更新，避免为每个任务单独建立连接
   */
  @Can('read', 'VideoProduction')
  @Get('sse')
  sse(@Req() req: Request, @Res() res: Response): void {
    const { userId } = req.userContext;

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    // 发送 connected 事件
    res.write(`event: connected\ndata: ${JSON.stringify({ userId })}\n\n`);

    this.sseManager.addConnection(userId, res);

    req.on('close', () => {
      this.sseManager.removeConnection(userId, res);
    });
  }

  @Can('read', 'VideoProduction')
  @Get('batch-status')
  async batchStatus(
    @Req() req: Request,
    @Query('taskNos') taskNos?: string,
  ): Promise<BatchVideoTaskStatusResponse> {
    const { userId } = req.userContext;
    const nos = taskNos ? taskNos.split(',').map((s: string) => s.trim()).filter(Boolean) : [];
    return this.videoTasksService.batchStatusByTaskNos(nos, userId);
  }

  @Can('read', 'VideoProduction')
  @Get(':id')
  async detail(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ): Promise<VideoTask> {
    const { userId } = req.userContext;
    return this.videoTasksService.detail(id, userId);
  }

  @Can('create', 'VideoProduction')
  @Post()
  async create(
    @Req() req: Request,
    @Body() dto: CreateVideoTaskDto,
  ): Promise<VideoTask> {
    const { userId } = req.userContext;
    return this.videoTasksService.create(dto, userId);
  }

  @Can('create', 'VideoProduction')
  @Post('batch-create')
  async batchCreate(
    @Req() req: Request,
    @Body() dto: BatchCreateVideoTasksDto,
  ): Promise<BatchCreateVideoTasksResponse> {
    const { userId } = req.userContext;
    return this.videoTasksService.batchCreateVideoTasks(dto, userId);
  }

  @Can('read', 'VideoProduction')
  @Post('estimate')
  async estimate(
    @Body() dto: VideoTaskEstimateDto,
  ): Promise<VideoTaskEstimateResponse> {
    return this.videoTasksService.estimate(dto);
  }

  @Can('update', 'VideoProduction')
  @Post(':id/refresh')
  async refresh(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ): Promise<VideoTask> {
    const { userId } = req.userContext;
    return this.videoTasksService.refresh(id, userId);
  }

  @Can('update', 'VideoProduction')
  @Post(':id/cancel')
  async cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ): Promise<VideoTask> {
    const { userId } = req.userContext;
    return this.videoTasksService.cancel(id, userId);
  }

  @Can('update', 'VideoProduction')
  @Post(':id/retry')
  async retry(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ): Promise<VideoTask> {
    const { userId } = req.userContext;
    return this.videoTasksService.retry(id, userId);
  }

  @Can('update', 'VideoProduction')
  @Post('batch-cancel')
  async batchCancel(
    @Req() req: Request,
    @Body() dto: BatchIdsDto,
  ): Promise<BatchOperationResponse> {
    const { userId } = req.userContext;
    return this.videoTasksService.batchCancel(dto.ids, userId);
  }

  @Can('update', 'VideoProduction')
  @Post('batch-retry')
  async batchRetry(
    @Req() req: Request,
    @Body() dto: BatchIdsDto,
  ): Promise<BatchOperationResponse> {
    const { userId } = req.userContext;
    return this.videoTasksService.batchRetry(dto.ids, userId);
  }

  @Can('delete', 'VideoProduction')
  @Post('batch-delete')
  async batchRemove(
    @Req() req: Request,
    @Body() dto: BatchIdsDto,
  ): Promise<BatchOperationResponse> {
    const { userId } = req.userContext;
    return this.videoTasksService.batchRemove(dto.ids, userId);
  }

  @Can('delete', 'VideoProduction')
  @Delete(':id')
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ): Promise<void> {
    const { userId } = req.userContext;
    return this.videoTasksService.remove(id, userId);
  }

  @Can('update', 'VideoProduction')
  @Post('repair-presigned-urls')
  async repairPresignedUrls(
    @Req() req: Request,
  ): Promise<{ total: number; triggered: number; alreadyPermanent: number }> {
    const { userId } = req.userContext;
    return this.videoTasksService.repairPresignedUrls(userId);
  }

  /**
   * P0-3 批量补救：全表扫描外链图片/视频 URL 并转存到平台永久存储
   * 手动触发，不自动运行
   */
  @Can('update', 'VideoProduction')
  @Post('repair-external-media')
  async repairExternalMedia(@Req() req: Request): Promise<{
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
    const { userId } = req.userContext;
    // userId 保留用于审计/日志，方法内部已按表扫描
    void userId;
    return this.videoTasksService.repairExternalMedia();
  }

  @Can('read', 'VideoProduction')
  @Get(':id/sse')
  sseProgress(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
    @Res() res: Response,
  ): void {
    const { userId } = req.userContext;

    // 设置 SSE 响应头
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    // 发送 connected 事件
    res.write(`event: connected\ndata: ${JSON.stringify({ taskId: id })}\n\n`);

    // 订阅任务状态变更（校验归属）
    void this.sseManager.subscribe(id, userId, res).then((canSub) => {
      // subscribe 内部已处理无权场景（写入 error 事件并 end），这里只处理成功订阅
      // 连接关闭时清理
      req.on('close', () => {
        this.sseManager.unsubscribe(id, res);
      });

      // 立即推送一次当前状态，让前端拿到初始数据
      return this.videoTasksService.detail(id, userId).then((task) => {
        this.sseManager.publish(id, {
          taskId: task.id,
          status: task.status,
          progress: task.status === 'succeeded' ? 100 : 0,
          resultUrl: task.resultUrl,
          thumbnailUrl: task.thumbnailUrl,
          errorMessage: task.errorMessage,
          updatedAt: task.updatedAt,
        });
      }).catch(() => {
        // 任务不存在时忽略，订阅方会收到初始 empty 状态
      });
    });
  }
}
