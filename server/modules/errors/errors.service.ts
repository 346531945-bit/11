import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
// eslint-disable-next-line import/no-extraneous-dependencies
import { PermissionService } from '@server/selfhosted/platform.module';
import { and, count, desc, eq, gte, sql } from 'drizzle-orm';
import {
  DRIZZLE_DATABASE,
  type PostgresJsDatabase,
} from '@server/selfhosted/platform.module';
import { errors } from '@server/database/schema';
import { safeDateIso } from '@server/common/utils/date';
import { OperationLogService } from '../operation-logs/operation-log.service';
import type { ErrorRecord, ListResponse } from '@shared/api.interface';
import type { CreateErrorDto } from './dto/create-error.dto';
import type { UpdateErrorDto } from './dto/update-error.dto';

function extractPostgresErrorCode(error: unknown): string | undefined {
  let current: unknown = error;
  for (let depth = 0; depth < 4 && current && typeof current === 'object'; depth += 1) {
    const { code, cause } = current as { code?: unknown; cause?: unknown };
    if (typeof code === 'string') return code;
    current = cause;
  }
  return undefined;
}

function toErrorRecord(row: typeof errors.$inferSelect): ErrorRecord {
  return {
    id: row.id,
    code: row.code,
    type: row.type,
    description: row.description,
    relatedProduct: row.relatedProduct,
    occurrenceCount: row.occurrenceCount,
    scope: row.scope,
    taskType: row.taskType ?? undefined,
    providerName: row.providerName ?? undefined,
    modelName: row.modelName ?? undefined,
    stage: row.stage ?? undefined,
    errorCode: row.errorCode ?? undefined,
    requestSnapshot: row.requestSnapshot ?? undefined,
    resolved: row.resolved,
    resolvedNote: row.resolvedNote ?? undefined,
    resolvedAt: safeDateIso(row.resolvedAt),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

@Injectable()
export class ErrorsService {
  private readonly logger = new Logger(ErrorsService.name);

  /** 连续成功计数：key = success:${taskType}:${providerName}:${modelName}，value = 连续成功次数 */
  private readonly successStreakMap = new Map<string, number>();

  private readonly SUCCESS_STREAK_THRESHOLD = 3;

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly operationLogService: OperationLogService,
    private readonly permissionService: PermissionService,
  ) {}

  private async isAdmin(): Promise<boolean> {
    const permData = await this.permissionService.getUserPermissions({});
    if (!permData || !permData.roles || permData.roles.length === 0) return false;
    return permData.roles.includes('admin');
  }

  async list(options: {
    type?: string;
    providerName?: string;
    taskType?: string;
    resolved?: boolean;
    days?: number;
    userId: string;
  }): Promise<ListResponse<ErrorRecord>> {
    const isAdmin = await this.isAdmin();

    const conditions = [];
    if (!isAdmin) {
      conditions.push(sql`(${errors.createdBy}).user_id = ${options.userId}`);
    }
    if (options?.type) conditions.push(eq(errors.type, options.type));
    if (options?.providerName) conditions.push(eq(errors.providerName, options.providerName));
    if (options?.taskType) conditions.push(eq(errors.taskType, options.taskType));
    if (options?.resolved !== undefined) conditions.push(eq(errors.resolved, options.resolved));
    if (options?.days) {
      const since = new Date(Date.now() - options.days * 24 * 60 * 60 * 1000);
      conditions.push(gte(errors.createdAt, since));
    }

    const whereClause = and(...conditions);

    const [rows, totalResult] = await Promise.all([
      this.db
        .select()
        .from(errors)
        .where(whereClause)
        .orderBy(desc(errors.createdAt)),
      this.db
        .select({ count: count() })
        .from(errors)
        .where(whereClause),
    ]);

    const items: ErrorRecord[] = rows.map((row: typeof errors.$inferSelect) => toErrorRecord(row));
    const total: number = totalResult[0]?.count ?? 0;

    return { items, total };
  }

  async findOne(id: string, userId: string): Promise<ErrorRecord> {
    const rows = await this.db.select().from(errors).where(eq(errors.id, id)).limit(1);
    if (rows.length === 0) {
      throw new NotFoundException('错误记录不存在');
    }
    const isAdmin = await this.isAdmin();
    if (!isAdmin) {
      const createdBy = rows[0].createdBy;
      if (createdBy !== userId) {
        throw new ForbiddenException('无权查看该错误记录');
      }
    }
    return toErrorRecord(rows[0]);
  }

  async create(dto: CreateErrorDto, userId: string): Promise<ErrorRecord> {
    try {
      const rows = await this.db
        .insert(errors)
        .values({
          code: dto.code,
          type: dto.type,
          description: dto.description ?? '',
          relatedProduct: dto.relatedProduct ?? '',
          occurrenceCount: dto.occurrenceCount ?? 0,
          scope: dto.scope ?? 'global',
          taskType: dto.taskType ?? null,
          providerName: dto.providerName ?? null,
          modelName: dto.modelName ?? null,
          stage: dto.stage ?? null,
          errorCode: dto.errorCode ?? null,
          requestSnapshot: dto.requestSnapshot ?? null,
          createdBy: userId,
          updatedBy: userId,
        })
        .returning();
      const created = toErrorRecord(rows[0]);
      void this.operationLogService.create({
        module: '错误记忆库',
        action: '新增',
        targetType: '错误规则',
        targetCode: created.code,
        targetName: created.description.slice(0, 30),
        detail: `新增错误规则「${created.code}」`,
        status: 'success',
        operatorId: userId,
      });
      return created;
    } catch (error: unknown) {
      const pgCode = extractPostgresErrorCode(error);
      if (pgCode === '23505') {
        const updated = await this.db
          .update(errors)
          .set({
            occurrenceCount: sql`${errors.occurrenceCount} + 1`,
            updatedAt: new Date(),
            updatedBy: userId,
          })
          .where(eq(errors.code, dto.code))
          .returning();
        if (updated.length > 0) {
          return toErrorRecord(updated[0]);
        }
      }
      throw error;
    }
  }

  async update(id: string, dto: UpdateErrorDto, userId: string): Promise<ErrorRecord> {
    // 先校验权限
    const existing = await this.db
      .select({ id: errors.id, createdBy: errors.createdBy })
      .from(errors)
      .where(eq(errors.id, id))
      .limit(1);
    if (existing.length === 0) {
      throw new NotFoundException('错误记录不存在');
    }
    const isAdmin = await this.isAdmin();
    if (!isAdmin && existing[0].createdBy !== userId) {
      throw new ForbiddenException('无权修改该错误记录');
    }

    const patch: Partial<typeof errors.$inferInsert> = {};
    if (dto.code !== undefined) patch.code = dto.code;
    if (dto.type !== undefined) patch.type = dto.type;
    if (dto.description !== undefined) patch.description = dto.description;
    if (dto.relatedProduct !== undefined) patch.relatedProduct = dto.relatedProduct;
    if (dto.occurrenceCount !== undefined) patch.occurrenceCount = dto.occurrenceCount;
    if (dto.scope !== undefined) patch.scope = dto.scope;
    if (dto.resolved !== undefined) {
      patch.resolved = dto.resolved;
      if (dto.resolved === true) {
        patch.resolvedAt = new Date();
        patch.resolvedNote = dto.resolvedNote ?? null;
      } else {
        patch.resolvedAt = null;
        patch.resolvedNote = null;
      }
    }
    if (dto.resolvedNote !== undefined && dto.resolved === undefined) {
      patch.resolvedNote = dto.resolvedNote;
    }

    if (Object.keys(patch).length === 0) {
      throw new BadRequestException('未提供可更新字段');
    }

    patch.updatedBy = userId;

    try {
      const rows = await this.db
        .update(errors)
        .set(patch)
        .where(eq(errors.id, id))
        .returning();
      if (rows.length === 0) {
        throw new NotFoundException('错误记录不存在');
      }
      const updated = toErrorRecord(rows[0]);
      void this.operationLogService.create({
        module: '错误记忆库',
        action: '编辑',
        targetType: '错误规则',
        targetCode: updated.code,
        targetName: updated.description.slice(0, 30),
        detail: `编辑错误规则「${updated.code}」`,
        status: 'success',
        operatorId: userId,
      });
      return updated;
    } catch (error: unknown) {
      const code = extractPostgresErrorCode(error);
      if (code === '23505') {
        void this.operationLogService.create({
          module: '错误记忆库',
          action: '编辑',
          targetType: '错误规则',
          targetCode: dto.code ?? '',
          detail: `编辑错误规则「${dto.code ?? ''}」`,
          status: 'failed',
          errorMessage: '错误代码已存在',
          operatorId: userId,
        });
        throw new ConflictException('错误代码已存在');
      }
      throw error;
    }
  }

  async remove(id: string, operatorId: string): Promise<{ success: true }> {
    // 先校验权限
    const existing = await this.db
      .select({ id: errors.id, createdBy: errors.createdBy, code: errors.code, description: errors.description })
      .from(errors)
      .where(eq(errors.id, id))
      .limit(1);
    if (existing.length === 0) {
      throw new NotFoundException('错误记录不存在');
    }
    const isAdmin = await this.isAdmin();
    if (!isAdmin && existing[0].createdBy !== operatorId) {
      throw new ForbiddenException('无权删除该错误记录');
    }

    const rows = await this.db
      .delete(errors)
      .where(eq(errors.id, id))
      .returning({ id: errors.id, code: errors.code, description: errors.description });
    if (rows.length === 0) {
      throw new NotFoundException('错误记录不存在');
    }
    const deletedCode = existing[0].code;
    const deletedDesc = existing[0].description ?? '';
    void this.operationLogService.create({
      module: '错误记忆库',
      action: '删除',
      targetType: '错误规则',
      targetCode: deletedCode,
      targetName: deletedDesc.slice(0, 30),
      detail: `删除错误规则「${deletedCode}」`,
      status: 'success',
      operatorId,
    });
    return { success: true };
  }

  // ====== AI 错误记忆：自动记录与查询 ======

  /**
   * 自动记录一次 AI 调用失败。
   * 失败记录使用唯一 code (taskType + modelName + errorCode hash)，重复出现时 occurrenceCount + 1。
   * 用 try-catch 包裹，记录失败不影响主流程。
   */
  async recordError(data: {
    taskType: string;
    providerName: string;
    modelName: string;
    stage: string;
    errorCode?: string;
    errorMessage: string;
    errorType: string;
    requestSnapshot?: string;
    userId?: string;
  }): Promise<void> {
    try {
      // 生成稳定的唯一 code：用于 upsert 时按发生次数累加
      const rawCode = `${data.taskType}:${data.providerName}:${data.modelName}:${data.stage}:${data.errorCode ?? 'UNKNOWN'}`;
      // 取前 50 字符的哈希前缀 + 截断避免超长
      const code = `ai_fail:${rawCode.slice(0, 40)}`;

      const now = new Date();

      // 先查是否已存在同 code 且未解决的记录
      const existing = await this.db
        .select()
        .from(errors)
        .where(eq(errors.code, code))
        .limit(1);

      if (existing.length > 0) {
        // 已存在：occurrenceCount + 1，重置 resolved=false，更新描述为最新错误
        await this.db
          .update(errors)
          .set({
            occurrenceCount: sql`${errors.occurrenceCount} + 1`,
            description: data.errorMessage.slice(0, 2000),
            resolved: false,
            resolvedNote: null,
            resolvedAt: null,
            requestSnapshot: data.requestSnapshot ?? null,
            updatedBy: data.userId ?? null,
            updatedAt: now,
          })
          .where(eq(errors.id, existing[0].id));

        // 出错时清零成功计数
        const successKey = `success:${data.taskType}:${data.providerName}:${data.modelName}`;
        this.successStreakMap.delete(successKey);

        return;
      }

      // 不存在：插入新记录
      await this.db.insert(errors).values({
        code,
        type: data.errorType,
        description: data.errorMessage.slice(0, 2000),
        relatedProduct: '',
        occurrenceCount: 1,
        scope: 'global',
        taskType: data.taskType,
        providerName: data.providerName,
        modelName: data.modelName,
        stage: data.stage,
        errorCode: data.errorCode ?? null,
        requestSnapshot: data.requestSnapshot ?? null,
        resolved: false,
        createdBy: data.userId ?? null,
        updatedBy: data.userId ?? null,
      });

      // 出错时清零成功计数
      const successKey = `success:${data.taskType}:${data.providerName}:${data.modelName}`;
      this.successStreakMap.delete(successKey);
    } catch (err: unknown) {
      // 记录失败不能影响主流程
      this.logger?.error?.('记录 AI 错误失败', err instanceof Error ? err.message : String(err));
    }
  }

  /**
   * 累计一次成功调用。
   * 同一 taskType+providerName+modelName 下连续成功 N 次自动 resolve 对应未解决错误记录。
   * 用 try-catch 包裹，失败不影响主流程。
   */
  async recordSuccess(
    taskType: string,
    providerName: string,
    modelName: string,
    stage: string,
  ): Promise<void> {
    try {
      const successKey = `success:${taskType}:${providerName}:${modelName}`;
      const current = this.successStreakMap.get(successKey) ?? 0;
      const next = current + 1;

      if (next >= this.SUCCESS_STREAK_THRESHOLD) {
        // 达到阈值：自动 resolve 同 taskType+providerName+modelName 的未解决错误
        const updated = await this.db
          .update(errors)
          .set({
            resolved: true,
            resolvedNote: '连续3次成功自动解除',
            resolvedAt: new Date(),
          })
          .where(
            and(
              eq(errors.taskType, taskType),
              eq(errors.providerName, providerName),
              eq(errors.modelName, modelName),
              eq(errors.resolved, false),
            ),
          )
          .returning({ id: errors.id });

        if (updated.length > 0) {
          this.logger.log(
            `自动解除错误屏蔽: taskType=${taskType} provider=${providerName} model=${modelName} count=${updated.length}`,
          );
        }
        // 清零计数，避免持续触发
        this.successStreakMap.set(successKey, 0);
      } else {
        this.successStreakMap.set(successKey, next);
      }
    } catch (err: unknown) {
      // 记录成功失败不能影响主流程
      this.logger?.error?.(
        '记录 AI 调用成功失败',
        err instanceof Error ? err.message : String(err),
      );
    }
  }

  /**
   * 查询最近 N 小时内未解决的错误，支持按 taskType/type/providerName 过滤。
   * 用于调用前注入 prompt，提醒模型避开已知坑。
   */
  async getUnresolvedErrors(options: {
    taskType?: string;
    type?: string;
    providerName?: string;
    lookbackHours?: number;
    days?: number;
    userId?: string;
  } = {}): Promise<ErrorRecord[]> {
    try {
      const { taskType, type, providerName, lookbackHours = 24, days } = options;
      const conditions = [];
      if (options.userId) {
        const isAdmin = await this.isAdmin();
        if (!isAdmin) {
          conditions.push(sql`(${errors.createdBy}).user_id = ${options.userId}`);
        }
      }
      if (taskType) conditions.push(eq(errors.taskType, taskType));
      if (type) conditions.push(eq(errors.type, type));
      if (providerName) conditions.push(eq(errors.providerName, providerName));
      conditions.push(eq(errors.resolved, false));
      if (days) {
        const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
        conditions.push(gte(errors.createdAt, since));
      } else {
        const since = new Date(Date.now() - lookbackHours * 60 * 60 * 1000);
        conditions.push(gte(errors.createdAt, since));
      }
      const rows = await this.db
        .select()
        .from(errors)
        .where(and(...conditions))
        .orderBy(desc(errors.occurrenceCount), desc(errors.createdAt));
      return rows.map((row: typeof errors.$inferSelect) => toErrorRecord(row));
    } catch (err: unknown) {
      this.logger?.error?.('查询未解决错误失败', err instanceof Error ? err.message : String(err));
      return [];
    }
  }

  /**
   * 检查指定 productCode + stage 是否存在未解决的内容安全类错误记录。
   * 用于调用 AI 前预先判断是否直接降级，节省成本。
   * 查库失败时返回 false（不跳过，保证可用性）。
   */
  async hasContentSafetyErrorForProduct(
    productCode: string,
    stage: string,
  ): Promise<boolean> {
    try {
      const [result] = await this.db
        .select({ count: count() })
        .from(errors)
        .where(
          and(
            eq(errors.relatedProduct, productCode),
            eq(errors.stage, stage),
            eq(errors.type, 'content_safety'),
            eq(errors.resolved, false),
          ),
        );
      return (result?.count ?? 0) > 0;
    } catch (err: unknown) {
      this.logger?.error?.(
        '查询产品内容安全错误记录失败',
        err instanceof Error ? err.message : String(err),
      );
      return false;
    }
  }

  /**
   * 判断某个模型在指定任务类型下最近是否有未解决的失败记录。
   * 短窗口（默认 2 小时）内失败过的模型直接跳过。
   * 查库失败时返回 false（不跳过，保证可用性）。
   */
  async shouldSkipModel(
    taskType: string,
    modelName: string,
    lookbackHours: number = 2,
  ): Promise<boolean> {
    try {
      const since = new Date(Date.now() - lookbackHours * 60 * 60 * 1000);
      const [result] = await this.db
        .select({ count: count() })
        .from(errors)
        .where(
          and(
            eq(errors.taskType, taskType),
            eq(errors.modelName, modelName),
            eq(errors.resolved, false),
            gte(errors.createdAt, since),
          ),
        );
      return (result?.count ?? 0) > 0;
    } catch (err: unknown) {
      this.logger?.error?.('查询模型跳过状态失败', err instanceof Error ? err.message : String(err));
      return false;
    }
  }

  /**
   * 获取错误记忆库概览统计
   */
  async getStats(userId: string): Promise<{
    totalErrors: number;
    newThisWeek: number;
    modelsInAvoidance: number;
    totalOccurrences: number;
  }> {
    const isAdmin = await this.isAdmin();
    const ownerFilter = isAdmin
      ? sql.raw('1=1')
      : sql`(${errors.createdBy}).user_id = ${userId}`;

    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const sixHoursAgo = new Date(Date.now() - 6 * 60 * 60 * 1000);

    const [statsRow] = await this.db.select({
      total: sql<number>`COUNT(*)`,
      weekCount: sql<number>`COUNT(*) FILTER (WHERE ${errors.createdAt} >= ${weekAgo.toISOString()}::timestamptz)`,
      occurrencesSum: sql<number>`COALESCE(SUM(${errors.occurrenceCount}), 0)`,
    }).from(errors).where(ownerFilter);

    // 单独查当前规避中的模型数（DISTINCT 模型名）
    const activeResult = await this.db
      .select({ model: errors.modelName })
      .from(errors)
      .where(
        and(
          ownerFilter,
          eq(errors.resolved, false),
          gte(errors.createdAt, sixHoursAgo),
        ),
      )
      .groupBy(errors.modelName);

    return {
      totalErrors: Number(statsRow?.total ?? 0),
      newThisWeek: Number(statsRow?.weekCount ?? 0),
      modelsInAvoidance: activeResult.filter((r) => r.model).length,
      totalOccurrences: Number(statsRow?.occurrencesSum ?? 0),
    };
  }

  /**
   * 获取错误记录中出现过的所有服务商（distinct），用于前端筛选下拉。
   * 按错误记录数降序排列，空值过滤掉。
   */
  async getProviderOptions(userId: string): Promise<Array<{ providerName: string; errorCount: number }>> {
    const isAdmin = await this.isAdmin();
    const ownerFilter = isAdmin
      ? sql.raw('1=1')
      : sql`(${errors.createdBy}).user_id = ${userId}`;

    const rows = await this.db
      .select({
        providerName: errors.providerName,
        errorCount: count(),
      })
      .from(errors)
      .where(and(ownerFilter, sql`${errors.providerName} IS NOT NULL AND ${errors.providerName} <> ''`))
      .groupBy(errors.providerName)
      .orderBy((fields) => desc(fields.errorCount));
    return rows
      .filter((r) => r.providerName != null && r.providerName !== '')
      .map((r) => ({
        providerName: r.providerName,
        errorCount: Number(r.errorCount),
      }));
  }

  async resolve(id: string, resolvedNote: string | undefined, userId: string): Promise<ErrorRecord> {
    // 先校验权限
    const existing = await this.db
      .select({ id: errors.id, createdBy: errors.createdBy })
      .from(errors)
      .where(eq(errors.id, id))
      .limit(1);
    if (existing.length === 0) {
      throw new NotFoundException('错误记录不存在');
    }
    const isAdmin = await this.isAdmin();
    if (!isAdmin && existing[0].createdBy !== userId) {
      throw new ForbiddenException('无权操作该错误记录');
    }

    const rows = await this.db
      .update(errors)
      .set({
        resolved: true,
        resolvedNote: resolvedNote ?? null,
        resolvedAt: new Date(),
        updatedBy: userId,
      })
      .where(eq(errors.id, id))
      .returning();
    if (rows.length === 0) {
      throw new NotFoundException('错误记录不存在');
    }
    const resolved = toErrorRecord(rows[0]);
    void this.operationLogService.create({
      module: '错误记忆库',
      action: '标记已解决',
      targetType: '错误规则',
      targetCode: resolved.code,
      targetName: resolved.description.slice(0, 30),
      detail: `标记错误规则「${resolved.code}」为已解决${resolvedNote ? `：${resolvedNote}` : ''}`,
      status: 'success',
      operatorId: userId,
    });
    return resolved;
  }
}
