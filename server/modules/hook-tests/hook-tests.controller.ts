/* eslint-disable @darraghor/nestjs-typed/injectable-should-be-provided */
import {
  Controller,
  Post,
  Get,
  Delete,
  Patch,
  Body,
  Param,
  Query,
  Req,
} from '@nestjs/common';
import { Can, NeedLogin } from '@server/selfhosted/platform.module';
import type { Request } from 'express';
import { HookTestsService } from './hook-tests.service';
import { CreateHookTestDto } from './dto/create-hook-test.dto';
import { HookTestListDto } from './dto/hook-test-list.dto';
import { ConfirmVideoDto } from './dto/confirm-video.dto';
import { SaveScriptDto } from './dto/save-script.dto';
import { RetryStepDto } from './dto/retry-step.dto';
import {
  AddRefImageDto,
  AddRefImagesBatchDto,
  UpdateRefImageDto,
  ReorderRefImagesDto,
} from './dto/reference-image.dto';
import type {
  HookTestReferenceImage,
} from '@shared/api.interface';
import type {
  HookTest,
  HookTestDetail,
  ListResponse,
  CreateHookTestResponse,
} from '@shared/api.interface';

@Controller('api/hook-tests')
@NeedLogin()
export class HookTestsController {

  constructor(private readonly hookTestsService: HookTestsService) {}

  @Can('create', 'HookTest')
  @Post()
  async create(
    @Body() dto: CreateHookTestDto,
    @Req() req: Request,
  ): Promise<CreateHookTestResponse> {
    const { userId } = req.userContext;
    return this.hookTestsService.create(dto, userId);
  }

  @Can('read', 'HookTest')
  @Get()
  async list(
    @Query() query: HookTestListDto,
    @Req() req: Request,
  ): Promise<ListResponse<HookTest>> {
    const { userId } = req.userContext;
    return this.hookTestsService.list(query, userId);
  }

  @Can('read', 'HookTest')
  @Get(':id')
  async detail(
    @Param('id') id: string,
    @Req() req: Request,
  ): Promise<HookTestDetail> {
    const { userId } = req.userContext;
    return this.hookTestsService.getDetail(id, userId);
  }

  @Can('update', 'HookTest')
  @Post(':id/confirm-video')
  async confirmVideo(
    @Param('id') id: string,
    @Body() dto: ConfirmVideoDto,
    @Req() req: Request,
  ): Promise<{ success: boolean }> {
    const { userId } = req.userContext;
    return this.hookTestsService.confirmVideo(id, dto.variantIds, userId);
  }

  @Can('update', 'HookTest')
  @Post(':id/retry')
  async retry(
    @Param('id') id: string,
    @Body() dto: RetryStepDto,
    @Req() req: Request,
  ): Promise<{ success: boolean }> {
    const { userId } = req.userContext;
    return this.hookTestsService.retryStep(id, dto.stepId, userId);
  }

  @Can('update', 'HookTest')
  @Post(':id/save-script')
  async saveScript(
    @Param('id') id: string,
    @Body() dto: SaveScriptDto,
    @Req() req: Request,
  ): Promise<{ scriptId: string }> {
    const { userId } = req.userContext;
    return this.hookTestsService.saveAsScript(
      id,
      dto.variantId,
      dto.scriptCode,
      dto.scriptName,
      userId,
    );
  }

  @Can('delete', 'HookTest')
  @Delete(':id')
  async remove(
    @Param('id') id: string,
    @Req() req: Request,
  ): Promise<{ success: true }> {
    const { userId } = req.userContext;
    return this.hookTestsService.remove(id, userId);
  }

  // ===== 参考图管理 =====

  @Can('read', 'HookTest')
  @Get(':id/reference-images')
  async listReferenceImages(
    @Param('id') id: string,
    @Req() req: Request,
  ): Promise<HookTestReferenceImage[]> {
    const { userId } = req.userContext;
    return this.hookTestsService.listReferenceImages(id, userId);
  }

  @Can('update', 'HookTest')
  @Post(':id/reference-images')
  async addReferenceImage(
    @Param('id') id: string,
    @Body() dto: AddRefImageDto,
    @Req() req: Request,
  ): Promise<HookTestReferenceImage> {
    const { userId } = req.userContext;
    return this.hookTestsService.addReferenceImage(id, dto, userId);
  }

  @Can('update', 'HookTest')
  @Post(':id/reference-images/batch')
  async addReferenceImagesBatch(
    @Param('id') id: string,
    @Body() dto: AddRefImagesBatchDto,
    @Req() req: Request,
  ): Promise<HookTestReferenceImage[]> {
    const { userId } = req.userContext;
    return this.hookTestsService.addReferenceImagesBatch(id, dto.items, userId);
  }

  @Can('update', 'HookTest')
  @Patch(':id/reference-images/:imageId')
  async updateReferenceImage(
    @Param('id') id: string,
    @Param('imageId') imageId: string,
    @Body() dto: UpdateRefImageDto,
    @Req() req: Request,
  ): Promise<HookTestReferenceImage> {
    const { userId } = req.userContext;
    return this.hookTestsService.updateReferenceImage(id, imageId, dto, userId);
  }

  @Can('update', 'HookTest')
  @Post(':id/reference-images/reorder')
  async reorderReferenceImages(
    @Param('id') id: string,
    @Body() dto: ReorderRefImagesDto,
    @Req() req: Request,
  ): Promise<{ success: true }> {
    const { userId } = req.userContext;
    return this.hookTestsService.reorderReferenceImages(id, dto.orderedIds, userId);
  }

  @Can('update', 'HookTest')
  @Delete(':id/reference-images/:imageId')
  async removeReferenceImage(
    @Param('id') id: string,
    @Param('imageId') imageId: string,
    @Req() req: Request,
  ): Promise<{ success: true }> {
    const { userId } = req.userContext;
    return this.hookTestsService.removeReferenceImage(id, imageId, userId);
  }
}
