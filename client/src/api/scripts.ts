import { axiosForBackend } from '@lark-apaas/client-toolkit/utils/getAxiosForBackend';
import type {
  Script,
  ScriptListItem,
  ListResponse,
  MasterStructure,
  Localization,
  ScriptShot,
  GenerateScriptRequest,
  GenerateScriptResponse,
  AnalyzeVideoRequest,
  AnalyzeVideoAndMatchResponse,
  BatchGenerateScriptRequest,
  BatchGenerateScriptResponse,
  BatchGenerateScriptsRequest,
  BatchGenerateScriptsResponse,
  VideoAnalysisStructure,
  GenerateStoryboardImageRequest,
  GenerateStoryboardImageResponse,
  GenerateTtsRequest,
  GenerateTtsResponse,
  BatchGenerateTtsResponse,
  ViralRecreationTask,
  UploadVideoResponse,
  MatchScriptRequest,
  MatchScriptResponse,
  StoryboardStatusResponse,
  FissionScriptRequest,
  FissionScriptResponse,
  GeneratePublishCopyRequest,
  GeneratePublishCopyResponse,
} from '@shared/api.interface';

export async function getScripts(params?: {
  page?: number;
  pageSize?: number;
  category?: string;
  market?: string;
  quality?: string;
  source?: string;
  hookType?: string;
  keyword?: string;
  minDuration?: number;
  maxDuration?: number;
}): Promise<ListResponse<ScriptListItem>> {
  const qs = new URLSearchParams();
  if (params?.page) qs.set('page', String(params.page));
  if (params?.pageSize) qs.set('pageSize', String(params.pageSize));
  if (params?.category) qs.set('category', params.category);
  if (params?.market) qs.set('market', params.market);
  if (params?.quality) qs.set('quality', params.quality);
  if (params?.source) qs.set('source', params.source);
  if (params?.hookType) qs.set('hookType', params.hookType);
  if (params?.keyword) qs.set('keyword', params.keyword);
  if (params?.minDuration !== undefined) qs.set('minDuration', String(params.minDuration));
  if (params?.maxDuration !== undefined) qs.set('maxDuration', String(params.maxDuration));
  const query = qs.toString() ? `?${qs.toString()}` : '';
  const response = await axiosForBackend.get(`/api/scripts${query}`);
  return response.data;
}

export async function getScript(id: string): Promise<Script> {
  const response = await axiosForBackend.get(`/api/scripts/${id}`);
  return response.data;
}

export async function createScript(data: {
  code: string;
  source: string;
  category: string;
  market: string;
  duration?: string;
  hookType?: string;
  quality?: string;
  relatedProductCode?: string;
  referenceVideo?: string;
  referenceVideoUrl?: string;
  characterId?: string;
  characterName?: string;
  masterStructure?: MasterStructure;
  localization?: Localization;
  beforeAfter?: string;
  shots?: ScriptShot[];
  fullNarration?: string;
  negativePrompts?: string[];
  title?: string;
  description?: string;
  status?: string;
}): Promise<Script> {
  const response = await axiosForBackend.post('/api/scripts', data);
  return response.data;
}

export async function updateScript(
  id: string,
  data: Partial<{
    code: string;
    source: string;
    category: string;
    market: string;
    duration: string;
    hookType: string;
    quality: string;
    relatedProductCode: string;
    referenceVideo: string;
    referenceVideoUrl: string;
    characterId: string;
    characterName: string;
    masterStructure: MasterStructure;
    localization: Localization;
    beforeAfter: string;
    shots: ScriptShot[];
    fullNarration: string;
    negativePrompts: string[];
    title: string;
    description: string;
    status: string;
  }>,
): Promise<Script> {
  const response = await axiosForBackend.patch(`/api/scripts/${id}`, data);
  return response.data;
}

export async function deleteScript(id: string): Promise<{ success: true }> {
  const response = await axiosForBackend.delete(`/api/scripts/${id}`);
  return response.data;
}

export async function generateScript(
  data: GenerateScriptRequest,
): Promise<GenerateScriptResponse> {
  const response = await axiosForBackend.post('/api/scripts/generate', data);
  return response.data;
}

export async function analyzeVideo(
  data: AnalyzeVideoRequest,
): Promise<AnalyzeVideoAndMatchResponse> {
  const response = await axiosForBackend.post('/api/scripts/analyze-video', data);
  return response.data;
}

export async function batchAdaptFromVideo(data: {
  productIds: string[];
  analysisStructure: VideoAnalysisStructure;
  referenceVideoUrl?: string;
}): Promise<BatchGenerateScriptResponse> {
  const response = await axiosForBackend.post('/api/scripts/batch-from-video', data);
  return response.data;
}

export async function startViralRecreation(data: {
  videoUrl?: string;
  videoFilePath?: string;
}): Promise<{ taskId: string }> {
  const response = await axiosForBackend.post('/api/scripts/viral-recreation/start', data);
  return response.data;
}

export async function uploadVideo(
  file: File,
  onProgress?: (percent: number) => void,
): Promise<UploadVideoResponse> {
  const formData = new FormData();
  formData.append('video', file);
  const response = await axiosForBackend.post('/api/scripts/upload-video', formData, {
    headers: {
      'Content-Type': 'multipart/form-data',
    },
    onUploadProgress: (progressEvent) => {
      if (onProgress && progressEvent.total) {
        const percent = Math.round((progressEvent.loaded * 100) / progressEvent.total);
        onProgress(percent);
      }
    },
  });
  return response.data;
}

export async function getViralRecreationTask(taskId: string): Promise<ViralRecreationTask> {
  const response = await axiosForBackend.get(`/api/scripts/viral-recreation/${taskId}`);
  return response.data;
}

