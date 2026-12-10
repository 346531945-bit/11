import { Controller, Get, Inject } from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@server/selfhosted/platform.module';
import { sql } from 'drizzle-orm';
import { TaskSchedulerService } from '@server/common/scheduler/task-scheduler.service';
import type { ScheduledTaskInfo } from '@server/common/scheduler/task-scheduler.service';

interface HealthMemoryInfo {
  heapUsedMB: number;
  heapTotalMB: number;
  rssMB: number;
  externalMB: number;
}

interface HealthDbInfo {
  status: 'ok' | 'error';
  latencyMs?: number;
  error?: string;
}

interface HealthResponse {
  status: 'ok';
  timestamp: string;
  uptimeSeconds: number;
  memory: HealthMemoryInfo;
  scheduledTasks: ScheduledTaskInfo[];
  pid: number;
  nodeVersion: string;
  db: HealthDbInfo;
}

@Controller('api/health')
export class HealthController {
  constructor(
    private readonly taskSchedulerService: TaskSchedulerService,
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
  ) {}

  @Get()
  async getHealth(): Promise<HealthResponse> {
    const mem = process.memoryUsage();
    const db = await this.checkDb();
    return {
      status: 'ok',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      memory: {
        heapUsedMB: Math.round(mem.heapUsed / 1024 / 1024),
        heapTotalMB: Math.round(mem.heapTotal / 1024 / 1024),
        rssMB: Math.round(mem.rss / 1024 / 1024),
        externalMB: Math.round(mem.external / 1024 / 1024),
      },
      scheduledTasks: this.taskSchedulerService.getAllTaskInfo(),
      pid: process.pid,
      nodeVersion: process.version,
      db,
    };
  }

  private async checkDb(): Promise<HealthDbInfo> {
    const timeoutMs = 2000;
    const start = Date.now();
    try {
      await Promise.race([
        this.db.execute(sql`SELECT 1`),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('timeout')), timeoutMs),
        ),
      ]);
      return { status: 'ok', latencyMs: Date.now() - start };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return { status: 'error', latencyMs: Date.now() - start, error: message };
    }
  }
}
