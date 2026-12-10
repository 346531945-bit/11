import { axiosForBackend } from '@lark-apaas/client-toolkit/utils/getAxiosForBackend';
import type {
  FlowRun,
  FlowRunDetail,
  CreateFlowRunRequest,
  CreateFlowRunResponse,
  ListResponse,
  FlowRunListQuery,
} from '@shared/api.interface';

export async function createFlowRun(
  body: CreateFlowRunRequest,
): Promise<CreateFlowRunResponse> {
  const res = await axiosForBackend.post('/api/flow/runs', body);
  return res.data;
}

export async function getFlowRunList(
  params: FlowRunListQuery,
): Promise<ListResponse<FlowRun>> {
  const res = await axiosForBackend.get('/api/flow/runs', { params });
  return res.data;
}

export async function getFlowRunDetail(id: string): Promise<FlowRunDetail> {
  const res = await axiosForBackend.get(`/api/flow/runs/${id}`);
  return res.data;
}

export async function cancelFlowRun(id: string): Promise<{ success: boolean }> {
  const res = await axiosForBackend.post(`/api/flow/runs/${id}/cancel`);
  return res.data;
}

export async function retryFlowRunShot(
  id: string,
  shotNo: string,
): Promise<{ success: boolean }> {
  const res = await axiosForBackend.post(
    `/api/flow/runs/${id}/shots/${shotNo}/retry`,
  );
  return res.data;
}
