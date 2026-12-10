import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { Can, NeedLogin } from '@server/selfhosted/platform.module';
import type { Request } from 'express';
import { ApiConfigsService } from './api-configs.service';
import { CreateApiConfigDto } from './dto/create-api-config.dto';
import { UpdateApiConfigDto } from './dto/update-api-config.dto';
import { TestConnectionDto } from './dto/test-connection.dto';
import { ProbeVideoDto } from './dto/probe-video.dto';
import { TestTtsDto } from './dto/test-tts.dto';
import { UpdateModelDisplayNameDto } from './dto/update-model-display-name.dto';
import { UpdateModelCapabilityTypesDto } from './dto/update-model-capability-types.dto';
import type {
  ApiConfig,
  CustomModel,
  ListResponse,
  ModelCapability,
  ModelSyncResult,
  TestConnectionResponse,
} from '@shared/api.interface';

@Controller('api/api-configs')
export class ApiConfigsController {
  constructor(private readonly apiConfigsService: ApiConfigsService) {}

  @NeedLogin()
  @Can('read', 'ApiConfig')
  @Get()
  async findAll(): Promise<ListResponse<ApiConfig>> {
    return this.apiConfigsService.findAll();
  }

  @NeedLogin()
  @Can('update', 'ApiConfig')
  @Post(':id/test-connection')
  async testConnection(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() dto: TestConnectionDto,
  ): Promise<TestConnectionResponse> {
    const { userId } = req.userContext;
    return this.apiConfigsService.testConnection(
      id,
      userId,
      dto.capability as ModelCapability | undefined,
      dto.model,
    );
  }

  @NeedLogin()
  @Can('update', 'ApiConfig')
  @Post(':id/refresh-models')
  async refreshModels(
    @Req() req: Request,
    @Param('id') id: string,
  ): Promise<ModelSyncResult> {
    const { userId } = req.userContext;
    return this.apiConfigsService.refreshModels(id, userId);
  }

  @NeedLogin()
  @Can('update', 'ApiConfig')
  @Post(':id/probe-video')
  async probeVideoEndpoint(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() dto: ProbeVideoDto,
    @Query('resolution') resolution?: string,
  ): Promise<unknown> {
    const { userId } = req.userContext;
    return this.apiConfigsService.probeVideoEndpoint(id, dto.model, resolution);
  }

  @NeedLogin()
  @Can('update', 'ApiConfig')
  @Post(':id/raw-models')
  async getRawModels(@Req() req: Request, @Param('id') id: string): Promise<unknown> {
    const { userId } = req.userContext;
    return this.apiConfigsService.getRawModels(id, userId);
  }

  @NeedLogin()
  @Can('update', 'ApiConfig')
  @Post(':id/test-tts')
  async testTts(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() dto: TestTtsDto,
  ): Promise<unknown> {
    const { userId } = req.userContext;
    return this.apiConfigsService.testTts(id, dto.model, dto.text, dto.voice);
  }

  @NeedLogin()
  @Can('update', 'ApiConfig')
  @Patch(':id/models/:modelId/display-name')
  async updateModelDisplayName(
    @Req() req: Request,
    @Param('id') id: string,
    @Param('modelId') modelId: string,
    @Body() dto: UpdateModelDisplayNameDto,
  ): Promise<{ success: true; displayName: string | null }> {
    const { userId } = req.userContext;
    return this.apiConfigsService.updateModelDisplayName(id, modelId, dto.displayName, userId);
  }

  @NeedLogin()
  @Can('update', 'ApiConfig')
  @Patch(':id/models/:modelId/capability-types')
  async updateModelCapabilityTypes(
    @Req() req: Request,
    @Param('id') id: string,
    @Param('modelId') modelId: string,
    @Body() dto: UpdateModelCapabilityTypesDto,
  ): Promise<{ success: true; capabilityTypes: ModelCapability[]; previousCapabilityTypes: ModelCapability[] }> {
    const { userId } = req.userContext;
    return this.apiConfigsService.updateModelCapabilityTypes(id, modelId, dto.capabilityTypes, userId);
  }

  @NeedLogin()
  @Can('read', 'ApiConfig')
  @Get(':id/video-status/:taskId')
  async checkVideoStatus(
    @Param('id') id: string,
    @Param('taskId') taskId: string,
  ): Promise<unknown> {
    return this.apiConfigsService.checkVideoStatus(id, taskId);
  }

  @NeedLogin()
  @Can('read', 'ApiConfig')
  @Get(':id')
  async findOne(@Param('id') id: string): Promise<ApiConfig> {
    return this.apiConfigsService.findOne(id);
  }

  @NeedLogin()
  @Can('read', 'ApiConfig')
  @Get(':id/models')
  async listModels(@Param('id') id: string): Promise<CustomModel[]> {
    return this.apiConfigsService.listModels(id);
  }

  @NeedLogin()
  @Can('read', 'ApiConfig')
  @Get(':id/balance')
  async getBalance(
    @Param('id') id: string,
  ): Promise<{ success: boolean; message: string; balance?: string; details?: Record<string, string | number> }> {
    return this.apiConfigsService.getBalance(id);
  }

  @NeedLogin()
  @Can('create', 'ApiConfig')
  @Post()
  async create(
    @Req() req: Request,
    @Body() dto: CreateApiConfigDto,
  ): Promise<ApiConfig> {
    const { userId } = req.userContext;
    return this.apiConfigsService.create(dto, userId);
  }

  @NeedLogin()
  @Can('update', 'ApiConfig')
  @Patch(':id')
  async update(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() dto: UpdateApiConfigDto,
  ): Promise<ApiConfig> {
    const { userId } = req.userContext;
    return this.apiConfigsService.update(id, dto, userId);
  }

  @NeedLogin()
  @Can('read', 'ApiConfig')
  @Get(':id/delete-check')
  async checkDeleteReferences(
    @Param('id') id: string,
  ): Promise<{ primaryBindings: number; fallbackBindings: number; total: number; bindingTypes: string[] }> {
    return this.apiConfigsService.checkDeleteReferences(id);
  }

  @NeedLogin()
  @Can('delete', 'ApiConfig')
  @Delete(':id')
  async remove(@Req() req: Request, @Param('id') id: string): Promise<{ success: true }> {
    const { userId } = req.userContext;
    return this.apiConfigsService.remove(id, userId);
  }
}
