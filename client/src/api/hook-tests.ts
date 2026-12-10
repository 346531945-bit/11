import { axiosForBackend } from '@lark-apaas/client-toolkit/utils/getAxiosForBackend';
import type {
  HookTest,
  HookTestDetail,
  ListResponse,
  CreateHookTestRequest,
  CreateHookTestResponse,
  HookTestListQuery,
  ConfirmHookVideoRequest,
  SaveHookAsScriptRequest,
  HookTestRetryRequest,
  HookTestReferenceImage,
  AddHookTestRefImageRequest,
  UpdateHookTestRefImageRequest,
} from '@shared/api.interface';

export const createHookTest = (body: CreateHookTestRequest): Promise<CreateHookTestResponse> =>
  axiosForBackend.post('/api/hook-tests', body).then((r) => r.data);

export const getHookTests = (query: HookTestListQuery): Promise<ListResponse<HookTest>> => {
  const params = new URLSearchParams();
  if (query.page) params.set('page', String(query.page));
  if (query.pageSize) params.set('pageSize', String(query.pageSize));
  if (query.status) params.set('status', query.status);
  if (query.productCode) params.set('productCode', query.productCode);
  return axiosForBackend.get(`/api/hook-tests?${params.toString()}`).then((r) => r.data);
};

export const getHookTestDetail = (id: string): Promise<HookTestDetail> =>
  axiosForBackend.get(`/api/hook-tests/${id}`).then((r) => r.data);

export const confirmHookVideo = (id: string, body: ConfirmHookVideoRequest): Promise<void> =>
  axiosForBackend.post(`/api/hook-tests/${id}/confirm-video`, body).then((r) => r.data);

export const retryHookStep = (id: string, body: HookTestRetryRequest): Promise<void> =>
  axiosForBackend.post(`/api/hook-tests/${id}/retry`, body).then((r) => r.data);

export const saveHookAsScript = (
  id: string,
  body: SaveHookAsScriptRequest,
): Promise<{ scriptId: string }> =>
  axiosForBackend.post(`/api/hook-tests/${id}/save-script`, body).then((r) => r.data);

export async function deleteHookTest(id: string): Promise<{ success: true }> {
  const response = await axiosForBackend.delete(`/api/hook-tests/${id}`);
  return response.data;
}

export const getHookTestRefImages = (id: string): Promise<HookTestReferenceImage[]> =>
  axiosForBackend.get(`/api/hook-tests/${id}/reference-images`).then((r) => r.data);

export const addHookTestRefImage = (
  id: string,
  body: AddHookTestRefImageRequest,
): Promise<HookTestReferenceImage> =>
  axiosForBackend.post(`/api/hook-tests/${id}/reference-images`, body).then((r) => r.data);

export const addHookTestRefImagesBatch = (
  id: string,
  items: AddHookTestRefImageRequest[],
): Promise<HookTestReferenceImage[]> =>
  axiosForBackend
    .post(`/api/hook-tests/${id}/reference-images/batch`, { items })
    .then((r) => r.data);

export const updateHookTestRefImage = (
  id: string,
  imageId: string,
  body: UpdateHookTestRefImageRequest,
): Promise<HookTestReferenceImage> =>
  axiosForBackend
    .patch(`/api/hook-tests/${id}/reference-images/${imageId}`, body)
    .then((r) => r.data);

export const reorderHookTestRefImages = (
  id: string,
  orderedIds: string[],
): Promise<{ success: true }> =>
  axiosForBackend
    .post(`/api/hook-tests/${id}/reference-images/reorder`, { orderedIds })
    .then((r) => r.data);

export const deleteHookTestRefImage = (
  id: string,
  imageId: string,
): Promise<{ success: true }> =>
  axiosForBackend
    .delete(`/api/hook-tests/${id}/reference-images/${imageId}`)
    .then((r) => r.data);
