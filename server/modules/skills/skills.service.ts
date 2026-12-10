import {
  BadRequestException,
  Injectable,
  Inject,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  DRIZZLE_DATABASE,
  type PostgresJsDatabase,
} from '@server/selfhosted/platform.module';
import { eq, count, asc, and, inArray } from 'drizzle-orm';
import { skills, apiConfigs, taskBindings, customModels } from '@server/database/schema';
import { OperationLogService } from '../operation-logs/operation-log.service';
import { AiRouterService } from '../ai-service/ai-router.service';
import { ProviderBService } from '../ai-service/providers/provider-b.service';
import { ProviderAService } from '../ai-service/providers/provider-a.service';
import { ModelRegistryService } from '../ai-service/model-registry.service';
import { TaskBindingsService } from '../task-bindings/task-bindings.service';
import {
  isAiTaskType,
  AI_TASK_TYPE_LABELS,
  AI_TASK_CAPABILITY_MAP,
  MODEL_CAPABILITY_LABELS,
  isModelCapability,
  SKILL_STATUSES,
  isDisplayNameCapability,
} from '@shared/api.interface';
import type { SkillStatus } from '@shared/api.interface';
import type {
  Skill,
  SkillListResponse,
  AiTaskType,
  ModelRegistryItem,
  ModelGroupInfo,
  ModelCapability,
  CustomModel,
  BillingUnit,
} from '@shared/api.interface';
import type { CreateSkillDto } from './dto/create-skill.dto';
import type { UpdateSkillDto } from './dto/update-skill.dto';

