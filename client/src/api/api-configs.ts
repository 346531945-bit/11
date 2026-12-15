import { axiosForBackend } from '@lark-apaas/client-toolkit/utils/getAxiosForBackend';
import { logger } from '@lark-apaas/client-toolkit/logger';
import type {
  ApiConfig,
  DeleteCheckResult,
  ListResponse,
  TestConnectionResponse,
  CustomModel,
  ModelCapability,
  AuthType,
  ModelSource,
  ModelSyncResult,
} from '@shared/api.interface';

/**
 * 「系统设置 → API授权」页的数据层。
 *
 * 数据源已统一到 app.provider_config + app.provider_model（v2 规格库）：
 * - 服务商 / Key / 模型 / 优先级只在 API授权 维护，页面不再读 public.api_configs；
 * - 后端在写 app 表的同时会把 Key / BaseURL / 状态 / 端点镜像到 public.api_configs，
 *   保证运行时（UnifiedAiService）立即用上新配置；
 * - 因此这里传入/返回的 `id` 实际是 providerCode。
 */

interface ProviderDto {
  providerCode: string;
  displayName: string;
  providerType: string;
  baseUrl: string | null;
  authType: string | null;
  priority: number | null;
  status: string;
  balance: string | null;
  maskedKey: string;
  capabilities: string[] | null;
  endpoints: Record<string, string> | null;
  modelCount: number;
  lastOkAt: string | null;
}

interface ModelDto {
  modelId: string;
  modelName: string;
  capability: string;
  unitPrice: string | null;
  available: string;
}

const ep = (p: ProviderDto, key: string, def: string): string =>
  (p.endpoints && typeof p.endpoints[key] === 'string' && p.endpoints[key]) || def;

const isAvailable = (v: string): boolean =>
  ['true', 'active', 'available'].includes(String(v ?? '').toLowerCase());

const toCustomModel = (m: ModelDto): CustomModel =>
  ({
    modelId: m.modelId,
    displayName: m.modelName,
    capability: m.capability as ModelCapability,
    status: isAvailable(m.available) ? 'active' : 'inactive',
    unitPrice: m.unitPrice === null ? null : Number(m.unitPrice),
  }) as CustomModel;

const toApiConfig = (p: ProviderDto, models: ModelDto[]): ApiConfig => ({
  id: p.providerCode,
  platform: p.displayName,
  purpose: '',
  apiKey: p.maskedKey,
  providerType: p.providerType === 'provider_a' ? 'provider_a' : 'provider_b',
  baseUrl: p.baseUrl ?? '',
  maskedKey: p.maskedKey,
  status: p.status,
  monthlyUsage: '',
  capabilityTypes: (p.capabilities ?? []) as ModelCapability[],
  authType: (p.authType ?? 'bearer') as AuthType,
  authHeaderName: '',
  chatEndpoint: ep(p, 'chat', '/chat/completions'),
  imageEndpoint: ep(p, 'image', '/images/generations'),
  visionEndpoint: ep(p, 'vision', '/chat/completions'),
  videoEndpoint: ep(p, 'video', '/generations'),
  ttsEndpoint: ep(p, 'tts', '/audio/speech'),
  asrEndpoint: ep(p, 'asr', '/audio/transcriptions'),
  modelsEndpoint: ep(p, 'models', '/models'),
  // v2 侧模型清单统一来自 app.provider_model（可随时从服务商拉取 upsert），
  // 因此一律按 'auto' 处理，保证「刷新模型」始终可用
  modelSource: 'auto' as ModelSource,
  customModels: models.map(toCustomModel),
  priority: p.priority ?? 0,
  isEnabled: p.status !== 'disabled',
  isBuiltin: false,
  remark: '',
  createdAt: '',
  updatedAt: p.lastOkAt ?? '',
});

async function fetchModels(code: string): Promise<ModelDto[]> {
  try {
    const res = await axiosForBackend.get(`/api/v2/model-config/providers/${code}/models`);
    return res.data.items ?? [];
  } catch {
    return [];
  }
}

