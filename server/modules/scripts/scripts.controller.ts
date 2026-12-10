import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Logger,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request } from 'express';
import { NeedLogin, Can } from '@server/selfhosted/platform.module';

interface UploadedVideoFile {
  fieldname: string;
  originalname: string;
  encoding: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}
import { ScriptsService } from './scripts.service';
import { ScriptCategoryFitService } from './script-category-fit.service';
import { CreateScriptDto } from './dto/create-script.dto';
import { UpdateScriptDto } from './dto/update-script.dto';
import type { Script, ScriptListItem, ListResponse, GenerateScriptResponse, AnalyzeVideoAndMatchResponse, BatchGenerateScriptResponse, BatchGenerateScriptsResponse, GenerateStoryboardImageResponse, GenerateTtsResponse, BatchGenerateTtsResponse, VideoAnalysisStructure, ViralRecreationTask, StartViralRecreationResponse, UploadVideoResponse, BatchLocalizeStartResponse, BatchLocalizeStatusResponse, FillChineseTranslationStartResponse, MatchScriptResponse, StoryboardStartResponse, StoryboardStatusResponse, ScriptFitListResponse } from '@shared/api.interface';
import { GenerateScriptDto } from './dto/generate-script.dto';
import { AnalyzeVideoDto } from './dto/analyze-video.dto';
import { BatchGenerateScriptDto } from './dto/batch-generate-script.dto';
import { BatchGenerateScriptsDto } from './dto/batch-generate-scripts.dto';
import { BatchFromVideoDto } from './dto/batch-from-video.dto';
import { GenerateStoryboardImageDto } from './dto/generate-storyboard-image.dto';
import { GenerateStoryboardBatchDto } from './dto/generate-storyboard-batch.dto';
import { GenerateTtsDto } from './dto/generate-tts.dto';
import { StartViralRecreationDto } from './dto/start-viral-recreation.dto';
import { MatchScriptDto } from './dto/match-script.dto';
import { ListScriptsDto } from './dto/list-scripts.dto';
import { BatchLocalizeVietnameseDto } from './dto/batch-localize-vietnamese.dto';
import { FitListDto } from './dto/fit-list.dto';
import { FissionScriptDto } from './dto/fission-script.dto';
import { GeneratePublishCopyDto } from './dto/generate-publish-copy.dto';
import { normalizeVideoAnalysisStructure } from '@server/common/normalize/jsonb-normalize';

@Controller('api/scripts')
export class ScriptsController {
  private readonly logger = new Logger(ScriptsController.name);

  constructor(
    private readonly scriptsService: ScriptsService,
    private readonly scriptCategoryFitService: ScriptCategoryFitService,
  ) {}

  @NeedLogin()
  @Can('read', 'Script')
  @Get()
  async findAll(
    @Req() req: Request,
    @Query() query: ListScriptsDto,
  ): Promise<ListResponse<ScriptListItem>> {
    const { userId } = req.userContext;
    const pageNum = query.page ?? 1;
    const size = query.pageSize ? Math.min(100, query.pageSize) : 50;
    const minDur = query.minDuration && query.minDuration > 0 ? query.minDuration : undefined;
    const maxDur = query.maxDuration && query.maxDuration > 0 ? query.maxDuration : undefined;
    return this.scriptsService.findAll({
      category: query.category,
      market: query.market,
      quality: query.quality,
      source: query.source,
      hookType: query.hookType,
      keyword: query.keyword,
      minDuration: minDur,
      maxDuration: maxDur,
      page: pageNum,
      pageSize: size,
      userId,
    });
  }

  @NeedLogin()
  @Can('read', 'Script')
  @Get('categories')
  async getCategories(@Req() req: Request): Promise<{ items: string[] }> {
    const { userId } = req.userContext;
    const items = await this.scriptsService.getCategories(userId);
    return { items };
  }

  @NeedLogin()
  @Can('create', 'Script')
  @Post()
  async create(
    @Req() req: Request,
    @Body() dto: CreateScriptDto,
  ): Promise<Script> {
    const { userId } = req.userContext;
    return this.scriptsService.create(dto, userId);
  }

