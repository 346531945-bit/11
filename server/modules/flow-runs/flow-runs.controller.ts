import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  Req,
  ParseUUIDPipe,
} from '@nestjs/common';
import { Can, NeedLogin } from '@server/selfhosted/platform.module';
import type { Request } from 'express';
import { FlowRunsService } from './flow-runs.service';
import { CreateFlowRunDto } from './dto/create-flow-run.dto';
import { FlowRunListQueryDto } from './dto/flow-run-list-query.dto';
import type {
  FlowRun,
  FlowRunDetail,
  FlowRunListQuery,
  CreateFlowRunRequest,
  CreateFlowRunResponse,
  ListResponse,
} from '@shared/api.interface';

@Controller('api/flow/runs')
@NeedLogin()
export class FlowRunsController {
  constructor(private readonly flowRunsService: FlowRunsService) {}

  @Can('read', 'VideoProduction')
  @Get()
  async list(
    @Req() req: Request,
    @Query() query: FlowRunListQueryDto,
  ): Promise<ListResponse<FlowRun>> {
    const { userId } = req.userContext;
    return this.flowRunsService.list(query as FlowRunListQuery, userId);
  }

  @Can('read', 'VideoProduction')
  @Get(':id')
  async getDetail(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<FlowRunDetail> {
    const { userId } = req.userContext;
    return this.flowRunsService.detail(id, userId);
  }

  @Can('create', 'VideoProduction')
  @Post()
  async create(
    @Req() req: Request,
    @Body() dto: CreateFlowRunDto,
    @Query('dryRun') dryRunQuery?: string,
  ): Promise<CreateFlowRunResponse> {
    const { userId } = req.userContext;
    const dryRun = dryRunQuery === 'true';
    return this.flowRunsService.create(dto, userId, dryRun);
  }

  @Can('create', 'VideoProduction')
  @Post(':id/cancel')
  async cancel(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<{ success: boolean }> {
    const { userId } = req.userContext;
    await this.flowRunsService.cancel(id, userId);
    return { success: true };
  }

  @Can('create', 'VideoProduction')
  @Post(':id/shots/:shotNo/retry')
  async retryShot(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('shotNo') shotNo: string,
    @Query('dryRun') dryRunQuery?: string,
  ): Promise<{ success: boolean }> {
    const { userId } = req.userContext;
    const dryRun = dryRunQuery === 'true';
    await this.flowRunsService.retryShot(id, shotNo, userId, dryRun);
    return { success: true };
  }
}
