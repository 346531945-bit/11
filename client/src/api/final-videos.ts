import { axiosForBackend } from '@lark-apaas/client-toolkit/utils/getAxiosForBackend';
import type {
  FinalVideo,
  FinalVideoListQuery,
  CreateFinalVideoRequest,
  ListResponse,
  CoverFrameCandidate,
  CoverFrameExtractResponse,
} from '@shared/api.interface';

export interface CoverInfo {
  coverType: 'auto' | 'ai' | 'custom';
  coverCustomUrl: string;
  coverAiText: string;
}

export interface GenerateCoverResponse {
  coverUrl: string;
  coverText: string;
}

export const listFinalVideos = (
  query: FinalVideoListQuery,
): Promise<ListResponse<FinalVideo>> =>
  axiosForBackend
    .get('/api/final-videos', { params: query })
    .then((r) => r.data);

export const getFinalVideo = (id: string): Promise<FinalVideo> =>
  axiosForBackend.get(`/api/final-videos/${id}`).then((r) => r.data);

export const createFinalVideo = (
  body: CreateFinalVideoRequest,
): Promise<FinalVideo> =>
  axiosForBackend.post('/api/final-videos', body).then((r) => r.data);

export const retryFinalVideo = (id: string): Promise<FinalVideo> =>
  axiosForBackend.post(`/api/final-videos/${id}/retry`).then((r) => r.data);

export const cancelFinalVideo = (id: string): Promise<FinalVideo> =>
  axiosForBackend.post(`/api/final-videos/${id}/cancel`).then((r) => r.data);

export const removeFinalVideo = (id: string): Promise<void> =>
  axiosForBackend.delete(`/api/final-videos/${id}`).then((r) => r.data);

export const getFinalVideoByScript = (
  scriptCode: string,
): Promise<FinalVideo | null> =>
  axiosForBackend
    .get(`/api/final-videos/by-script/${scriptCode}`)
    .then((r) => r.data);

export const getCoverInfo = (id: string): Promise<CoverInfo> =>
  axiosForBackend.get(`/api/final-videos/${id}/cover`).then((r) => r.data);

export const generateCover = (id: string): Promise<GenerateCoverResponse> =>
  axiosForBackend
    .post(`/api/final-videos/${id}/generate-cover`)
    .then((r) => r.data);

export const uploadCover = (id: string, coverUrl: string): Promise<CoverInfo> =>
  axiosForBackend
    .post(`/api/final-videos/${id}/upload-cover`, { coverUrl })
    .then((r) => r.data);

// ===== 封面候选帧 =====

export interface CoverFramesResponse {
  candidates: CoverFrameCandidate[];
  selectedId?: string;
}

export const extractCoverFrames = (
  id: string,
): Promise<CoverFrameExtractResponse> =>
  axiosForBackend
    .post(`/api/final-videos/${id}/extract-cover-frames`)
    .then((r) => r.data);

export const getCoverFrames = (id: string): Promise<CoverFramesResponse> =>
  axiosForBackend
    .get(`/api/final-videos/${id}/cover-frames`)
    .then((r) => r.data);

export const selectCoverFrame = (
  id: string,
  frameId: string,
): Promise<{ success: true }> =>
  axiosForBackend
    .post(`/api/final-videos/${id}/select-cover-frame`, { frameId })
    .then((r) => r.data);
