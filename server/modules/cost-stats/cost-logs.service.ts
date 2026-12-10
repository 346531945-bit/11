/**
 * CostLogsService — AI 调用费用日志服务
 */

import { Injectable, Inject, Logger } from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@server/selfhosted/platform.module';
import { costLogs } from '@server/database/schema';
import { sql } from 'drizzle-orm';

export interface CostLogRecordInput {
  taskType: string;
  capability: string;
  providerId?: string;
  providerName?: string;
  model?: string;
  refType?: string;
  refId?: string;
  inputTokens?: number;
  outputTokens?: number;
  quantity: number;
  points: number;
  status: 'success' | 'failed';
  errorMessage?: string;
  /** 记录类型：estimated（预估）/ actual（实扣） */
  recordType?: 'estimated' | 'actual';
  /** 服务商原始积分/点数 */
  rawCredits?: string;
  /** 服务商原始金额 */
  rawAmount?: number;
  /** 币种，默认 CNY */
  currency?: string;
  /** 服务商回执快照 */
  rawReceipt?: Record<string, unknown>;
}

@Injectable()
export class CostLogsService {
  private readonly logger = new Logger(CostLogsService.name);

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
  ) {}

  /**
   * 记录一条 AI 调用费用日志（fire-and-forget 调用方负责）
   */
  async record(input: CostLogRecordInput): Promise<void> {
    try {
      await this.db.insert(costLogs).values({
        taskType: input.taskType,
        capability: input.capability,
        providerId: input.providerId,
        providerName: input.providerName,
        model: input.model,
        refType: input.refType,
        refId: input.refId,
        inputTokens: input.inputTokens ?? 0,
        outputTokens: input.outputTokens ?? 0,
        quantity: input.quantity,
        points: String(input.points),
        status: input.status,
        errorMessage: input.errorMessage,
        recordType: input.recordType ?? 'estimated',
        rawCredits: input.rawCredits,
        rawAmount: input.rawAmount !== undefined ? String(input.rawAmount) : null,
        currency: input.currency ?? null,
        rawReceipt: input.rawReceipt ?? null,
      })
      .onConflictDoNothing({
        target: [costLogs.refType, costLogs.refId, costLogs.recordType, costLogs.status],
        where: sql`ref_type IS NOT NULL AND ref_id IS NOT NULL AND ref_id <> ''`,
      });
    } catch (e) {
      this.logger.error(
        `费用日志写入失败: ${e instanceof Error ? e.message : String(e)}`,
      );
      throw e;
    }
  }
}
