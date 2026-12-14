import { axiosForBackend } from '@lark-apaas/client-toolkit/utils/getAxiosForBackend';
import type {
  ListResponse,
  Script,
  ScriptListItem,
  MatchScriptRequest,
  MatchScriptResponse,
  GenerateScriptRequest,
  GenerateScriptResponse,
  GenerateTtsRequest,
  GenerateTtsResponse,
  BatchGenerateTtsResponse,
  StoryboardStatusResponse,
} from '@shared/api.interface';

/**
 * 遗留 V1 脚本链路封装（public.scripts）。
 *
 * 说明：脚本主链路已迁到 script-v2（/api/v2/scripts）；本文件只保留制作流程（flow）
 * 尚未迁移的旧接口调用：脚本匹配 / AI 生成 / TTS / 分镜图批量轮询。
 * V1 脚本列表页及其专属组件已删除，不再有前端入口；待 v2 生成链路就绪后整段迁走。
 */

/** V1 脚本列表（制作流程草稿匹配用） */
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

/** V1 脚本详情 */
export async function getScript(id: string): Promise<Script> {
  const response = await axiosForBackend.get(`/api/scripts/${id}`);
  return response.data;
}

/** 爆款匹配脚本 */
export async function matchScript(
  data: MatchScriptRequest,
): Promise<MatchScriptResponse> {
  const response = await axiosForBackend.post('/api/scripts/match', data);
  return response.data;
}

/** AI 生成脚本 */
export async function generateScript(
  data: GenerateScriptRequest,
): Promise<GenerateScriptResponse> {
  const response = await axiosForBackend.post('/api/scripts/generate', data);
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

function mapServerStatus(s: string): 'idle' | 'generating' | 'completed' | 'error' {
  if (s === 'completed') return 'completed';
  if (s === 'failed') return 'error';
  if (s === 'processing' || s === 'pending') return 'generating';
  return 'idle';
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

/** 获取脚本最新的分镜图批量生成状态（用于刷新页面后恢复进度） */
export async function getStoryboardLatestStatus(
  scriptId: string,
): Promise<StoryboardStatusResponse> {
  const response = await axiosForBackend.get(
    `/api/scripts/${scriptId}/storyboard-status`,
  );
  return response.data;
}

/** 单镜 TTS */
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

/** 批量 TTS */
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
