import { axiosForBackend } from '@lark-apaas/client-toolkit/utils/getAxiosForBackend';
import type {
  RunConsistencyCheckRequest,
  ConsistencyCheckResult,
  ConsistencyCheckListResponse,
} from '@shared/api.interface';

export async function runConsistencyCheck(
  data: RunConsistencyCheckRequest,
): Promise<ConsistencyCheckResult> {
  const response = await axiosForBackend.post(
    '/api/consistency-check/run',
    data,
  );
  return response.data;
}

export async function getLatestConsistencyCheck(
  scriptId: string,
): Promise<ConsistencyCheckResult | null> {
  const response = await axiosForBackend.get(
    `/api/consistency-check/script/${scriptId}/latest`,
  );
  return response.data;
}

export async function getConsistencyCheckById(
  id: string,
): Promise<ConsistencyCheckResult> {
  const response = await axiosForBackend.get(`/api/consistency-check/${id}`);
  return response.data;
}

export async function listConsistencyChecks(params: {
  page?: number;
  pageSize?: number;
}): Promise<ConsistencyCheckListResponse> {
  const response = await axiosForBackend.get('/api/consistency-check', {
    params: {
      page: params.page ?? 1,
      pageSize: params.pageSize ?? 20,
    },
  });
  return response.data;
}

export async function deleteConsistencyCheck(id: string): Promise<{ success: true }> {
  const response = await axiosForBackend.delete(`/api/consistency-check/${id}`);
  return response.data;
}
