import { axiosForBackend } from '@lark-apaas/client-toolkit/utils/getAxiosForBackend';
import type {
  ViralRecreationTask,
  ListResponse,
} from '@shared/api.interface';

export interface ModelOverrides {
  videoUnderstanding?: string;
  scriptGeneration?: string;
  audioTranscription?: string;
  videoGeneration?: string;
}

export interface CreateViralRecreationBody {
  videoUrl?: string;
  videoFilePath?: string;
  market?: string;
  duration?: number;
}

export const getViralRecreationTasks = (): Promise<ListResponse<ViralRecreationTask>> =>
  axiosForBackend.get('/api/viral-recreation').then((r) => r.data);

export const getViralRecreationTask = (id: string): Promise<ViralRecreationTask> =>
  axiosForBackend.get(`/api/viral-recreation/${id}`).then((r) => r.data);

export const createViralRecreationTask = (
  body: CreateViralRecreationBody,
): Promise<ViralRecreationTask> =>
  axiosForBackend.post('/api/viral-recreation', body).then((r) => r.data);

export interface GenerateRecreationScriptBody {
  productId: string;
  market?: string;
  modelOverrides?: ModelOverrides;
}

export const analyzeViralRecreation = (
  id: string,
  modelOverrides?: ModelOverrides,
): Promise<ViralRecreationTask> =>
  axiosForBackend
    .post(`/api/viral-recreation/${id}/analyze`, { modelOverrides })
    .then((r) => r.data);

export const generateRecreationScript = (
  id: string,
  body: GenerateRecreationScriptBody,
): Promise<ViralRecreationTask> =>
  axiosForBackend
    .post(`/api/viral-recreation/${id}/generate-script`, body)
    .then((r) => r.data);

export const createVideoFromRecreation = (
  taskId: string,
  body: { productId: string; resolution?: string; modelOverrides?: ModelOverrides },
): Promise<unknown> =>
  axiosForBackend
    .post(`/api/viral-recreation/${taskId}/create-video`, body)
    .then((r) => r.data);

export async function deleteViralRecreationTask(id: string): Promise<{ success: true }> {
  const response = await axiosForBackend.delete(`/api/viral-recreation/${id}`);
  return response.data;
}
