import { axiosForBackend } from '@lark-apaas/client-toolkit/utils/getAxiosForBackend';

/** V1.1 规格库（schema app）模型配置接口，对应 P-45 / P-46 / P-47 / P-48 */

export interface ProviderItem {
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

export interface ProviderModelItem {
  modelId: string;
  modelName: string;
  capability: string;
  unitPrice: string | null;
  available: string;
}

export interface BindingItem {
  bindingId: string;
  callPoint: string;
  primaryModel: string;
  fallbackModels: Array<{ model: string; priority: number }>;
  params: unknown;
  timeoutS: number | null;
  concurrency: number | null;
  unitPrice: string | null;
  enabled: boolean;
  updatedAt: string | null;
}

export interface BindingOptions {
  callPoint: string;
  current: BindingItem;
  options: Array<{
    modelId: string;
    modelName: string;
    capability: string;
    providerCode: string;
    unitPrice: string | null;
  }>;
}

export async function getProviders(): Promise<ProviderItem[]> {
  const res = await axiosForBackend.get('/api/v2/model-config/providers');
  return res.data.items ?? [];
}

export async function getProviderModels(code: string): Promise<ProviderModelItem[]> {
  const res = await axiosForBackend.get(`/api/v2/model-config/providers/${code}/models`);
  return res.data.items ?? [];
}

export async function getBindings(): Promise<BindingItem[]> {
  const res = await axiosForBackend.get('/api/v2/model-config/bindings');
  return res.data.items ?? [];
}

export async function getBindingOptions(callPoint: string): Promise<BindingOptions> {
  const res = await axiosForBackend.get(`/api/v2/model-config/bindings/${callPoint}/options`);
  return res.data;
}

export async function updateBinding(
  callPoint: string,
  patch: Partial<{
    primaryModel: string;
    fallbackModels: Array<{ model: string; priority: number }>;
    timeoutS: number | null;
    concurrency: number | null;
    enabled: boolean;
  }>,
): Promise<BindingItem> {
  const res = await axiosForBackend.patch(
    `/api/v2/model-config/bindings/${callPoint}`,
    patch,
  );
  return res.data;
}

export async function updateProvider(
  code: string,
  patch: Partial<{
    displayName: string;
    baseUrl: string;
    authType: string;
    priority: number;
    status: string;
    apiKey: string;
  }>,
): Promise<ProviderItem> {
  const res = await axiosForBackend.patch(`/api/v2/model-config/providers/${code}`, patch);
  return res.data;
}