  @NeedLogin()
  @Can('read', 'Script')
  @Post('match')
  async matchScript(
    @Req() req: Request,
    @Body() dto: MatchScriptDto,
  ): Promise<MatchScriptResponse> {
    const { userId } = req.userContext;
    return this.scriptsService.matchScript({
      productCode: dto.productCode,
      market: dto.market,
      characterId: dto.characterId,
      userId,
    });
  }

  @NeedLogin()
  @Can('create', 'Script')
  @Post('generate')
  async generateScript(
    @Req() req: Request,
    @Body() dto: GenerateScriptDto,
  ): Promise<GenerateScriptResponse> {
    const { userId } = req.userContext;
    return this.scriptsService.generateScript(dto.productId, dto.additionalRequirements, userId, dto.characterId, dto.market);
  }

  @NeedLogin()
  @Can('create', 'Script')
  @Post('batch-generate')
  async batchGenerateScript(
    @Req() req: Request,
    @Body() dto: BatchGenerateScriptDto,
  ): Promise<BatchGenerateScriptResponse> {
    const { userId } = req.userContext;
    return this.scriptsService.batchGenerateScript(dto.productIds, dto.referenceVideoUrl, userId, dto.analysisStructure);
  }

  @NeedLogin()
  @Can('create', 'Script')
  @Post('batch-generate-scripts')
  async batchGenerateScripts(
    @Req() req: Request,
    @Body() dto: BatchGenerateScriptsDto,
  ): Promise<BatchGenerateScriptsResponse> {
    const { userId } = req.userContext;
    return this.scriptsService.batchGenerateScriptsByProducts(
      dto.productIds,
      dto.additionalRequirements,
      userId,
      dto.characterId,
      dto.market,
    );
  }

  @NeedLogin()
  @Can('create', 'Script')
  @Post('upload-video')
  @UseInterceptors(
    FileInterceptor('video', {
      limits: { fileSize: 100 * 1024 * 1024 },
      fileFilter: (_req, file, cb) => {
        const allowedMimeTypes = /^video\//;
        if (allowedMimeTypes.test(file.mimetype)) {
          cb(null, true);
        } else {
          cb(new BadRequestException('仅支持视频文件'), false);
        }
      },
    }),
  )
  async uploadVideo(
    @Req() req: Request,
    @UploadedFile() file: UploadedVideoFile,
  ): Promise<UploadVideoResponse> {
    if (!file) {
      throw new BadRequestException('请上传视频文件');
    }
    const { userId } = req.userContext;
    return this.scriptsService.uploadVideo(file, userId);
  }

  @NeedLogin()
  @Can('read', 'Script')
  @Post('analyze-video')
  async analyzeVideo(
    @Req() req: Request,
    @Body() dto: AnalyzeVideoDto,
  ): Promise<AnalyzeVideoAndMatchResponse> {
    const { userId } = req.userContext;
    return this.scriptsService.analyzeVideo(dto.videoUrl, dto.videoFilePath, userId);
  }

  @NeedLogin()
  @Can('create', 'Script')
  @Post('batch-from-video')
  async batchFromVideo(
    @Req() req: Request,
    @Body() dto: BatchFromVideoDto,
  ): Promise<BatchGenerateScriptResponse> {
    const { userId } = req.userContext;
    return this.scriptsService.batchAdaptFromVideo(
      dto.productIds,
      normalizeVideoAnalysisStructure(dto.analysisStructure),
      userId,
      dto.referenceVideoUrl,
    );
  }

  @NeedLogin()
  @Can('update', 'Script')
  @Post('fill-chinese-translation')
  async fillChineseTranslation(
    @Req() req: Request,
  ): Promise<FillChineseTranslationStartResponse> {
    const { userId } = req.userContext;
    const result = this.scriptsService.startFillChineseTranslation(userId);
    return result;
  }

