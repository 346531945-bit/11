import { Injectable, Inject } from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@server/selfhosted/platform.module';
import { desc, sql, and, gte, lt } from 'drizzle-orm';
import { products, characters, scripts, errors, skills, apiConfigs, videoTasks, finalVideos } from '@server/database/schema';
import type {
  OverviewStats,
  OverviewRecentTask,
  OverviewProviderStatus,
  OverviewTrendsResponse,
  OverviewTrendPoint,
  OverviewSummaryResponse,
} from '@shared/api.interface';

@Injectable()
export class OverviewService {
  constructor(@Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase) {}

  async getStats(): Promise<OverviewStats> {
    const [row] = await this.db
      .select({
        productCount: sql<number>`(SELECT count(*) FROM ${products})`,
        characterCount: sql<number>`(SELECT count(*) FROM ${characters})`,
        scriptCount: sql<number>`(SELECT count(*) FROM ${scripts})`,
        errorCount: sql<number>`(SELECT count(*) FROM ${errors})`,
        skillCount: sql<number>`(SELECT count(*) FROM ${skills})`,
        apiConfigCount: sql<number>`(SELECT count(*) FROM ${apiConfigs})`,
        videoTaskCount: sql<number>`(SELECT count(*) FROM ${videoTasks})`,
        finalVideoCount: sql<number>`(SELECT count(*) FROM ${finalVideos})`,
      })
      .from(products)
      .limit(1);

    return {
      productCount: Number(row?.productCount ?? 0),
      characterCount: Number(row?.characterCount ?? 0),
      scriptCount: Number(row?.scriptCount ?? 0),
      errorCount: Number(row?.errorCount ?? 0),
      skillCount: Number(row?.skillCount ?? 0),
      apiConfigCount: Number(row?.apiConfigCount ?? 0),
      videoTaskCount: Number(row?.videoTaskCount ?? 0),
      finalVideoCount: Number(row?.finalVideoCount ?? 0),
    };
  }

  async getRecentTasks(
    userId: string,
    isAdmin: boolean,
  ): Promise<{ items: OverviewRecentTask[] }> {
    const ownerFilter = isAdmin
      ? sql.raw('1=1')
      : sql`(${videoTasks.createdBy}).user_id = ${userId}`;

    const rows = await this.db
      .select({
        id: videoTasks.id,
        taskNo: videoTasks.taskNo,
        productName: videoTasks.productName,
        status: videoTasks.status,
        createdAt: videoTasks.createdAt,
      })
      .from(videoTasks)
      .where(ownerFilter)
      .orderBy(desc(videoTasks.createdAt))
      .limit(5);

    const items: OverviewRecentTask[] = rows.map((row) => ({
      id: row.id,
      taskNo: row.taskNo,
      productName: row.productName,
      status: row.status,
      createdAt: row.createdAt.toISOString(),
    }));

    return { items };
  }

  async getProviders(): Promise<{ items: OverviewProviderStatus[] }> {
    const rows = await this.db
      .select({
        id: apiConfigs.id,
        name: apiConfigs.platform,
        provider: apiConfigs.platform,
        isEnabled: apiConfigs.isEnabled,
      })
      .from(apiConfigs)
      .orderBy(desc(apiConfigs.isEnabled), desc(apiConfigs.priority))
      .limit(3);

    const items: OverviewProviderStatus[] = rows.map((row) => ({
      id: row.id,
      name: row.name,
      provider: row.provider,
      isEnabled: row.isEnabled,
    }));

    return { items };
  }