@Injectable()
export class SkillsService {
  private readonly logger = new Logger(SkillsService.name);

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly operationLogService: OperationLogService,
    private readonly aiRouterService: AiRouterService,
    private readonly providerBService: ProviderBService,
    private readonly providerAService: ProviderAService,
    private readonly modelRegistryService: ModelRegistryService,
    private readonly taskBindingsService: TaskBindingsService,
  ) {}

  async findAll(page: number, pageSize: number): Promise<SkillListResponse> {
    const [itemsResult, countResult] = await Promise.all([
      this.db
        .select()
        .from(skills)
        .orderBy(asc(skills.seqNo))
        .limit(pageSize)
        .offset((page - 1) * pageSize),
      this.db.select({ count: count() }).from(skills),
    ]);

    const items: Skill[] = itemsResult.map((row) => ({
      id: row.id,
      seqNo: row.seqNo,
      name: row.name,
      stage: row.stage,
      skillType: (row.skillType as AiTaskType | null) ?? null,
      description: row.description,
      selectedModel: row.selectedModel,
      modelOptions: row.modelOptions as string[],
      status: this.normalizeSkillStatus(row.status),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }));

    return {
      items,
      total: Number(countResult[0]?.count ?? 0),
      page,
      pageSize,
    };
  }

  async findOne(id: string): Promise<Skill> {
    const rows = await this.db.select().from(skills).where(eq(skills.id, id));
    if (rows.length === 0) {
      throw new NotFoundException('技能不存在');
    }
    const row = rows[0];
    return {
      id: row.id,
      seqNo: row.seqNo,
      name: row.name,
      stage: row.stage,
      skillType: (row.skillType as AiTaskType | null) ?? null,
      description: row.description,
      selectedModel: row.selectedModel,
      modelOptions: row.modelOptions as string[],
      status: this.normalizeSkillStatus(row.status),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async create(dto: CreateSkillDto, userId: string): Promise<Skill> {
    if (dto.selectedModel) {
      const taskType = this.resolveTaskType(dto.stage ?? '');
      if (taskType) {
        const validation = this.modelRegistryService.validateModelForTask(
          dto.selectedModel,
          taskType,
        );
        if (!validation.valid) {
          void this.operationLogService.create({
            module: '技能库',
            action: '新增',
            targetType: '技能',
            targetCode: dto.name,
            targetName: dto.name,
            detail: `新增技能「${dto.name}」失败：${validation.reason}`,
            status: 'failed',
            errorMessage: validation.reason ?? '模型校验失败',
            operatorId: userId,
          });
          throw new BadRequestException(validation.reason ?? '模型不存在，请重新选择');
        }
      }
    }

    try {
      const inserted = await this.db
        .insert(skills)
        .values({
          seqNo: dto.seqNo,
          name: dto.name,
          stage: dto.stage ?? '',
          description: dto.description ?? '',
          selectedModel: dto.selectedModel ?? '',
          modelOptions: dto.modelOptions ?? [],
          status: dto.status ?? 'pending',
        })
        .returning();

      const row = inserted[0];
      const created: Skill = {
        id: row.id,
        seqNo: row.seqNo,
        name: row.name,
        stage: row.stage,
        skillType: (row.skillType as AiTaskType | null) ?? null,
        description: row.description,
        selectedModel: row.selectedModel,
        modelOptions: row.modelOptions as string[],
        status: this.normalizeSkillStatus(row.status),
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      };
      void this.operationLogService.create({
        module: '技能库',
        action: '新增',
        targetType: '技能',
        targetCode: created.name,
        targetName: created.name,
        detail: `新增技能「${created.name}」`,
        status: 'success',
        operatorId: userId,
      });
      return created;
    } catch (error) {
      const err = error as Error;
      void this.operationLogService.create({
        module: '技能库',
        action: '新增',
        targetType: '技能',
        targetCode: dto.name,
        targetName: dto.name,
        detail: `新增技能「${dto.name}」失败`,
        status: 'failed',
        errorMessage: err.message,
        operatorId: userId,
      });
      throw error;
    }
  }

  async update(id: string, dto: UpdateSkillDto, userId: string): Promise<Skill> {
    const patch: Partial<typeof skills.$inferInsert> = {};
    if (dto.seqNo !== undefined) patch.seqNo = dto.seqNo;
    if (dto.name !== undefined) patch.name = dto.name;
    if (dto.stage !== undefined) patch.stage = dto.stage;
    if (dto.description !== undefined) patch.description = dto.description;
    if (dto.selectedModel !== undefined) patch.selectedModel = dto.selectedModel;
    if (dto.modelOptions !== undefined) patch.modelOptions = dto.modelOptions;
    if (dto.status !== undefined) patch.status = dto.status;

    if (Object.keys(patch).length === 0) {
      return this.findOne(id);
    }

    if (dto.selectedModel !== undefined) {
      const stageForValidation = dto.stage ?? (await this.getStageById(id));
      const taskType = this.resolveTaskType(stageForValidation);
      if (taskType && dto.selectedModel) {
        const validation = this.modelRegistryService.validateModelForTask(
          dto.selectedModel,
          taskType,
        );
        if (!validation.valid) {
          void this.operationLogService.create({
            module: '技能库',
            action: '模型选择保存',
            targetType: '技能',
            targetCode: id,
            targetName: id,
            detail: `技能模型变更为 ${dto.selectedModel} 失败：${validation.reason}`,
            status: 'failed',
            errorMessage: validation.reason ?? '模型校验失败',
            operatorId: userId,
          });
          throw new BadRequestException(validation.reason ?? '模型不存在，请重新选择');
        }
      }
    }

    try {
      const updated = await this.db
        .update(skills)
        .set(patch)
        .where(eq(skills.id, id))
        .returning();

      if (updated.length === 0) {
        throw new NotFoundException('技能不存在');
      }

      const row = updated[0];
      const updatedSkill: Skill = {
        id: row.id,
        seqNo: row.seqNo,
        name: row.name,
        stage: row.stage,
        skillType: (row.skillType as AiTaskType | null) ?? null,
        description: row.description,
        selectedModel: row.selectedModel,
        modelOptions: row.modelOptions as string[],
        status: this.normalizeSkillStatus(row.status),
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      };
      void this.operationLogService.create({
        module: '技能库',
        action: '编辑',
        targetType: '技能',
        targetCode: updatedSkill.name,
        targetName: updatedSkill.name,
        detail: `编辑技能「${updatedSkill.name}」信息`,
        status: 'success',
        operatorId: userId,
      });
      if (dto.selectedModel !== undefined) {
        void this.operationLogService.create({
          module: '技能库',
          action: '模型选择保存',
          targetType: '技能',
          targetCode: updatedSkill.name,
          targetName: updatedSkill.name,
          detail: `技能「${updatedSkill.name}」模型变更为 ${updatedSkill.selectedModel}`,
          status: 'success',
          operatorId: userId,
        });
      }
      return updatedSkill;
    } catch (error) {
      if (error instanceof NotFoundException || error instanceof BadRequestException) {
        throw error;
      }
      const err = error as Error;
      void this.operationLogService.create({
        module: '技能库',
        action: '编辑',
        targetType: '技能',
        targetCode: id,
        targetName: id,
        detail: `编辑技能失败`,
        status: 'failed',
        errorMessage: err.message,
        operatorId: userId,
      });
      throw error;
    }
  }

  async remove(id: string, operatorId: string): Promise<{ success: true }> {
    const deleted = await this.db
      .delete(skills)
      .where(eq(skills.id, id))
      .returning({ id: skills.id, name: skills.name });

    if (deleted.length === 0) {
      throw new NotFoundException('技能不存在');
    }

    const deletedName = deleted[0].name;
    void this.operationLogService.create({
      module: '技能库',
      action: '删除',
      targetType: '技能',
      targetCode: deletedName,
      targetName: deletedName,
      detail: `删除技能「${deletedName}」`,
      status: 'success',
      operatorId,
    });

    return { success: true };
  }

  /**
   * Normalize skill status values from the database to the canonical English enum.
   * Handles legacy Chinese values (已接入/待接入/规则内置) and other variants (ready).
   */
  private normalizeSkillStatus(status: string): SkillStatus {
    const STATUS_MAP: Record<string, SkillStatus> = {
      connected: 'connected',
      pending: 'pending',
      builtin: 'builtin',
      '已接入': 'connected',
      '待接入': 'pending',
      '规则内置': 'builtin',
      ready: 'connected',
    };
    const mapped = STATUS_MAP[status];
    if (mapped) return mapped;
    // Fallback: check if it's already a valid enum value
    if ((SKILL_STATUSES as readonly string[]).includes(status)) {
      return status as SkillStatus;
    }
    return 'pending';
  }

  private resolveTaskType(stage: string): AiTaskType | null {
    if (isAiTaskType(stage)) {
      return stage;
    }
    return null;
  }

  private async getStageById(id: string): Promise<string> {
    const rows = await this.db.select({ stage: skills.stage }).from(skills).where(eq(skills.id, id)).limit(1);
    return rows[0]?.stage ?? '';
  }

  async refreshModels(taskType: string): Promise<ModelRegistryItem[]> {
    if (!isAiTaskType(taskType)) {
      return [];
    }
    const route = this.aiRouterService.getTaskRoute(taskType);
    const provider = route.provider === 'provider_a' ? 'a' : 'b';
    const registryModels = this.modelRegistryService.listByTask(taskType, provider);
    if (registryModels.length === 0) {
      return [];
    }
    let liveModelIds: string[] = [];
    try {
      if (provider === 'b') {
        liveModelIds = await this.providerBService.listModels();
      } else {
        const rawModels = await this.providerAService.listModels();
        liveModelIds = rawModels.map((m) => (typeof m.id === 'string' ? m.id : String(m.id)));
      }
    } catch (error) {
      this.logger.warn('获取服务商模型列表失败，使用注册表兜底', error);
      return registryModels;
    }
    return this.modelRegistryService.filterByLiveModels(registryModels, liveModelIds);
  }

  async getTaskBindings() {
    return this.taskBindingsService.findAll();
  }

  async getModelCatalog(): Promise<ModelGroupInfo[]> {
    const [configRows, bindingRows] = await Promise.all([
      this.db.select().from(apiConfigs).where(eq(apiConfigs.isEnabled, true)),
      this.taskBindingsService.findAll(),
    ]);

    const configIds = configRows.map((row) => row.id);

    // 从 custom_models 表读取所有活跃模型的价格信息，构建 configId+modelId -> price 映射
    const priceMap = new Map<string, {
      currency: string;
      inputPrice: number | null;
      outputPrice: number | null;
      billingUnit: string | null;
      displayName: string | null;
      capabilityTypes: string[];
      vendor: string | null;
    }>();
    if (configIds.length > 0) {
      const priceRows = await this.db
        .select({
          configId: customModels.configId,
          modelId: customModels.modelId,
          displayName: customModels.displayName,
          currency: customModels.currency,
          inputPrice: customModels.inputPrice,
          outputPrice: customModels.outputPrice,
          billingUnit: customModels.billingUnit,
          capabilityTypes: customModels.capabilityTypes,
          vendor: customModels.vendor,
        })
        .from(customModels)
        .where(and(
          inArray(customModels.configId, configIds),
          eq(customModels.status, 'active'),
        ));
      for (const row of priceRows) {
        const key = `${row.configId}|${row.modelId.toLowerCase()}`;
        priceMap.set(key, {
          currency: row.currency ?? 'POINTS',
          inputPrice: row.inputPrice !== null && row.inputPrice !== undefined
            ? Number(row.inputPrice)
            : null,
          outputPrice: row.outputPrice !== null && row.outputPrice !== undefined
            ? Number(row.outputPrice)
            : null,
          billingUnit: row.billingUnit ?? null,
          displayName: row.displayName ?? null,
          capabilityTypes: (row.capabilityTypes ?? []) as string[],
          vendor: row.vendor ?? null,
        });
      }
      this.logger.log(`priceMap size: ${priceMap.size}, ljvideo keys: ${[...priceMap.keys()].filter((k) => k.startsWith('fbf1ecd9')).slice(0, 5).join(', ')}`);
    }

    const boundModelIds = new Set<string>();
    for (const b of bindingRows) {
      if (b.primaryModel) boundModelIds.add(b.primaryModel.toLowerCase());
      for (const fb of b.fallbackProviders) {
        if (fb.model) boundModelIds.add(fb.model.toLowerCase());
      }
    }

    // capability -> { primaryModel, fallbackModels, bindingStatus }
    const bindingByCapability = new Map<
      string,
      { primaryModel: string; fallbackModels: string[]; bindingStatus: 'configured' | 'unconfigured' }
    >();
    for (const b of bindingRows) {
      if (!b.isEnabled) continue;
      const capability = AI_TASK_CAPABILITY_MAP[b.taskType];
      if (!capability) continue;
      const fallbacks = b.fallbackProviders
        .sort((a, c) => a.priority - c.priority)
        .map((fb) => fb.model)
        .filter(Boolean);
      bindingByCapability.set(capability, {
        primaryModel: b.primaryModel,
        fallbackModels: fallbacks,
        bindingStatus: b.primaryModel ? 'configured' : 'unconfigured',
      });
    }

    const allModels: ModelRegistryItem[] = [];
    const registryAll = this.modelRegistryService.listAll();

    for (const config of configRows) {
      const provider: 'a' | 'b' = config.providerType === 'provider_a' ? 'a' : 'b';
      const providerId = config.id;
      const providerName = config.platform;
      const capabilityTypes = (config.capabilityTypes ?? []) as string[];
      const customModels = (config.customModels ?? []) as CustomModel[];
      const modelSource = config.modelSource;

      if (modelSource === 'custom' || customModels.length > 0) {
        for (const cm of customModels) {
          const capability = cm.capability;
          if (!isModelCapability(capability)) continue;
          const eligibleTasks = this.resolveEligibleTasks(capability);
          const priceKey = `${providerId}|${cm.modelId.toLowerCase()}`;
          const priceInfo = priceMap.get(priceKey);
          // 优先使用 DTO/jsonb 中的价格字段，回退到 custom_models 表
          const currency = cm.currency
            ?? (priceInfo?.currency as 'POINTS' | 'CNY' | 'USD')
            ?? 'POINTS';
          const inputPrice = cm.inputPrice !== undefined && cm.inputPrice !== null
            ? cm.inputPrice
            : (priceInfo?.inputPrice ?? null);
          const outputPrice = cm.outputPrice !== undefined && cm.outputPrice !== null
            ? cm.outputPrice
            : (priceInfo?.outputPrice ?? null);
          allModels.push({
            modelId: cm.modelId,
            displayName: isDisplayNameCapability(capability)
              ? (cm.displayName ?? priceInfo?.displayName ?? cm.modelId)
              : cm.modelId,
            provider,
            providerId,
            providerName,
            vendor: cm.vendor ?? providerName,
            capability,
            billingUnit: (cm.billingUnit as BillingUnit)
              ?? priceInfo?.billingUnit as BillingUnit | undefined
              ?? this.getDefaultBillingUnit(capability),
            eligibleTasks,
            isAvailable: true,
            systemDisabled: false,
            currency,
            inputPrice,
            outputPrice,
          });
        }
      }

      if (modelSource === 'auto') {
        const capSet = new Set(capabilityTypes);
        const addedModelIds = new Set<string>();
        for (const m of registryAll) {
          if (m.provider !== provider) continue;
          if (m.systemDisabled) continue;
          if (!capSet.has(m.capability)) continue;
          if (!boundModelIds.has(m.modelId.toLowerCase())) continue;
          const priceKey = `${providerId}|${m.modelId.toLowerCase()}`;
          const priceInfo = priceMap.get(priceKey);
          allModels.push({
            ...m,
            providerId,
            providerName,
            isAvailable: true,
            displayName: isDisplayNameCapability(m.capability)
              ? (priceInfo?.displayName ?? m.modelId)
              : m.modelId,
            currency: priceInfo
              ? (priceInfo.currency as 'POINTS' | 'CNY' | 'USD')
              : 'POINTS',
            inputPrice: priceInfo?.inputPrice ?? null,
            outputPrice: priceInfo?.outputPrice ?? null,
          });
          addedModelIds.add(m.modelId.toLowerCase());
        }
        // 补充 task_bindings 中引用了、但不在内置注册表里的自定义模型（如纯数字 ID 的视频模型）
        for (const [key, info] of priceMap) {
          const [cid, mid] = key.split('|');
          if (cid !== providerId) continue;
          if (addedModelIds.has(mid)) continue;
          if (!boundModelIds.has(mid)) continue;
          const modelCaps = info.capabilityTypes.filter(
            (c: string) => isModelCapability(c) && capSet.has(c),
          );
          if (modelCaps.length === 0) continue;
          for (const cap of modelCaps) {
            const capability = cap as ModelCapability;
            const eligibleTasks = this.resolveEligibleTasks(capability);
            allModels.push({
              modelId: mid,
              displayName: isDisplayNameCapability(capability)
                ? (info.displayName ?? mid)
                : mid,
              provider,
              providerId,
              providerName,
              vendor: info.vendor ?? providerName ?? '',
              capability,
              billingUnit: (info.billingUnit as BillingUnit)
                ?? this.getDefaultBillingUnit(capability),
              eligibleTasks,
              isAvailable: true,
              systemDisabled: false,
              currency: info.currency as 'POINTS' | 'CNY' | 'USD',
              inputPrice: info.inputPrice ?? null,
              outputPrice: info.outputPrice ?? null,
            });
          }
        }
      }
    }

    // 2. 按 capability 分组
    const byCapability = new Map<string, ModelRegistryItem[]>();
    for (const m of allModels) {
      const list = byCapability.get(m.capability) ?? [];
      list.push(m);
      byCapability.set(m.capability, list);
    }

    const result: ModelGroupInfo[] = [];
    for (const [capability, models] of byCapability) {
      const cap = capability as ModelCapability;
      const bindingInfo = bindingByCapability.get(capability);
      result.push({
        capability: cap,
        label: MODEL_CAPABILITY_LABELS[cap] ?? cap,
        description: AI_TASK_TYPE_LABELS[capability as keyof typeof AI_TASK_TYPE_LABELS] ?? '',
        billingUnit: models[0]?.billingUnit ?? 'token',
        count: models.length,
        models: models.sort(
          (a: ModelRegistryItem, b: ModelRegistryItem) =>
            (a.providerName ?? '').localeCompare(b.providerName ?? '') ||
            a.vendor.localeCompare(b.vendor) ||
            a.modelId.localeCompare(b.modelId),
        ),
        primaryModel: bindingInfo?.primaryModel,
        fallbackModels: bindingInfo?.fallbackModels,
        bindingStatus: bindingInfo?.bindingStatus ?? 'unconfigured',
      });
    }

    return result;
  }

  private resolveEligibleTasks(capability: ModelCapability): AiTaskType[] {
    const tasks: AiTaskType[] = [];
    for (const [task, cap] of Object.entries(AI_TASK_CAPABILITY_MAP)) {
      if (cap === capability) {
        tasks.push(task as AiTaskType);
      }
    }
    return tasks;
  }

  private getDefaultBillingUnit(capability: ModelCapability): BillingUnit {
    switch (capability) {
      case 'image_generation':
        return 'image';
      case 'video_generation':
      case 'video_editing':
      case 'video_understanding':
        return 'second';
      case 'tts':
        return 'char';
      case 'asr':
        return 'minute';
      default:
        return 'token';
    }
  }
}
