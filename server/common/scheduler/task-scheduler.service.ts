import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';

export interface ScheduledTaskInfo {
  name: string;
  intervalMs: number;
  lastRunAt: Date | null;
  lastErrorAt: Date | null;
  lastErrorMessage: string | null;
  runCount: number;
  errorCount: number;
  isRunning: boolean;
}

interface ScheduledTask extends ScheduledTaskInfo {
  handler: () => Promise<void>;
  timer: ReturnType<typeof setInterval> | null;
}

@Injectable()
export class TaskSchedulerService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(TaskSchedulerService.name);
  private readonly tasks = new Map<string, ScheduledTask>();
  private started = false;

  /**
   * 注册一个定时任务。
   * 任务自带"上次未跑完就跳过本次"的去重锁，单实例内有效。
   *
   * @param name 任务唯一名称
   * @param intervalMs 执行间隔（毫秒）
   * @param handler 任务处理函数
   */
  registerTask(
    name: string,
    intervalMs: number,
    handler: () => Promise<void>,
  ): void {
    if (this.tasks.has(name)) {
      this.logger.warn(`任务 [${name}] 已注册，跳过重复注册`);
      return;
    }

    const task: ScheduledTask = {
      name,
      intervalMs,
      handler,
      timer: null,
      lastRunAt: null,
      lastErrorAt: null,
      lastErrorMessage: null,
      runCount: 0,
      errorCount: 0,
      isRunning: false,
    };

    this.tasks.set(name, task);
    this.logger.log(`任务 [${name}] 已注册，间隔 ${intervalMs}ms`);

    // 如果调度器已经启动，立即启动该任务的定时器
    if (this.started) {
      this.startTask(task);
    }
  }

  /**
   * 获取单个任务的状态信息
   */
  getTaskInfo(name: string): ScheduledTaskInfo | null {
    const task = this.tasks.get(name);
    if (!task) return null;
    const { handler: _handler, timer: _timer, ...info } = task;
    return info;
  }

  /**
   * 获取所有任务的状态信息
   */
  getAllTaskInfo(): ScheduledTaskInfo[] {
    return Array.from(this.tasks.values()).map((task) => {
      const { handler: _handler, timer: _timer, ...info } = task;
      return info;
    });
  }

  onModuleInit(): void {
    this.startAll();
  }

  onModuleDestroy(): void {
    this.stopAll();
  }

  startAll(): void {
    if (this.started) return;
    this.started = true;
    this.logger.log(`启动调度器，共 ${this.tasks.size} 个任务`);
    for (const task of this.tasks.values()) {
      this.startTask(task);
    }
  }

  stopAll(): void {
    if (!this.started) return;
    this.started = false;
    this.logger.log(`停止调度器，共 ${this.tasks.size} 个任务`);
    for (const task of this.tasks.values()) {
      this.stopTask(task);
    }
  }

  private startTask(task: ScheduledTask): void {
    if (task.timer) return;
    task.timer = setInterval(() => {
      void this.runTick(task);
    }, task.intervalMs);
    this.logger.debug(`任务 [${task.name}] 定时器已启动`);
  }

  private stopTask(task: ScheduledTask): void {
    if (!task.timer) return;
    clearInterval(task.timer);
    task.timer = null;
    this.logger.debug(`任务 [${task.name}] 定时器已停止`);
  }

  private async runTick(task: ScheduledTask): Promise<void> {
    if (task.isRunning) {
      this.logger.debug(
        `任务 [${task.name}] 上一轮仍在执行，跳过本次触发`,
      );
      return;
    }

    task.isRunning = true;
    task.lastRunAt = new Date();
    try {
      await task.handler();
      task.runCount += 1;
    } catch (err) {
      task.errorCount += 1;
      task.lastErrorAt = new Date();
      task.lastErrorMessage = err instanceof Error ? err.message : String(err);
      this.logger.error(
        `任务 [${task.name}] 执行异常`,
        err instanceof Error ? err.stack : String(err),
      );
    } finally {
      task.isRunning = false;
    }
  }
}