  async getTrends(
    days: number,
    userId: string,
    isAdmin: boolean,
  ): Promise<OverviewTrendsResponse> {
    const safeDays = Math.max(1, Math.min(days, 30));

    // 按 Asia/Shanghai (UTC+8) 计算日期范围
    const now = new Date();
    const shanghaiNow = new Date(now.getTime() + 8 * 60 * 60 * 1000);
    const todayStr = shanghaiNow.toISOString().slice(0, 10);

    // 生成日期序列（YYYY-MM-DD，Asia/Shanghai 日期）
    const dateList: string[] = [];
    for (let i = safeDays - 1; i >= 0; i -= 1) {
      const d = new Date(shanghaiNow.getTime() - i * 24 * 60 * 60 * 1000);
      dateList.push(d.toISOString().slice(0, 10));
    }

    // 计算时间范围：第一天 00:00:00 +08:00 ~ 今天 23:59:59 +08:00
    const firstDate = dateList[0];
    // 转成 UTC 时间戳: YYYY-MM-DD 00:00:00 +08 = YYYY-MM-DD 前一天 16:00:00 UTC
    const startUtc = new Date(`${firstDate}T00:00:00+08:00`).toISOString();
    // 结束时间：今天结束（明天 00:00:00 +08:00）
    const endDateObj = new Date(shanghaiNow.getTime() + 24 * 60 * 60 * 1000);
    const tomorrowStr = endDateObj.toISOString().slice(0, 10);
    const endUtc = new Date(`${tomorrowStr}T00:00:00+08:00`).toISOString();

    const ownerFilter = isAdmin
      ? sql.raw('1=1')
      : sql`(${videoTasks.createdBy}).user_id = ${userId}`;

    // 按天聚合趋势数据
    const rows = await this.db
      .select({
        date: sql<string>`to_char(${videoTasks.createdAt} AT TIME ZONE 'Asia/Shanghai', 'YYYY-MM-DD') AS date`,
        total: sql<number>`COUNT(*)`,
        succeeded: sql<number>`COUNT(*) FILTER (WHERE ${videoTasks.status} = 'succeeded')`,
        failed: sql<number>`COUNT(*) FILTER (WHERE ${videoTasks.status} = 'failed')`,
        pointsCharged: sql<number>`COALESCE(SUM(${videoTasks.pointsCharged}), 0)`,
      })
      .from(videoTasks)
      .where(
        and(
          gte(videoTasks.createdAt, sql`${startUtc}::timestamptz`),
          lt(videoTasks.createdAt, sql`${endUtc}::timestamptz`),
          ownerFilter,
        ),
      )
      .groupBy(sql`date`)
      .orderBy(sql`date`);

    // 补全缺失的日期
    const pointMap = new Map<string, OverviewTrendPoint>();
    for (const row of rows) {
      pointMap.set(row.date, {
        date: row.date,
        total: Number(row.total),
        succeeded: Number(row.succeeded),
        failed: Number(row.failed),
        pointsCharged: Number(row.pointsCharged),
      });
    }

    const points: OverviewTrendPoint[] = [];
    for (const dateStr of dateList) {
      points.push(
        pointMap.get(dateStr) ?? {
          date: dateStr,
          total: 0,
          succeeded: 0,
          failed: 0,
          pointsCharged: 0,
        },
      );
    }

    // 汇总指标（基于聚合数据计算）
    const totalTasks = points.reduce((sum: number, p: OverviewTrendPoint) => sum + p.total, 0);
    const totalSucceeded = points.reduce((sum: number, p: OverviewTrendPoint) => sum + p.succeeded, 0);
    const totalPoints = points.reduce((sum: number, p: OverviewTrendPoint) => sum + p.pointsCharged, 0);

    const successRate = totalTasks > 0 ? Number(((totalSucceeded / totalTasks) * 100).toFixed(1)) : 0;

    // 平均生成耗时（仅 succeeded 且有 completed_at 的任务）
    let avgDurationMin = 0;
    const durationResult = await this.db
      .select({
        avgSeconds: sql<number>`COALESCE(AVG(EXTRACT(EPOCH FROM (${videoTasks.completedAt} - ${videoTasks.createdAt}))), 0)`,
      })
      .from(videoTasks)
      .where(
        and(
          gte(videoTasks.createdAt, sql`${startUtc}::timestamptz`),
          lt(videoTasks.createdAt, sql`${endUtc}::timestamptz`),
          sql`${videoTasks.status} = 'succeeded'`,
          sql`${videoTasks.completedAt} IS NOT NULL`,
          ownerFilter,
        ),
      );

    const avgSeconds = Number(durationResult[0]?.avgSeconds ?? 0);
    if (avgSeconds > 0) {
      avgDurationMin = Number((avgSeconds / 60).toFixed(1));
    }

    return {
      points,
      summary: {
        successRate,
        avgDurationMin,
        totalPoints,
      },
    };
  }

  async getSummary(
    days: number,
    userId: string,
    isAdmin: boolean,
  ): Promise<OverviewSummaryResponse> {
    const stats = await this.getStats();
    const recentTasksResult = await this.getRecentTasks(userId, isAdmin);
    const providersResult = await this.getProviders();
    const trends = await this.getTrends(days, userId, isAdmin);
    return {
      stats,
      recentTasks: recentTasksResult.items,
      providers: providersResult.items,
      trends,
    };
  }
}
