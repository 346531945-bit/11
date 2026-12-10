import { Injectable, Inject, Logger } from '@nestjs/common';
import { DRIZZLE_DATABASE, AuthNPaasService, type PostgresJsDatabase } from '@server/selfhosted/platform.module';
// eslint-disable-next-line import/no-extraneous-dependencies
import { PermissionService } from '@server/selfhosted/platform.module';
import { operationLogs } from '@server/database/schema';
import type { OperationLog, OperationLogListQuery, ListResponse, LogStatus } from '@shared/api.interface';
import { eq, and, gte, lt, ilike, or, desc, sql } from 'drizzle-orm';
import { count } from 'drizzle-orm';
import { buildIlikePattern } from '@server/common/utils/escape-like';

export interface CreateLogData {
  module: string;
  action: string;
  targetType?: string;
  targetCode?: string;
  targetName?: string;
  detail?: string;
  status?: LogStatus;
  errorMessage?: string;
  operatorId?: string;
  operatorName?: string;
}

@Injectable()
export class OperationLogService {
  private readonly logger = new Logger(OperationLogService.name);

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly authnService: AuthNPaasService,
    private readonly permissionService: PermissionService,
  ) {}

  private async isAdmin(): Promise<boolean> {
    try {
      const permData = await this.permissionService.getUserPermissions({});
      if (!permData || !permData.roles || permData.roles.length === 0) return false;
      return permData.roles.includes('admin');
    } catch {
      return false;
    }
  }

  async create(data: CreateLogData): Promise<void> {
    try {
      let opName: string;
      if (data.operatorName) {
        opName = data.operatorName;
      } else if (data.operatorId) {
        opName = await this.fetchOperatorName(data.operatorId);
      } else {
        opName = '匿名用户';
      }
      const detail = this.truncateForLog(data.detail ?? '');
      const errorMessage = this.truncateForLog(data.errorMessage ?? '');

      await this.db.insert(operationLogs).values({
        module: data.module,
        action: data.action,
        targetType: data.targetType ?? '',
        targetCode: data.targetCode ?? '',
        targetName: data.targetName ?? '',
        detail,
        status: data.status ?? 'success',
        errorMessage,
        operatorName: opName,
        ...(data.operatorId
          ? { operator: data.operatorId }
          : {}),
      });
    } catch (err) {
      this.logger.error('记录操作日志失败', err instanceof Error ? err.stack : String(err));
    }
  }

  private truncateForLog(text: string): string {
    const maxLen = 10240;
    if (text.length <= maxLen) return text;
    return `${text.slice(0, maxLen)}... [已截断，原长${text.length}字符]`;
  }

  private async fetchOperatorName(userId: string): Promise<string> {
    try {
      const users = await this.authnService.listUsersByIds([userId]);
      const user = users[0];
      if (user?.name) {
        const nameObj = user.name as { zh_cn?: string; en_us?: string };
        const name = nameObj.zh_cn ?? nameObj.en_us;
        if (name) return name;
      }
    } catch (err) {
      this.logger.warn(`查询用户姓名失败: ${userId}`, err instanceof Error ? err.stack : String(err));
    }
    return `用户${userId.slice(-6)}`;
  }

  async list(
    query: OperationLogListQuery,
    operatorId?: string,
  ): Promise<ListResponse<OperationLog>> {
    const page = query.page ?? 1;
    const pageSize = Math.min(query.pageSize ?? 20, 100);

    const whereConditions = [];
    if (query.module) whereConditions.push(eq(operationLogs.module, query.module));
    if (query.action) whereConditions.push(eq(operationLogs.action, query.action));
    if (query.status) whereConditions.push(eq(operationLogs.status, query.status));

    if (query.keyword) {
      const kw = buildIlikePattern(query.keyword);
      whereConditions.push(
        or(
          ilike(operationLogs.targetCode, kw),
          ilike(operationLogs.targetName, kw),
          ilike(operationLogs.detail, kw),
        ),
      );
    }

    if (query.startDate) {
      whereConditions.push(gte(operationLogs.createdAt, new Date(query.startDate)));
    }
    if (query.endDate) {
      const end = new Date(query.endDate);
      end.setHours(23, 59, 59, 999);
      whereConditions.push(lt(operationLogs.createdAt, end));
    }

    // 归属校验：非管理员只看自己的操作日志
    // 注：数据库 RLS 因平台连接角色 bypass 受限，此处为应用层过滤
    if (operatorId) {
      const admin = await this.isAdmin();
      if (!admin) {
        whereConditions.push(
          sql`(${operationLogs.operator}).user_id = ${operatorId}`,
        );
      }
    }

    const where = whereConditions.length > 0 ? and(...whereConditions) : undefined;

    const [rows, totalResult] = await Promise.all([
      this.db
        .select({
          id: operationLogs.id,
          module: operationLogs.module,
          action: operationLogs.action,
          targetType: operationLogs.targetType,
          targetCode: operationLogs.targetCode,
          targetName: operationLogs.targetName,
          detail: operationLogs.detail,
          status: operationLogs.status,
          errorMessage: operationLogs.errorMessage,
          operatorName: operationLogs.operatorName,
          createdAt: operationLogs.createdAt,
        })
        .from(operationLogs)
        .where(where)
        .orderBy(desc(operationLogs.createdAt))
        .limit(pageSize)
        .offset((page - 1) * pageSize),
      this.db
        .select({ count: count() })
        .from(operationLogs)
        .where(where),
    ]);

    const items: OperationLog[] = rows.map((row) => ({
      id: row.id,
      module: row.module,
      action: row.action,
      targetType: row.targetType,
      targetCode: row.targetCode,
      targetName: row.targetName,
      detail: row.detail,
      status: row.status as OperationLog['status'],
      errorMessage: row.errorMessage,
      operatorName: row.operatorName || '匿名用户',
      createdAt: row.createdAt.toISOString(),
    }));

    return {
      items,
      total: Number(totalResult[0]?.count ?? 0),
    };
  }
}