  @NeedLogin()
  @Can('read', 'Script')
  @Get('fill-chinese-status/:taskId')
  async getFillChineseStatus(
    @Param('taskId') taskId: string,
  ): Promise<BatchLocalizeStatusResponse> {
    const state = this.scriptsService.getFillChineseTranslationStatus(taskId);
    if (!state) {
      return {
        taskId,
        status: 'failed',
        total: 0,
        completed: 0,
        failed: 0,
        errors: [{ scriptId: '', message: '任务不存在或已过期' }],
      };
    }
    return state;
  }

  @NeedLogin()
  @Can('create', 'Script')
  @Post('viral-recreation/start')
  async startViralRecreation(
    @Req() req: Request,
    @Body() dto: StartViralRecreationDto,
  ): Promise<StartViralRecreationResponse> {
    const { userId } = req.userContext;
    return this.scriptsService.startViralRecreation(
      dto.videoUrl,
      dto.videoFilePath,
      userId,
    );
  }

  @NeedLogin()
  @Can('read', 'Script')
  @Get('viral-recreation/:id')
  async getViralRecreation(
    @Param('id') id: string,
  ): Promise<ViralRecreationTask> {
    return this.scriptsService.getViralRecreationTask(id);
  }

  @NeedLogin()
  @Can('update', 'Script')
  @Post('batch-localize-vietnamese')
  async batchLocalizeVietnamese(
    @Req() req: Request,
    @Body() dto: BatchLocalizeVietnameseDto,
  ): Promise<BatchLocalizeStartResponse> {
    const { userId } = req.userContext;
    const ids = Array.isArray(dto.scriptIds) && dto.scriptIds.length > 0
      ? dto.scriptIds
      : undefined;
    // 未传 scriptIds 时走老逻辑：翻译全部非越南语脚本
    if (!ids) {
      const allResult = await this.scriptsService.batchLocalizeToVietnamese(userId);
      return { taskId: '', total: allResult.total };
    }
    const result = this.scriptsService.startBatchLocalizeVietnamese(ids, userId);
    return result;
  }

  @NeedLogin()
  @Can('read', 'Script')
  @Get('batch-localize-status/:taskId')
  async getBatchLocalizeStatus(
    @Param('taskId') taskId: string,
  ): Promise<BatchLocalizeStatusResponse> {
    const state = this.scriptsService.getBatchLocalizeStatus(taskId);
    if (!state) {
      return {
        taskId,
        status: 'failed',
        total: 0,
        completed: 0,
        failed: 0,
        errors: [{ scriptId: '', message: '任务不存在或已过期' }],
      };
    }
    return state;
  }

  @NeedLogin()
  @Can('create', 'Script')
  @Post('batch-enrich')
  async batchEnrich(@Req() req: Request) {
    const { userId } = req.userContext;
    return this.scriptsService.startBatchEnrich(userId);
  }

  @NeedLogin()
  @Can('read', 'Script')
  @Get('batch-enrich-status/:taskId')
  async getBatchEnrichStatus(
    @Param('taskId') taskId: string,
  ) {
    const state = this.scriptsService.getBatchEnrichStatus(taskId);
    if (!state) {
      return {
        taskId,
        status: 'failed',
        total: 0,
        completed: 0,
        failed: 0,
        errors: [{ scriptId: '', message: '任务不存在或已过期' }],
      };
    }
    return state;
  }

  @NeedLogin()
  @Can('create', 'Script')
  @Post('batch-analyze-category')
  async batchAnalyzeCategory() {
    return this.scriptCategoryFitService.startBackfillTask(10);
  }

  @NeedLogin()
  @Can('read', 'Script')
  @Get('batch-analyze-category-status/:taskId')
  async getBatchAnalyzeCategoryStatus(@Param('taskId') taskId: string) {
    const state = this.scriptCategoryFitService.getBackfillStatus(taskId);
    if (!state) {
      return {
        taskId,
        status: 'failed',
        total: 0,
        success: 0,
        failed: 0,
        skipped: 0,
        failedItems: [{ id: '', message: '任务不存在或已过期' }],
      };
    }
    return state;
  }

