import { Controller, Get, Query, Post, Body, Req } from '@nestjs/common';
import { Can, NeedLogin } from '@server/selfhosted/platform.module';
import type { Request } from 'express';
import { CostStatsService } from './cost-stats.service';
import {
  CostOverviewQueryDto,
  CostTrendQueryDto,
  VideoTaskCostListQueryDto,
  ProviderCostDetailQueryDto,
  RefBreakdownQueryDto,
  ProductBreakdownQueryDto,
  BudgetQueryDto,
  UpsertBudgetDto,
  CostEstimateQueryDto,
} from './dto/cost-stats.dto';
import type {
  CostOverviewResponse,
  CostTrendResponse,
  VideoTaskCostListResponse,
  ProviderCostDetailResponse,
  CostRange,
  CostGranularity,
  CostBudget,
  BudgetStatusResponse,
  CostEstimateResponse,
  RefCostBreakdownResponse,
  ProductCostBreakdownResponse,
} from '@shared/api.interface';

@Controller('api/cost-stats')
export class CostStatsController {
  constructor(private readonly costStatsService: CostStatsService) {}

  @NeedLogin()
  @Can('read', 'ApiConfig')
  @Get('overview')
  async getOverview(
    @Req() req: Request,
    @Query() query: CostOverviewQueryDto,
  ): Promise<CostOverviewResponse> {
    const range = this.costStatsService.parseDateRange(
      (query.range as CostRange) ?? 'today',
      query.startDate,
      query.endDate,
    );
    const { userId } = req.userContext;
    return this.costStatsService.getOverview(range, userId, query.recordType);
  }

  @NeedLogin()
  @Can('read', 'ApiConfig')
  @Get('trend')
  async getTrend(
    @Req() req: Request,
    @Query() query: CostTrendQueryDto,
  ): Promise<CostTrendResponse> {
    const range = this.costStatsService.parseDateRange(
      (query.range as CostRange) ?? 'today',
      query.startDate,
      query.endDate,
    );
    const granularity = (query.granularity as CostGranularity) ?? 'day';
    const { userId } = req.userContext;
    return this.costStatsService.getTrend(range, granularity, userId, query.recordType);
  }

  @NeedLogin()
  @Can('read', 'ApiConfig')
  @Get('video-tasks')
  async getVideoTaskCostList(
    @Req() req: Request,
    @Query() query: VideoTaskCostListQueryDto,
  ): Promise<VideoTaskCostListResponse> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const dateRange = query.range
      ? this.costStatsService.parseDateRange(
          query.range as CostRange,
          query.startDate,
          query.endDate,
        )
      : undefined;
    const { userId } = req.userContext;

    return this.costStatsService.getVideoTaskCostList({
      page,
      pageSize,
      range: dateRange,
      provider: query.provider,
      status: query.status,
      userId,
      recordType: query.recordType,
    });
  }

  @NeedLogin()
  @Can('read', 'ApiConfig')
  @Get('by-provider')
  async getByProvider(
    @Req() req: Request,
    @Query() query: ProviderCostDetailQueryDto,
  ): Promise<ProviderCostDetailResponse> {
    const range = this.costStatsService.parseDateRange(
      (query.range as CostRange) ?? 'today',
      query.startDate,
      query.endDate,
    );
    const { userId } = req.userContext;
    return this.costStatsService.getProviderCostDetail(range, userId, query.recordType);
  }

  @NeedLogin()
  @Can('read', 'ApiConfig')
  @Get('ref-breakdown')
  async getRefBreakdown(
    @Req() req: Request,
    @Query() query: RefBreakdownQueryDto,
  ): Promise<RefCostBreakdownResponse> {
    const range = this.costStatsService.parseDateRange(
      (query.range as CostRange) ?? 'today',
      query.startDate,
      query.endDate,
    );
    const { userId } = req.userContext;
    return this.costStatsService.getRefBreakdown(range, userId, query.recordType);
  }

  @NeedLogin()
  @Can('read', 'ApiConfig')
  @Get('product-breakdown')
  async getProductBreakdown(
    @Req() req: Request,
    @Query() query: ProductBreakdownQueryDto,
  ): Promise<ProductCostBreakdownResponse> {
    const range = this.costStatsService.parseDateRange(
      (query.range as CostRange) ?? 'today',
      query.startDate,
      query.endDate,
    );
    const { userId } = req.userContext;
    return this.costStatsService.getProductBreakdown(range, userId, query.recordType);
  }

  // ===== 预算管理 =====

  @NeedLogin()
  @Can('read', 'ApiConfig')
  @Get('budget')
  async getBudget(
    @Query() query: BudgetQueryDto,
  ): Promise<CostBudget | null> {
    const month = query.month ?? this.getDefaultMonth();
    return this.costStatsService.getBudget(month);
  }

  @NeedLogin()
  @Can('manage', 'ApiConfig')
  @Post('budget')
  async upsertBudget(
    @Req() req: Request,
    @Body() dto: UpsertBudgetDto,
  ): Promise<CostBudget> {
    const { userId } = req.userContext;
    return this.costStatsService.upsertBudget(dto, userId);
  }

  @NeedLogin()
  @Can('read', 'ApiConfig')
  @Get('budget/status')
  async getBudgetStatus(
    @Req() req: Request,
    @Query() query: BudgetQueryDto,
  ): Promise<BudgetStatusResponse> {
    const month = query.month ?? this.getDefaultMonth();
    const { userId } = req.userContext;
    return this.costStatsService.getBudgetStatus(month, userId);
  }

  // ===== 成本预估 =====

  @NeedLogin()
  @Can('read', 'ApiConfig')
  @Get('estimate')
  async estimateCost(
    @Query() query: CostEstimateQueryDto,
  ): Promise<CostEstimateResponse> {
    return this.costStatsService.estimateCost({
      taskType: query.taskType,
      model: query.model,
      duration: query.duration,
      resolution: query.resolution,
      tokens: query.tokens,
    });
  }

  private getDefaultMonth(): string {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    return `${y}-${m}`;
  }
}
