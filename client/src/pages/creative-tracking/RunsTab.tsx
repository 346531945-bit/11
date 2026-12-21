import React, { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { toast } from 'sonner';
import { logger } from '@lark-apaas/client-toolkit/logger';
import { getApiErrorMessage } from '@client/src/lib/api-error';
import { QueryErrorState } from '@client/src/components/QueryErrorState';
import {
  Alert,
  AlertDescription,
} from '@client/src/components/ui/alert';
import {
  Play,
  ChevronDown,
  ChevronRight,
  AlertTriangle,
  AlertCircle,
  Database,
  BarChart3,
  MessageSquare,
  Info,
  RefreshCw,
} from 'lucide-react';
import { Button } from '@client/src/components/ui/button';
import { Badge } from '@client/src/components/ui/badge';
import { Skeleton } from '@client/src/components/ui/skeleton';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@client/src/components/ui/card';
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
  EmptyContent,
  EmptyMedia,
} from '@client/src/components/ui/empty';
import {
  creativeTracking,
} from '@client/src/api';
import {
  CREATIVE_RUN_STATUSES,
  CREATIVE_RUN_STATUS_LABELS,
} from '@shared/api.interface';
import type {
  CreativeTrackingRun,
  CreativeRunStatus,
} from '@shared/api.interface';

const PAGE_SIZE = 10;

const runVariant = (
  status: CreativeRunStatus,
): 'success' | 'destructive' | 'info' | 'warning' => {
  switch (status) {
    case 'completed':
      return 'success';
    case 'failed':
      return 'destructive';
    case 'running':
      return 'info';
    case 'partial':
      return 'warning';
  }
};

