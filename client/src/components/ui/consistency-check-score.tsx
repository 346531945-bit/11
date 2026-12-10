import React from 'react';
import { Loader2 } from 'lucide-react';
import type { ConsistencyCheckSummary } from '@shared/api.interface';

export interface ConsistencyCheckScoreProps {
  check?: ConsistencyCheckSummary;
  size?: 'sm' | 'md';
}

/**
 * 一致性自查分数展示组件
 * - 有分数: 圆形徽标 + overallScore
 * - 进行中/排队中: "自查中..." + 小 loading
 * - 失败: "自查失败" 红色
 * - 无记录: "未自查" 浅灰
 */
export const ConsistencyCheckScore: React.FC<ConsistencyCheckScoreProps> = ({
  check,
  size = 'sm',
}) => {
  if (!check) {
    return (
      <div className="flex flex-col items-center gap-1">
        <div className="text-xs text-muted-foreground">未自查</div>
      </div>
    );
  }

  if (check.status === 'pending' || check.status === 'running') {
    return (
      <div className="flex flex-col items-center gap-1">
        <div className="flex items-center gap-1 text-xs text-muted-foreground">
          <Loader2 className="w-3 h-3 animate-spin" />
          自查中...
        </div>
        {check.checkLevel && (
          <div className="text-[10px] text-muted-foreground/70">
            {check.checkLevel === 'image' ? '图级' : '视频级'}
          </div>
        )}
      </div>
    );
  }

  if (check.status === 'failed') {
    return (
      <div className="flex flex-col items-center gap-1">
        <div className="text-xs text-red-500">自查失败</div>
      </div>
    );
  }

  // succeeded — show circular score badge
  const score = Math.round(check.overallScore);
  let ringColor = '#EF4444'; // red
  let textColor = 'text-red-600';
  if (score >= 80) {
    ringColor = '#10B981'; // green
    textColor = 'text-emerald-600';
  } else if (score >= 60) {
    ringColor = '#F59E0B'; // amber
    textColor = 'text-amber-600';
  }

  const sizeClass = size === 'md' ? 'h-10 w-10 text-sm' : 'h-9 w-9 text-xs';

  const tooltipText = `人物一致 ${Math.round(check.characterConsistencyScore)}分 / 产品一致 ${Math.round(check.productConsistencyScore)}分 / 脚本对齐 ${Math.round(check.scriptAlignmentScore)}分 / 画面质量 ${Math.round(check.imageQualityScore)}分`;

  return (
    <div
      className="flex flex-col items-center gap-1"
      title={tooltipText}
    >
      <div
        className={`${sizeClass} rounded-full flex items-center justify-center font-semibold text-white`}
        style={{ backgroundColor: ringColor }}
      >
        {score}
      </div>
      <div className="flex items-center gap-1">
        <span className="text-[10px] text-muted-foreground">自查</span>
        {check.checkLevel && (
          <span
            className={`text-[10px] ${textColor} font-medium`}
          >
            {check.checkLevel === 'image' ? '图级' : '视频级'}
          </span>
        )}
      </div>
    </div>
  );
};

export default ConsistencyCheckScore;
