
// ===== 分镜图生成状态 =====
export type ShotGenStatus = 'pending' | 'generating' | 'succeeded' | 'failed';

export interface ShotGenState {
  status: ShotGenStatus;
  imageUrl?: string;
  model?: string;
  error?: string;
  videoStatus?: 'pending' | 'generating' | 'queued' | 'processing' | 'succeeded' | 'failed' | 'canceled';
  videoTaskId?: string;
  videoUrl?: string;
  videoModel?: string;
  videoError?: string;
}

export const SHOT_GEN_STATUS_LABELS: Record<ShotGenStatus, string> = {
  pending: '待生成',
  generating: '生成中',
  succeeded: '已完成',
  failed: '失败',
};

export const shotGenBadgeClass: Record<ShotGenStatus, string> = {
  pending: 'bg-gray-500/20 text-gray-400 border-gray-500/30',
  generating: 'bg-blue-500/20 text-blue-400 border-blue-500/30',
  succeeded: 'bg-green-500/20 text-green-400 border-green-500/30',
  failed: 'bg-red-500/20 text-red-400 border-red-500/30',
};

// ===== TTS 配音状态 =====
export type TtsStatus = 'pending' | 'generating' | 'succeeded' | 'failed';

export interface TtsState {
  status: TtsStatus;
  audioUrl?: string;
  duration?: number;
  model?: string;
  language?: string;
  error?: string;
}

export const TTS_STATUS_LABELS: Record<TtsStatus, string> = {
  pending: '待生成',
  generating: '生成中',
  succeeded: '已完成',
  failed: '失败',
};

export const ttsBadgeClass: Record<TtsStatus, string> = {
  pending: 'bg-gray-500/20 text-gray-400 border-gray-500/30',
  generating: 'bg-blue-500/20 text-blue-400 border-blue-500/30',
  succeeded: 'bg-green-500/20 text-green-400 border-green-500/30',
  failed: 'bg-red-500/20 text-red-400 border-red-500/30',
};

// ===== 音色选项 =====
export const VOICE_OPTIONS = [
  { value: 'alloy', label: 'Alloy（中性）' },
  { value: 'echo', label: 'Echo（男声）' },
  { value: 'fable', label: 'Fable（童话）' },
  { value: 'onyx', label: 'Onyx（低沉男声）' },
  { value: 'nova', label: 'Nova（女声）' },
  { value: 'shimmer', label: 'Shimmer（柔和女声）' },
] as const;

// ===== 视频参数选项 =====
export const DURATION_OPTIONS = ['10s', '15s', '30s', '60s'] as const;
export const RESOLUTION_OPTIONS = ['480p', '720p', '768p', '1080p'] as const;
export const ASPECT_RATIO_OPTIONS = ['9:16', '16:9', '1:1'] as const;

// ===== 剪辑参数选项 =====
export const TRANSITION_OPTIONS = [
  { value: 'none', label: '无' },
  { value: 'fade', label: '淡入淡出' },
  { value: 'dissolve', label: '叠化' },
  { value: 'zoom', label: '缩放' },
  { value: 'push-left', label: '左推' },
  { value: 'slide-up', label: '上滑' },
  { value: 'slide-down', label: '下滑' },
  { value: 'blur-fade', label: '模糊淡入' },
  { value: 'glitch', label: '故障风' },
] as const;

export const BGM_TRACK_OPTIONS = [
  { value: 'upbeat-pop', label: '欢快流行' },
  { value: 'energetic-electronic', label: '活力电子' },
  { value: 'dramatic-cinematic', label: '戏剧大气' },
  { value: 'chill-relaxing', label: '轻松舒缓' },
  { value: 'inspiring-piano', label: '温暖励志' },
] as const;

export const BGM_VOLUME_OPTIONS = [
  { value: 'low', label: '低（20%）' },
  { value: 'medium', label: '中（40%）' },
  { value: 'high', label: '高（60%）' },
] as const;

export const SUBTITLE_POSITION_OPTIONS = [
  { value: 'top', label: '顶部' },
  { value: 'middle', label: '居中' },
  { value: 'bottom', label: '底部' },
] as const;

export const SUBTITLE_ANIMATION_OPTIONS = [
  { value: 'fade', label: '淡入淡出' },
  { value: 'pop', label: '弹出' },
  { value: 'typewriter', label: '打字机' },
] as const;