export async function batchGenerateScript(
  data: BatchGenerateScriptRequest,
): Promise<BatchGenerateScriptResponse> {
  const response = await axiosForBackend.post('/api/scripts/batch-generate', data);
  return response.data;
}

export async function batchGenerateScripts(
  data: BatchGenerateScriptsRequest,
): Promise<BatchGenerateScriptsResponse> {
  const response = await axiosForBackend.post('/api/scripts/batch-generate-scripts', data);
  return response.data;
}

export async function generateStoryboardImage(
  scriptId: string,
  data: GenerateStoryboardImageRequest,
): Promise<GenerateStoryboardImageResponse> {
  const response = await axiosForBackend.post(
    `/api/scripts/${scriptId}/storyboard-image`,
    data,
  );
  return response.data;
}

// 批量异步生成分镜图（提交即返回 taskId，后续轮询状态）
export interface StartStoryboardBatchRequest {
  productCode?: string;
  characterId?: string;
  model?: string;
  size?: string;
  shotIndices?: number[];
  shotNos?: string[];
}

export interface StartStoryboardBatchResponse {
  taskId: string;
  status: 'idle' | 'generating' | 'completed' | 'error';
  totalShots: number;
}

export async function startStoryboardBatch(
  scriptId: string,
  data: StartStoryboardBatchRequest,
): Promise<StartStoryboardBatchResponse> {
  const response = await axiosForBackend.post(
    `/api/scripts/${scriptId}/storyboard-batch`,
    {
      productCode: data.productCode,
      characterId: data.characterId,
      model: data.model,
      size: data.size,
      shotNos: data.shotNos,
    },
  );
  const raw = response.data as { taskId: string; status: string };
  return {
    taskId: raw.taskId,
    status: mapServerStatus(raw.status),
    totalShots: 0,
  };
}

function mapServerStatus(s: string): 'idle' | 'generating' | 'completed' | 'error' {
  if (s === 'completed') return 'completed';
  if (s === 'failed') return 'error';
  if (s === 'processing' || s === 'pending') return 'generating';
  return 'idle';
}

// 轮询分镜图批量生成状态（复用 storyboard-status 接口）
export interface StoryboardBatchStatusResponse {
  taskId: string;
  status: 'idle' | 'generating' | 'completed' | 'error';
  totalShots: number;
  completedCount: number;
  errorMessage?: string;
  shots?: Array<{
    shotIndex: number;
    imageUrl?: string;
    model?: string;
    status: 'pending' | 'generating' | 'succeeded' | 'failed';
    error?: string;
  }>;
}

export async function getStoryboardStatus(
  scriptId: string,
  _taskId: string,
): Promise<StoryboardBatchStatusResponse> {
  const response = await axiosForBackend.get(
    `/api/scripts/${scriptId}/storyboard-status`,
  );
  const raw = response.data as {
    status: string;
    errorMessage?: string;
    total: number;
    completed: number;
    shots?: Array<{ imageUrl?: string; imageModel?: string; imageError?: string }>;
  };
  return {
    taskId: scriptId,
    status: mapServerStatus(raw.status),
    totalShots: raw.total || 0,
    completedCount: raw.completed || 0,
    errorMessage: raw.errorMessage,
    shots: (raw.shots || []).map((shot, index) => ({
      shotIndex: index,
      imageUrl: shot.imageUrl,
      model: shot.imageModel,
      status: shot.imageUrl
        ? 'succeeded'
        : shot.imageError
          ? 'failed'
          : 'generating',
      error: shot.imageError,
    })),
  };
}

// 获取脚本最新的分镜图批量生成状态（用于刷新页面后恢复进度）
export async function getStoryboardLatestStatus(
  scriptId: string,
): Promise<StoryboardStatusResponse> {
  const response = await axiosForBackend.get(
    `/api/scripts/${scriptId}/storyboard-status`,
  );
  return response.data;
}

export async function generateTts(
  scriptId: string,
  data: GenerateTtsRequest,
): Promise<GenerateTtsResponse> {
  const response = await axiosForBackend.post(
    `/api/scripts/${scriptId}/tts`,
    data,
  );
  return response.data;
}

export async function batchGenerateTts(
  scriptId: string,
  data: { language?: string; voice?: string },
): Promise<BatchGenerateTtsResponse> {
  const response = await axiosForBackend.post(
    `/api/scripts/${scriptId}/tts/batch`,
    data,
  );
  return response.data;
}

export async function fillChineseTranslation(): Promise<{
  status: string;
  total: number;
  message: string;
}> {
  const response = await axiosForBackend.post('/api/scripts/fill-chinese-translation');
  return response.data;
}

export interface BatchLocalizeResult {
  total: number;
  success: number;
  failed: number;
  items: Array<{
    scriptId?: string;
    scriptCode?: string;
    success?: boolean;
    error?: string;
  }>;
}

export async function batchLocalizeVietnamese(
  _scriptIds: string[] = [],
): Promise<BatchLocalizeResult> {
  const response = await axiosForBackend.post('/api/scripts/batch-localize-vietnamese', {
    // 后端暂未支持按 ID 筛选，预留参数位
    // scriptIds,
  });
  return response.data;
}

export async function matchScript(
  data: MatchScriptRequest,
): Promise<MatchScriptResponse> {
  const response = await axiosForBackend.post('/api/scripts/match', data);
  return response.data;
}

export async function fissionScript(
  data: FissionScriptRequest,
): Promise<FissionScriptResponse> {
  const response = await axiosForBackend.post('/api/scripts/fission', data);
  return response.data;
}

export async function generatePublishCopy(
  data: GeneratePublishCopyRequest,
): Promise<GeneratePublishCopyResponse> {
  const response = await axiosForBackend.post('/api/scripts/publish-copy', data);
  return response.data;
}
