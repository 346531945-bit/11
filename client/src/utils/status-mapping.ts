/**
 * 通用状态 → 徽章样式 / 进度 映射工具
 *
 * 集中管理各业务模块的状态颜色、标签、进度百分比计算，
 * 避免在各页面重复定义相同的映射逻辑。
 */

import {
  VIDEO_TASK_STATUS_LABELS,
  isVideoTaskStatus,
} from '@shared/api.interface';
import type { VideoTaskStatus } from '@shared/api.interface';

/**
 * 通用状态颜色语义（与 shadcn Badge variant 对齐）
 * - muted: 排队 / 待处理 / 灰态
 * - info: 进行中 / 运行中 / 蓝态
 * - success: 成功 / 已完成 / 绿态
 * - destructive: 失败 / 错误 / 红态
 * - warning: 待确认 / 警告 / 黄态
 * - secondary: 已取消 / 次态
 */
export type StatusSemantic =
  | 'muted'
  | 'info'
  | 'success'
  | 'destructive'
  | 'warning'
  | 'secondary';

/**
 * 视频任务状态 → 语义颜色
 */
export function videoTaskStatusSemantic(
  status: VideoTaskStatus | string,
): StatusSemantic {
  switch (status) {
    case 'succeeded':
      return 'success';
    case 'failed':
      return 'destructive';
    case 'canceled':
      return 'secondary';
    case 'processing':
      return 'info';
    case 'review':
      return 'warning';
    case 'queued':
    default:
      return 'muted';
  }
}

/**
 * 视频任务状态 → outline 风格 badge 的 className（带边框色 + 文字色）
 * 用于需要自定义 outline 样式、不能直接用 variant 的场景。
 */
export function videoTaskStatusOutlineClass(status: VideoTaskStatus | string): string {
  const s = isVideoTaskStatus(status) ? status : 'queued';
  const map: Record<VideoTaskStatus, string> = {
    queued: 'bg-tag-gray-bg/60 text-tag-gray-fg border-tag-gray-fg/30',
    processing: 'bg-tag-blue-bg/60 text-tag-blue-fg border-tag-blue-fg/30',
    succeeded: 'bg-tag-green-bg/60 text-tag-green-fg border-tag-green-fg/30',
    failed: 'bg-tag-red-bg/60 text-tag-red-fg border-tag-red-fg/30',
    canceled: 'bg-tag-gray-bg/60 text-tag-gray-fg border-tag-gray-fg/30',
    review: 'bg-tag-yellow-bg/60 text-tag-yellow-fg border-tag-yellow-fg/30',
  };
  return map[s];
}

/**
 * 视频任务状态 → 中文标签
 */
export function videoTaskStatusLabel(status: VideoTaskStatus | string): string {
  if (isVideoTaskStatus(status)) return VIDEO_TASK_STATUS_LABELS[status];
  return status;
}

/**
 * 视频任务状态 → 进度百分比 + 进度条颜色
 *
 * @returns percent 0-100, barClass 进度条背景 class
 */
export function videoTaskProgressInfo(status: VideoTaskStatus | string): {
  percent: number;
  barClass: string;
} {
  const semantic = videoTaskStatusSemantic(status);
  const percentMap: Record<StatusSemantic, number> = {
    muted: 10, // queued
    info: 50, // processing
    success: 100,
    destructive: 100,
    warning: 80, // review
    secondary: 100, // canceled
  };
  const barClassMap: Record<StatusSemantic, string> = {
    muted: 'bg-tag-gray-fg',
    info: 'bg-tag-blue-fg',
    success: 'bg-tag-green-fg',
    destructive: 'bg-tag-red-fg',
    warning: 'bg-tag-yellow-fg',
    secondary: 'bg-muted-foreground/40',
  };
  return {
    percent: percentMap[semantic],
    barClass: barClassMap[semantic],
  };
}

/**
 * 通用四态（pending/generating/succeeded/failed）→ 语义颜色
 * 用于分镜图生成、TTS 配音等通用生成任务状态。
 */
export type GenStatus = 'pending' | 'generating' | 'succeeded' | 'failed';

export function genStatusSemantic(status: GenStatus): StatusSemantic {
  switch (status) {
    case 'succeeded':
      return 'success';
    case 'failed':
      return 'destructive';
    case 'generating':
      return 'info';
    case 'pending':
    default:
      return 'muted';
  }
}

/**
 * 通用生成状态 → outline badge className
 */
export function genStatusOutlineClass(status: GenStatus): string {
  const map: Record<GenStatus, string> = {
    pending: 'bg-tag-gray-bg/60 text-tag-gray-fg border-tag-gray-fg/30',
    generating: 'bg-tag-blue-bg/60 text-tag-blue-fg border-tag-blue-fg/30',
    succeeded: 'bg-tag-green-bg/60 text-tag-green-fg border-tag-green-fg/30',
    failed: 'bg-tag-red-bg/60 text-tag-red-fg border-tag-red-fg/30',
  };
  return map[status];
}
