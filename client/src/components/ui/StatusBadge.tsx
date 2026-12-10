import React from 'react';
import { Badge } from '@client/src/components/ui/badge';
import {
  videoTaskStatusLabel,
  videoTaskStatusSemantic,
} from '@client/src/utils/status-mapping';
import type { VideoTaskStatus } from '@shared/api.interface';

export interface VideoTaskStatusBadgeProps {
  status: VideoTaskStatus | string;
  className?: string;
  /**
   * 'solid' 使用 Badge variant 实心标签
   * 'outline' 使用带透明底+彩色边框的描边标签
   */
  variant?: 'solid' | 'outline';
}

/**
 * 视频任务状态徽章组件
 *
 * 统一封装视频任务状态 → 颜色 + 标签 的映射，
 * 避免各页面重复定义 statusBadgeClass / statusBadgeVariant。
 */
export const VideoTaskStatusBadge: React.FC<VideoTaskStatusBadgeProps> = ({
  status,
  className,
  variant = 'solid',
}) => {
  const label = videoTaskStatusLabel(status);
  const semantic = videoTaskStatusSemantic(status);

  if (variant === 'outline') {
    const outlineMap: Record<
      ReturnType<typeof videoTaskStatusSemantic>,
      string
    > = {
      muted: 'bg-tag-gray-bg/60 text-tag-gray-fg border-tag-gray-fg/30',
      info: 'bg-tag-blue-bg/60 text-tag-blue-fg border-tag-blue-fg/30',
      success: 'bg-tag-green-bg/60 text-tag-green-fg border-tag-green-fg/30',
      destructive: 'bg-tag-red-bg/60 text-tag-red-fg border-tag-red-fg/30',
      warning: 'bg-tag-yellow-bg/60 text-tag-yellow-fg border-tag-yellow-fg/30',
      secondary: 'bg-tag-gray-bg/60 text-tag-gray-fg border-tag-gray-fg/30',
    };
    return (
      <Badge
        variant="outline"
        className={`border ${outlineMap[semantic]} ${className ?? ''}`}
      >
        {label}
      </Badge>
    );
  }

  return (
    <Badge variant={semantic} className={className}>
      {label}
    </Badge>
  );
};
