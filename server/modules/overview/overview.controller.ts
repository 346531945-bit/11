import { Controller, Get, Query, Req } from '@nestjs/common';
import { Can, NeedLogin } from '@server/selfhosted/platform.module';
// eslint-disable-next-line import/no-extraneous-dependencies
import { PermissionService } from '@server/selfhosted/platform.module';
import { OverviewService } from './overview.service';
import { TrendsQueryDto } from './dto/overview-query.dto';
import type {
  OverviewStats,
  OverviewRecentTask,
  OverviewProviderStatus,
  OverviewTrendsResponse,
  OverviewSummaryResponse,
} from '@shared/api.interface';

@Controller('api/overview')
export class OverviewController {
  constructor(
    private readonly overviewService: OverviewService,
    private readonly permissionService: PermissionService,
  ) {}

  @NeedLogin()
  @Can('read', 'Overview')
  @Get('stats')
  async getStats(): Promise<OverviewStats> {
    return this.overviewService.getStats();
  }

  @NeedLogin()
  @Can('read', 'Overview')
  @Get('recent-tasks')
  async getRecentTasks(
    @Req() req: { userContext: { userId: string } },
  ): Promise<{ items: OverviewRecentTask[] }> {
    const { userId } = req.userContext;
    const permData = await this.permissionService.getUserPermissions({});
    const isAdmin = Boolean(permData?.roles?.includes('admin'));
    return this.overviewService.getRecentTasks(userId, isAdmin);
  }

  @NeedLogin()
  @Can('read', 'Overview')
  @Get('providers')
  async getProviders(): Promise<{ items: OverviewProviderStatus[] }> {
    return this.overviewService.getProviders();
  }

  @NeedLogin()
  @Can('read', 'Overview')
  @Get('summary')
  async getSummary(
    @Req() req: { userContext: { userId: string } },
    @Query() query: TrendsQueryDto,
  ): Promise<OverviewSummaryResponse> {
    const { userId } = req.userContext;
    const daysNum = query.days ?? 7;
    const permData = await this.permissionService.getUserPermissions({});
    const isAdmin = Boolean(permData?.roles?.includes('admin'));
    return this.overviewService.getSummary(daysNum, userId, isAdmin);
  }

  @NeedLogin()
  @Can('read', 'Overview')
  @Get('trends')
  async getTrends(
    @Req() req: { userContext: { userId: string } },
    @Query() query: TrendsQueryDto,
  ): Promise<OverviewTrendsResponse> {
    const { userId } = req.userContext;
    const daysNum = query.days ?? 7;
    const permData = await this.permissionService.getUserPermissions({});
    const isAdmin = Boolean(permData?.roles?.includes('admin'));
    return this.overviewService.getTrends(daysNum, userId, isAdmin);
  }
}
