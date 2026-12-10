import {
  Injectable,
  Inject,
  Logger,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
// eslint-disable-next-line import/no-extraneous-dependencies
import { PermissionService } from '@server/selfhosted/platform.module';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@server/selfhosted/platform.module';
import { videoTasks, costLogs, costBudgets, apiConfigs, scripts, products, hookTests } from '@server/database/schema';
import { SystemSettingsService } from '../system-settings/system-settings.service';
import { safeDateIsoOrNull } from '@server/common/utils/date';
import { and, gte, lt, desc, eq, sql, count, inArray, type SQL } from 'drizzle-orm';
import dayjs from 'dayjs';
import type {
  CostOverviewResponse,
  CostTrendResponse,
  CostRange,
  CostGranularity,
  VideoTaskCostItem,
  VideoTaskCostListResponse,
  ProviderCostDetailResponse,
  CostBudget,
  BudgetStatusResponse,
  BudgetStatus,
  CostEstimateResponse,
  UpsertBudgetRequest,
  RefCostBreakdownResponse,
  ProductCostBreakdownResponse,
} from '@shared/api.interface';
import {
  PROVIDER_NAME_MAP,
  TASK_TYPE_NAME_MAP,
} from '@shared/api.interface';

interface DateRange {
  start: Date;
  end: Date;
}

@Injectable()
export class CostStatsService {
  private readonly logger = new Logger(CostStatsService.name);

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly permissionService: PermissionService,
    private readonly systemSettingsService: SystemSettingsService,
  ) {}

  private async isAdmin(): Promise<boolean> {
    const permData = await this.permissionService.getUserPermissions({});
    if (!permData || !permData.roles || permData.roles.length === 0) return false;
    return permData.roles.includes('admin');
  }

  /**
   * 将 range 参数解析为具体的日期范围（半开区间：[start, end)）
   */
  parseDateRange(
    range: CostRange,
    startDate?: string,
    endDate?: string,
  ): DateRange {
    const now = dayjs();
    let start: dayjs.Dayjs;
    let end: dayjs.Dayjs;

    switch (range) {
      case 'today':
        start = now.startOf('day');
        end = now.add(1, 'day').startOf('day');
        break;
      case 'week':
        start = now.startOf('week');
        end = now.add(1, 'week').startOf('week');
        break;
      case 'month':
        start = now.startOf('month');
        end = now.add(1, 'month').startOf('month');
        break;
      case 'custom':
      default:
        start = startDate ? dayjs(startDate).startOf('day') : now.startOf('day');
        end = endDate
          ? dayjs(endDate).add(1, 'day').startOf('day')
          : now.add(1, 'day').startOf('day');
        break;
    }

    return { start: start.toDate(), end: end.toDate() };
  }

  private getProviderName(provider: string): string {
    return PROVIDER_NAME_MAP[provider] ?? provider;
  }

  private getTaskTypeName(taskType: string): string {
    return TASK_TYPE_NAME_MAP[taskType] ?? taskType;
  }

  /**
   * 积分换算为人民币元，汇率从 system_settings 读取（默认 100 积分/元）
   */
  private async pointsToYuan(
    points: number,
    pointsPerYuan: number,
  ): Promise<number> {
    const rate = pointsPerYuan > 0 ? pointsPerYuan : 100;
    return Number((points / rate).toFixed(2));
  }

  /**
   * 美元换算为人民币元，汇率从 system_settings 读取（默认 7.2）
   */
  async usdToYuan(usd: number): Promise<number> {
    const rate = await this.systemSettingsService.getNumberSetting(
      'usd_to_cny_rate',
      7.2,
    );
    return Number((usd * rate).toFixed(2));
  }

  /**
   * 从 cost_logs 表聚合费用（正式 Drizzle 查询）
   */
  private async getCostLogsOverview(
    range: DateRange,
    ownerFilter: SQL,
    recordType?: string,
  ): Promise<{
    totalPoints: number;
    totalCalls: number;
    todayPoints: number;
    taskTypeBreakdown: Array<{ taskType: string; totalPoints: number; calls: number }>;
    providerBreakdown: Array<{ provider: string; totalPoints: number; calls: number }>;
  }> {
    const recordTypeFilter = recordType && recordType !== 'all'
      ? eq(costLogs.recordType, recordType)
      : undefined;

    // 总费用 + 调用次数（仅 success 状态）
    const totalResult = await this.db
      .select({
        totalPoints: sql<number>`COALESCE(SUM(${costLogs.points}::numeric), 0)`,
        totalCalls: count(),
      })
      .from(costLogs)
      .where(
        and(
          ownerFilter,
          eq(costLogs.status, 'success'),
          gte(costLogs.createdAt, range.start),
          lt(costLogs.createdAt, range.end),
          ...(recordTypeFilter ? [recordTypeFilter] : []),
        ),
      );

    const totalPoints = Number(totalResult[0]?.totalPoints ?? 0);
    const totalCalls = Number(totalResult[0]?.totalCalls ?? 0);

    // 今日费用
    const now = dayjs();
    const todayStart = now.startOf('day').toDate();
    const todayEnd = now.add(1, 'day').startOf('day').toDate();
    let todayPoints = 0;
    if (range.start.getTime() <= todayStart.getTime() && range.end.getTime() > todayStart.getTime()) {
      const todayResult = await this.db
        .select({
          todayPoints: sql<number>`COALESCE(SUM(${costLogs.points}::numeric), 0)`,
        })
        .from(costLogs)
        .where(
          and(
            ownerFilter,
            eq(costLogs.status, 'success'),
            gte(costLogs.createdAt, todayStart),
            lt(costLogs.createdAt, todayEnd),
            ...(recordTypeFilter ? [recordTypeFilter] : []),
          ),
        );
      todayPoints = Number(todayResult[0]?.todayPoints ?? 0);
    }

    // 按 task_type 分组
    const taskTypeRows = await this.db
      .select({
        taskType: costLogs.taskType,
        totalPoints: sql<number>`COALESCE(SUM(${costLogs.points}::numeric), 0)`,
        calls: count(),
      })
      .from(costLogs)
      .where(
        and(
          ownerFilter,
          eq(costLogs.status, 'success'),
          gte(costLogs.createdAt, range.start),
          lt(costLogs.createdAt, range.end),
          ...(recordTypeFilter ? [recordTypeFilter] : []),
        ),
      )
      .groupBy(costLogs.taskType)
      .orderBy(desc(sql`COALESCE(SUM(${costLogs.points}::numeric), 0)`));

    const taskTypeBreakdown = taskTypeRows.map((row) => ({
      taskType: row.taskType,
      totalPoints: Number(row.totalPoints),
      calls: Number(row.calls),
    }));

    // 按 provider 分组
    const providerRows = await this.db
      .select({
        provider: costLogs.providerName,
        totalPoints: sql<number>`COALESCE(SUM(${costLogs.points}::numeric), 0)`,
        calls: count(),
      })
      .from(costLogs)
      .where(
        and(
          ownerFilter,
          eq(costLogs.status, 'success'),
          gte(costLogs.createdAt, range.start),
          lt(costLogs.createdAt, range.end),
          ...(recordTypeFilter ? [recordTypeFilter] : []),
        ),
      )
      .groupBy(costLogs.providerName)
      .orderBy(desc(sql`COALESCE(SUM(${costLogs.points}::numeric), 0)`));

    const providerBreakdown = providerRows
      .filter((row) => row.provider)
      .map((row) => ({
        provider: row.provider as string,
        totalPoints: Number(row.totalPoints),
        calls: Number(row.calls),
      }));

    return { totalPoints, totalCalls, todayPoints, taskTypeBreakdown, providerBreakdown };
  }

  /**
   * 总览统计
   * 总费用 = video_tasks 费用 + cost_logs 费用
   */
  async getOverview(range: DateRange, userId: string, recordType?: string): Promise<CostOverviewResponse> {
    const isAdmin = await this.isAdmin();
    const pointsPerYuan = await this.systemSettingsService.getNumberSetting(
      'points_per_yuan',
      100,
    );
    const vtOwnerFilter = isAdmin
      ? sql.raw('1=1')
      : sql`(${videoTasks.createdBy}).user_id = ${userId}`;
    const clOwnerFilter = isAdmin
      ? sql.raw('1=1')
      : sql`(${costLogs.createdBy}).user_id = ${userId}`;

    const startIso = range.start.toISOString();
    const endIso = range.end.toISOString();

    const includeVideoTasks = recordType !== 'estimated';

    // video_tasks 费用（仅 succeeded 状态）—— estimated 时排除
    let totalPoints = 0;
    let totalCalls = 0;
    let providerRows: Array<{
      provider: string;
      totalPoints: number;
      calls: number;
    }> = [];
    let taskTypeRows: Array<{
      taskType: string | null;
      totalPoints: number;
      calls: number;
    }> = [];
    let todayVideoPoints = 0;

    if (includeVideoTasks) {
      const totalResult = await this.db
        .select({
          totalPoints: sql<number>`COALESCE(SUM(${videoTasks.pointsCharged}), 0)`,
          totalCalls: sql<number>`COUNT(*)`,
        })
        .from(videoTasks)
        .where(
          and(
            vtOwnerFilter,
            eq(videoTasks.status, 'succeeded'),
            gte(videoTasks.createdAt, sql`${startIso}::timestamptz`),
            lt(videoTasks.createdAt, sql`${endIso}::timestamptz`),
          ),
        );

      totalPoints = Number(totalResult[0]?.totalPoints ?? 0);
      totalCalls = Number(totalResult[0]?.totalCalls ?? 0);

      // 各服务商费用占比
      providerRows = await this.db
        .select({
          provider: sql<string>`COALESCE(${apiConfigs.platform}, ${videoTasks.provider})`,
          totalPoints: sql<number>`COALESCE(SUM(${videoTasks.pointsCharged}), 0) AS total_points`,
          calls: sql<number>`COUNT(*)`,
        })
        .from(videoTasks)
        .leftJoin(apiConfigs, eq(videoTasks.providerConfigId, apiConfigs.id))
        .where(
          and(
            vtOwnerFilter,
            eq(videoTasks.status, 'succeeded'),
            gte(videoTasks.createdAt, sql`${startIso}::timestamptz`),
            lt(videoTasks.createdAt, sql`${endIso}::timestamptz`),
          ),
        )
        .groupBy(sql`COALESCE(${apiConfigs.platform}, ${videoTasks.provider})`)
        .orderBy(desc(sql`total_points`));

      // 按任务类型分类（video_tasks）
      taskTypeRows = await this.db
        .select({
          taskType: videoTasks.taskType,
          totalPoints: sql<number>`COALESCE(SUM(${videoTasks.pointsCharged}), 0) AS total_points`,
          calls: sql<number>`COUNT(*)`,
        })
        .from(videoTasks)
        .where(
          and(
            vtOwnerFilter,
            eq(videoTasks.status, 'succeeded'),
            gte(videoTasks.createdAt, sql`${startIso}::timestamptz`),
            lt(videoTasks.createdAt, sql`${endIso}::timestamptz`),
          ),
        )
        .groupBy(videoTasks.taskType)
        .orderBy(desc(sql`total_points`));

      // 今日 video_tasks 费用
      const now = dayjs();
      const todayStart = now.startOf('day').toISOString();
      const todayEnd = now.add(1, 'day').startOf('day').toISOString();
      if (range.start.getTime() <= now.startOf('day').toDate().getTime() && range.end.getTime() > now.startOf('day').toDate().getTime()) {
        const todayVideoResult = await this.db
          .select({
            totalPoints: sql<number>`COALESCE(SUM(${videoTasks.pointsCharged}), 0)`,
          })
          .from(videoTasks)
          .where(
            and(
              vtOwnerFilter,
              eq(videoTasks.status, 'succeeded'),
              gte(videoTasks.createdAt, sql`${todayStart}::timestamptz`),
              lt(videoTasks.createdAt, sql`${todayEnd}::timestamptz`),
            ),
          );
        todayVideoPoints = Number(todayVideoResult[0]?.totalPoints ?? 0);
      }
    }

    // 叠加 cost_logs 费用
    const costLogsOverview = await this.getCostLogsOverview(range, clOwnerFilter, recordType);
    totalPoints += costLogsOverview.totalPoints;
    totalCalls += costLogsOverview.totalCalls;

    const totalCost = await this.pointsToYuan(totalPoints, pointsPerYuan);

    const todayCost = await this.pointsToYuan(
      costLogsOverview.todayPoints + todayVideoPoints,
      pointsPerYuan,
    );

    // 合并 cost_logs 的 provider 费用
    const providerMap = new Map<string, { totalPoints: number; calls: number }>();
    for (const row of providerRows) {
      providerMap.set(row.provider, {
        totalPoints: Number(row.totalPoints),
        calls: Number(row.calls),
      });
    }
    for (const item of costLogsOverview.providerBreakdown) {
      const existing = providerMap.get(item.provider);
      if (existing) {
        existing.totalPoints += item.totalPoints;
        existing.calls += item.calls;
      } else {
        providerMap.set(item.provider, {
          totalPoints: item.totalPoints,
          calls: item.calls,
        });
      }
    }

    const providerBreakdown = await Promise.all(
      Array.from(providerMap.entries())
        .sort((a, b) => b[1].totalPoints - a[1].totalPoints)
        .map(async ([provider, data]) => {
          const cost = await this.pointsToYuan(data.totalPoints, pointsPerYuan);
          const percentage =
            totalPoints > 0
              ? Number(((data.totalPoints / totalPoints) * 100).toFixed(1))
              : 0;
          return {
            provider,
            providerName: this.getProviderName(provider),
            cost,
            calls: data.calls,
            percentage,
          };
        }),
    );

    // 合并 cost_logs 的 task_type 统计
    const taskTypeMap = new Map<string, { totalPoints: number; calls: number }>();
    for (const row of taskTypeRows) {
      taskTypeMap.set(row.taskType, {
        totalPoints: Number(row.totalPoints),
        calls: Number(row.calls),
      });
    }
    for (const item of costLogsOverview.taskTypeBreakdown) {
      const existing = taskTypeMap.get(item.taskType);
      if (existing) {
        existing.totalPoints += item.totalPoints;
        existing.calls += item.calls;
      } else {
        taskTypeMap.set(item.taskType, {
          totalPoints: item.totalPoints,
          calls: item.calls,
        });
      }
    }

    const taskTypeBreakdown = await Promise.all(
      Array.from(taskTypeMap.entries())
        .sort((a, b) => b[1].totalPoints - a[1].totalPoints)
        .map(async ([taskType, data]) => ({
          taskType,
          taskTypeName: this.getTaskTypeName(taskType),
          cost: await this.pointsToYuan(data.totalPoints, pointsPerYuan),
          calls: data.calls,
        })),
    );

    return {
      totalCost,
      totalCalls,
      todayCost,
      providerBreakdown,
      taskTypeBreakdown,
    };
  }

  /**
   * 从 cost_logs 表聚合趋势数据（正式 Drizzle 查询）
   */
  private async getCostLogsTrend(
    range: DateRange,
    granularity: CostGranularity,
    ownerFilter: SQL,
    recordType?: string,
  ): Promise<Array<{ date: string; totalPoints: number; calls: number }>> {
    const dateFormat =
      granularity === 'hour'
        ? sql`to_char(${costLogs.createdAt} AT TIME ZONE 'Asia/Shanghai', 'YYYY-MM-DD HH24:00')`
        : sql`to_char(${costLogs.createdAt} AT TIME ZONE 'Asia/Shanghai', 'YYYY-MM-DD')`;

    const recordTypeFilter = recordType && recordType !== 'all'
      ? eq(costLogs.recordType, recordType)
      : undefined;

    const rows = await this.db
      .select({
        date: sql<string>`${dateFormat} AS date`,
        totalPoints: sql<number>`COALESCE(SUM(${costLogs.points}::numeric), 0)`,
        calls: count(),
      })
      .from(costLogs)
      .where(
        and(
          ownerFilter,
          eq(costLogs.status, 'success'),
          gte(costLogs.createdAt, range.start),
          lt(costLogs.createdAt, range.end),
          ...(recordTypeFilter ? [recordTypeFilter] : []),
        ),
      )
      .groupBy(sql`date`)
      .orderBy(sql`date`);

    return rows.map((row) => ({
      date: row.date,
      totalPoints: Number(row.totalPoints),
      calls: Number(row.calls),
    }));
  }

  /**
   * 费用趋势
   * 总费用 = video_tasks 费用 + cost_logs 费用
   */
  async getTrend(
    range: DateRange,
    granularity: CostGranularity,
    userId: string,
    recordType?: string,
  ): Promise<CostTrendResponse> {
    const isAdmin = await this.isAdmin();
    const pointsPerYuan = await this.systemSettingsService.getNumberSetting(
      'points_per_yuan',
      100,
    );
    const vtOwnerFilter = isAdmin
      ? sql.raw('1=1')
      : sql`(${videoTasks.createdBy}).user_id = ${userId}`;
    const clOwnerFilter = isAdmin
      ? sql.raw('1=1')
      : sql`(${costLogs.createdBy}).user_id = ${userId}`;

    const startIso = range.start.toISOString();
    const endIso = range.end.toISOString();

    const includeVideoTasks = recordType !== 'estimated';

    const dateFormat =
      granularity === 'hour'
        ? sql`to_char(${videoTasks.createdAt} AT TIME ZONE 'Asia/Shanghai', 'YYYY-MM-DD HH24:00')`
        : sql`to_char(${videoTasks.createdAt} AT TIME ZONE 'Asia/Shanghai', 'YYYY-MM-DD')`;

    const dateMap = new Map<string, { totalPoints: number; calls: number }>();

    if (includeVideoTasks) {
      const rows = await this.db
        .select({
          date: sql<string>`${dateFormat} AS date`,
          totalPoints: sql<number>`COALESCE(SUM(${videoTasks.pointsCharged}), 0)`,
          calls: sql<number>`COUNT(*)`,
        })
        .from(videoTasks)
        .where(
          and(
            vtOwnerFilter,
            eq(videoTasks.status, 'succeeded'),
            gte(videoTasks.createdAt, sql`${startIso}::timestamptz`),
            lt(videoTasks.createdAt, sql`${endIso}::timestamptz`),
          ),
        )
        .groupBy(sql`date`)
        .orderBy(sql`date`);

      for (const row of rows) {
        dateMap.set(row.date, {
          totalPoints: Number(row.totalPoints),
          calls: Number(row.calls),
        });
      }
    }

    // 合并 cost_logs 趋势数据
    const costLogsTrend = await this.getCostLogsTrend(range, granularity, clOwnerFilter, recordType);
    for (const item of costLogsTrend) {
      const existing = dateMap.get(item.date);
      if (existing) {
        existing.totalPoints += item.totalPoints;
        existing.calls += item.calls;
      } else {
        dateMap.set(item.date, {
          totalPoints: item.totalPoints,
          calls: item.calls,
        });
      }
    }

    const items = await Promise.all(
      Array.from(dateMap.entries())
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(async ([date, data]) => ({
          date,
          cost: await this.pointsToYuan(data.totalPoints, pointsPerYuan),
          calls: data.calls,
        })),
    );

    return { items };
  }

  /**
   * 视频任务费用明细（带分页）
   */
  async getVideoTaskCostList(params: {
    page: number;
    pageSize: number;
    range?: DateRange;
    provider?: string;
    status?: string;
    userId: string;
    recordType?: string;
  }): Promise<VideoTaskCostListResponse> {
    const { page, range, provider, status, userId, recordType } = params;
    const pageSize = Math.min(params.pageSize ?? 20, 100);

    // estimated 时 video_tasks 全部排除，直接返回空
    if (recordType === 'estimated') {
      return { items: [], total: 0, page, pageSize };
    }
    const isAdmin = await this.isAdmin();
    const pointsPerYuan = await this.systemSettingsService.getNumberSetting(
      'points_per_yuan',
      100,
    );
    const ownerFilter = isAdmin
      ? sql.raw('1=1')
      : sql`(${videoTasks.createdBy}).user_id = ${userId}`;

    const conditions = [ownerFilter];
    if (range) {
      const startIso = range.start.toISOString();
      const endIso = range.end.toISOString();
      conditions.push(
        gte(videoTasks.createdAt, sql`${startIso}::timestamptz`),
      );
      conditions.push(
        lt(videoTasks.createdAt, sql`${endIso}::timestamptz`),
      );
    }
    if (provider) {
      conditions.push(eq(videoTasks.provider, provider));
    }
    if (status) {
      conditions.push(eq(videoTasks.status, status));
    }

    const whereClause = and(...conditions);

    // count
    const countResult = await this.db
      .select({ count: sql<number>`COUNT(*)` })
      .from(videoTasks)
      .where(whereClause);
    const total = Number(countResult[0]?.count ?? 0);

    // items
    const query = this.db
      .select()
      .from(videoTasks)
      .where(whereClause)
      .orderBy(desc(videoTasks.createdAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    const rows = await query;

    const items: VideoTaskCostItem[] = await Promise.all(
      rows.map(async (row) => ({
        id: row.id,
        taskNo: row.taskNo,
        provider: row.provider,
        model: row.model,
        status: row.status,
        duration: row.duration,
        resolution: row.resolution,
        pointsCharged: row.pointsCharged,
        cost: await this.pointsToYuan(row.pointsCharged, pointsPerYuan),
        productName: row.productName,
        createdAt: row.createdAt.toISOString(),
        completedAt: safeDateIsoOrNull(row.completedAt),
      })),
    );

    return {
      items,
      total,
      page,
      pageSize,
    };
  }

  /**
   * 服务商费用明细
   */
  async getProviderCostDetail(
    range: DateRange,
    userId: string,
    recordType?: string,
  ): Promise<ProviderCostDetailResponse> {
    const isAdmin = await this.isAdmin();
    const pointsPerYuan = await this.systemSettingsService.getNumberSetting(
      'points_per_yuan',
      100,
    );
    const vtOwnerFilter = isAdmin
      ? sql.raw('1=1')
      : sql`(${videoTasks.createdBy}).user_id = ${userId}`;
    const clOwnerFilter = isAdmin
      ? sql.raw('1=1')
      : sql`(${costLogs.createdBy}).user_id = ${userId}`;

    const startIso = range.start.toISOString();
    const endIso = range.end.toISOString();

    const includeVideoTasks = recordType !== 'estimated';
    const clRecordTypeFilter = recordType && recordType !== 'all'
      ? eq(costLogs.recordType, recordType)
      : undefined;

    // 按 provider + model 聚合：LEFT JOIN api_configs 获取真实服务商名称
    const rows: Array<{
      provider: string;
      model: string | null;
      totalPoints: number;
      calls: number;
    }> = includeVideoTasks
      ? await this.db
          .select({
            provider: sql<string>`COALESCE(${apiConfigs.platform}, ${videoTasks.provider})`,
            model: videoTasks.model,
            totalPoints: sql<number>`COALESCE(SUM(${videoTasks.pointsCharged}), 0) AS total_points`,
            calls: sql<number>`COUNT(*)`,
          })
          .from(videoTasks)
          .leftJoin(apiConfigs, eq(videoTasks.providerConfigId, apiConfigs.id))
          .where(
            and(
              vtOwnerFilter,
              eq(videoTasks.status, 'succeeded'),
              gte(videoTasks.createdAt, sql`${startIso}::timestamptz`),
              lt(videoTasks.createdAt, sql`${endIso}::timestamptz`),
            ),
          )
          .groupBy(sql`COALESCE(${apiConfigs.platform}, ${videoTasks.provider})`, videoTasks.model)
          .orderBy(sql`COALESCE(${apiConfigs.platform}, ${videoTasks.provider})`, desc(sql`total_points`))
      : [];

    // cost_logs 按 provider_name + model 聚合
    const costLogRows = await this.db
      .select({
        provider: costLogs.providerName,
        model: costLogs.model,
        totalPoints: sql<number>`COALESCE(SUM(${costLogs.points}::numeric), 0)`,
        calls: count(),
      })
      .from(costLogs)
      .where(
        and(
          clOwnerFilter,
          eq(costLogs.status, 'success'),
          gte(costLogs.createdAt, range.start),
          lt(costLogs.createdAt, range.end),
          ...(clRecordTypeFilter ? [clRecordTypeFilter] : []),
        ),
      )
      .groupBy(costLogs.providerName, costLogs.model)
      .orderBy(costLogs.providerName, desc(sql`COALESCE(SUM(${costLogs.points}::numeric), 0)`));

    // 按 provider 分组
    const providerMap = new Map<
      string,
      {
        provider: string;
        providerName: string;
        totalCost: number;
        totalCalls: number;
        modelBreakdown: Array<{
          model: string;
          cost: number;
          calls: number;
          unitPrice: string | null;
        }>;
      }
    >();

    for (const row of rows) {
      const cost = await this.pointsToYuan(Number(row.totalPoints), pointsPerYuan);
      const calls = Number(row.calls);
      const unitPrice =
        calls > 0
          ? (await this.pointsToYuan(Number(row.totalPoints) / calls, pointsPerYuan)).toFixed(4)
          : null;

      if (!providerMap.has(row.provider)) {
        providerMap.set(row.provider, {
          provider: row.provider,
          providerName: this.getProviderName(row.provider),
          totalCost: 0,
          totalCalls: 0,
          modelBreakdown: [],
        });
      }

      const entry = providerMap.get(row.provider)!;
      entry.totalCost = Number((entry.totalCost + cost).toFixed(2));
      entry.totalCalls += calls;
      entry.modelBreakdown.push({
        model: row.model,
        cost,
        calls,
        unitPrice,
      });
    }

    // 合并 cost_logs 的 provider/model 数据
    for (const row of costLogRows) {
      if (!row.provider) continue;
      const providerKey = row.provider;
      const cost = await this.pointsToYuan(Number(row.totalPoints), pointsPerYuan);
      const calls = Number(row.calls);
      const unitPrice =
        calls > 0
          ? (await this.pointsToYuan(Number(row.totalPoints) / calls, pointsPerYuan)).toFixed(4)
          : null;

      if (!providerMap.has(providerKey)) {
        providerMap.set(providerKey, {
          provider: providerKey,
          providerName: this.getProviderName(providerKey),
          totalCost: 0,
          totalCalls: 0,
          modelBreakdown: [],
        });
      }

      const entry = providerMap.get(providerKey)!;
      entry.totalCost = Number((entry.totalCost + cost).toFixed(2));
      entry.totalCalls += calls;
      const modelName = row.model ?? 'unknown';
      const existingModel = entry.modelBreakdown.find(
        (m) => m.model === modelName,
      );
      if (existingModel) {
        existingModel.cost = Number(
          (existingModel.cost + cost).toFixed(2),
        );
        existingModel.calls += calls;
      } else {
        entry.modelBreakdown.push({
          model: modelName,
          cost,
          calls,
          unitPrice,
        });
      }
    }

    const items = Array.from(providerMap.values()).sort(
      (a, b) => b.totalCost - a.totalCost,
    );

    return { items };
  }

  // ========== 预算管理 ==========

  /**
   * 查询某月预算配置，不存在返回 null
   */
  async getBudget(month: string): Promise<CostBudget | null> {
    const rows = await this.db
      .select()
      .from(costBudgets)
      .where(eq(costBudgets.month, month))
      .limit(1);

    if (rows.length === 0) return null;
    const row = rows[0];
    return {
      id: row.id,
      month: row.month,
      budgetAmount: Number(row.budgetAmount),
      warningThreshold: Number(row.warningThreshold),
      enabled: row.enabled,
      remark: row.remark ?? null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  /**
   * 设置/更新某月预算（upsert by month）
   */
  async upsertBudget(
    dto: UpsertBudgetRequest,
    userId: string,
  ): Promise<CostBudget> {
    const { month, budgetAmount, warningThreshold, enabled, remark } = dto;

    const existing = await this.db
      .select({ id: costBudgets.id })
      .from(costBudgets)
      .where(eq(costBudgets.month, month))
      .limit(1);

    if (existing.length > 0) {
      const patch: Partial<typeof costBudgets.$inferInsert> = {};
      patch.budgetAmount = String(budgetAmount);
      if (warningThreshold !== undefined) patch.warningThreshold = String(warningThreshold);
      if (enabled !== undefined) patch.enabled = enabled;
      if (remark !== undefined) patch.remark = remark;
      patch.updatedAt = new Date();
      patch.updatedBy = userId;

      const updated = await this.db
        .update(costBudgets)
        .set(patch)
        .where(eq(costBudgets.id, existing[0].id))
        .returning();

      if (updated.length === 0) throw new NotFoundException('预算记录不存在');
      const row = updated[0];
      return {
        id: row.id,
        month: row.month,
        budgetAmount: Number(row.budgetAmount),
        warningThreshold: Number(row.warningThreshold),
        enabled: row.enabled,
        remark: row.remark ?? null,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      };
    }

    const inserted = await this.db
      .insert(costBudgets)
      .values({
        month: month,
        budgetAmount: String(budgetAmount),
        warningThreshold: String(warningThreshold ?? 80),
        enabled: enabled ?? true,
        remark: remark ?? null,
      })
      .returning();

    if (inserted.length === 0) throw new BadRequestException('创建预算失败');
    const row = inserted[0];
    return {
      id: row.id,
      month: row.month,
      budgetAmount: Number(row.budgetAmount),
      warningThreshold: Number(row.warningThreshold),
      enabled: row.enabled,
      remark: row.remark ?? null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  /**
   * 计算某月总花费（video_tasks succeeded + cost_logs success）
   */
  private async getMonthSpentAmount(month: string, userId: string): Promise<number> {
    const isAdmin = await this.isAdmin();
    const pointsPerYuan = await this.systemSettingsService.getNumberSetting(
      'points_per_yuan',
      100,
    );
    const vtOwnerFilter = isAdmin
      ? sql.raw('1=1')
      : sql`(${videoTasks.createdBy}).user_id = ${userId}`;
    const clOwnerFilter = isAdmin
      ? sql.raw('1=1')
      : sql`(${costLogs.createdBy}).user_id = ${userId}`;

    const monthStart = dayjs(`${month}-01`).startOf('month');
    const monthEnd = monthStart.add(1, 'month');
    const startIso = monthStart.toISOString();
    const endIso = monthEnd.toISOString();

    // video_tasks 成功任务费用
    const videoResult = await this.db
      .select({
        totalPoints: sql<number>`COALESCE(SUM(${videoTasks.pointsCharged}), 0)`,
      })
      .from(videoTasks)
      .where(
        and(
          vtOwnerFilter,
          eq(videoTasks.status, 'succeeded'),
          gte(videoTasks.createdAt, sql`${startIso}::timestamptz`),
          lt(videoTasks.createdAt, sql`${endIso}::timestamptz`),
        ),
      );

    let totalPoints = Number(videoResult[0]?.totalPoints ?? 0);

    // cost_logs 成功调用费用
    const costLogsResult = await this.db
      .select({
        totalPoints: sql<number>`COALESCE(SUM(${costLogs.points}::numeric), 0)`,
      })
      .from(costLogs)
      .where(
        and(
          clOwnerFilter,
          eq(costLogs.status, 'success'),
          gte(costLogs.createdAt, monthStart.toDate()),
          lt(costLogs.createdAt, monthEnd.toDate()),
        ),
      );

    totalPoints += Number(costLogsResult[0]?.totalPoints ?? 0);

    return this.pointsToYuan(totalPoints, pointsPerYuan);
  }

  /**
   * 查询某月预算使用状态
   */
  async getBudgetStatus(month: string, userId: string): Promise<BudgetStatusResponse> {
    const budget = await this.getBudget(month);
    const spentAmount = await this.getMonthSpentAmount(month, userId);

    // 没有预算或预算为 0 或未启用：返回 normal，不告警
    if (!budget || !budget.enabled || budget.budgetAmount <= 0) {
      return {
        month,
        budgetAmount: 0,
        spentAmount,
        usedPercent: 0,
        status: 'normal',
        warningThreshold: 80,
        remainingAmount: 0,
      };
    }

    const budgetAmount = budget.budgetAmount;
    const usedPercent = Number(
      ((spentAmount / budgetAmount) * 100).toFixed(2),
    );
    const remainingAmount = Number(
      Math.max(0, budgetAmount - spentAmount).toFixed(2),
    );

    let status: BudgetStatus;
    if (usedPercent >= 100) {
      status = 'exceeded';
    } else if (usedPercent >= budget.warningThreshold) {
      status = 'warning';
    } else {
      status = 'normal';
    }

    return {
      month,
      budgetAmount,
      spentAmount,
      usedPercent,
      status,
      warningThreshold: budget.warningThreshold,
      remainingAmount,
    };
  }

  // ========== 成本预估 ==========

  /**
   * 根据任务类型和模型预估费用
   * - video_generation: 单价 × 时长秒数；缺数据时从 cost_logs 最近 10 条同模型取平均
   * - image_generation: 单张平均价格
   * - text: 按 token 数估算，缺数据返回 null
   */
  async estimateCost(params: {
    taskType: string;
    model?: string;
    duration?: number;
    resolution?: string;
    tokens?: number;
  }): Promise<CostEstimateResponse> {
    const { taskType, model, duration, resolution, tokens } = params;
    const pointsPerYuan = await this.systemSettingsService.getNumberSetting(
      'points_per_yuan',
      100,
    );

    // 查询历史数据取平均单价
    const conditions = [eq(costLogs.status, 'success'), eq(costLogs.taskType, taskType)];
    if (model) conditions.push(eq(costLogs.model, model));

    const recentRows = await this.db
      .select({
        points: costLogs.points,
        quantity: costLogs.quantity,
        inputTokens: costLogs.inputTokens,
        outputTokens: costLogs.outputTokens,
      })
      .from(costLogs)
      .where(and(...conditions))
      .orderBy(desc(costLogs.createdAt))
      .limit(10);

    const sampleCount = recentRows.length;

    if (taskType === 'video_generation') {
      // 视频：按秒估算；quantity 存秒数
      const totalPoints = recentRows.reduce(
        (sum: number, row) => sum + Number(row.points),
        0,
      );
      const totalQuantity = recentRows.reduce(
        (sum: number, row) => sum + Number(row.quantity ?? 0),
        0,
      );

      if (sampleCount === 0 || totalQuantity === 0) {
        return {
          taskType,
          model: model ?? '',
          estimate: null,
          reliable: false,
          sampleCount: 0,
          unit: '元',
          note: '暂无历史数据，无法预估',
        };
      }

      const pointsPerSecond = totalPoints / totalQuantity;
      const seconds = duration ?? 10;
      const estimatedPoints = pointsPerSecond * seconds;
      const estimate = Number((await this.pointsToYuan(estimatedPoints, pointsPerYuan)).toFixed(2));

      return {
        taskType,
        model: model ?? '',
        estimate,
        reliable: sampleCount >= 3,
        sampleCount,
        unit: '元',
        note:
          sampleCount < 3
            ? '历史样本不足，预估值仅供参考'
            : resolution
              ? `基于最近 ${sampleCount} 次同模型任务平均，${resolution} 分辨率`
              : `基于最近 ${sampleCount} 次同模型任务平均`,
      };
    }

    if (taskType === 'image_generation') {
      // 图片：单张平均价格
      if (sampleCount === 0) {
        return {
          taskType,
          model: model ?? '',
          estimate: null,
          reliable: false,
          sampleCount: 0,
          unit: '元/张',
          note: '暂无历史数据，无法预估',
        };
      }

      const totalPoints = recentRows.reduce(
        (sum: number, row) => sum + Number(row.points),
        0,
      );
      const avgPoints = totalPoints / sampleCount;
      const estimate = Number((await this.pointsToYuan(avgPoints, pointsPerYuan)).toFixed(4));

      return {
        taskType,
        model: model ?? '',
        estimate,
        reliable: sampleCount >= 3,
        sampleCount,
        unit: '元/张',
        note:
          sampleCount < 3
            ? '历史样本不足，预估值仅供参考'
            : `基于最近 ${sampleCount} 次同模型任务平均`,
      };
    }

    // text / token 类
    if (taskType === 'text') {
      if (sampleCount === 0) {
        return {
          taskType,
          model: model ?? '',
          estimate: null,
          reliable: false,
          sampleCount: 0,
          unit: '元/1K tokens',
          note: '暂无历史数据，无法预估',
        };
      }

      const totalPoints = recentRows.reduce(
        (sum: number, row) => sum + Number(row.points),
        0,
      );
      const totalTokens = recentRows.reduce(
        (sum: number, row) =>
          sum + Number(row.inputTokens ?? 0) + Number(row.outputTokens ?? 0),
        0,
      );

      if (totalTokens === 0) {
        return {
          taskType,
          model: model ?? '',
          estimate: null,
          reliable: false,
          sampleCount,
          unit: '元/1K tokens',
          note: '历史数据无 token 记录，无法预估',
        };
      }

      const pointsPerToken = totalPoints / totalTokens;
      const tokenCount = tokens ?? 1000;
      const estimatedPoints = pointsPerToken * tokenCount;
      const estimate = Number((await this.pointsToYuan(estimatedPoints, pointsPerYuan)).toFixed(4));

      return {
        taskType,
        model: model ?? '',
        estimate,
        reliable: sampleCount >= 3,
        sampleCount,
        unit: '元',
        note:
          sampleCount < 3
            ? '历史样本不足，预估值仅供参考'
            : `基于最近 ${sampleCount} 次同模型任务平均，约 ${tokenCount} tokens`,
      };
    }

    return {
      taskType,
      model: model ?? '',
      estimate: null,
      reliable: false,
      sampleCount: 0,
      note: '不支持的任务类型',
    };
  }

  /**
   * 按关联任务（ref_type + ref_id）聚合费用 Top 20
   */
  async getRefBreakdown(
    range: DateRange,
    userId: string,
    recordType?: string,
  ): Promise<RefCostBreakdownResponse> {
    const isAdmin = await this.isAdmin();
    const pointsPerYuan = await this.systemSettingsService.getNumberSetting(
      'points_per_yuan',
      100,
    );
    const ownerFilter = isAdmin
      ? sql.raw('1=1')
      : sql`(${costLogs.createdBy}).user_id = ${userId}`;

    const recordTypeFilter = recordType && recordType !== 'all'
      ? eq(costLogs.recordType, recordType)
      : undefined;

    const rows = await this.db
      .select({
        refType: costLogs.refType,
        refId: costLogs.refId,
        totalPoints: sql<number>`COALESCE(SUM(${costLogs.points}::numeric), 0)`,
        calls: count(),
      })
      .from(costLogs)
      .where(
        and(
          ownerFilter,
          eq(costLogs.status, 'success'),
          gte(costLogs.createdAt, range.start),
          lt(costLogs.createdAt, range.end),
          sql`${costLogs.refId} IS NOT NULL AND ${costLogs.refId} <> ''`,
          ...(recordTypeFilter ? [recordTypeFilter] : []),
        ),
      )
      .groupBy(costLogs.refType, costLogs.refId)
      .orderBy(desc(sql`COALESCE(SUM(${costLogs.points}::numeric), 0)`))
      .limit(20);

    let totalPoints = 0;
    const rawItems = rows
      .filter((row) => row.refType && row.refId)
      .map((row) => {
        const points = Number(row.totalPoints);
        totalPoints += points;
        return {
          refType: row.refType as string,
          refId: row.refId as string,
          points,
          calls: Number(row.calls),
        };
      });

    const totalCost = await this.pointsToYuan(totalPoints, pointsPerYuan);

    // 按 ref_type 收集 ref_id 列表，批量查名称
    const videoTaskIds: string[] = [];
    const scriptCodes: string[] = [];
    const hookTestIds: string[] = [];

    for (const item of rawItems) {
      if (item.refType === 'video_task') {
        videoTaskIds.push(item.refId);
      } else if (item.refType === 'script') {
        scriptCodes.push(item.refId);
      } else if (item.refType === 'hook_test') {
        hookTestIds.push(item.refId);
      }
    }

    const nameMap = new Map<string, string>();

    if (videoTaskIds.length > 0) {
      const vtRows = await this.db
        .select({
          id: videoTasks.id,
          taskNo: videoTasks.taskNo,
        })
        .from(videoTasks)
        .where(inArray(videoTasks.id, videoTaskIds));
      for (const row of vtRows) {
        nameMap.set(`video_task:${row.id}`, row.taskNo);
      }
    }

    if (scriptCodes.length > 0) {
      const sRows = await this.db
        .select({
          code: scripts.code,
          title: scripts.title,
        })
        .from(scripts)
        .where(inArray(scripts.code, scriptCodes));
      for (const row of sRows) {
        nameMap.set(`script:${row.code}`, row.title);
      }
    }

    if (hookTestIds.length > 0) {
      const htRows = await this.db
        .select({
          id: hookTests.id,
          productName: hookTests.productName,
          hookType: hookTests.hookType,
        })
        .from(hookTests)
        .where(inArray(hookTests.id, hookTestIds));
      for (const row of htRows) {
        nameMap.set(
          `hook_test:${row.id}`,
          `${row.productName} - ${row.hookType}`,
        );
      }
    }

    const items = await Promise.all(
      rawItems.map(async (item) => {
        const cost = await this.pointsToYuan(item.points, pointsPerYuan);
        const percentage =
          totalPoints > 0
            ? Number(((item.points / totalPoints) * 100).toFixed(1))
            : 0;
        const refName =
          nameMap.get(`${item.refType}:${item.refId}`) ?? item.refId;
        return {
          refType: item.refType,
          refId: item.refId,
          refName,
          cost,
          calls: item.calls,
          percentage,
        };
      }),
    );

    return { items, totalCost };
  }

  /**
   * 按产品聚合脚本类费用
   */
  async getProductBreakdown(
    range: DateRange,
    userId: string,
    recordType?: string,
  ): Promise<ProductCostBreakdownResponse> {
    const isAdmin = await this.isAdmin();
    const pointsPerYuan = await this.systemSettingsService.getNumberSetting(
      'points_per_yuan',
      100,
    );
    const ownerFilter = isAdmin
      ? sql.raw('1=1')
      : sql`(${costLogs.createdBy}).user_id = ${userId}`;

    const recordTypeFilter = recordType && recordType !== 'all'
      ? eq(costLogs.recordType, recordType)
      : undefined;

    const rows = await this.db
      .select({
        productCode: products.code,
        productName: products.name,
        category: products.category,
        totalPoints: sql<number>`COALESCE(SUM(${costLogs.points}::numeric), 0)`,
        calls: count(),
      })
      .from(costLogs)
      .innerJoin(scripts, eq(costLogs.refId, scripts.code))
      .innerJoin(products, eq(scripts.relatedProductCode, products.code))
      .where(
        and(
          ownerFilter,
          eq(costLogs.status, 'success'),
          eq(costLogs.refType, 'script'),
          gte(costLogs.createdAt, range.start),
          lt(costLogs.createdAt, range.end),
          ...(recordTypeFilter ? [recordTypeFilter] : []),
        ),
      )
      .groupBy(products.code, products.name, products.category)
      .orderBy(desc(sql`COALESCE(SUM(${costLogs.points}::numeric), 0)`));

    let totalPoints = 0;
    const items = rows.map((row) => {
      const points = Number(row.totalPoints);
      totalPoints += points;
      return {
        productCode: row.productCode,
        productName: row.productName,
        category: row.category,
        points,
        calls: Number(row.calls),
      };
    });

    const totalCost = await this.pointsToYuan(totalPoints, pointsPerYuan);

    const result = await Promise.all(
      items.map(async (item) => {
        const cost = await this.pointsToYuan(item.points, pointsPerYuan);
        const percentage =
          totalPoints > 0
            ? Number(((item.points / totalPoints) * 100).toFixed(1))
            : 0;
        return {
          productCode: item.productCode,
          productName: item.productName,
          category: item.category,
          cost,
          calls: item.calls,
          percentage,
        };
      }),
    );

    return { items: result, totalCost };
  }
}