  @NeedLogin()
  @Can('create', 'Script')
  @Post('fission')
  async fission(
    @Req() req: Request,
    @Body() dto: FissionScriptDto,
  ) {
    const { userId } = req.userContext;
    return this.scriptsService.fission(dto, userId);
  }

  @NeedLogin()
  @Can('update', 'Script')
  @Post('publish-copy')
  async generatePublishCopy(
    @Req() req: Request,
    @Body() dto: GeneratePublishCopyDto,
  ) {
    const { userId } = req.userContext;
    return this.scriptsService.generatePublishCopy(dto.scriptIds, userId, dto.market);
  }

  // ---- :id 动态路由（必须放在最后） ----

  @NeedLogin()
  @Can('read', 'Script')
  @Post('fit-list')
  async fitList(
    @Req() req: Request,
    @Body() dto: FitListDto,
  ): Promise<ScriptFitListResponse> {
    const { userId } = req.userContext;
    return this.scriptsService.fitList({
      category: dto.category,
      mainCategory: dto.mainCategory,
      sellingPoints: dto.sellingPoints,
      market: dto.market,
      limit: dto.limit,
      userId,
    });
  }

  @NeedLogin()
  @Can('read', 'Script')
  @Get(':id')
  async findOne(
    @Req() req: Request,
    @Param('id') id: string,
  ): Promise<Script> {
    const { userId } = req.userContext;
    return this.scriptsService.findOne(id, userId);
  }

  @NeedLogin()
  @Can('update', 'Script')
  @Patch(':id')
  async update(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() dto: UpdateScriptDto,
  ): Promise<Script> {
    const { userId } = req.userContext;
    return this.scriptsService.update(id, dto, userId);
  }

  @NeedLogin()
  @Can('delete', 'Script')
  @Delete(':id')
  async remove(@Req() req: Request, @Param('id') id: string): Promise<{ success: true }> {
    const { userId } = req.userContext;
    return this.scriptsService.remove(id, userId);
  }

  @NeedLogin()
  @Can('create', 'Script')
  @Post(':id/storyboard-image')
  async generateStoryboardImage(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() dto: GenerateStoryboardImageDto,
  ): Promise<GenerateStoryboardImageResponse> {
    const { userId } = req.userContext;
    return this.scriptsService.generateStoryboardImage(
      id,
      dto.shotIndex,
      userId,
      dto.getResolvedProductCode(),
      dto.characterId,
      dto.model,
      dto.size,
    );
  }

  @NeedLogin()
  @Can('create', 'Script')
  @Post(':id/storyboard-batch')
  async startStoryboardBatch(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() dto: GenerateStoryboardBatchDto,
  ): Promise<StoryboardStartResponse> {
    const { userId } = req.userContext;
    return this.scriptsService.startStoryboardGeneration(id, userId, {
      shotNos: dto.shotNos,
      productCode: dto.getResolvedProductCode(),
      characterId: dto.characterId,
      model: dto.model,
      size: dto.size,
    });
  }

  @NeedLogin()
  @Can('read', 'Script')
  @Get(':id/storyboard-status')
  async getStoryboardStatus(
    @Param('id') id: string,
  ): Promise<StoryboardStatusResponse> {
    return this.scriptsService.getStoryboardStatus(id);
  }

  @NeedLogin()
  @Can('create', 'Script')
  @Post(':id/tts')
  async generateTts(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() dto: GenerateTtsDto,
  ): Promise<GenerateTtsResponse> {
    const { userId } = req.userContext;
    return this.scriptsService.generateTtsAudio(id, userId, {
      shotIndex: dto.shotIndex,
      language: dto.language,
      voice: dto.voice,
      model: dto.model,
    });
  }

  @NeedLogin()
  @Can('create', 'Script')
  @Post(':id/tts/batch')
  async batchGenerateTts(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() dto: GenerateTtsDto,
  ): Promise<BatchGenerateTtsResponse> {
    const { userId } = req.userContext;
    return this.scriptsService.batchGenerateTts(id, userId, {
      language: dto.language,
      voice: dto.voice,
      model: dto.model,
    });
  }
}