export async function getApiConfigs(): Promise<ListResponse<ApiConfig>> {
  const res = await axiosForBackend.get('/api/v2/model-config/providers');
  const providers = (res.data.items ?? []) as ProviderDto[];
  const lists = await Promise.all(providers.map((p) => fetchModels(p.providerCode)));
  const items = providers.map((p, i) => toApiConfig(p, lists[i]));
  return { items, total: items.length } as ListResponse<ApiConfig>;
}

export async function getApiConfig(id: string): Promise<ApiConfig> {
  const res = await axiosForBackend.get(`/api/v2/model-config/providers/${id}`);
  const models = await fetchModels(id);
  return toApiConfig(res.data as ProviderDto, models);
}

export interface CreateApiConfigPayload {
  platform: string;
  purpose: string;
  apiKey: string;
  baseUrl: string;
  capabilityTypes: ModelCapability[];
  authType: AuthType;
  authHeaderName?: string;
  chatEndpoint?: string;
  imageEndpoint?: string;
  visionEndpoint?: string;
  videoEndpoint?: string;
  modelsEndpoint?: string;
  ttsEndpoint?: string;
  asrEndpoint?: string;
  modelSource: ModelSource;
  customModels?: CustomModel[];
  priority: number;
  isEnabled: boolean;
  remark?: string;
  providerType?: 'provider_a' | 'provider_b';
  status?: string;
  monthlyUsage?: string;
}

export type UpdateApiConfigPayload = Partial<CreateApiConfigPayload>;

const toEndpoints = (data: CreateApiConfigPayload): Record<string, string> => {
  const out: Record<string, string> = {};
  if (data.chatEndpoint) out.chat = data.chatEndpoint;
  if (data.imageEndpoint) out.image = data.imageEndpoint;
  if (data.visionEndpoint) out.vision = data.visionEndpoint;
  if (data.videoEndpoint) out.video = data.videoEndpoint;
  if (data.modelsEndpoint) out.models = data.modelsEndpoint;
  if (data.ttsEndpoint) out.tts = data.ttsEndpoint;
  if (data.asrEndpoint) out.asr = data.asrEndpoint;
  return out;
};

export async function createApiConfig(
  data: CreateApiConfigPayload,
): Promise<ApiConfig> {
  const res = await axiosForBackend.post('/api/v2/model-config/providers', {
    displayName: data.platform,
    apiKey: data.apiKey,
    baseUrl: data.baseUrl,
    authType: data.authType,
    authHeaderName: data.authHeaderName,
    capabilities: data.capabilityTypes ?? [],
    endpoints: toEndpoints(data),
    priority: data.priority,
    status: data.status ?? (data.isEnabled ? 'connected' : 'disabled'),
    providerType: data.providerType ?? 'provider_b',
  });
  const code = (res.data as ProviderDto).providerCode;
  return getApiConfig(code);
}

export async function updateApiConfig(
  id: string,
  data: UpdateApiConfigPayload,
): Promise<ApiConfig> {
  const patch: Record<string, unknown> = {};
  if (data.platform !== undefined) patch.displayName = data.platform;
  if (data.baseUrl !== undefined) patch.baseUrl = data.baseUrl;
  if (data.authType !== undefined) patch.authType = data.authType;
  if (data.priority !== undefined) patch.priority = data.priority;
  if (data.isEnabled !== undefined) patch.status = data.isEnabled ? 'connected' : 'disabled';
  if (data.status !== undefined) patch.status = data.status;
  if (data.capabilityTypes !== undefined) patch.capabilities = data.capabilityTypes;
  if (data.apiKey !== undefined && data.apiKey.trim() && !/\*/.test(data.apiKey)) {
    patch.apiKey = data.apiKey.trim();
  }
  const endpoints = toEndpoints(data as CreateApiConfigPayload);
  if (Object.keys(endpoints).length > 0) patch.endpoints = endpoints;
  await axiosForBackend.patch(`/api/v2/model-config/providers/${id}`, patch);
  return getApiConfig(id);
}

export async function deleteApiConfig(id: string): Promise<{ success: true }> {
  await axiosForBackend.delete(`/api/v2/model-config/providers/${id}`);
  return { success: true };
}

