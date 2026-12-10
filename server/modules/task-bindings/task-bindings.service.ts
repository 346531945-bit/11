import {
  Inject,
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@server/selfhosted/platform.module';
import { eq } from 'drizzle-orm';
import { taskBindings, apiConfigs } from '@server/database/schema';
import {
  AI_TASK_TYPES,
  AI_TASK_TYPE_LABELS,
  AI_TASK_CAPABILITY_MAP,
  AI_TASK_TYPE_FALLBACK_MAP,
  isAiTaskType,
  type AiTaskType,
  type FallbackProviderBinding,
  type TaskBinding,
  type TaskBindingHealthCheckResponse,
  type TaskBindingHealthWarning,
} from '@shared/api.interface';
import type { UpdateTaskBindingDto } from './dto/update-task-binding.dto';
import { UnifiedAiService } from '../ai-service/unified-ai.service';
import { AiRouterService } from '../ai-service/ai-router.service';
import { ModelRegistryService } from '../ai-service/model-registry.service';

@Injectable()
export class TaskBindingsService {
  private defaultBindingsEnsured = false;

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly unifiedAiService: UnifiedAiService,
    private readonly aiRouterService: AiRouterService,
    private readonly modelRegistryService: ModelRegistryService,
  ) {}

  async ensureDefaultBindingsOnce(): Promise<void> {
    if (this.defaultBindingsEnsured) return;
    const existingRows = await this.db
      .select({ taskType: taskBindings.taskType })
      .from(taskBindings);
    const existingSet = new Set(existingRows.map((r) => r.taskType));

    const missing = AI_TASK_TYPES.filter(
      (t: AiTaskType) => !existingSet.has(t),
    );
    if (missing.length === 0) {
      this.defaultBindingsEnsured = true;
      return;
    }

    const enabledConfigs = await this.db
      .select({
        id: apiConfigs.id,
        platform: apiConfigs.platform,
        priority: apiConfigs.priority,
        capabilityTypes: apiConfigs.capabilityTypes,
        customModels: apiConfigs.customModels,
      })
      .from(apiConfigs)
      .where(eq(apiConfigs.isEnabled, true))
      .orderBy(apiConfigs.priority);

    if (enabledConfigs.length === 0) return;

    const now = new Date();
    let createdCount = 0;

    const baseTypes = missing.filter((t: AiTaskType) => !AI_TASK_TYPE_FALLBACK_MAP[t]);
    const fineGrainedTypes = missing.filter((t: AiTaskType) => !!AI_TASK_TYPE_FALLBACK_MAP[t]);

    for (const taskType of baseTypes) {
      const capability = AI_TASK_CAPABILITY_MAP[taskType];
      const targetCapabilities: string[] =
        capability === 'video_generation' || capability === 'video_editing'
          ? ['video_generation', 'video_editing']
          : [capability];

      let chosenProviderId: string | null = null;
      let chosenModel: string | null = null;

      for (const cfg of enabledConfigs) {
        const caps = cfg.capabilityTypes as string[] | null;
        if (!caps || caps.length === 0) continue;
        const hasCapability = caps.some((c: string) =>
          targetCapabilities.includes(c),
        );
        if (!hasCapability) continue;

        const models = (cfg.customModels ?? []) as Array<{
          modelId: string;
          capability: string;
        }>;
        const firstModel = models.find((m) =>
          targetCapabilities.includes(m.capability),
        );
        if (firstModel) {
          chosenProviderId = cfg.id;
          chosenModel = firstModel.modelId;
          break;
        }
      }

      await this.db.insert(taskBindings).values({
        taskType,
        primaryProviderId: chosenProviderId,
        primaryModel: chosenModel ?? '',
        fallbackProviders: [] as unknown as typeof taskBindings.$inferInsert['fallbackProviders'],
        isEnabled: true,
        createdAt: now,
        updatedAt: now,
      });
      createdCount += 1;
    }

    if (fineGrainedTypes.length > 0) {
      const baseRows = await this.db
        .select({
          taskType: taskBindings.taskType,
          primaryProviderId: taskBindings.primaryProviderId,
          primaryModel: taskBindings.primaryModel,
          fallbackProviders: taskBindings.fallbackProviders,
          isEnabled: taskBindings.isEnabled,
        })
        .from(taskBindings);
      const baseMap = new Map(baseRows.map((r) => [r.taskType, r]));

      for (const taskType of fineGrainedTypes) {
        const fallbackType = AI_TASK_TYPE_FALLBACK_MAP[taskType]!;
        const baseRow = baseMap.get(fallbackType);
        if (baseRow) {
          await this.db.insert(taskBindings).values({
            taskType,
            primaryProviderId: baseRow.primaryProviderId,
            primaryModel: baseRow.primaryModel,
            fallbackProviders: baseRow.fallbackProviders,
            isEnabled: baseRow.isEnabled,
            createdAt: now,
            updatedAt: now,
          });
        } else {
          await this.db.insert(taskBindings).values({
            taskType,
            primaryProviderId: null,
            primaryModel: '',
            fallbackProviders: [] as unknown as typeof taskBindings.$inferInsert['fallbackProviders'],
            isEnabled: true,
            createdAt: now,
            updatedAt: now,
          });
        }
        createdCount += 1;
      }
    }

    if (createdCount > 0) {
      this.unifiedAiService.invalidateBindingsCache();
      void this.aiRouterService.refreshBindings();
    }
    this.defaultBindingsEnsured = true;
  }

  private toApiModel(row: {
    id: string;
    taskType: string;
    primaryProviderId: string | null;
    primaryModel: string;
    fallbackProviders: unknown;
    isEnabled: boolean;
    createdAt: Date;
    updatedAt: Date;
    platform: string | null;
  }): TaskBinding {
    return {
      id: row.id,
      taskType: row.taskType as AiTaskType,
      primaryProviderId: row.primaryProviderId ?? '',
      primaryModel: row.primaryModel,
      fallbackProviders: (row.fallbackProviders ?? []) as FallbackProviderBinding[],
      isEnabled: row.isEnabled,
      primaryProviderName: row.platform ?? '',
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async findAll(): Promise<TaskBinding[]> {
    await this.ensureDefaultBindingsOnce();
    const rows = await this.db
      .select({
        id: taskBindings.id,
        taskType: taskBindings.taskType,
        primaryProviderId: taskBindings.primaryProviderId,
        primaryModel: taskBindings.primaryModel,
        fallbackProviders: taskBindings.fallbackProviders,
        isEnabled: taskBindings.isEnabled,
        createdAt: taskBindings.createdAt,
        updatedAt: taskBindings.updatedAt,
        platform: apiConfigs.platform,
      })
      .from(taskBindings)
      .leftJoin(apiConfigs, eq(taskBindings.primaryProviderId, apiConfigs.id))
      .orderBy(taskBindings.taskType);

    return rows.map((row) => this.toApiModel(row));
  }

  async findByTaskType(taskType: string): Promise<TaskBinding> {
    if (!isAiTaskType(taskType)) {
      throw new BadRequestException(`不支持的任务类型: ${taskType}`);
    }
    await this.ensureDefaultBindingsOnce();
    let rows = await this.db
      .select({
        id: taskBindings.id,
        taskType: taskBindings.taskType,
        primaryProviderId: taskBindings.primaryProviderId,
        primaryModel: taskBindings.primaryModel,
        fallbackProviders: taskBindings.fallbackProviders,
        isEnabled: taskBindings.isEnabled,
        createdAt: taskBindings.createdAt,
        updatedAt: taskBindings.updatedAt,
        platform: apiConfigs.platform,
      })
      .from(taskBindings)
      .leftJoin(apiConfigs, eq(taskBindings.primaryProviderId, apiConfigs.id))
      .where(eq(taskBindings.taskType, taskType))
      .limit(1);

    if (rows.length === 0) {
      throw new NotFoundException(`任务绑定不存在: ${taskType}`);
    }

    return this.toApiModel(rows[0]);
  }

  async update(taskType: string, dto: UpdateTaskBindingDto): Promise<TaskBinding> {
    if (!isAiTaskType(taskType)) {
      throw new BadRequestException(`不支持的任务类型: ${taskType}`);
    }

    const patch: Partial<typeof taskBindings.$inferInsert> = {};
    if (dto.primaryProviderId !== undefined) {
      patch.primaryProviderId = dto.primaryProviderId || null;
    }
    if (dto.primaryModel !== undefined) patch.primaryModel = dto.primaryModel;
    if (dto.fallbackProviders !== undefined) {
      // fallbackProviders 是 jsonb 列，dto 传入值与 drizzle $inferInsert 类型不互通
      patch.fallbackProviders = dto.fallbackProviders as unknown as typeof taskBindings.$inferInsert['fallbackProviders'];
    }
    if (dto.isEnabled !== undefined) patch.isEnabled = dto.isEnabled;

    if (Object.keys(patch).length === 0) {
      return this.findByTaskType(taskType);
    }

    if (dto.primaryProviderId && dto.primaryModel !== undefined) {
      const validation = this.modelRegistryService.validateModelForTask(
        dto.primaryModel,
        taskType as AiTaskType,
      );
      if (!validation.valid) {
        throw new BadRequestException(
          `主模型配置无效：${validation.reason}`,
        );
      }
    }

    if (dto.fallbackProviders && dto.fallbackProviders.length > 0) {
      for (const fb of dto.fallbackProviders) {
        const validation = this.modelRegistryService.validateModelForTask(
          fb.model,
          taskType as AiTaskType,
        );
        if (!validation.valid) {
          throw new BadRequestException(
            `备选模型「${fb.model}」配置无效：${validation.reason}`,
          );
        }
      }
    }

    patch.updatedAt = new Date();

    // 先查是否存在，决定 update 还是 insert（upsert）
    const existing = await this.db
      .select({ id: taskBindings.id })
      .from(taskBindings)
      .where(eq(taskBindings.taskType, taskType))
      .limit(1);

    if (existing.length > 0) {
      const updated = await this.db
        .update(taskBindings)
        .set(patch)
        .where(eq(taskBindings.taskType, taskType))
        .returning();

      if (updated.length === 0) {
        throw new NotFoundException(`任务绑定不存在: ${taskType}`);
      }
    } else {
      // 记录不存在则插入（需确保必填字段齐全）
      await this.db.insert(taskBindings).values({
        taskType,
        primaryProviderId: patch.primaryProviderId ?? null,
        primaryModel: patch.primaryModel ?? '',
        // fallbackProviders jsonb 列初值：空数组需断言以匹配 drizzle $inferInsert 类型
        fallbackProviders: patch.fallbackProviders ?? ([] as unknown as typeof taskBindings.$inferInsert['fallbackProviders']),
        isEnabled: patch.isEnabled ?? true,
        createdAt: new Date(),
        updatedAt: patch.updatedAt,
      });
    }

    // 清缓存并刷新路由服务
    this.unifiedAiService.invalidateBindingsCache();
    void this.aiRouterService.refreshBindings();

    return this.findByTaskType(taskType);
  }

  // ====== 健康检查 ======

  async getHealthCheck(): Promise<TaskBindingHealthCheckResponse> {
    const bindings = await this.findAll();
    const warnings: TaskBindingHealthWarning[] = [];

    for (const binding of bindings) {
      if (!binding.isEnabled) continue;

      const totalAvailable = 1 + (binding.fallbackProviders?.length ?? 0);

      if (totalAvailable <= 1) {
        const taskLabel = AI_TASK_TYPE_LABELS[binding.taskType] ?? binding.taskType;
        const capability = AI_TASK_CAPABILITY_MAP[binding.taskType];
        const level = totalAvailable === 0 ? 'error' : 'warning';
        const message = totalAvailable === 0
          ? `${taskLabel} 当前未配置任何服务商/模型，请立即在 API 授权中添加 ${capability} 模型并配置任务绑定`
          : `${taskLabel} 当前仅配置了 1 个服务商/模型（${binding.primaryProviderName ?? '未知'}/${binding.primaryModel}），无备选方案，建议添加更多模型以保障可用性`;

        warnings.push({
          taskType: binding.taskType,
          taskLabel,
          level,
          message,
          primaryProvider: binding.primaryProviderName ?? null,
          primaryModel: binding.primaryModel,
          fallbackCount: binding.fallbackProviders?.length ?? 0,
          totalAvailable,
        });
      }
    }

    const enabledCount = bindings.filter((b: TaskBinding) => b.isEnabled).length;
    const errorCount = warnings.filter((w: TaskBindingHealthWarning) => w.level === 'error').length;
    const warningCount = warnings.filter((w: TaskBindingHealthWarning) => w.level === 'warning').length;
    const overallStatus = errorCount > 0 ? 'error' : warningCount > 0 ? 'warning' : 'healthy';

    return {
      overallStatus,
      totalTaskTypes: enabledCount,
      healthyCount: enabledCount - errorCount - warningCount,
      warningCount,
      errorCount,
      warnings,
    };
  }
}
