import {
  Controller,
  Get,
  Post,
  Delete,
  Patch,
  Body,
  Param,
  Query,
  Req,
  ParseUUIDPipe,
} from '@nestjs/common';
import { Can, NeedLogin } from '@server/selfhosted/platform.module';
import { FinalVideosCrudService } from './final-videos-crud.service';
import { FinalVideosRendererService } from './final-videos-renderer.service';
import { FinalVideosCoverService } from './final-videos-cover.service';
import { FinalVideosFrameExtractorService } from './final-videos-frame-extractor.service';
import { FinalVideoListQueryDto } from './dto/final-video-list-query.dto';
import { CreateFinalVideoDto } from './dto/create-final-video.dto';
import { UpdateFinalVideoDraftConfigDto } from './dto/update-final-video-draft-config.dto';
import { UploadCoverDto } from './dto/upload-cover.dto';
import { SelectCoverFrameDto } from './dto/select-cover-frame.dto';
import type {
  FinalVideo,
  FinalVideoListQuery,
  ListResponse,
  CoverFrameExtractResponse,
  CoverFrameListResponse,
} from '@shared/api.interface';
import type { Request } from 'express';

@Controller('api/final-videos')
@NeedLogin()
export class FinalVideosController {
  constructor(
    private readonly crudService: FinalVideosCrudService,
    private readonly rendererService: FinalVideosRendererService,
    private readonly coverService: FinalVideosCoverService,
    private readonly frameExtractorService: FinalVideosFrameExtractorService,
  ) {}

  @Can('read', 'FinalVideo')
  @Get()
  async list(
    @Req() req: Request,
    @Query() query: FinalVideoListQueryDto,
  ): Promise<ListResponse<FinalVideo>> {
    const { userId } = req.userContext;
    return this.crudService.list(query as FinalVideoListQuery, userId);
  }

  @Can('read', 'FinalVideo')
  @Get('by-script/:scriptCode')
  async getByScriptCode(
    @Param('scriptCode') scriptCode: string,
    @Req() req: Request,
  ): Promise<FinalVideo | null> {
    const { userId } = req.userContext;
    return this.crudService.getByScriptCode(scriptCode, userId);
  }

  @Can('read', 'FinalVideo')
  @Get('render-queue-status')
  async getRenderQueueStatus(): Promise<{
    running: number;
    queued: number;
    maxConcurrency: number;
    maxQueueSize: number;
  }> {
    return this.rendererService.getRenderQueueStatus();
  }

  @Can('read', 'FinalVideo')
  @Get(':id')
  async detail(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ): Promise<FinalVideo> {
    const { userId } = req.userContext;
    return this.crudService.detail(id, userId);
  }

  @Can('create', 'FinalVideo')
  @Post()
  async create(
    @Req() req: Request,
    @Body() dto: CreateFinalVideoDto,
  ): Promise<FinalVideo> {
    const { userId } = req.userContext;
    const record = await this.crudService.create(dto, userId);
    // 异步执行渲染
    void this.rendererService.processTask(record.id, userId);
    return record;
  }

  @Can('update', 'FinalVideo')
  @Patch(':id/draft-config')
  async updateDraftConfig(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
    @Body() dto: UpdateFinalVideoDraftConfigDto,
  ): Promise<FinalVideo> {
    const { userId } = req.userContext;
    return this.crudService.updateDraftConfig(id, dto, userId);
  }

  @Can('update', 'FinalVideo')
  @Post(':id/retry')
  async retry(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ): Promise<FinalVideo> {
    const { userId } = req.userContext;
    const record = await this.crudService.retry(id, userId);
    void this.rendererService.processTask(id, userId);
    return record;
  }

  @Can('update', 'FinalVideo')
  @Post(':id/cancel')
  async cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ): Promise<FinalVideo> {
    const { userId } = req.userContext;
    // 先取消正在进行的渲染进程
    this.rendererService.cancelRender(id);
    return this.crudService.cancel(id, userId);
  }

  @Can('delete', 'FinalVideo')
  @Delete(':id')
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ): Promise<void> {
    const { userId } = req.userContext;
    return this.crudService.remove(id, userId);
  }

  // ====== 封面管理 ======

  @Can('read', 'FinalVideo')
  @Get(':id/cover')
  async getCover(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<{
    coverType: 'auto' | 'custom' | 'ai';
    coverCustomUrl: string;
    coverAiText: string;
  }> {
    return this.coverService.getCoverInfo(id);
  }

  @Can('update', 'FinalVideo')
  @Post(':id/generate-cover')
  async generateCover(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ): Promise<{ coverUrl: string; coverText: string }> {
    const { userId } = req.userContext;
    return this.coverService.generateCover(id, userId);
  }

  @Can('update', 'FinalVideo')
  @Post(':id/upload-cover')
  async uploadCover(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UploadCoverDto,
    @Req() req: Request,
  ): Promise<void> {
    const { userId } = req.userContext;
    return this.coverService.uploadCover(id, dto.coverUrl, userId);
  }

  // ====== 封面优质帧抽取 ======

  @Can('update', 'FinalVideo')
  @Post(':id/extract-cover-frames')
  async extractCoverFrames(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ): Promise<CoverFrameExtractResponse> {
    const { userId } = req.userContext;
    return this.frameExtractorService.extractCoverFrames(id, userId);
  }

  @Can('read', 'FinalVideo')
  @Get(':id/cover-frames')
  async getCoverFrames(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<CoverFrameListResponse> {
    return this.frameExtractorService.listCoverFrames(id);
  }

  @Can('update', 'FinalVideo')
  @Post(':id/select-cover-frame')
  async selectCoverFrame(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SelectCoverFrameDto,
    @Req() req: Request,
  ): Promise<{ selectedId: string }> {
    const { userId } = req.userContext;
    return this.frameExtractorService.selectCoverFrame(id, dto.frameId, userId);
  }
}