const RunsTab: React.FC = () => {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const { data, isLoading, isError, error, refetch, isPlaceholderData } = useQuery({
    queryKey: ['creativeTrackingRuns', page],
    queryFn: () =>
      creativeTracking.getRuns({ page, pageSize: PAGE_SIZE }),
    placeholderData: keepPreviousData,
  });

  const items: CreativeTrackingRun[] = data?.items ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const hasStaleData = isError && items.length > 0;

  const runMutation = useMutation({
    mutationFn: () => creativeTracking.runDaily(),
    onSuccess: () => {
      toast.success('已触发今日采集批次');
      void queryClient.invalidateQueries({
        queryKey: ['creativeTrackingRuns'],
      });
      void queryClient.invalidateQueries({
        queryKey: ['creativeTrackingVideos'],
      });
    },
    onError: (error: unknown) => {
      toast.error(getApiErrorMessage(error, '触发批次失败'));
      logger.error('触发采集批次失败', error);
    },
    retry: false,
  });

  const creatorResultsArr = useMemo(() => {
    if (!expandedId) return [];
    const run = items.find((r) => r.id === expandedId);
    if (!run || !run.creatorResults) return [];
    return Object.entries(run.creatorResults).map(([creatorId, result]) => ({
      creatorId,
      newVideos: result.newVideos,
      scriptsGenerated: result.scriptsGenerated,
      error: result.error,
    }));
  }, [expandedId, items]);

  return (
    <div className="space-y-6">
      {/* 顶部说明 + 操作 */}
      <Card className="shadow-sm">
        <CardContent className="p-4 flex flex-col md:flex-row items-start md:items-center gap-4">
          <div className="flex-1">
            <div className="flex items-start gap-2">
              <Info className="w-4 h-4 text-muted-foreground mt-0.5 flex-shrink-0" />
              <div className="text-sm text-muted-foreground leading-relaxed">
                <span className="font-medium text-foreground">说明：</span>
                当前批次仅记录手动导入的视频。
                <span className="text-amber-600">
                  自动抓取博主主页作品功能暂不可用（需浏览器渲染与登录态支持）
                </span>
                ，后续版本将开放。
              </div>
            </div>
          </div>
          <Button onClick={() => runMutation.mutate()} disabled={runMutation.isPending}>
            <Play className="w-4 h-4 mr-2" />
            {runMutation.isPending ? '触发中...' : '手动触发今日批次'}
          </Button>
        </CardContent>
      </Card>

      {/* 不可行占位卡片 */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="shadow-sm border-dashed opacity-70">
          <CardContent className="p-4 flex flex-col items-center justify-center text-center h-[100px]">
            <Database className="w-6 h-6 text-muted-foreground mb-2 opacity-50" />
            <div className="text-sm text-muted-foreground">
              互动数据统计
            </div>
            <div className="text-xs text-muted-foreground mt-1">
              数据源暂不可用
            </div>
          </CardContent>
        </Card>
        <Card className="shadow-sm border-dashed opacity-70">
          <CardContent className="p-4 flex flex-col items-center justify-center text-center h-[100px]">
            <BarChart3 className="w-6 h-6 text-muted-foreground mb-2 opacity-50" />
            <div className="text-sm text-muted-foreground">
              热门榜单
            </div>
            <div className="text-xs text-muted-foreground mt-1">
              数据源暂不可用
            </div>
          </CardContent>
        </Card>
        <Card className="shadow-sm border-dashed opacity-70">
          <CardContent className="p-4 flex flex-col items-center justify-center text-center h-[100px]">
            <MessageSquare className="w-6 h-6 text-muted-foreground mb-2 opacity-50" />
            <div className="text-sm text-muted-foreground">
              评论分析
            </div>
            <div className="text-xs text-muted-foreground mt-1">
              数据源暂不可用
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 批次列表 */}
      <Card className="shadow-sm">
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-semibold">
            批次报告
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-0">
          {isLoading && items.length === 0 ? (
            <div className="divide-y divide-border">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="py-3 flex items-center gap-4">
                  <Skeleton className="h-5 w-24" />
                  <Skeleton className="h-5 w-20" />
                  <Skeleton className="h-5 w-20" />
                  <Skeleton className="h-5 w-20" />
                  <Skeleton className="h-5 w-24 ml-auto" />
                </div>
              ))}
            </div>
          ) : hasStaleData ? (
            <Alert variant="destructive" className="mb-4">
              <AlertCircle className="size-4" />
              <AlertDescription className="flex items-center justify-between gap-4">
                <span>数据加载失败，当前显示的可能是过期数据</span>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => refetch()}
                  className="shrink-0 border-destructive text-destructive hover:bg-destructive/10"
                >
                  <RefreshCw className="mr-1.5 size-3.5" />
                  点击重试
                </Button>
              </AlertDescription>
            </Alert>
          ) : items.length === 0 ? (
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Play />
                </EmptyMedia>
                <EmptyTitle>暂无批次记录</EmptyTitle>
              </EmptyHeader>
              <EmptyContent>
                <EmptyDescription>
                  点击右上角「手动触发今日批次」开始第一次采集
                </EmptyDescription>
              </EmptyContent>
            </Empty>
          ) : (
            <div className="divide-y divide-border -mx-6">
              {items.map((run) => (
                <div key={run.id}>
                  <div
                    className="flex items-center gap-4 px-6 py-3 cursor-pointer hover:bg-muted/30 transition-colors"
                    onClick={() =>
                      setExpandedId(
                        expandedId === run.id ? null : run.id,
                      )
                    }
                  >
                    <div className="text-foreground font-medium">
                      {run.runDate}
                    </div>
                    <Badge variant={runVariant(run.status)}>
                      {CREATIVE_RUN_STATUS_LABELS[run.status]}
                    </Badge>
                    <div className="text-sm text-muted-foreground">
                      新增视频{' '}
                      <span className="text-foreground font-medium">
                        {run.totalNewVideos}
                      </span>
                    </div>
                    <div className="text-sm text-muted-foreground">
                      生成脚本{' '}
                      <span className="text-foreground font-medium">
                        {run.scriptsGenerated}
                      </span>
                    </div>
                    <div className="text-sm text-muted-foreground" title="分析成功 / 失败">
                      分析{' '}
                      <span className="text-foreground font-medium">
                        {run.analysisSucceeded ?? 0}
                      </span>
                      <span className="text-destructive">/{run.analysisFailed ?? 0}</span>
                    </div>
                    <div className="text-sm text-muted-foreground" title="脚本成功 / 失败">
                      脚本{' '}
                      <span className="text-foreground font-medium">
                        {run.scriptSucceeded ?? 0}
                      </span>
                      <span className="text-destructive">/{run.scriptFailed ?? 0}</span>
                    </div>
                    {run.durationSec != null && (
                      <div className="text-xs text-muted-foreground">
                        耗时 {formatDuration(run.durationSec)}
                      </div>
                    )}
                    <div className="text-xs text-muted-foreground ml-auto">
                      {run.startedAt
                        ? formatTime(run.startedAt)
                        : '-'}
                      {run.completedAt
                        ? ` → ${formatTime(run.completedAt)}`
                        : ''}
                    </div>
                    {expandedId === run.id ? (
                      <ChevronDown className="w-4 h-4 text-muted-foreground" />
                    ) : (
                      <ChevronRight className="w-4 h-4 text-muted-foreground" />
                    )}
                  </div>

                  {expandedId === run.id && (
                    <div className="px-6 pb-4 pt-2 bg-muted/20">
                      {run.errorMessage && (
                        <div className="mb-3 border border-destructive/30 bg-destructive/5 rounded-md p-3">
                          <div className="text-xs text-destructive font-medium mb-1 flex items-center gap-1.5">
                            <AlertCircle className="w-3.5 h-3.5" />
                            批次错误
                          </div>
                          <div className="text-sm text-destructive break-words">
                            {run.errorMessage}
                          </div>
                        </div>
                      )}

                      <div className="text-xs font-medium text-muted-foreground mb-2">
                        博主明细（{Object.keys(run.creatorResults || {}).length} 位）
                      </div>

                      {creatorResultsArr.length === 0 ? (
                        <div className="text-sm text-muted-foreground">
                          暂无博主明细
                        </div>
                      ) : (
                        <div className="border border-border rounded-md overflow-hidden">
                          <table className="w-full text-xs">
                            <thead className="bg-muted/50 text-muted-foreground">
                              <tr>
                                <th className="text-left font-medium px-3 py-2">
                                  博主 ID
                                </th>
                                <th className="text-left font-medium px-3 py-2 w-20">
                                  新增视频
                                </th>
                                <th className="text-left font-medium px-3 py-2 w-20">
                                  生成脚本
                                </th>
                                <th className="text-left font-medium px-3 py-2">
                                  错误信息
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-border">
                              {creatorResultsArr.map((item) => (
                                <tr key={item.creatorId}>
                                  <td className="px-3 py-2 font-mono text-muted-foreground">
                                    {item.creatorId}
                                  </td>
                                  <td className="px-3 py-2">
                                    {item.newVideos}
                                  </td>
                                  <td className="px-3 py-2">
                                    {item.scriptsGenerated}
                                  </td>
                                  <td className="px-3 py-2 text-destructive">
                                    {item.error || '-'}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* 分页 */}
      {total > 0 && (
        <div className="flex flex-col md:flex-row items-center justify-between gap-3 pt-2">
          <div className="text-sm text-muted-foreground">
            共 {total} 条记录
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page === 1}
              className="px-3 py-1.5 text-sm bg-secondary text-foreground rounded-md hover:bg-accent transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              上一页
            </button>
            <span className="px-3 py-1.5 text-sm text-foreground">
              {page} / {totalPages}
            </span>
            <button
              onClick={() => setPage((p) => p + 1)}
              disabled={page >= totalPages}
              className="px-3 py-1.5 text-sm bg-secondary text-foreground rounded-md hover:bg-accent transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              下一页
            </button>
          </div>
        </div>
      )}

      {/* 占位提示，与验收项保持一致 */}
      <div className="flex items-start gap-2 text-xs text-muted-foreground bg-amber-50 border border-amber-200 rounded-md p-3">
        <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
        <div>
          <span className="font-medium text-amber-800">功能说明：</span>
          当前创意采集模块仅支持手动导入视频链接进行分析。
          自动抓取博主主页作品、互动数据统计、热门榜单、评论分析等功能
          需要浏览器渲染与平台登录态支持，暂未开放。
        </div>
      </div>
    </div>
  );
};

function formatTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString('zh-CN', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function formatDuration(sec: number): string {
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m${s > 0 ? ` ${s}s` : ''}`;
}

// 引用 CREATIVE_RUN_STATUSES 避免未使用警告
void CREATIVE_RUN_STATUSES;

export default RunsTab;
