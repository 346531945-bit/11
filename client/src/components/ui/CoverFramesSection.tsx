import React from 'react';
import { ImageIcon, Sparkles, CheckCircle2, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { logger } from '@lark-apaas/client-toolkit/logger';
import { getApiErrorMessage } from '@client/src/lib/api-error';
import { Button } from '@client/src/components/ui/button';
import { Badge } from '@client/src/components/ui/badge';
import { Skeleton } from '@client/src/components/ui/skeleton';
import {
  extractCoverFrames,
  getCoverFrames,
  selectCoverFrame,
  type CoverFramesResponse,
} from '@client/src/api/final-videos';
import type { CoverFrameCandidate, CoverFrameExtractResponse } from '@shared/api.interface';

export interface CoverFramesSectionProps {
  finalVideoId: string;
  videoStatus?: string;
}

const CoverFramesSection: React.FC<CoverFramesSectionProps> = ({
  finalVideoId,
  videoStatus,
}) => {
  const queryClient = useQueryClient();

  const queryKey = ['final-video-cover-frames', finalVideoId];

  const {
    data,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery<CoverFramesResponse>({
    queryKey,
    queryFn: () => getCoverFrames(finalVideoId),
    staleTime: 5 * 60 * 1000,
    enabled: videoStatus === 'succeeded',
  });

  const extractMutation = useMutation<CoverFrameExtractResponse, unknown>({
    mutationFn: () => extractCoverFrames(finalVideoId),
    retry: false,
    onSuccess: () => {
      toast.success('封面候选帧抽取中，请稍候');
      void queryClient.invalidateQueries({ queryKey });
    },
    onError: (err: unknown) => {
      logger.error('抽取封面候选帧失败', err);
      toast.error(getApiErrorMessage(err, '抽取封面候选帧失败'));
    },
  });

  const selectMutation = useMutation({
    mutationFn: (frameId: string) => selectCoverFrame(finalVideoId, frameId),
    retry: false,
    onSuccess: () => {
      toast.success('封面已更新');
      void queryClient.invalidateQueries({ queryKey });
      void queryClient.invalidateQueries({ queryKey: ['final-videos'] });
    },
    onError: (err: unknown) => {
      logger.error('选择封面帧失败', err);
      toast.error(getApiErrorMessage(err, '选择封面失败'));
    },
  });

  const candidates = data?.candidates || [];
  const selectedId = data?.selectedId;
  const hasCandidates = candidates.length > 0;
  const sortedCandidates = [...candidates].sort(
    (a: CoverFrameCandidate, b: CoverFrameCandidate) => b.qualityScore - a.qualityScore,
  );

  const canExtract = videoStatus === 'succeeded' && !extractMutation.isPending;

  return (
    <div className="bg-card border border-border rounded-2xl p-6 shadow-sm">
      {/* Header */}
      <div className="flex items-center justify-between gap-4 flex-wrap mb-5">
        <div className="flex items-center gap-2 flex-wrap">
          <h3 className="text-xl font-semibold tracking-tight">封面候选帧</h3>
          {hasCandidates ? (
            <Badge variant="success">{candidates.length} 帧候选</Badge>
          ) : isLoading ? (
            <Badge variant="info">加载中</Badge>
          ) : (
            <Badge variant="muted">未抽取</Badge>
          )}
        </div>
        <Button
          onClick={() => extractMutation.mutate()}
          disabled={!canExtract}
          size="sm"
        >
          {extractMutation.isPending ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              抽取中...
            </>
          ) : (
            <>
              <Sparkles className="w-3.5 h-3.5" />
              {hasCandidates ? '重新抽取' : '抽取优质帧'}
            </>
          )}
        </Button>
      </div>

      {/* Loading */}
      {isLoading && (
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="space-y-2">
              <Skeleton className="aspect-[9/16] w-full rounded-md" />
              <Skeleton className="h-4 w-24" />
            </div>
          ))}
        </div>
      )}

      {/* Error */}
      {!isLoading && isError && (
        <div className="py-6 px-4 rounded-md border border-destructive/30 bg-destructive/10 text-destructive text-sm">
          <div className="font-medium mb-1">加载封面帧失败</div>
          <div className="text-xs mb-3">
            {getApiErrorMessage(error, '加载失败')}
          </div>
          <Button variant="outline" size="sm" onClick={() => void refetch()}>
            重试
          </Button>
        </div>
      )}

      {/* Empty */}
      {!isLoading && !isError && !hasCandidates && (
        <div className="py-10 text-center border border-dashed border-border rounded-md bg-muted/20">
          <ImageIcon className="w-8 h-8 text-muted-foreground mx-auto mb-3 opacity-50" />
          <div className="text-sm text-muted-foreground mb-3">
            未抽取封面候选帧，点击上方按钮抽取
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => extractMutation.mutate()}
            disabled={!canExtract}
          >
            <Sparkles className="w-3.5 h-3.5" />
            抽取优质帧
          </Button>
        </div>
      )}

      {/* Candidate Grid */}
      {!isLoading && !isError && hasCandidates && (
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
          {sortedCandidates.map((frame: CoverFrameCandidate) => {
            const isSelected = selectedId === frame.id;
            return (
              <button
                key={frame.id}
                type="button"
                onClick={() => {
                  if (isSelected || selectMutation.isPending) return;
                  selectMutation.mutate(frame.id);
                }}
                disabled={selectMutation.isPending}
                className={`relative group rounded-md overflow-hidden border-2 transition-all text-left ${
                  isSelected
                    ? 'border-primary shadow-md'
                    : 'border-border hover:border-foreground/30'
                }`}
                aria-label={`选择第 ${frame.rankNo} 号封面帧，质量分 ${frame.qualityScore.toFixed(2)}`}
              >
                {/* 帧图 */}
                <div className="aspect-[9/16] w-full bg-muted">
                  <img
                    src={frame.imageUrl}
                    alt={`封面候选 ${frame.rankNo}`}
                    className="w-full h-full object-cover"
                    loading="lazy"
                  />
                </div>

                {/* 排序角标 */}
                <div className="absolute top-2 left-2 px-2 py-0.5 bg-black/70 text-white text-xs font-mono rounded-full">
                  #{frame.rankNo}
                </div>

                {/* 选中标签 */}
                {isSelected && (
                  <div className="absolute top-2 right-2 px-2 py-0.5 bg-primary text-primary-foreground text-xs font-medium rounded-full flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" />
                    当前封面
                  </div>
                )}

                {/* 质量分 */}
                <div className="absolute bottom-0 left-0 right-0 px-2 py-1.5 bg-gradient-to-t from-black/70 to-transparent text-white text-xs flex items-center justify-between">
                  <span className="font-mono">
                    质量 {frame.qualityScore.toFixed(2)}
                  </span>
                  <span className="text-white/70 font-mono text-[10px]">
                    {formatTimestamp(frame.timestampMs)}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* 质量维度说明 */}
      {!isLoading && !isError && hasCandidates && (
        <div className="mt-4 pt-4 border-t border-border">
          <div className="text-xs text-muted-foreground grid grid-cols-2 md:grid-cols-4 gap-2">
            <div>清晰度：{(avgScore(candidates, 'clarityScore') * 100).toFixed(0)}%</div>
            <div>构图：{(avgScore(candidates, 'compositionScore') * 100).toFixed(0)}%</div>
            <div>
              黑帧：{candidates.filter((c) => c.isBlackFrame).length > 0 ? '存在' : '无'}
            </div>
            <div>
              模糊：{candidates.filter((c) => c.isBlurred).length > 0 ? '存在' : '无'}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

function formatTimestamp(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

function avgScore(arr: CoverFrameCandidate[], key: keyof CoverFrameCandidate): number {
  if (arr.length === 0) return 0;
  const sum = arr.reduce((acc, item) => {
    const v = item[key];
    return acc + (typeof v === 'number' ? v : 0);
  }, 0);
  return sum / arr.length;
}

export default CoverFramesSection;
