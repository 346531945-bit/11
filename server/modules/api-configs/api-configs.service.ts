import { BadRequestException, ConflictException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@server/selfhosted/platform.module';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { count, eq, and, inArray } from 'drizzle-orm';
import { apiConfigs, costLogs, customModels, taskBindings } from '@server/database/schema';
import { OperationLogService } from '../operation-logs/operation-log.service';
import { ProviderAService } from '../ai-service/providers/provider-a.service';
import { ProviderBService } from '../ai-service/providers/provider-b.service';
import { ModelRegistryService } from '../ai-service/model-registry.service';
import { UnifiedAiService } from '../ai-service/unified-ai.service';
import { encrypt, safeDecrypt } from '@server/common/utils/encryption';
import {
  isDisplayNameCapability,
} from '@shared/api.interface';
import type {
  ApiConfig,
  ListResponse,
  TestConnectionResponse,
  ModelCapability,
  CustomModel,
  AuthType,
  ModelSource,
  ModelSyncResult,
  BillingUnit,
} from '@shared/api.interface';
import type { CreateApiConfigDto } from './dto/create-api-config.dto';
import type { UpdateApiConfigDto } from './dto/update-api-config.dto';

@Injectable()
export class ApiConfigsService {
  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly httpService: HttpService,
    private readonly operationLogService: OperationLogService,
    private readonly providerAService: ProviderAService,
    private readonly providerBService: ProviderBService,
    private readonly modelRegistryService: ModelRegistryService,
      private readonly unifiedAiService: UnifiedAiService,
  ) {}

  private readonly logger = new Logger(ApiConfigsService.name);

  private maskKey(key: string): string {
    if (key.length <= 8) return '*'.repeat(key.length);
    return `${key.slice(0, 4)}***${key.slice(-4)}`;
  }

  private toApiModel(row: typeof apiConfigs.$inferSelect): ApiConfig {
    return {
      id: row.id,
      platform: row.platform,
      purpose: row.purpose,
      apiKey: row.maskedKey,
      providerType: row.providerType as 'provider_a' | 'provider_b',
      baseUrl: row.baseUrl,
      maskedKey: row.maskedKey,
      status: row.status,
      monthlyUsage: row.monthlyUsage,
      capabilityTypes: (row.capabilityTypes ?? []) as ModelCapability[],
      authType: row.authType as AuthType,
      authHeaderName: row.authHeaderName,
      chatEndpoint: row.chatEndpoint,
      imageEndpoint: row.imageEndpoint,
      visionEndpoint: row.visionEndpoint,
      videoEndpoint: row.videoEndpoint,
      ttsEndpoint: '/audio/speech',
      asrEndpoint: '/audio/transcriptions',
      modelsEndpoint: row.modelsEndpoint,
      modelSource: row.modelSource as ModelSource,
      customModels: (row.customModels ?? []) as CustomModel[],
      priority: row.priority,
      isEnabled: row.isEnabled,
      isBuiltin: row.isBuiltin,
      remark: row.remark,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async findAll(): Promise<ListResponse<ApiConfig>> {
    const [rows, totalResult] = await Promise.all([
      this.db
        .select()
        .from(apiConfigs)
        .orderBy(apiConfigs.createdAt),
      this.db
        .select({ total: count() })
        .from(apiConfigs),
    ]);

    const configIds = rows.map((row: typeof apiConfigs.$inferSelect) => row.id);
    let modelsByConfigId = new Map<string, CustomModel[]>();
    if (configIds.length > 0) {
      const allModels = await this.db
        .select({
          configId: customModels.configId,
          modelId: customModels.modelId,
          displayName: customModels.displayName,
          capabilityTypes: customModels.capabilityTypes,
          vendor: customModels.vendor,
          billingUnit: customModels.billingUnit,
          status: customModels.status,
          currency: customModels.currency,
          inputPrice: customModels.inputPrice,
          outputPrice: customModels.outputPrice,
        })
        .from(customModels)
        .where(
          and(
            inArray(customModels.configId, configIds),
            eq(customModels.status, 'active'),
          ),
        );
      for (const m of allModels) {
        const capTypes = (m.capabilityTypes ?? []) as ModelCapability[];
        const capability = capTypes[0] ?? 'text';
        const model: CustomModel = {
          modelId: m.modelId,
          displayName: m.displayName ?? m.modelId,
          capability,
          capabilityTypes: capTypes.length > 0 ? capTypes : ['text'],
          vendor: m.vendor ?? undefined,
          billingUnit: (m.billingUnit as BillingUnit | undefined) ?? undefined,
          status: (m.status as CustomModel['status']) ?? 'active',
          currency: (m.currency as CustomModel['currency']) ?? 'POINTS',
          inputPrice: m.inputPrice !== null && m.inputPrice !== undefined
            ? Number(m.inputPrice)
            : null,
          outputPrice: m.outputPrice !== null && m.outputPrice !== undefined
            ? Number(m.outputPrice)
            : null,
        };
        const arr = modelsByConfigId.get(m.configId);
        if (arr) {
          arr.push(model);
        } else {
          modelsByConfigId.set(m.configId, [model]);
        }
      }
    }

    const items = rows.map((row: typeof apiConfigs.$inferSelect) => {
      const base = this.toApiModel(row);
      const tableModels = modelsByConfigId.get(row.id);
      if (tableModels && tableModels.length > 0) {
        return { ...base, customModels: tableModels };
      }
      return base;
    });

    return {
      items,
      total: Number(totalResult[0]?.total ?? 0),
    };
  }

  async findOne(id: string): Promise<ApiConfig> {
    const rows = await this.db
      .select()
      .from(apiConfigs)
      .where(eq(apiConfigs.id, id));

    if (rows.length === 0) {
      throw new NotFoundException('API 配置不存在');
    }

    return this.toApiModel(rows[0]);
  }

  async create(dto: CreateApiConfigDto, userId: string): Promise<ApiConfig> {
    const apiKeyValue = dto.apiKey ?? '';
    const encryptedKey = encrypt(apiKeyValue);
    const providerTypeValue = dto.providerType ?? 'provider_b';
    const values: typeof apiConfigs.$inferInsert = {
      platform: dto.platform,
      purpose: dto.purpose ?? '',
      apiKey: encryptedKey,
      providerType: providerTypeValue,
      baseUrl: dto.baseUrl ?? '',
      maskedKey: apiKeyValue ? this.maskKey(apiKeyValue) : '',
      status: dto.status ?? (apiKeyValue ? 'connected' : 'unconfigured'),
      monthlyUsage: dto.monthlyUsage ?? '',
      capabilityTypes: dto.capabilityTypes ?? [],
      authType: dto.authType ?? 'bearer',
      authHeaderName: dto.authHeaderName ?? '',
      chatEndpoint: dto.chatEndpoint ?? '/chat/completions',
      imageEndpoint: dto.imageEndpoint ?? '/images/generations',
      visionEndpoint: dto.visionEndpoint ?? '/chat/completions',
      videoEndpoint: dto.videoEndpoint ?? '/generations',
      modelsEndpoint: dto.modelsEndpoint ?? '/models',
      modelSource: dto.modelSource ?? 'auto',
      customModels: dto.customModels ?? [],
      priority: dto.priority ?? 0,
      isEnabled: dto.isEnabled ?? true,
      isBuiltin: false,
      remark: dto.remark ?? '',
      createdBy: userId,
      updatedBy: userId,
    };

    const rows = await this.db
      .insert(apiConfigs)
      .values(values)
      .returning();

    const created = this.toApiModel(rows[0]);

    // 清缓存
    this.unifiedAiService.invalidateConfigCache();

    void this.operationLogService.create({
      module: 'API授权',
      action: '保存配置',
      targetType: 'API配置',
      targetCode: created.platform,
      targetName: created.platform,
      detail: `新增 API 配置「${created.platform}」`,
      status: 'success',
      operatorId: userId,
    });

    return created;
  }

  async update(id: string, dto: UpdateApiConfigDto, userId: string): Promise<ApiConfig> {
    const patch: Partial<typeof apiConfigs.$inferInsert> = {};
    if (dto.platform !== undefined) patch.platform = dto.platform;
    if (dto.purpose !== undefined) patch.purpose = dto.purpose;
    if (dto.apiKey !== undefined && dto.apiKey.trim() !== '') {
      // 防止掩码值覆盖真实值：含 * 号的疑似掩码字符串一律拒绝更新
      if (!/\*/.test(dto.apiKey.trim())) {
        patch.apiKey = encrypt(dto.apiKey);
        patch.maskedKey = this.maskKey(dto.apiKey);
        if (dto.status === undefined) patch.status = 'connected';
      }
    }
    if (dto.providerType !== undefined) patch.providerType = dto.providerType;
    if (dto.baseUrl !== undefined) patch.baseUrl = dto.baseUrl;
    if (dto.status !== undefined) patch.status = dto.status;
    if (dto.monthlyUsage !== undefined) patch.monthlyUsage = dto.monthlyUsage;
    if (dto.capabilityTypes !== undefined) patch.capabilityTypes = dto.capabilityTypes;
    if (dto.authType !== undefined) patch.authType = dto.authType;
    if (dto.authHeaderName !== undefined) patch.authHeaderName = dto.authHeaderName;
    if (dto.chatEndpoint !== undefined) patch.chatEndpoint = dto.chatEndpoint;
    if (dto.imageEndpoint !== undefined) patch.imageEndpoint = dto.imageEndpoint;
    if (dto.visionEndpoint !== undefined) patch.visionEndpoint = dto.visionEndpoint;
    if (dto.videoEndpoint !== undefined) patch.videoEndpoint = dto.videoEndpoint;
    if (dto.modelsEndpoint !== undefined) patch.modelsEndpoint = dto.modelsEndpoint;
    if (dto.modelSource !== undefined) patch.modelSource = dto.modelSource;
    if (dto.customModels !== undefined) {
      // customModels 是 jsonb 列，dto.customModels 是前端传入的已校验对象数组，
      // drizzle $inferInsert 推导出 custom type 实例类型，结构兼容需断言
      patch.customModels = dto.customModels as unknown as typeof apiConfigs.$inferInsert['customModels'];
    }
    if (dto.priority !== undefined) patch.priority = dto.priority;
    if (dto.isEnabled !== undefined) patch.isEnabled = dto.isEnabled;
    if (dto.remark !== undefined) patch.remark = dto.remark;

    if (Object.keys(patch).length === 0) {
      return this.findOne(id);
    }

    patch.updatedAt = new Date();
    patch.updatedBy = userId;

    const rows = await this.db
      .update(apiConfigs)
      .set(patch)
      .where(eq(apiConfigs.id, id))
      .returning();

    if (rows.length === 0) {
      throw new NotFoundException('API 配置不存在');
    }

    // 清缓存
    this.unifiedAiService.invalidateConfigCache();

    const updated = this.toApiModel(rows[0]);
    void this.operationLogService.create({
      module: 'API授权',
      action: '保存配置',
      targetType: 'API配置',
      targetCode: updated.platform,
      targetName: updated.platform,
      detail: `更新 API 配置「${updated.platform}」`,
      status: 'success',
      operatorId: userId,
    });
    if (dto.status !== undefined) {
      void this.operationLogService.create({
        module: 'API授权',
        action: '保存配置',
        targetType: 'API配置',
        targetCode: updated.platform,
        targetName: updated.platform,
        detail: `API「${updated.platform}」连接状态变更为 ${updated.status}`,
        status: 'success',
        operatorId: userId,
      });
    }

    return updated;
  }

  async checkDeleteReferences(id: string): Promise<{
    primaryBindings: number;
    fallbackBindings: number;
    total: number;
    bindingTypes: string[];
    customModelsCount: number;
    costLogsCount: number;
    taskBindingsCount: number;
    totalReferences: number;
  }> {
    const rows = await this.db.select().from(taskBindings);
    const primary: string[] = [];
    const fallback: string[] = [];
    for (const row of rows) {
      if (row.primaryProviderId === id) {
        primary.push(row.taskType);
      }
      const fbs = row.fallbackProviders as Array<{ providerId: string; model: string; priority: number }>;
      if (fbs.some((fb: { providerId: string }) => fb.providerId === id)) {
        fallback.push(row.taskType);
      }
    }
    const all = Array.from(new Set([...primary, ...fallback]));
    const taskBindingsCount = all.length;

    const [customModelsResult, costLogsResult] = await Promise.all([
      this.db
        .select({ count: count() })
        .from(customModels)
        .where(eq(customModels.configId, id)),
      this.db
        .select({ count: count() })
        .from(costLogs)
        .where(eq(costLogs.providerId, id)),
    ]);
    const customModelsCount = customModelsResult[0]?.count ?? 0;
    const costLogsCount = costLogsResult[0]?.count ?? 0;

    const totalReferences = taskBindingsCount + customModelsCount + costLogsCount;

    return {
      primaryBindings: primary.length,
      fallbackBindings: fallback.length,
      total: all.length,
      bindingTypes: all,
      customModelsCount,
      costLogsCount,
      taskBindingsCount,
      totalReferences,
    };
  }

  async remove(id: string, operatorId: string): Promise<{ success: true }> {
    // 先查引用情况
    const refs = await this.checkDeleteReferences(id);

    if (refs.taskBindingsCount > 0) {
      throw new ConflictException(
        `该服务商被 ${refs.taskBindingsCount} 个任务类型绑定，无法删除。请先解除任务绑定后再删除。`,
      );
    }

    const rows = await this.db
      .delete(apiConfigs)
      .where(eq(apiConfigs.id, id))
      .returning({ id: apiConfigs.id, platform: apiConfigs.platform });

    if (rows.length === 0) {
      throw new NotFoundException('API 配置不存在');
    }

    const deletedPlatform = rows[0].platform;
    if (refs.customModelsCount > 0 || refs.costLogsCount > 0) {
      this.logger.log(
        `删除服务商 ${deletedPlatform}：关联 ${refs.customModelsCount} 个自定义模型、${refs.costLogsCount} 条成本记录已解除关联`,
      );
    }

    // 清缓存
    this.unifiedAiService.invalidateConfigCache();

    void this.operationLogService.create({
      module: 'API授权',
      action: '删除',
      targetType: 'API配置',
      targetCode: deletedPlatform,
      targetName: deletedPlatform,
      detail: `删除 API 配置「${deletedPlatform}」`,
      status: 'success',
      operatorId,
    });

    return { success: true };
  }

  async testConnection(
    id: string,
    userId: string,
    capability?: ModelCapability,
    model?: string,
  ): Promise<TestConnectionResponse> {
    const rows = await this.db
      .select()
      .from(apiConfigs)
      .where(eq(apiConfigs.id, id));

    if (rows.length === 0) {
      throw new NotFoundException('API 配置不存在');
    }

    const config = rows[0];

    void this.operationLogService.create({
      module: 'API授权',
      action: '测试连接',
      targetType: 'API配置',
      targetCode: config.platform,
      targetName: config.platform,
      detail: `测试 API 配置「${config.platform}」连接`,
      status: 'success',
      operatorId: userId,
    });

    // 使用 UnifiedAiService 测试连接
    const testCap = capability ?? 'text';
    const result = await this.unifiedAiService.testConnection(config.id, testCap);

    if (capability) {
      result.capabilityChecked = capability;
      const caps = (config.capabilityTypes ?? []) as ModelCapability[];
      result.capabilityAvailable = caps.includes(capability);
      if (!result.capabilityAvailable && result.success) {
        result.success = false;
        result.message = `服务商不支持「${this.modelRegistryService.getCapabilityLabel(capability)}」能力`;
      }
    }

    if (model && result.success && result.modelCount !== undefined) {
      result.modelChecked = model;
      try {
        const liveModels = await this.unifiedAiService.listModelsByConfig(config.id);
        const liveSet = new Set(liveModels.map((m) => m.toLowerCase()));
        result.modelAvailable = liveSet.has(model.toLowerCase());
        if (!result.modelAvailable) {
          result.success = false;
          result.message = `模型「${model}」不在服务商可用列表中`;
        }
      } catch {
        // 模型列表获取失败不影响连通性结果，仅标记模型未校验
      }
    }

    if (result.success && result.modelCount !== undefined) {
      try {
        const activeModels = await this.listModels(config.id);
        const uniqueModelIds = new Set(activeModels.map((m) => m.modelId));
        result.activeModelCount = uniqueModelIds.size;

        const byCap = new Map<ModelCapability, number>();
        for (const m of activeModels) {
          if (m.capability) {
            byCap.set(m.capability, (byCap.get(m.capability) ?? 0) + 1);
          }
        }
        result.capabilityBreakdown = Array.from(byCap.entries())
          .sort((a, b) => b[1] - a[1])
          .map(([cap, count]) => ({
            capability: cap,
            label: this.modelRegistryService.getCapabilityLabel(cap),
            count,
          }));
      } catch (err) {
        this.logger.error('模型列表分组失败', err instanceof Error ? err.stack : String(err));
      }
    }

    void this.operationLogService.create({
      module: 'API授权',
      action: '测试连接',
      targetType: 'API配置',
      targetCode: config.platform,
      targetName: config.platform,
      detail: `API「${config.platform}」连接测试${result.success ? '成功' : '失败'}`,
      status: result.success ? 'success' : 'failed',
      errorMessage: result.success ? '' : result.message,
      operatorId: userId,
    });

    return result;
  }

  async listModels(configId: string): Promise<CustomModel[]> {
    const config = await this.findOne(configId);

    // 优先从 custom_models 表查 active 状态的模型
    const activeRows = await this.db
      .select()
      .from(customModels)
      .where(and(eq(customModels.configId, configId), eq(customModels.status, 'active')));

    if (activeRows.length > 0) {
      const result: CustomModel[] = [];
      for (const row of activeRows) {
        const rowCapabilityTypes = (row.capabilityTypes ?? []) as ModelCapability[];
        if (rowCapabilityTypes.length > 0) {
          for (const cap of rowCapabilityTypes) {
            const useDisplayName = isDisplayNameCapability(cap);
            const registryItems = this.modelRegistryService.findAllByModelId(row.modelId);
            const matched = registryItems.find((r) => r.capability === cap);
            result.push({
              modelId: row.modelId,
              displayName: useDisplayName ? (row.displayName ?? row.modelId) : row.modelId,
              capability: cap,
              capabilityTypes: rowCapabilityTypes,
              vendor: matched?.vendor ?? row.vendor ?? undefined,
              billingUnit: (matched?.billingUnit ?? (row.billingUnit as CustomModel['billingUnit']) ?? undefined),
              currency: (row.currency as CustomModel['currency']) ?? 'POINTS',
              inputPrice: row.inputPrice !== null && row.inputPrice !== undefined
                ? Number(row.inputPrice)
                : null,
              outputPrice: row.outputPrice !== null && row.outputPrice !== undefined
                ? Number(row.outputPrice)
                : null,
            });
          }
        } else {
          // capabilityTypes 为空时，从 registry 匹配补充（先精确匹配，再归一化匹配）
          let registryItems = this.modelRegistryService.findAllByModelId(row.modelId);
          if (registryItems.length === 0) {
            registryItems = this.modelRegistryService.findAllByModelIdNormalized(row.modelId);
          }
          if (registryItems.length > 0) {
            for (const item of registryItems) {
              const useDisplayName = isDisplayNameCapability(item.capability);
              result.push({
                modelId: item.modelId,
                displayName: useDisplayName ? (row.displayName ?? item.modelId) : item.modelId,
                capability: item.capability,
                capabilityTypes: [item.capability],
                vendor: item.vendor,
                billingUnit: item.billingUnit,
                currency: (row.currency as CustomModel['currency']) ?? 'POINTS',
                inputPrice: row.inputPrice !== null && row.inputPrice !== undefined
                  ? Number(row.inputPrice)
                  : null,
                outputPrice: row.outputPrice !== null && row.outputPrice !== undefined
                  ? Number(row.outputPrice)
                  : null,
              });
            }
          } else {
            // registry 也没有：优先继承服务商能力，服务商未声明则兜底 text
            // 避免 /models 列表里仅名字存在、通道未开通的模型误进 video/image 等下拉
            const providerCaps = config.capabilityTypes ?? [];
            if (providerCaps.length > 0) {
              for (const cap of providerCaps) {
                const useDisplayName = isDisplayNameCapability(cap);
                result.push({
                  modelId: row.modelId,
                  displayName: useDisplayName ? (row.displayName ?? row.modelId) : row.modelId,
                  capability: cap,
                  capabilityTypes: providerCaps,
                  vendor: row.vendor ?? undefined,
                  billingUnit: (row.billingUnit as CustomModel['billingUnit']) ?? undefined,
                  currency: (row.currency as CustomModel['currency']) ?? 'POINTS',
                  inputPrice: row.inputPrice !== null && row.inputPrice !== undefined
                    ? Number(row.inputPrice)
                    : null,
                  outputPrice: row.outputPrice !== null && row.outputPrice !== undefined
                    ? Number(row.outputPrice)
                    : null,
                });
              }
            } else {
              result.push({
                modelId: row.modelId,
                displayName: row.modelId,
                capability: 'text',
                capabilityTypes: ['text'],
                vendor: row.vendor ?? undefined,
                billingUnit: (row.billingUnit as CustomModel['billingUnit']) ?? undefined,
                currency: (row.currency as CustomModel['currency']) ?? 'POINTS',
                inputPrice: row.inputPrice !== null && row.inputPrice !== undefined
                  ? Number(row.inputPrice)
                  : null,
                outputPrice: row.outputPrice !== null && row.outputPrice !== undefined
                  ? Number(row.outputPrice)
                  : null,
              });
            }
          }
        }
      }
      const seen = new Set<string>();
      const deduped: CustomModel[] = [];
      for (const m of result) {
        const key = `${m.modelId}|${m.capability}`;
        if (!seen.has(key)) {
          seen.add(key);
          deduped.push(m);
        }
      }
      return deduped;
    }

    // 没有 custom_models 记录时 fallback 到原有逻辑
    if (config.modelSource === 'custom' || config.customModels.length > 0) {
      return config.customModels.map((item: CustomModel) => {
        const useDisplayName = isDisplayNameCapability(item.capability);
        return {
          ...item,
          displayName: useDisplayName ? (item.displayName ?? item.modelId) : item.modelId,
        };
      });
    }

    return this.unifiedAiService.listModelsWithCapability(configId);
  }

  async updateModelDisplayName(
    configId: string,
    modelId: string,
    displayName: string | null | undefined,
    userId: string,
  ): Promise<{ success: true; displayName: string | null }> {
    const configRows = await this.db
      .select({ id: apiConfigs.id, platform: apiConfigs.platform })
      .from(apiConfigs)
      .where(eq(apiConfigs.id, configId));
    if (configRows.length === 0) {
      throw new NotFoundException('API 配置不存在');
    }
    const config = configRows[0];

    const normalizedName = displayName === undefined || displayName === null
      ? null
      : displayName.trim() || null;

    const existingRows = await this.db
      .select()
      .from(customModels)
      .where(and(
        eq(customModels.configId, configId),
        eq(customModels.modelId, modelId),
      ));

    if (existingRows.length > 0) {
      await this.db
        .update(customModels)
        .set({ displayName: normalizedName, updatedAt: new Date(), updatedBy: userId })
        .where(and(
          eq(customModels.configId, configId),
          eq(customModels.modelId, modelId),
        ));
    } else {
      await this.db.insert(customModels).values({
        configId,
        modelId,
        displayName: normalizedName,
        capabilityTypes: [],
        status: 'active',
        createdBy: userId,
        updatedBy: userId,
      });
    }

    this.unifiedAiService.invalidateModelsCache(configId);

    void this.operationLogService.create({
      module: 'API授权',
      action: '更新模型别名',
      targetType: 'API配置',
      targetCode: config.platform,
      targetName: config.platform,
      detail: `模型「${modelId}」显示名更新为「${normalizedName ?? '(空)'}」`,
      status: 'success',
      operatorId: userId,
    });

    return { success: true, displayName: normalizedName };
  }

  async updateModelCapabilityTypes(
    configId: string,
    modelId: string,
    capabilityTypes: ModelCapability[],
    userId: string,
  ): Promise<{ success: true; capabilityTypes: ModelCapability[]; previousCapabilityTypes: ModelCapability[] }> {
    const configRows = await this.db
      .select({ id: apiConfigs.id, platform: apiConfigs.platform })
      .from(apiConfigs)
      .where(eq(apiConfigs.id, configId));
    if (configRows.length === 0) {
      throw new NotFoundException('API 配置不存在');
    }
    const config = configRows[0];

    const existingRows = await this.db
      .select()
      .from(customModels)
      .where(and(
        eq(customModels.configId, configId),
        eq(customModels.modelId, modelId),
      ));

    const previousCapabilityTypes: ModelCapability[] = (existingRows[0]?.capabilityTypes as ModelCapability[]) ?? [];

    if (existingRows.length > 0) {
      await this.db
        .update(customModels)
        .set({ capabilityTypes, updatedAt: new Date(), updatedBy: userId })
        .where(and(
          eq(customModels.configId, configId),
          eq(customModels.modelId, modelId),
        ));
    } else {
      await this.db.insert(customModels).values({
        configId,
        modelId,
        displayName: null,
        capabilityTypes,
        status: 'active',
        createdBy: userId,
        updatedBy: userId,
      });
    }

    this.unifiedAiService.invalidateModelsCache(configId);

    void this.operationLogService.create({
      module: 'API授权',
      action: '更新模型能力类型',
      targetType: 'API配置',
      targetCode: config.platform,
      targetName: config.platform,
      detail: `模型「${modelId}」能力类型从 [${previousCapabilityTypes.join(', ')}] 更新为 [${capabilityTypes.join(', ')}]`,
      status: 'success',
      operatorId: userId,
    });

    return { success: true, capabilityTypes, previousCapabilityTypes };
  }

  async probeVideoEndpoint(
    configId: string,
    model: string,
    resolution?: string,
  ): Promise<unknown> {
    return this.unifiedAiService.probeVideoEndpoint(configId, model, resolution);
  }

  async getRawModels(configId: string, _userId: string): Promise<unknown> {
    const rows = await this.db.select().from(apiConfigs).where(eq(apiConfigs.id, configId));
    if (rows.length === 0) throw new NotFoundException('配置不存在');
    const config = rows[0];
    const decryptedKey = safeDecrypt(config.apiKey);
    const url = this.buildUrl(config.baseUrl, config.modelsEndpoint);
    const headers = this.buildAuthHeaders(
      config.authType as AuthType,
      decryptedKey,
      config.authHeaderName,
    );
    const response = await firstValueFrom(
      this.httpService.get<unknown>(url, { headers, timeout: 15000 }),
    );
    const data = response.data as { data?: unknown[] };
    const list = data.data ?? [];
    if (Array.isArray(list) && list.length > 0) {
      const firstVideo = list.find((item: Record<string, unknown>) => {
        const cat = String(item.category ?? '').toUpperCase();
        return cat.startsWith('VIDEO');
      });
      const firstImage = list.find((item: Record<string, unknown>) => {
        const cat = String(item.category ?? '').toUpperCase();
        return cat.startsWith('IMAGE');
      });
      return {
        totalCount: list.length,
        firstVideoModel: firstVideo ?? null,
        firstImageModel: firstImage ?? null,
        allKeys: firstVideo ? Object.keys(firstVideo as Record<string, unknown>) : [],
      };
    }
    return data;
  }

  async testTts(
    configId: string,
    model: string,
    text?: string,
    voice?: string,
  ): Promise<unknown> {
    return this.unifiedAiService.testTts(configId, model, text, voice);
  }

  async checkVideoStatus(
    configId: string,
    taskId: string,
  ): Promise<unknown> {
    return this.unifiedAiService.getVideoStatus('video_generation', taskId, configId);
  }

  async getBalance(configId: string): Promise<{ success: boolean; message: string; balance?: string; details?: Record<string, string | number> }> {
    return this.unifiedAiService.getBalance(configId);
  }

  // ====== 模型实时同步 ======

  private buildUrl(baseUrl: string, endpoint: string): string {
    const base = baseUrl.replace(/\/$/, '');
    const ep = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
    return `${base}${ep}`;
  }

  private buildAuthHeaders(
    authType: AuthType,
    apiKey: string,
    headerName: string,
  ): Record<string, string> {
    const headers: Record<string, string> = {};
    switch (authType) {
      case 'bearer':
        headers['Authorization'] = `Bearer ${apiKey}`;
        break;
      case 'custom_header':
        if (headerName) {
          headers[headerName] = apiKey;
        }
        break;
      case 'none':
      default:
        break;
    }
    return headers;
  }

  private getAxiosErrorMsg(error: unknown): string {
    const err = error as {
      response?: { data?: { error?: { message?: string } } };
      message?: string;
    };
    return err.response?.data?.error?.message ?? err.message ?? '未知错误';
  }

  private parseStandardModels(body: unknown): Array<{ id: string; capabilityTypes: ModelCapability[] }> {
    const typedBody = body as
      | { object?: string; data?: Array<{ id: string }> }
      | Array<{ id: string }>;
    let items: Array<{ id: string }> = [];
    if (Array.isArray(typedBody)) {
      items = typedBody.filter((item) => item && typeof item.id === 'string');
    } else if (typedBody && Array.isArray(typedBody.data)) {
      items = typedBody.data.filter(
        (item) => item && typeof item.id === 'string',
      );
    } else {
      throw new BadRequestException('模型列表响应格式不支持');
    }
    return items.map((item) => ({ id: item.id, capabilityTypes: [] }));
  }

  /**
   * 灵境视频返回的不是标准 OpenAI /v1/models（实测为 {code,message,data} 信封，
   * 且 code=401 时 HTTP 仍是 200）。这里兼容多种形状：
   *   [ ... ]、{data:[...]}、{models:[...]}、{data:{models:[...]}}、{result:{...}}
   * 鉴权失败或结构无法识别时抛出可读错误，由上层降级为已知模型。
   */
  private parseLjvideoModels(body: unknown): Array<{ id: string; capabilityTypes: ModelCapability[] }> {
    const pickList = (v: unknown): Array<Record<string, unknown>> | null => {
      if (Array.isArray(v)) return v.filter((x) => x && typeof x === 'object') as Array<Record<string, unknown>>;
      if (v && typeof v === 'object') {
        const obj = v as Record<string, unknown>;
        for (const key of ['data', 'models', 'items', 'list', 'result']) {
          const found = pickList(obj[key]);
          if (found) return found;
        }
      }
      return null;
    };

    const envelope = (body ?? {}) as { code?: unknown; message?: unknown; msg?: unknown };
    const envCode = envelope.code;
    const envMsg = String(envelope.message ?? envelope.msg ?? '');
    if (envCode !== undefined && envCode !== null && !Array.isArray(body)) {
      const ok = envCode === 0 || envCode === 200 || envCode === '0' || envCode === '200';
      if (!ok && !pickList(body)) {
        throw new BadRequestException(
          `灵境视频返回 code=${String(envCode)}${envMsg ? `：${envMsg}` : ''}`,
        );
      }
    }

    const list = pickList(body);
    if (!list) {
      throw new BadRequestException('灵境视频模型列表结构无法识别');
    }

    const result: Array<{ id: string; capabilityTypes: ModelCapability[] }> = [];
    for (const item of list) {
      const id = item.code ?? item.id ?? item.model ?? item.model_id ?? item.name;
      if (typeof id !== 'string' || id.length === 0) continue;
      const category = String(item.category ?? item.type ?? item.capability ?? '').toUpperCase();
      const caps: ModelCapability[] = [];
      if (category.startsWith('VIDEO')) {
        caps.push('video_generation');
        if (category.includes('EDIT') || category.includes('R2V')) {
          caps.push('video_editing');
        }
      } else if (category.startsWith('IMAGE')) {
        caps.push('image_generation');
      }
      result.push({ id, capabilityTypes: caps });
    }
    return result;
  }

  async refreshModels(configId: string, userId: string): Promise<ModelSyncResult> {
    const configRows = await this.db
      .select()
      .from(apiConfigs)
      .where(eq(apiConfigs.id, configId));

    if (configRows.length === 0) {
      throw new NotFoundException('API 配置不存在');
    }

    const config = configRows[0];
    const decryptedApiKey = safeDecrypt(config.apiKey);
    const url = this.buildUrl(config.baseUrl, config.modelsEndpoint);
    const headers = this.buildAuthHeaders(
      config.authType as AuthType,
      decryptedApiKey,
      config.authHeaderName,
    );

    const platformLower = (config.platform ?? '').toLowerCase();
    const isLjvideo = platformLower.includes('ljvideo') || platformLower.includes('灵境');

    let fetchedModels: Array<{ id: string; capabilityTypes: ModelCapability[] }> = [];
    try {
      const response = await firstValueFrom(
        this.httpService.get<unknown>(url, { headers, timeout: 15000 }),
      );

      if (isLjvideo) {
        fetchedModels = this.parseLjvideoModels(response.data);
      } else {
        fetchedModels = this.parseStandardModels(response.data);
      }
    } catch (error: unknown) {
      // 灵境视频：解析/鉴权失败一律降级为已知 4 个模型，只 warn 一次，不再抛「格式不支持」
      if (isLjvideo) {
        this.logger.warn(
          `[模型同步] 灵境视频模型列表不可用（${
            error instanceof Error ? error.message : String(error)
          }），降级为已知 ${KNOWN_LJVIDEO_MODELS.length} 个模型`,
        );
        fetchedModels = KNOWN_LJVIDEO_MODELS.map((m) => ({
          id: m.id,
          capabilityTypes: [...m.capabilityTypes],
        }));
      } else if (error instanceof NotFoundException || error instanceof BadRequestException) {
        throw error;
      } else {
        throw new BadRequestException(
          `拉取模型列表失败: ${this.getAxiosErrorMsg(error)}`,
        );
      }
    }

    const defaultCaps = (config.capabilityTypes ?? []) as ModelCapability[];
    if (defaultCaps.length > 0) {
      for (const m of fetchedModels) {
        if (m.capabilityTypes.length === 0) {
          m.capabilityTypes = [...defaultCaps];
        }
      }
    }

    const fetchedModelIds = fetchedModels.map((m) => m.id);
    const fetchedCapabilityMap = new Map<string, ModelCapability[]>();
    for (const m of fetchedModels) {
      fetchedCapabilityMap.set(m.id, m.capabilityTypes);
    }

    if (fetchedModelIds.length === 0) {
      throw new BadRequestException('拉取到的模型列表为空');
    }

    // 查出该 config 所有现有 custom_models 记录
    const existingRows = await this.db
      .select()
      .from(customModels)
      .where(eq(customModels.configId, configId));

    const existingMap = new Map<string, typeof customModels.$inferSelect>();
    for (const row of existingRows) {
      existingMap.set(row.modelId, row);
    }

    const fetchedSet = new Set(fetchedModelIds);
    const now = new Date();
    const syncedAt = now.toISOString();

    let added = 0;
    let removed = 0;
    let unchanged = 0;

    // 1. 新列表有、旧列表没有 → INSERT status='active'
    const toInsert: Array<typeof customModels.$inferInsert> = [];
    for (const modelId of fetchedModelIds) {
      if (!existingMap.has(modelId)) {
        toInsert.push({
          configId,
          modelId,
          capabilityTypes: fetchedCapabilityMap.get(modelId) ?? [],
          status: 'active',
          lastSyncedAt: now,
        });
        added += 1;
      }
    }
    if (toInsert.length > 0) {
      await this.db.insert(customModels).values(toInsert);
    }

    // 2. 新列表有、旧列表也有 → 状态同步
    //    - offline → 重新激活为 active（模型重新出现在列表中）
    //    - unavailable → 保持状态，但纳入本次可用性探测（探测成功则恢复）
    //    - active → 保持 active，更新 lastSyncedAt
    const toReactivate: string[] = [];
    const toTouch: string[] = [];
    const unavailableStillInList: string[] = [];
    let activeExisting = 0;
    for (const modelId of fetchedModelIds) {
      const existing = existingMap.get(modelId);
      if (existing) {
        if (existing.status === 'active') {
          activeExisting += 1;
          toTouch.push(modelId);
        } else if (existing.status === 'offline') {
          toReactivate.push(modelId);
        } else if (existing.status === 'unavailable') {
          unavailableStillInList.push(modelId);
        }
      }
    }
    if (toReactivate.length > 0) {
      const toReactivateWithCap = toReactivate.filter(
        (id) => (fetchedCapabilityMap.get(id) ?? []).length > 0,
      );
      const toReactivatePlain = toReactivate.filter(
        (id) => !(fetchedCapabilityMap.get(id) ?? []).length,
      );
      if (toReactivateWithCap.length > 0) {
        for (const modelId of toReactivateWithCap) {
          const caps = fetchedCapabilityMap.get(modelId) ?? [];
          await this.db
            .update(customModels)
            .set({ status: 'active', capabilityTypes: caps, lastSyncedAt: now })
            .where(and(
              eq(customModels.configId, configId),
              eq(customModels.modelId, modelId),
            ));
        }
      }
      if (toReactivatePlain.length > 0) {
        await this.db
          .update(customModels)
          .set({ status: 'active', lastSyncedAt: now })
          .where(and(
            eq(customModels.configId, configId),
            inArray(customModels.modelId, toReactivatePlain),
          ));
      }
    }
    if (toTouch.length > 0) {
      await this.db
        .update(customModels)
        .set({ lastSyncedAt: now })
        .where(and(
          eq(customModels.configId, configId),
          inArray(customModels.modelId, toTouch),
        ));
      const toUpdateCap = toTouch.filter((modelId) => {
        const caps = fetchedCapabilityMap.get(modelId);
        if (!caps || caps.length === 0) return false;
        const existing = existingMap.get(modelId);
        const existingCaps = (existing?.capabilityTypes ?? []) as string[];
        return existingCaps.length === 0 || existingCaps.sort().join(',') !== [...caps].sort().join(',');
      });
      if (toUpdateCap.length > 0) {
        for (const modelId of toUpdateCap) {
          const caps = fetchedCapabilityMap.get(modelId) ?? [];
          await this.db
            .update(customModels)
            .set({ capabilityTypes: caps })
            .where(and(
              eq(customModels.configId, configId),
              eq(customModels.modelId, modelId),
            ));
        }
      }
    }

    // 3. 新列表没有、旧列表有且 status='active' → UPDATE status='offline'
    const toOffline: string[] = [];
    for (const [modelId, existing] of existingMap) {
      if (!fetchedSet.has(modelId) && existing.status === 'active') {
        toOffline.push(modelId);
      }
    }
    if (toOffline.length > 0) {
      for (const modelId of toOffline) {
        await this.db
          .update(customModels)
          .set({ status: 'offline', lastSyncedAt: now })
          .where(and(
            eq(customModels.configId, configId),
            eq(customModels.modelId, modelId),
          ));
      }
      removed = toOffline.length;
    }

    // 4. 统一更新所有仍在列表中的 active 模型的 lastSyncedAt（包括新插入和重新激活的）
    if (fetchedModelIds.length > 0) {
      await this.db
        .update(customModels)
        .set({ lastSyncedAt: now })
        .where(and(
          eq(customModels.configId, configId),
          eq(customModels.status, 'active'),
          inArray(customModels.modelId, fetchedModelIds),
        ));
    }
    unchanged = activeExisting;

    const total = fetchedModelIds.length;

    // 清模型缓存，确保下次读取从数据库重新加载
    this.unifiedAiService.invalidateModelsCache(configId);

    // 异步探测视频模型的可用性，不阻塞同步接口返回
    // 探测范围：新增 + 重激活 + 之前 unavailable 但本次仍在列表中的（尝试恢复）
    const probeCandidates = Array.from(new Set([
      ...toInsert.map((m) => m.modelId),
      ...toReactivate,
      ...unavailableStillInList,
    ]));
    void this.probeVideoAvailabilityAsync(configId, probeCandidates, now);

    // 写操作日志
    void this.operationLogService.create({
      module: 'API授权',
      action: '刷新模型',
      targetType: 'API配置',
      targetCode: config.platform,
      targetName: config.platform,
      detail: `同步了 ${total} 个模型，新增 ${added} 个，下线 ${removed} 个`,
      status: 'success',
      operatorId: userId,
    });

    return {
      total,
      added,
      removed,
      unchanged,
      syncedAt,
    };
  }

  private async probeVideoAvailabilityAsync(
    configId: string,
    candidateModelIds: string[],
    syncTime: Date,
  ): Promise<void> {
    try {
      const config = await this.findOne(configId);
      const caps = config.capabilityTypes ?? [];
      if (!caps.includes('video_generation')) return;

      const videoModelIds: string[] = [];
      for (const modelId of candidateModelIds) {
        const registryItems = this.modelRegistryService.findAllByModelIdNormalized(modelId);
        if (registryItems.some((r) => r.capability === 'video_generation' || r.capability === 'video_editing')) {
          videoModelIds.push(modelId);
        }
      }

      if (videoModelIds.length === 0) return;

      this.logger.log(`[模型可用性探测] 开始探测 ${videoModelIds.length} 个视频模型`);

      const unavailableIds: string[] = [];
      const availableIds: string[] = [];
      const concurrency = 3;
      for (let i = 0; i < videoModelIds.length; i += concurrency) {
        const batch = videoModelIds.slice(i, i + concurrency);
        const results = await Promise.allSettled(
          batch.map((mid) => this.unifiedAiService.probeVideoEndpoint(configId, mid)),
        );
        for (let j = 0; j < batch.length; j += 1) {
          const result = results[j];
          if (result.status === 'rejected') {
            unavailableIds.push(batch[j]);
            continue;
          }
          const probes = result.value as Array<{ status: string; statusCode?: number; error?: string }>;
          const hasSuccess = probes.some((p) => p.status === 'success');
          const allUnavailable = probes.every((p) => {
            if (p.status === 'success') return false;
            const errMsg = (p.error ?? '').toLowerCase();
            return (
              p.statusCode === 403 ||
              p.statusCode === 503 ||
              errMsg.includes('no available channel') ||
              errMsg.includes('model_not_found') ||
              errMsg.includes('invalid model') ||
              errMsg.includes('not found')
            );
          });
          if (hasSuccess) {
            availableIds.push(batch[j]);
          } else if (allUnavailable) {
            unavailableIds.push(batch[j]);
          }
        }
      }

      let cacheInvalidated = false;

      if (availableIds.length > 0) {
        const currentRows = await this.db
          .select()
          .from(customModels)
          .where(and(
            eq(customModels.configId, configId),
            inArray(customModels.modelId, availableIds),
          ));
        const toRecover = currentRows
          .filter((row) => row.status === 'unavailable')
          .map((row) => row.modelId);
        if (toRecover.length > 0) {
          await this.db
            .update(customModels)
            .set({ status: 'active', lastSyncedAt: syncTime })
            .where(and(
              eq(customModels.configId, configId),
              inArray(customModels.modelId, toRecover),
              eq(customModels.status, 'unavailable'),
            ));
          this.logger.log(`[模型可用性探测] ${toRecover.length} 个 unavailable 视频模型恢复为 active`);
          cacheInvalidated = true;
        }
      }

      if (unavailableIds.length > 0) {
        const currentRows = await this.db
          .select()
          .from(customModels)
          .where(and(
            eq(customModels.configId, configId),
            inArray(customModels.modelId, unavailableIds),
          ));
        const toMarkUnavailable = currentRows
          .filter((row) => row.status !== 'unavailable')
          .map((row) => row.modelId);
        if (toMarkUnavailable.length > 0) {
          await this.db
            .update(customModels)
            .set({ status: 'unavailable', lastSyncedAt: syncTime })
            .where(and(
              eq(customModels.configId, configId),
              inArray(customModels.modelId, toMarkUnavailable),
            ));
          this.logger.log(`[模型可用性探测] ${toMarkUnavailable.length} 个视频模型通道不可用，已标记为 unavailable`);
          cacheInvalidated = true;
        }
      }

      if (cacheInvalidated) {
        this.unifiedAiService.invalidateModelsCache(configId);
      } else {
        this.logger.log('[模型可用性探测] 探测完成，状态无变化');
      }
    } catch (error: unknown) {
      this.logger.error('视频模型可用性探测失败', error instanceof Error ? error.stack : String(error));
    }
  }
}

/** 灵境视频（ljvideo）已知模型：接口不可用时的兜底清单（与 app.provider_model 保持一致） */
export const KNOWN_LJVIDEO_MODELS: Array<{ id: string; capabilityTypes: ModelCapability[] }> = [
  { id: 'model-102055135080873998', capabilityTypes: ['image_generation'] },
  { id: 'model-1794401559418981', capabilityTypes: ['video_generation'] },
  { id: 'model-380022936238553345', capabilityTypes: ['video_generation'] },
  { id: 'model-380066518676792496', capabilityTypes: ['video_generation'] },
];
