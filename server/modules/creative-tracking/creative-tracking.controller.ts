import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Query,
  Body,
  Req,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { NeedLogin, Can } from '@server/selfhosted/platform.module';
import type { Request } from 'express';
import { CreativeTrackingService } from './creative-tracking.service';

interface UploadedVideoFile {
  fieldname: string;
  originalname: string;
  encoding: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}
import {
  CreatorListQueryDto,
  CreateCreatorBodyDto,
  UpdateCreatorBodyDto,
  ToggleCreatorDto,
  BatchUpsertCreatorsBodyDto,
} from './dto/creator.dto';
import {
  CreativeVideoListQueryDto,
  ImportVideosBodyDto,
  BatchAnalyzeBodyDto,
  RunListQueryDto,
} from './dto/video.dto';
import { AnalyzeVideoBodyDto } from './dto/analyze-video.dto';

@Controller('api/creative-tracking')
@NeedLogin()
export class CreativeTrackingController {
  constructor(private readonly service: CreativeTrackingService) {}

  // ========== Creator CRUD ==========

  @Get('creators')
  async listCreators(
    @Query() query: CreatorListQueryDto,
  ) {
    return this.service.listCreators(query);
  }

  @Get('creators/:id')
  async getCreator(@Param('id') id: string) {
    return this.service.getCreator(id);
  }

  @Post('creators')
  async createCreator(
    @Body() dto: CreateCreatorBodyDto,
    @Req() req: Request,
  ) {
    const { userId } = req.userContext;
    return this.service.createCreator(dto, userId);
  }

  @Patch('creators/:id')
  async updateCreator(
    @Param('id') id: string,
    @Body() dto: UpdateCreatorBodyDto,
    @Req() req: Request,
  ) {
    const { userId } = req.userContext;
    return this.service.updateCreator(id, dto, userId);
  }

  @Patch('creators/:id/toggle')
  async toggleCreator(
    @Param('id') id: string,
    @Body() body: ToggleCreatorDto,
    @Req() req: Request,
  ) {
    const { userId } = req.userContext;
    return this.service.toggleCreator(id, body.isEnabled, userId);
  }

  @Can('delete', 'CreativeTracking')
  @Delete('creators/:id')
  async deleteCreator(
    @Param('id') id: string,
    @Req() req: Request,
  ) {
    const { userId } = req.userContext;
    await this.service.deleteCreator(id, userId);
    return { success: true };
  }

  @Post('creators/batch-upsert')
  async batchUpsertCreators(
    @Body() dto: BatchUpsertCreatorsBodyDto,
    @Req() req: Request,
  ) {
    const { userId } = req.userContext;
    return this.service.batchUpsertCreators(dto.items, userId);
  }

  // ========== Video Import ==========

  @Post('videos/import-urls')
  async importVideosByUrl(
    @Body() dto: ImportVideosBodyDto,
    @Req() req: Request,
  ) {
    const { userId } = req.userContext;
    return this.service.importVideosByUrl(
      dto.urls,
      dto.creatorId,
      dto.platform,
      userId,
    );
  }

  @Post('videos/upload')
  @UseInterceptors(FileInterceptor('file'))
  async uploadVideo(
    @UploadedFile() file: UploadedVideoFile,
    @Query('creatorId') creatorId?: string,
    @Query('duration') duration?: string,
    @Req() req?: Request,
  ) {
    if (!file) {
      throw new BadRequestException('请上传视频文件');
    }
    const userId = req?.userContext?.userId || '';
    const durNum = duration ? Number(duration) : 0;
    return this.service.uploadVideo(
      file.buffer,
      file.originalname,
      file.mimetype,
      creatorId,
      userId,
      isFinite(durNum) && durNum > 0 ? durNum : 0,
    );
  }

  @Post('upload-local')
  @UseInterceptors(FileInterceptor('file'))
  async uploadLocalVideo(
    @UploadedFile() file: UploadedVideoFile,
    @Body('platform') platform: string,
    @Body('platformVideoId') platformVideoId: string,
    @Body('creatorAccountId') creatorAccountId: string | undefined,
    @Req() req: Request,
    @Body('duration') duration?: string,
  ) {
    if (!file) {
      throw new BadRequestException('请上传视频文件');
    }
    const { userId } = req.userContext;
    const durNum = duration ? Number(duration) : 0;
    return this.service.uploadLocalVideo(
      file.buffer,
      file.originalname,
      file.mimetype,
      platform as 'douyin' | 'tiktok' | 'xhs' | 'instagram' | 'other',
      platformVideoId,
      creatorAccountId,
      userId,
      isFinite(durNum) && durNum > 0 ? durNum : 0,
    );
  }

  // ========== Video List / Detail ==========

  @Get('videos')
  async listVideos(@Query() query: CreativeVideoListQueryDto) {
    return this.service.listVideos(query);
  }

  @Get('videos/:id')
  async getVideo(@Param('id') id: string) {
    return this.service.getVideo(id);
  }

  @Post('videos/:id/analyze')
  async analyzeVideo(
    @Param('id') id: string,
    @Body() body: AnalyzeVideoBodyDto,
    @Req() req: Request,
  ) {
    const { userId } = req.userContext;
    return this.service.triggerAnalyze(id, userId, {
      asrModel: body.modelOverrides?.asr,
      videoUnderstandingModel: body.modelOverrides?.videoUnderstanding,
      scriptModel: body.modelOverrides?.scriptGeneration,
    });
  }

  @Post('videos/batch-analyze')
  async batchAnalyze(
    @Body() dto: BatchAnalyzeBodyDto,
    @Req() req: Request,
  ) {
    const { userId } = req.userContext;
    return this.service.batchAnalyze(dto.ids, userId, {
      asrModel: dto.modelOverrides?.asr,
      videoUnderstandingModel: dto.modelOverrides?.videoUnderstanding,
      scriptModel: dto.modelOverrides?.scriptGeneration,
    });
  }

  @Post('videos/:id/retry')
  async retryVideo(
    @Param('id') id: string,
    @Body() body: AnalyzeVideoBodyDto,
    @Req() req: Request,
  ) {
    const { userId } = req.userContext;
    return this.service.retryAnalyze(id, userId, {
      asrModel: body.modelOverrides?.asr,
      videoUnderstandingModel: body.modelOverrides?.videoUnderstanding,
      scriptModel: body.modelOverrides?.scriptGeneration,
    });
  }

  @Can('delete', 'CreativeTracking')
  @Delete('videos/:id')
  async deleteVideo(
    @Param('id') id: string,
    @Req() req: Request,
  ) {
    const { userId } = req.userContext;
    await this.service.deleteVideo(id, userId);
    return { success: true };
  }

  // ========== Runs ==========

  @Get('runs')
  async listRuns(@Query() query: RunListQueryDto) {
    return this.service.listRuns(query);
  }

  @Get('runs/:id')
  async getRun(@Param('id') id: string) {
    return this.service.getRun(id);
  }

  @Post('runs/run-daily')
  async runDaily(@Req() req: Request) {
    const { userId } = req.userContext;
    return this.service.runDaily(userId);
  }

  @Post('run-daily')
  async triggerRunDaily(@Req() req: Request) {
    const { userId } = req.userContext;
    return this.service.runDaily(userId);
  }
}
