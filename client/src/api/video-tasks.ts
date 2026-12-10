import { axiosForBackend } from '@lark-apaas/client-toolkit/utils/getAxiosForBackend';
import type {
  VideoTask,
  VideoTaskListQuery,
  CreateVideoTaskRequest,
  VideoTaskEstimateRequest,
  VideoTaskEstimateResponse,
  ListResponse,
  VideoTaskStats,
  BatchCreateVideoTasksRequest,
  BatchCreateVideoTasksResponse,
  BatchVideoTaskStatusResponse,
  BatchOperationResponse,
  VideoModelsResponse,
  VideoModelDurationTiersResponse,
  VideoModelDurationBoundsResponse,
} from '@shared/api.interface';

export const getVideoTasks = (query: VideoTaskListQuery): Promise<ListResponse<VideoTask>> =>
  axiosForBackend.get('/api/video-tasks', { params: query }).then((r) => r.data);

export const getVideoTask = (id: string): Promise<VideoTask> =>
  axiosForBackend.get(`/api/video-tasks/${id}`).then((r) => r.data);

export const createVideoTask = (body: CreateVideoTaskRequest): Promise<VideoTask> =>
  axiosForBackend.post('/api/video-tasks', body).then((r) => r.data);

export const refreshVideoTaskStatus = (id: string): Promise<VideoTask> =>
  axiosForBackend.post(`/api/video-tasks/${id}/refresh`).then((r) => r.data);

export const cancelVideoTask = (id: string): Promise<VideoTask> =>
  axiosForBackend.post(`/api/video-tasks/${id}/cancel`).then((r) => r.data);

export const retryVideoTask = (id: string): Promise<VideoTask> =>
  axiosForBackend.post(`/api/video-tasks/${id}/retry`).then((r) => r.data);

export const estimateVideoTask = (body: VideoTaskEstimateRequest): Promise<VideoTaskEstimateResponse> =>
  axiosForBackend.post('/api/video-tasks/estimate', body).then((r) => r.data);

export const getVideoTaskStats = (): Promise<VideoTaskStats> =>
  axiosForBackend.get('/api/video-tasks/stats').then((r) => r.data);

export const deleteVideoTask = (id: string): Promise<void> =>
  axiosForBackend.delete(`/api/video-tasks/${id}`).then((r) => r.data);

export const getVideoModels = (): Promise<VideoModelsResponse> =>
  axiosForBackend.get('/api/video-tasks/models').then((r) => r.data);

export const getVideoModelDurationTiers = (modelId: string, displayName?: string): Promise<VideoModelDurationTiersResponse> => {
  const params = new URLSearchParams();
  if (displayName) params.set('displayName', displayName);
  const qs = params.toString();
  return axiosForBackend.get(`/api/video-tasks/models/${encodeURIComponent(modelId)}/duration-tiers${qs ? `?${qs}` : ''}`).then((r) => r.data);
};

export const getVideoModelDurationBounds = (modelId: string, displayName?: string): Promise<VideoModelDurationBoundsResponse> => {
  const params = new URLSearchParams();
  if (displayName) params.set('displayName', displayName);
  const qs = params.toString();
  return axiosForBackend.get(`/api/video-tasks/models/${encodeURIComponent(modelId)}/duration-bounds${qs ? `?${qs}` : ''}`).then((r) => r.data);
};

export const batchCreateVideoTasks = (
  body: BatchCreateVideoTasksRequest,
): Promise<BatchCreateVideoTasksResponse> =>
  axiosForBackend.post('/api/video-tasks/batch-create', body).then((r) => r.data);

export const batchGetTaskStatus = (
  taskNos: string[],
): Promise<BatchVideoTaskStatusResponse> =>
  axiosForBackend.get('/api/video-tasks/batch-status', {
    params: { taskNos: taskNos.join(',') },
  }).then((r) => r.data);

export const batchCancelVideoTasks = (ids: string[]): Promise<BatchOperationResponse> =>
  axiosForBackend.post('/api/video-tasks/batch-cancel', { ids }).then((r) => r.data);

export const batchRetryVideoTasks = (ids: string[]): Promise<BatchOperationResponse> =>
  axiosForBackend.post('/api/video-tasks/batch-retry', { ids }).then((r) => r.data);

export const batchDeleteVideoTasks = (ids: string[]): Promise<BatchOperationResponse> =>
  axiosForBackend.post('/api/video-tasks/batch-delete', { ids }).then((r) => r.data);
