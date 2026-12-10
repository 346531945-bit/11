import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  OnModuleInit,
} from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@server/selfhosted/platform.module';
import { eq } from 'drizzle-orm';
import { firstValueFrom } from 'rxjs';
import { apiConfigs, taskBindings } from '@server/database/schema';
import { safeDecrypt } from '@server/common/utils/encryption';
import {
  AI_TASK_CAPABILITY_MAP,
  AI_TASK_TYPE_FALLBACK_MAP,
  type AiTaskType,
  type AuthType,
  type CustomModel,
  type FallbackProviderBinding,
  type ModelCapability,
  type TaskBinding,
} from '@shared/api.interface';
import { ModelRegistryService } from './model-registry.service';
import type {
  CachedConfig,
  CachedBinding,
  CachedModels,
} from './ai-common.types';
import {
  CONFIG_CACHE_TTL,
  BINDING_CACHE_TTL,
  MODELS_CACHE_TTL,
} from './ai-common.types';
import type { ModelListResponse } from './dto/ai-generation.dto';

@Injectable()
export class AiCacheService implements OnModuleInit {
  private readonly logger = new Logger(AiCacheService.name);

  private configCache = new Map<string, CachedConfig>();
  private bindingCache = new Map<AiTaskType, CachedBinding>();
  private modelsCache = new Map<string, CachedModels>();

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly httpService: HttpService,
    private readonly modelRegistryService: ModelRegistryService,
  ) {}

  onModuleInit(): void {
    this.startCacheCleanupTimer();
    this.logger.log('AiCacheService 初始化完成');
  }

  /**
   * 每小时清理一次所有过期缓存条目，防止内存无限增长
   */
  private startCacheCleanupTimer(): void {
    const cleanup = (): void => {
      const now = Date.now();

      for (const [key, value] of this.configCache) {
        if (value.expiresAt <= now) {
          this.configCache.delete(key);
        }
      }

      for (const [key, value] of this.bindingCache) {
        if (value.expiresAt <= now) {
          this.bindingCache.delete(key);
        }
      }

      for (const [key, value] of this.modelsCache) {
        if (value.expiresAt <= now) {
          this.modelsCache.delete(key);
        }
      }

      this.logger.debug(
        `缓存清理完成：config=${this.configCache.size}, binding=${this.bindingCache.size}, models=${this.modelsCache.size}`,
      );
    };

    // 每小时执行一次
    setInterval(cleanup, 60 * 60 * 1000).unref();
  }

  // ====== 缓存失效 ======

  invalidateConfigCache(): void {
    this.configCache.clear();
    this.modelsCache.clear();
    this.logger.debug('配置缓存已清空');
  }

  invalidateBindingsCache(): void {
    this.bindingCache.clear();
    this.logger.debug('任务绑定缓存已清空');
  }

  invalidateModelsCache(configId?: string): void {
    if (configId) {
      this.modelsCache.delete(configId);
      this.logger.debug(`模型缓存已清空: ${configId}`);
    } else {
      this.modelsCache.clear();
      this.logger.debug('全部模型缓存已清空');
    }
  }

  // ====== 配置读取 ======

  async getConfigById(configId: string): Promise<typeof apiConfigs.$inferSelect> {
    const now = Date.now();
    const cached = this.configCache.get(configId);
    if (cached) {
      if (cached.expiresAt > now) {
        return cached.config;
      }
      // 过期则删除，避免内存无限增长
      this.configCache.delete(configId);
    }

    const rows = await this.db
      .select()
      .from(apiConfigs)
      .where(eq(apiConfigs.id, configId))
      .limit(1);

    const config = rows[0];
    if (!config) {
      throw new BadRequestException(`API 配置不存在: ${configId}`);
    }

    // 解密 apiKey（加密存储，运行时使用明文）
    const decryptedKey = safeDecrypt(config.apiKey);
    const configWithDecryptedKey = { ...config, apiKey: decryptedKey };

    this.configCache.set(configId, { config: configWithDecryptedKey, expiresAt: now + CONFIG_CACHE_TTL });
    return configWithDecryptedKey;
  }

  async getBinding(taskType: AiTaskType): Promise<TaskBinding> {
    const now = Date.now();
    const cached = this.bindingCache.get(taskType);
    if (cached) {
      if (cached.expiresAt > now) {
        return cached.binding;
      }
      this.bindingCache.delete(taskType);
    }

    const binding = await this.queryBindingFromDb(taskType);
    if (binding) {
      this.bindingCache.set(taskType, { binding, expiresAt: now + BINDING_CACHE_TTL });
      return binding;
    }

    const fallbackType = AI_TASK_TYPE_FALLBACK_MAP[taskType];
    if (fallbackType && fallbackType !== taskType) {
      this.logger.warn(
        `任务类型 ${taskType} 未找到独立绑定，回退到共享绑定 ${fallbackType}`,
      );
      const fallbackBinding = await this.queryBindingFromDb(fallbackType);
      if (fallbackBinding) {
        const resolved: TaskBinding = {
          ...fallbackBinding,
          taskType,
          resolvedFromFallback: fallbackType,
        };
        this.bindingCache.set(taskType, { binding: resolved, expiresAt: now + BINDING_CACHE_TTL });
        return resolved;
      }
    }

    throw new BadRequestException(`任务类型未配置绑定: ${taskType}`);
  }

  private async queryBindingFromDb(
    taskType: AiTaskType,
  ): Promise<TaskBinding | null> {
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
      .where(eq(taskBindings.taskType, taskType))
      .limit(1);

    const row = rows[0];
    if (!row) return null;

    const fallbackProviders = (row.fallbackProviders ?? []) as FallbackProviderBinding[];

    return {
      id: row.id,
      taskType: row.taskType as AiTaskType,
      primaryProviderId: row.primaryProviderId ?? '',
      primaryModel: row.primaryModel,
      fallbackProviders,
      isEnabled: row.isEnabled,
      primaryProviderName: row.platform ?? '',
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async getModelsForConfig(configId: string): Promise<string[]> {
    const now = Date.now();
    const cached = this.modelsCache.get(configId);
    if (cached) {
      if (cached.expiresAt > now) {
        return cached.models;
      }
      this.modelsCache.delete(configId);
    }

    const config = await this.getConfigById(configId);
    const modelSource = config.modelSource as 'auto' | 'custom';

    let models: string[] = [];
    if (modelSource === 'custom') {
      const customModels = (config.customModels ?? []) as CustomModel[];
      models = customModels.map((m: CustomModel) => m.modelId);
    } else {
      models = await this.fetchModelsFromEndpoint(config);
    }

    this.modelsCache.set(configId, { models, expiresAt: now + MODELS_CACHE_TTL });
    return models;
  }

  async fetchModelsFromEndpoint(
    config: typeof apiConfigs.$inferSelect,
  ): Promise<string[]> {
    try {
      const url = this.buildUrl(config.baseUrl, config.modelsEndpoint);
      const headers = this.buildAuthHeaders(config.authType as AuthType, config.apiKey, config.authHeaderName);
      const response = await firstValueFrom(
        this.httpService.get<ModelListResponse>(url, { headers, timeout: 15000 }),
      );
      const rawData = response.data.data as Array<Record<string, unknown>>;
      const isLjVideo = config.platform.toLowerCase().includes('ljvideo')
        || config.platform.toLowerCase().includes('灵境')
        || config.baseUrl.toLowerCase().includes('ljvideo');
      if (isLjVideo) {
        return rawData
          .map((m: Record<string, unknown>) => m.code)
          .filter((id: unknown): id is string => typeof id === 'string' && id.length > 0);
      }
      return rawData
        .map((m: Record<string, unknown>) => m.id)
        .filter((id: unknown): id is string => typeof id === 'string' && id.length > 0);
    } catch (error) {
      this.logger.warn(
        `从 ${config.platform} 拉取模型列表失败: ${this.getAxiosErrorMsg(error)}`,
      );
      return [];
    }
  }

  // ====== 公开方法：列出模型 ======

  async listModelsByConfig(configId: string): Promise<string[]> {
    const config = await this.getConfigById(configId);
    if (!config.isEnabled) {
      return [];
    }
    return this.fetchModelsFromEndpoint(config);
  }

  /**
   * 获取带能力元信息的模型列表（modelId + capability + vendor + billingUnit）。
   * 优先从 modelRegistry 匹配能力信息；未注册的模型用服务商 capabilityTypes 兜底返回。
   */
  async listModelsWithCapability(configId: string): Promise<CustomModel[]> {
    const config = await this.getConfigById(configId);
    if (!config.isEnabled) {
      return [];
    }

    const modelIds = await this.fetchModelsFromEndpoint(config);
    const providerCaps = (config.capabilityTypes ?? []) as ModelCapability[];
    const result: CustomModel[] = [];

    for (const modelId of modelIds) {
      const matches = this.modelRegistryService.findAllByModelId(modelId);
      if (matches.length > 0) {
        for (const item of matches) {
          result.push({
            modelId: item.modelId,
            capability: item.capability,
            vendor: item.vendor,
            billingUnit: item.billingUnit,
          });
        }
      } else if (providerCaps.length > 0) {
        for (const cap of providerCaps) {
          result.push({
            modelId,
            capability: cap,
            vendor: config.platform,
            billingUnit: this.guessBillingUnit(cap),
          });
        }
      } else {
        result.push({
          modelId,
          capability: 'text',
          vendor: config.platform,
          billingUnit: 'token',
        });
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

  private guessBillingUnit(capability: ModelCapability): CustomModel['billingUnit'] {
    switch (capability) {
      case 'video_generation':
      case 'video_editing':
        return 'second';
      case 'image_generation':
        return 'image';
      case 'text':
      case 'vision':
      case 'video_understanding':
        return 'token';
      case 'asr':
      case 'tts':
        return 'char';
      default:
        return 'token';
    }
  }

  // ====== 绑定查询 ======

  async listAllBindings(): Promise<TaskBinding[]> {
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

    return rows.map((row) => ({
      id: row.id,
      taskType: row.taskType as AiTaskType,
      primaryProviderId: row.primaryProviderId ?? '',
      primaryModel: row.primaryModel,
      fallbackProviders: (row.fallbackProviders ?? []) as FallbackProviderBinding[],
      isEnabled: row.isEnabled,
      primaryProviderName: row.platform ?? '',
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }));
  }

  /**
   * 直接删除某 taskType 的绑定缓存（供外部更新绑定后调用）
   */
  deleteBindingCache(taskType: AiTaskType): void {
    this.bindingCache.delete(taskType);
  }

  // ====== 工具方法 ======

  buildUrl(baseUrl: string, endpoint: string): string {
    const base = baseUrl.replace(/\/$/, '');
    const ep = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
    return `${base}${ep}`;
  }

  buildAuthHeaders(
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

  getAxiosErrorMsg(error: unknown): string {
    const err = error as {
      response?: { data?: { error?: { message?: string } } };
      message?: string;
    };
    return err.response?.data?.error?.message ?? err.message ?? '未知错误';
  }

  getCapabilityForTask(taskType: AiTaskType): ModelCapability {
    return AI_TASK_CAPABILITY_MAP[taskType] ?? 'text';
  }

  configSupportsCapability(
    config: typeof apiConfigs.$inferSelect,
    capability: ModelCapability,
  ): boolean {
    const caps = config.capabilityTypes ?? [];
    return caps.includes(capability);
  }
}
