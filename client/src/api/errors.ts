import { axiosForBackend } from '@lark-apaas/client-toolkit/utils/getAxiosForBackend';
import type {
  ErrorRecord,
  ErrorListParams,
  ErrorStats,
  ErrorProviderOption,
  ListResponse,
} from '@shared/api.interface';

export type { ErrorListParams, ErrorStats, ErrorProviderOption };

export async function getErrors(params?: ErrorListParams): Promise<ListResponse<ErrorRecord>> {
  const search = new URLSearchParams();
  if (params?.type) search.set('type', params.type);
  if (params?.providerName) search.set('providerName', params.providerName);
  if (params?.taskType) search.set('taskType', params.taskType);
  if (params?.resolved !== undefined) search.set('resolved', String(params.resolved));
  if (params?.days) search.set('days', String(params.days));
  const qs = search.toString();
  const response = await axiosForBackend.get(`/api/errors${qs ? `?${qs}` : ''}`);
  return response.data;
}

export async function getErrorStats(): Promise<ErrorStats> {
  const response = await axiosForBackend.get('/api/errors/stats/summary');
  return response.data;
}

export async function getErrorProviderOptions(): Promise<ErrorProviderOption[]> {
  const response = await axiosForBackend.get('/api/errors/providers/list');
  return response.data;
}

export async function getUnresolvedErrors(params?: {
  taskType?: string;
  type?: string;
  providerName?: string;
  lookbackHours?: number;
  days?: number;
}): Promise<ErrorRecord[]> {
  const search = new URLSearchParams();
  if (params?.taskType) search.set('taskType', params.taskType);
  if (params?.type) search.set('type', params.type);
  if (params?.providerName) search.set('providerName', params.providerName);
  if (params?.lookbackHours !== undefined) search.set('lookbackHours', String(params.lookbackHours));
  if (params?.days !== undefined) search.set('days', String(params.days));
  const qs = search.toString();
  const response = await axiosForBackend.get(`/api/errors/unresolved${qs ? `?${qs}` : ''}`);
  return response.data;
}

export async function getError(id: string): Promise<ErrorRecord> {
  const response = await axiosForBackend.get(`/api/errors/${id}`);
  return response.data;
}

export async function createError(data: {
  code: string;
  type: string;
  description: string;
  relatedProduct: string;
  occurrenceCount: number;
  scope: string;
}): Promise<ErrorRecord> {
  const response = await axiosForBackend.post('/api/errors', data);
  return response.data;
}

export async function updateError(
  id: string,
  data: Partial<{
    code: string;
    type: string;
    description: string;
    relatedProduct: string;
    occurrenceCount: number;
    scope: string;
  }>,
): Promise<ErrorRecord> {
  const response = await axiosForBackend.patch(`/api/errors/${id}`, data);
  return response.data;
}

export async function deleteError(id: string): Promise<{ success: true }> {
  const response = await axiosForBackend.delete(`/api/errors/${id}`);
  return response.data;
}

export async function resolveError(
  id: string,
  resolvedNote?: string,
): Promise<ErrorRecord> {
  const response = await axiosForBackend.patch(
    `/api/errors/${id}/resolve`,
    resolvedNote !== undefined ? { resolvedNote } : {},
  );
  return response.data;
}
