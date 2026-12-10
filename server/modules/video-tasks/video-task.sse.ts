import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@server/selfhosted/platform.module';
import { eq } from 'drizzle-orm';
import { videoTasks } from '@server/database/schema';
import { SSE } from '@server/common/constants';
import type { Response } from 'express';

/**
 * 视频任务 SSE 管理器
 * 管理每个任务的订阅者，状态变化时向所有订阅者推送消息
 */
@Injectable()
export class VideoTaskSseManager implements OnModuleDestroy {
  private readonly logger = new Logger(VideoTaskSseManager.name);

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
  ) {
    this.heartbeatTimer = setInterval(() => {
      this.sendHeartbeat();
    }, 30000);
  }

  /** 心跳定时器：每 30 秒发送注释帧，防止网关超时断开 */
  private readonly heartbeatTimer: NodeJS.Timeout;

  /** 按 taskId 订阅（单任务详情页用） */
  private readonly subscribers = new Map<string, Set<Response>>();

  /** 按 userId 订阅（任务列表页用，一个连接收所有任务变更） */
  private readonly userConnections = new Map<string, Set<Response>>();

  /**
   * 校验用户是否有权订阅指定任务
   * 任务不存在或归属不一致返回 false
   */
  async canSubscribeTask(taskId: string, userId: string): Promise<boolean> {
    try {
      const rows = await this.db
        .select({ createdBy: videoTasks.createdBy })
        .from(videoTasks)
        .where(eq(videoTasks.id, taskId))
        .limit(1);
      if (rows.length === 0) return false;
      return rows[0].createdBy === userId;
    } catch (err) {
      this.logger.warn(`校验任务订阅权限失败 taskId=${taskId}`, err);
      return false;
    }
  }

  /**
   * 订阅指定任务的状态变更（需校验归属）
   * 连接关闭时自动清理订阅
   */
  async subscribe(taskId: string, userId: string, res: Response): Promise<void> {
    const canSubscribe = await this.canSubscribeTask(taskId, userId);
    if (!canSubscribe) {
      res.write('event: error\ndata: {"message":"无权订阅该任务"}\n\n');
      res.end();
      return;
    }

    let set = this.subscribers.get(taskId);
    if (!set) {
      set = new Set();
      this.subscribers.set(taskId, set);
    }
    set.add(res);

    res.on('close', () => {
      this.unsubscribe(taskId, res);
    });
  }

  /**
   * 取消订阅
   */
  unsubscribe(taskId: string, res: Response): void {
    const set = this.subscribers.get(taskId);
    if (set) {
      set.delete(res);
      if (set.size === 0) {
        this.subscribers.delete(taskId);
      }
    }
  }

  /**
   * 向指定任务的所有订阅者推送消息
   */
  publish(taskId: string, data: unknown): void {
    const set = this.subscribers.get(taskId);
    if (!set || set.size === 0) return;

    const payload = `data: ${JSON.stringify(data)}\n\n`;

    for (const res of set) {
      try {
        res.write(payload);
      } catch (err) {
        this.logger.warn(`SSE 推送失败 taskId=${taskId}`, err);
        this.unsubscribe(taskId, res);
      }
    }
  }

  /**
   * 获取订阅者数量（调试用）
   */
  getSubscriberCount(taskId: string): number {
    return this.subscribers.get(taskId)?.size ?? 0;
  }

  // ===== 用户级连接管理 =====

  /**
   * 添加用户级 SSE 连接
   * 单用户连接数超过上限时，自动关闭最老的连接（FIFO），防止开几十个标签页占满连接
   */
  addConnection(userId: string, res: Response): void {
    let set = this.userConnections.get(userId);
    if (!set) {
      set = new Set();
      this.userConnections.set(userId, set);
    }

    // 超过单用户连接上限时，关闭最老的连接
    if (set.size >= SSE.MAX_CONNECTIONS_PER_USER) {
      const oldest = [...set][0];
      if (oldest) {
        try {
          oldest.write('event: connection_replaced\ndata: {"message":"新连接已替换此连接"}\n\n');
          oldest.end();
        } catch {
          // ignore
        }
        set.delete(oldest);
        this.logger.log(
          `用户 ${userId} 连接数达上限 ${SSE.MAX_CONNECTIONS_PER_USER}，已关闭最老连接`,
        );
      }
    }

    set.add(res);

    // 连接关闭时自动清理
    res.on('close', () => {
      this.removeConnection(userId, res);
    });
  }

  /**
   * 移除用户级 SSE 连接
   */
  removeConnection(userId: string, res: Response): void {
    const set = this.userConnections.get(userId);
    if (set) {
      set.delete(res);
      if (set.size === 0) {
        this.userConnections.delete(userId);
      }
    }
  }

  /**
   * 向指定用户的所有 SSE 连接推送任务更新
   */
  broadcastUpdate(userId: string, data: unknown): void {
    const set = this.userConnections.get(userId);
    if (!set || set.size === 0) return;

    const payload = `data: ${JSON.stringify(data)}\n\n`;

    for (const res of set) {
      try {
        res.write(payload);
      } catch (err) {
        this.logger.warn(`SSE 用户推送失败 userId=${userId}`, err);
        this.removeConnection(userId, res);
      }
    }
  }

  /**
   * 获取用户连接数（调试用）
   */
  getUserConnectionCount(userId: string): number {
    return this.userConnections.get(userId)?.size ?? 0;
  }

  /**
   * 向所有活跃连接发送心跳注释帧，防止网关超时断开
   * 写入失败的连接自动清理
   */
  private sendHeartbeat(): void {
    const heartbeatPayload = ': ping\n\n';

    // 任务级订阅者
    for (const [taskId, set] of this.subscribers) {
      for (const res of set) {
        try {
          res.write(heartbeatPayload);
        } catch {
          this.unsubscribe(taskId, res);
        }
      }
    }

    // 用户级连接
    for (const [userId, set] of this.userConnections) {
      for (const res of set) {
        try {
          res.write(heartbeatPayload);
        } catch {
          this.removeConnection(userId, res);
        }
      }
    }
  }

  onModuleDestroy(): void {
    // 清理任务级订阅
    for (const [taskId, set] of this.subscribers) {
      for (const res of set) {
        try {
          res.end();
        } catch {
          // ignore
        }
      }
      this.subscribers.delete(taskId);
    }
    // 清理用户级连接
    for (const [userId, set] of this.userConnections) {
      for (const res of set) {
        try {
          res.end();
        } catch {
          // ignore
        }
      }
      this.userConnections.delete(userId);
    }
    clearInterval(this.heartbeatTimer);
    this.logger.log('SSE 管理器已清理');
  }
}
