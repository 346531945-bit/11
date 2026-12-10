import {
  Controller,
  Get,
  Post,
  Delete,
  Body,
  Param,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Can, NeedLogin } from '@server/selfhosted/platform.module';
import { ViralRecreationService } from './viral-recreation.service';
import { CreateViralRecreationDto } from './dto/create-viral-recreation.dto';
import { GenerateScriptDto } from './dto/generate-script.dto';
import { CreateVideoTaskDto } from './dto/create-video-task.dto';
import { AnalyzeTaskDto } from './dto/analyze-task.dto';
import { ViralRecreationListQueryDto } from './dto/list-query.dto';
import type { ViralRecreationTask } from '@shared/api.interface';

@Controller('api/viral-recreation')
@NeedLogin()
export class ViralRecreationController {
  constructor(
    private readonly viralRecreationService: ViralRecreationService,
  ) {}

  @Can('read', 'VideoProduction')
  @Get()
  async list(
    @Req() req: { userContext: { userId: string } },
    @Query() query: ViralRecreationListQueryDto,
  ) {
    const { userId } = req.userContext;
    return this.viralRecreationService.list(userId, query);
  }

  @Can('read', 'VideoProduction')
  @Get(':id')
  async findOne(
    @Req() req: { userContext: { userId: string } },
    @Param('id') id: string,
  ): Promise<ViralRecreationTask> {
    const { userId } = req.userContext;
    return this.viralRecreationService.findOne(id, userId);
  }

  @Can('create', 'VideoProduction')
  @Post()
  async create(
    @Req() req: { userContext: { userId: string } },
    @Body() dto: CreateViralRecreationDto,
  ): Promise<ViralRecreationTask> {
    const { userId } = req.userContext;
    return this.viralRecreationService.createTask(
      dto.videoUrl || '',
      dto.videoFilePath || '',
      userId,
      dto.market,
      dto.duration,
    );
  }

  @Can('update', 'VideoProduction')
  @Post(':id/analyze')
  async analyze(
    @Req() req: { userContext: { userId: string } },
    @Param('id') id: string,
    @Body() dto: AnalyzeTaskDto,
  ): Promise<ViralRecreationTask> {
    const { userId } = req.userContext;
    return this.viralRecreationService.analyze(id, userId, {
      asrModel: dto.modelOverrides?.asr,
      videoUnderstandingModel: dto.modelOverrides?.videoUnderstanding,
      scriptModel: dto.modelOverrides?.scriptGeneration,
    });
  }

  @Can('update', 'VideoProduction')
  @Post(':id/generate-script')
  async generateScript(
    @Req() req: { userContext: { userId: string } },
    @Param('id') id: string,
    @Body() dto: GenerateScriptDto,
  ): Promise<ViralRecreationTask> {
    const { userId } = req.userContext;
    return this.viralRecreationService.generateScriptFromTask(
      id,
      dto.productId,
      userId,
      dto.market,
    );
  }

  @Can('create', 'VideoProduction')
  @Post(':id/create-video')
  async createVideoTask(
    @Req() req: { userContext: { userId: string } },
    @Param('id') id: string,
    @Body() dto: CreateVideoTaskDto,
  ) {
    const { userId } = req.userContext;
    return this.viralRecreationService.createVideoTask(
      id,
      dto.productId,
      userId,
      dto.resolution,
    );
  }

  @Can('delete', 'ViralRecreation')
  @Delete(':id')
  async remove(
    @Param('id') id: string,
    @Req() req: { userContext: { userId: string } },
  ): Promise<{ success: true }> {
    const { userId } = req.userContext;
    return this.viralRecreationService.remove(id, userId);
  }
}