export async function checkDeleteReferences(
  id: string,
): Promise<DeleteCheckResult> {
  const res = await axiosForBackend.get(`/api/v2/model-config/providers/${id}/delete-check`);
  const d = res.data as {
    canDelete: boolean;
    references: { taskBindings: number; modelBindings: number };
  };
  return {
    primaryBindings: d.references?.taskBindings ?? 0,
    fallbackBindings: 0,
    total: (d.references?.taskBindings ?? 0) + (d.references?.modelBindings ?? 0),
    bindingTypes: d.canDelete ? [] : ['运行时任务绑定'],
  };
}

export async function testConnection(
  id: string,
  options?: { capability?: string; model?: string },
): Promise<TestConnectionResponse> {
  const res = await axiosForBackend.post(
    `/api/v2/model-config/providers/${id}/test-connection`,
    { capability: options?.capability, model: options?.model },
  );
  return res.data;
}

export interface TestTtsResponse {
  success: boolean;
  message?: string;
  audioUrl?: string;
}

export async function testTTS(
  id: string,
  text: string,
  model?: string,
): Promise<TestTtsResponse> {
  const res = await axiosForBackend.post(
    `/api/v2/model-config/providers/${id}/test-tts`,
    { model: model || 'tts-1', text },
  );
  return res.data;
}

export async function getModels(id: string): Promise<CustomModel[]> {
  const models = await fetchModels(id);
  return models.map(toCustomModel);
}

export async function refreshModels(id: string): Promise<ModelSyncResult> {
  const res = await axiosForBackend.post(
    `/api/v2/model-config/providers/${id}/refresh-models`,
  );
  const d = res.data as {
    total: number;
    added: number;
    updated: number;
    unavailable: number;
    blocked?: string[];
    skipped?: Array<{ modelId: string; reason: string }>;
    syncedAt: string;
  };
  if (d.skipped && d.skipped.length > 0) {
    // 主键冲突等跳过项按约定记录，不静默吞掉
    logger.warn('[模型同步] 跳过项', { skipped: d.skipped });
  }
  if (d.blocked && d.blocked.length > 0) {
    logger.info('[模型同步] 黑名单强制不可用', { blocked: d.blocked });
  }
  return {
    total: d.total,
    added: d.added,
    removed: 0,
    unchanged: d.updated,
    syncedAt: d.syncedAt,
  };
}

export interface BalanceResponse {
  success: boolean;
  message: string;
  /** live=实时查询成功；snapshot=实时失败回落到库内快照；none=服务商没有查询接口；disabled=已停用 */
  source?: 'live' | 'snapshot' | 'none' | 'disabled';
  balance?: string;
  lastOkAt?: string | null;
  details?: Record<string, string | number>;
  queriedAt?: string;
}

export async function fetchBalance(
  configId: string,
): Promise<BalanceResponse> {
  const res = await axiosForBackend.get(
    `/api/v2/model-config/providers/${configId}/balance`,
  );
  return res.data;
}

export interface ProbeVideoParams {
  model: string;
  prompt?: string;
  duration?: string;
  resolution?: string;
  aspectRatio?: string;
}

export async function probeVideo(
  configId: string,
  params: ProbeVideoParams,
): Promise<Record<string, unknown>> {
  const res = await axiosForBackend.post(
    `/api/v2/model-config/providers/${configId}/probe-video`,
    params,
  );
  return res.data;
}

export async function getVideoTaskStatus(
  configId: string,
  taskId: string,
): Promise<Record<string, unknown>> {
  const res = await axiosForBackend.get(
    `/api/v2/model-config/providers/${configId}/video-task/${encodeURIComponent(taskId)}`,
  );
  return res.data;
}

export async function updateModelDisplayName(
  configId: string,
  modelId: string,
  displayName: string | null,
): Promise<{ success: true; displayName: string | null }> {
  await axiosForBackend.patch(
    `/api/v2/model-config/providers/${configId}/models/${encodeURIComponent(modelId)}`,
    { modelName: displayName ?? modelId },
  );
  return { success: true, displayName };
}
