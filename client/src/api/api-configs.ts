import { axiosForBackend } from '@lark-apaas/client-toolkit/utils/getAxiosForBackend';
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

export async function getApiConfigs(): Promise<ListResponse<ApiConfig>> {
  const response = await axiosForBackend.get('/api/api-configs');
  return response.data;
}

export async function getApiConfig(id: string): Promise<ApiConfig> {
  const response = await axiosForBackend.get(`/api/api-configs/${id}`);
  return response.data;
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

export async function createApiConfig(
  data: CreateApiConfigPayload,
): Promise<ApiConfig> {
  const response = await axiosForBackend.post('/api/api-configs', data);
  return response.data;
}

export async function updateApiConfig(
  id: string,
  data: UpdateApiConfigPayload,
): Promise<ApiConfig> {
  const response = await axiosForBackend.patch(`/api/api-configs/${id}`, data);
  return response.data;
}

export async function deleteApiConfig(id: string): Promise<{ success: true }> {
  const response = await axiosForBackend.delete(`/api/api-configs/${id}`);
  return response.data;
}

export async function checkDeleteReferences(
  id: string,
): Promise<DeleteCheckResult> {
  const response = await axiosForBackend.get(`/api/api-configs/${id}/delete-check`);
  return response.data;
}

export async function testConnection(
  id: string,
  options?: { capability?: string; model?: string },
): Promise<TestConnectionResponse> {
  const response = await axiosForBackend.post(
    `/api/api-configs/${id}/test-connection`,
    {
      capability: options?.capability,
      model: options?.model,
    },
  );
  return response.data;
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
  const response = await axiosForBackend.post(
    `/api/api-configs/${id}/test-tts`,
    { model: model || 'default', text },
  );
  return response.data;
}

export async function getModels(id: string): Promise<CustomModel[]> {
  const response = await axiosForBackend.get(`/api/api-configs/${id}/models`);
  return response.data;
}

export async function refreshModels(id: string): Promise<ModelSyncResult> {
  const response = await axiosForBackend.post(
    `/api/api-configs/${id}/refresh-models`,
  );
  return response.data;
}

export interface BalanceResponse {
  success: boolean;
  message: string;
  balance?: string;
  details?: Record<string, string | number>;
}

export async function fetchBalance(
  configId: string,
): Promise<BalanceResponse> {
  const response = await axiosForBackend.get(
    `/api/api-configs/${configId}/balance`,
  );
  return response.data;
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
  const response = await axiosForBackend.post(
    `/api/api-configs/${configId}/probe-video`,
    params,
  );
  return response.data;
}

export async function getVideoTaskStatus(
  configId: string,
  taskId: string,
): Promise<Record<string, unknown>> {
  const response = await axiosForBackend.get(
    `/api/api-configs/${configId}/video-status/${taskId}`,
  );
  return response.data;
}

export async function updateModelDisplayName(
  configId: string,
  modelId: string,
  displayName: string | null,
): Promise<{ success: true; displayName: string | null }> {
  const response = await axiosForBackend.patch(
    `/api/api-configs/${configId}/models/${encodeURIComponent(modelId)}/display-name`,
    { displayName },
  );
  return response.data;
}
