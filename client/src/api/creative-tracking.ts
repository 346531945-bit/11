import { axiosForBackend } from '@lark-apaas/client-toolkit/utils/getAxiosForBackend';
import type {
  CreatorAccount,
  CreativeVideo,
  CreativeTrackingRun,
  CreatorListQuery,
  CreatorListResponse,
  CreateCreatorDto,
  UpdateCreatorDto,
  BatchUpsertCreatorsDto,
  BatchUpsertCreatorsResult,
  CreativeVideoListQuery,
  CreativeVideoListResponse,
  ImportVideosDto,
  ImportResult,
} from '@shared/api.interface';

const BASE = '/api/creative-tracking';

export interface CreativeTrackingModelOverrides {
  videoUnderstanding?: string;
  scriptGeneration?: string;
  audioTranscription?: string;
}

// ===== 博主 =====

export const getCreators = (
  query: CreatorListQuery,
): Promise<CreatorListResponse> =>
  axiosForBackend.get(`${BASE}/creators`, { params: query }).then((r) => r.data);

export const createCreator = (body: CreateCreatorDto): Promise<CreatorAccount> =>
  axiosForBackend.post(`${BASE}/creators`, body).then((r) => r.data);

export const updateCreator = (
  id: string,
  body: UpdateCreatorDto,
): Promise<CreatorAccount> =>
  axiosForBackend.patch(`${BASE}/creators/${id}`, body).then((r) => r.data);

export const toggleCreator = (
  id: string,
  isEnabled: boolean,
): Promise<{ success: boolean }> =>
  axiosForBackend
    .patch(`${BASE}/creators/${id}/toggle`, { isEnabled })
    .then((r) => r.data);

export const deleteCreator = (id: string): Promise<{ success: boolean }> =>
  axiosForBackend.delete(`${BASE}/creators/${id}`).then((r) => r.data);

export const batchUpsertCreators = (
  body: BatchUpsertCreatorsDto,
): Promise<BatchUpsertCreatorsResult> =>
  axiosForBackend
    .post(`${BASE}/creators/batch-upsert`, body)
    .then((r) => r.data);

// ===== 视频 =====

export const getVideos = (
  query: CreativeVideoListQuery,
): Promise<CreativeVideoListResponse> =>
  axiosForBackend.get(`${BASE}/videos`, { params: query }).then((r) => r.data);

export const getVideo = (id: string): Promise<CreativeVideo> =>
  axiosForBackend.get(`${BASE}/videos/${id}`).then((r) => r.data);

export const importVideos = (body: ImportVideosDto): Promise<ImportResult> =>
  axiosForBackend.post(`${BASE}/videos/import-urls`, body).then((r) => r.data);

export const analyzeVideo = (
  id: string,
  modelOverrides?: CreativeTrackingModelOverrides,
): Promise<CreativeVideo> =>
  axiosForBackend
    .post(`${BASE}/videos/${id}/analyze`, { modelOverrides })
    .then((r) => r.data);

export const batchAnalyzeVideos = (
  ids: string[],
  modelOverrides?: CreativeTrackingModelOverrides,
): Promise<{ total: number; triggered: number }> =>
  axiosForBackend
    .post(`${BASE}/videos/batch-analyze`, { ids, modelOverrides })
    .then((r) => r.data);

export const retryVideo = (id: string): Promise<CreativeVideo> =>
  axiosForBackend.post(`${BASE}/videos/${id}/retry`).then((r) => r.data);

export const deleteVideo = (id: string): Promise<{ success: boolean }> =>
  axiosForBackend.delete(`${BASE}/videos/${id}`).then((r) => r.data);

export const uploadLocalVideo = (
  file: File,
  platform: string,
  platformVideoId: string,
  creatorAccountId?: string,
  duration?: number,
): Promise<CreativeVideo> => {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('platform', platform);
  formData.append('platformVideoId', platformVideoId);
  if (creatorAccountId) {
    formData.append('creatorAccountId', creatorAccountId);
  }
  if (duration && duration > 0) {
    formData.append('duration', String(duration));
  }
  return axiosForBackend
    .post(`${BASE}/upload-local`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    })
    .then((r) => r.data);
};

// ===== 批次 =====

export interface RunListQuery {
  page?: number;
  pageSize?: number;
}

export interface RunListResponse {
  items: CreativeTrackingRun[];
  total: number;
  page: number;
  pageSize: number;
}

export const getRuns = (query: RunListQuery): Promise<RunListResponse> =>
  axiosForBackend.get(`${BASE}/runs`, { params: query }).then((r) => r.data);

export const getRun = (id: string): Promise<CreativeTrackingRun> =>
  axiosForBackend.get(`${BASE}/runs/${id}`).then((r) => r.data);

export const runDaily = (): Promise<CreativeTrackingRun> =>
  axiosForBackend.post(`${BASE}/runs/run-daily`).then((r) => r.data);

export const triggerRunDaily = (): Promise<CreativeTrackingRun> =>
  axiosForBackend.post(`${BASE}/run-daily`).then((r) => r.data);
