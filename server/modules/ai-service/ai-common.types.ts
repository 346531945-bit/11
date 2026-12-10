import type { apiConfigs } from '@server/database/schema';

export interface UnifiedAiResult<T> {
  success: boolean;
  message: string;
  result?: T;
  providerConfigId?: string;
  model?: string;
  pointsCharged: number;
  /** 本调用的费用是预估还是实扣 */
  recordType?: 'estimated' | 'actual';
  /** 服务商原始点数/积分字符串 */
  rawCredits?: string;
  /** 服务商原始金额 */
  rawAmount?: number;
  /** 币种 CNY/USD/POINTS */
  currency?: string;
  /** 回执快照 */
  rawReceipt?: Record<string, unknown>;
  /** 调用元信息（参考图状态、降级信息等） */
  metadata?: Record<string, unknown>;
}

export interface CachedConfig {
  config: typeof apiConfigs.$inferSelect;
  expiresAt: number;
}

export interface CachedBinding {
  binding: import('@shared/api.interface').TaskBinding;
  expiresAt: number;
}

export interface CachedModels {
  models: string[];
  expiresAt: number;
}

export interface VideoEndpointProbeResult {
  endpoint: string;
  status: 'success' | 'failed';
  statusCode?: number;
  responseBody?: string;
  taskId?: string;
  canceled?: boolean;
  error?: string;
}

// ====== AI 调用费用常量（单位：积分，100 积分 = 1 元）======

export const TEXT_GENERATION_DEFAULT_POINTS = 0.1;
export const VISION_DEFAULT_POINTS = 0.05;
export const TTS_DEFAULT_POINTS_PER_CHAR = 0.01;
export const TTS_MIN_POINTS = 0.5;
export const ASR_DEFAULT_POINTS_PER_MINUTE = 0.1;

export const IMAGE_POINT_RATES: Record<string, number> = {
  'gpt-image-2.5-flare': 5,
  'gpt-image-2.5-sunburst': 10,
};
export const IMAGE_DEFAULT_POINTS = 5;

// 视频生成按秒计费的模型单价（积分/秒）
export const VIDEO_POINT_RATES: Record<string, number> = {
  'SD-特价': 1,
  'sd-2.5-fullblood-line2': 2,
  'wan3.0-video': 2,
  'wan3.0-prime': 3,
};
export const VIDEO_DEFAULT_POINTS_PER_SECOND = 1;

export const CONFIG_CACHE_TTL = 5 * 60 * 1000; // 5 分钟
export const BINDING_CACHE_TTL = 5 * 60 * 1000; // 5 分钟
export const MODELS_CACHE_TTL = 60 * 60 * 1000; // 1 小时

export const NEWAPI_VIDEO_DURATIONS = [4, 6, 8, 15, 20, 30] as const;

/**
 * 根据模型名计算图片生成费用（积分）
 */
export function calcImagePoints(model: string): number {
  return IMAGE_POINT_RATES[model] ?? IMAGE_DEFAULT_POINTS;
}

/**
 * 根据模型名和时长计算视频生成费用（积分）
 */
export function calcVideoPoints(model: string, durationSeconds: number): number {
  const rate = VIDEO_POINT_RATES[model] ?? VIDEO_DEFAULT_POINTS_PER_SECOND;
  return Math.max(0, Math.round(durationSeconds * rate * 100) / 100);
}

/**
 * 根据文本长度计算 TTS 费用（积分）
 */
export function calcTtsPoints(textLength: number): number {
  const points = textLength * TTS_DEFAULT_POINTS_PER_CHAR;
  return Math.max(TTS_MIN_POINTS, Math.round(points * 100) / 100);
}
