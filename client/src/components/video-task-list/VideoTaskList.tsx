import React, { useState, useCallback, useMemo, useEffect } from 'react';
import {
  RefreshCw,
  ChevronDown,
  ChevronUp,
  Search,
  Video,
  XCircle,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  FileVideo,
  Film,
  Plus,
  Loader2,
  AlertCircle,
  Image as ImageIcon,
  Trash2,
  CalendarIcon,
  X,
} from 'lucide-react';
import {
  useQuery,
  useMutation,
  useQueryClient,
  keepPreviousData,
} from '@tanstack/react-query';
import { QueryErrorState } from '@client/src/components/QueryErrorState';
import {
  Alert,
  AlertDescription,
} from '@client/src/components/ui/alert';
import { toast } from 'sonner';
import { logger } from '@lark-apaas/client-toolkit/logger';
import { getApiErrorMessage } from '@client/src/lib/api-error';
import { usePolling } from '@client/src/hooks/usePolling';
import { resolveAppUrl } from '@lark-apaas/client-toolkit/utils/resolveAppUrl';
import { showConfirm } from '@lark-apaas/client-toolkit';
import { UniversalLink } from '@lark-apaas/client-toolkit/components/UniversalLink';
import { Input } from '@client/src/components/ui/input';
import { Button } from '@client/src/components/ui/button';
import { VideoTaskStatusBadge } from '@client/src/components/ui/StatusBadge';
import { ConsistencyCheckScore } from '@client/src/components/ui/consistency-check-score';
import { UserDisplay } from '@client/src/components/business-ui/user-display';
import { videoTaskProgressInfo } from '@client/src/utils/status-mapping';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@client/src/components/ui/select';
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
  EmptyContent,
  EmptyMedia,
} from '@client/src/components/ui/empty';
import Image from '@client/src/components/ui/image';
import {
  getVideoTasks,
  getVideoTaskStats,
  cancelVideoTask,
  retryVideoTask,
  refreshVideoTaskStatus,
  deleteVideoTask,
  batchCancelVideoTasks,
  batchRetryVideoTasks,
  batchDeleteVideoTasks,
} from '@client/src/api/video-tasks';
import { createFinalVideo } from '@client/src/api/final-videos';
import {
  VIDEO_TASK_STATUSES,
  VIDEO_TASK_STATUS_LABELS,
  isVideoTaskStatus,
} from '@shared/api.interface';
import { formatDateTime } from '@client/src/utils/format-datetime';
import type {
  VideoTask,
  VideoTaskStatus,
  VideoTaskStats,
  VideoTaskListQuery,
  ReferenceImageItem,
  ListResponse,
  BatchOperationResponse,
} from '@shared/api.interface';

export interface VideoTaskListProps {
  view?: 'management' | 'embedded';
  showStats?: boolean;
  showFilters?: boolean;
  pagination?: 'loadMore' | 'pager';
  pageSize?: number;
  enableSse?: boolean;
  showCancel?: boolean;
  showDelete?: boolean;
  showComposeFinalVideo?: boolean;
  showRetry?: boolean;
  scopeFilter?: {
    scriptCode?: string;
    productCode?: string;
    source?: string;
  };
  onCreate?: () => void;
  onGoFinalVideos?: () => void;
  defaultStatus?: string;
}

const TERMINAL_STATUSES: VideoTaskStatus[] = [
  'succeeded',
  'failed',
  'canceled',
];

const STATUS_TABS: Array<{ value: VideoTaskStatus | 'all'; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'queued', label: '排队中' },
  { value: 'processing', label: '进行中' },
  { value: 'succeeded', label: '已完成' },
  { value: 'failed', label: '失败' },
  { value: 'canceled', label: '已取消' },
  { value: 'review', label: '待人工核对' },
];



function formatDuration(
  createdAt: string,
  completedAt?: string,
  status?: string,
): string {
  if (!completedAt || !status) return '—';
  if (!TERMINAL_STATUSES.includes(status as VideoTaskStatus)) return '进行中';
  const start = new Date(createdAt).getTime();
  const end = new Date(completedAt).getTime();
  const diffSec = Math.max(0, Math.floor((end - start) / 1000));
  if (diffSec < 60) return `${diffSec}秒`;
  if (diffSec < 3600) {
    const m = Math.floor(diffSec / 60);
    const s = diffSec % 60;
    return `${m}分${s}秒`;
  }
  const h = Math.floor(diffSec / 3600);
  const m = Math.floor((diffSec % 3600) / 60);
  return `${h}小时${m}分`;
}

const QUERY_KEY_BASE = ['video-tasks'];

const VideoTaskList: React.FC<VideoTaskListProps> = ({
  view = 'management',
  showStats,
  showFilters = true,
  pagination = 'loadMore',
  pageSize = 20,
  enableSse = false,
  showCancel = false,
  showDelete,
  showComposeFinalVideo = false,
  showRetry = true,
  scopeFilter,
  onCreate,
  onGoFinalVideos,
  defaultStatus,
}) => {
  const queryClient = useQueryClient();

  const effectiveShowStats = showStats ?? view === 'management';
  const effectiveShowDelete = showDelete ?? view === 'management';

  const [keyword, setKeyword] = useState<string>('');
  const [debouncedKeyword, setDebouncedKeyword] = useState<string>('');
  const [status, setStatus] = useState<string>(defaultStatus ?? '');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [page, setPage] = useState<number>(1);

  // 关键词防抖 300ms
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedKeyword(keyword);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [keyword]);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  // 批量选择
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [batchCancelOpen, setBatchCancelOpen] = useState<boolean>(false);
  const [batchCancelLoading, setBatchCancelLoading] = useState<boolean>(false);
  const [batchRetryOpen, setBatchRetryOpen] = useState<boolean>(false);
  const [batchRetryLoading, setBatchRetryLoading] = useState<boolean>(false);
  const [batchDeleteOpen, setBatchDeleteOpen] = useState<boolean>(false);
  const [batchDeleteLoading, setBatchDeleteLoading] = useState<boolean>(false);
  const [batchResult, setBatchResult] = useState<BatchOperationResponse | null>(null);
  const [batchResultType, setBatchResultType] = useState<'cancel' | 'retry' | 'delete' | null>(null);

  const toggleExpand = useCallback((id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  const listQuery: VideoTaskListQuery = {
    page,
    pageSize,
  };
  if (status) listQuery.status = status;
  if (debouncedKeyword.trim()) listQuery.keyword = debouncedKeyword.trim();
  if (startDate) listQuery.startDate = startDate;
  if (endDate) listQuery.endDate = endDate;
  if (scopeFilter?.scriptCode) listQuery.scriptCode = scopeFilter.scriptCode;
  if (scopeFilter?.productCode) listQuery.productCode = scopeFilter.productCode;
  if (scopeFilter?.source) listQuery.source = scopeFilter.source;

  const queryKey = useMemo(
    () => [...QUERY_KEY_BASE, listQuery],
    [listQuery],
  );

  const {
    data: tasksData,
    isFetching,
    isLoading: tasksLoading,
    isError: tasksIsError,
    error: tasksError,
    refetch,
  } = useQuery({
    queryKey,
    queryFn: () => getVideoTasks(listQuery),
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  });

  const items: VideoTask[] = tasksData?.items ?? [];
  const total = tasksData?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const hasMore = page * pageSize < total;

  const { data: stats } = useQuery<VideoTaskStats>({
    queryKey: ['video-task-stats'],
    queryFn: () => getVideoTaskStats(),
    enabled: effectiveShowStats,
  });

  const hasNonTerminal = useMemo(
    () => items.some((t: VideoTask) => !TERMINAL_STATUSES.includes(t.status)),
    [items],
  );

  const [useSse, setUseSse] = useState<boolean>(enableSse);
  const sseFailCountRef = React.useRef<number>(0);
  const MAX_SSE_RETRIES = 3;

  const handleSseMessage = useCallback(
    (event: MessageEvent) => {
      try {
        const update = JSON.parse(event.data) as {
          taskId: string;
          status: VideoTaskStatus;
          progress?: number;
          resultUrl?: string;
          thumbnailUrl?: string;
          errorMessage?: string;
          updatedAt?: string;
          completedAt?: string;
        };
        if (!update?.taskId) return;

        const queryCache = queryClient.getQueryCache();
        const queries = queryCache.findAll({ queryKey: QUERY_KEY_BASE });
        for (const q of queries) {
          const old = q.state.data as ListResponse<VideoTask> | undefined;
          if (!old || !Array.isArray(old.items)) continue;
          const newItems = old.items.map((t: VideoTask) =>
            t.id === update.taskId
              ? {
                  ...t,
                  status: update.status ?? t.status,
                  progress: update.progress ?? t.progress,
                  resultUrl: update.resultUrl ?? t.resultUrl,
                  thumbnailUrl: update.thumbnailUrl ?? t.thumbnailUrl,
                  errorMessage: update.errorMessage ?? t.errorMessage,
                  updatedAt: update.updatedAt ?? t.updatedAt,
                  completedAt: update.completedAt ?? t.completedAt,
                }
              : t,
          );
          queryClient.setQueryData(q.queryKey, { ...old, items: newItems });
        }
      } catch (err) {
        logger.warn('SSE 消息解析失败', err);
      }
    },
    [queryClient],
  );

  useEffect(() => {
    if (!enableSse) return;
    if (!useSse || !hasNonTerminal) return;

    let eventSource: EventSource | null = null;
    let closed = false;

    const connect = () => {
      if (closed) return;
      try {
        const url = resolveAppUrl('/api/video-tasks/sse');
        if (!url || typeof url !== 'string') {
          throw new Error(`resolveAppUrl 返回无效值: ${String(url)}`);
        }
        eventSource = new EventSource(url);
      } catch (err) {
        logger.error('SSE 连接创建失败，降级为轮询', err);
        setUseSse(false);
        return;
      }

      eventSource.onmessage = handleSseMessage;

      eventSource.onerror = (event: Event) => {
        if (closed) return;
        sseFailCountRef.current += 1;
        const target = event.target as EventSource | null;
        const readyState = target?.readyState;
        if (sseFailCountRef.current >= MAX_SSE_RETRIES) {
          logger.warn(
            `SSE 连续失败 ${MAX_SSE_RETRIES} 次，降级为轮询 (readyState=${readyState})`,
          );
          setUseSse(false);
          eventSource?.close();
          eventSource = null;
          return;
        }
        logger.warn(
          `SSE 连接断开，第 ${sseFailCountRef.current}/${MAX_SSE_RETRIES} 次重连中... (readyState=${readyState})`,
        );
        // EventSource 原生会自动重连（默认 3s），不主动 close
      };

      eventSource.onopen = () => {
        if (sseFailCountRef.current > 0) {
          logger.info('SSE 重连成功');
          sseFailCountRef.current = 0;
        }
      };
    };

    connect();

    return () => {
      closed = true;
      if (eventSource) {
        eventSource.close();
        eventSource = null;
      }
    };
  }, [enableSse, useSse, hasNonTerminal, handleSseMessage]);

  // SSE 断开后降级轮询（带退避和上限）
  const pollingEnabled = enableSse ? !useSse : true;
  usePolling({
    fn: async () => {
      await refetch();
      if (effectiveShowStats) {
        void queryClient.invalidateQueries({
          queryKey: ['video-task-stats'],
        });
      }
    },
    interval: enableSse ? 15_000 : 10_000,
    enabled: pollingEnabled && hasNonTerminal,
    maxRetries: 20,
    backoff: true,
    onError: (err: unknown) => {
      logger.error('视频任务列表轮询刷新失败', err);
    },
  });

  const invalidateAll = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: QUERY_KEY_BASE });
    void queryClient.invalidateQueries({ queryKey: ['video-task-stats'] });
  }, [queryClient]);

  const refreshMutation = useMutation({
    mutationFn: (id: string) => refreshVideoTaskStatus(id),
    retry: false,
    onSuccess: () => {
      invalidateAll();
    },
    onError: (err: unknown) => {
      logger.error('刷新任务状态失败', err);
      toast.error(getApiErrorMessage(err, '刷新任务状态失败'));
    },
  });

  const cancelMutation = useMutation({
    mutationFn: (id: string) => cancelVideoTask(id),
    retry: false,
    onSuccess: () => {
      toast.success('任务已取消');
      invalidateAll();
    },
    onError: (err: unknown) => {
      logger.error('取消任务失败', err);
      toast.error(getApiErrorMessage(err, '取消任务失败'));
    },
  });

  const retryMutation = useMutation({
    mutationFn: (id: string) => retryVideoTask(id),
    retry: false,
    onSuccess: () => {
      toast.success('任务已重新提交');
      invalidateAll();
    },
    onError: (err: unknown) => {
      logger.error('重试任务失败', err);
      toast.error(getApiErrorMessage(err, '重试任务失败'));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteVideoTask(id),
    retry: false,
    onSuccess: () => {
      invalidateAll();
    },
    onError: (err: unknown) => {
      logger.error('删除任务失败', err);
    },
  });

  const createFinalMutation = useMutation({
    mutationFn: (code: string) => createFinalVideo({ scriptCode: code }),
    retry: false,
    onSuccess: () => {
      toast.success('成片任务已创建');
      onGoFinalVideos?.();
    },
    onError: (err: unknown) => {
      logger.error('创建成片任务失败', err);
      toast.error(getApiErrorMessage(err, '创建成片任务失败'));
    },
  });

  const handleRefresh = () => {
    void refetch();
    if (enableSse && !useSse) {
      sseFailCountRef.current = 0;
      setUseSse(true);
    }
  };

  const handleKeywordChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setKeyword(e.target.value);
  };

  const handleStatusChange = (val: string) => {
    setStatus(val === 'all' ? '' : val);
    setPage(1);
  };

  const handleStartDateChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setStartDate(e.target.value);
    setPage(1);
  };

  const handleEndDateChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setEndDate(e.target.value);
    setPage(1);
  };

  const handlePrevPage = () => {
    if (page > 1) setPage(page - 1);
  };
  const handleNextPage = () => {
    if (page < totalPages) setPage(page + 1);
  };

  const loadMore = () => {
    setPage((p) => p + 1);
  };

  const handleRetry = (id: string) => {
    retryMutation.mutate(id);
  };

  const handleDelete = async (id: string) => {
    if (await showConfirm('仅删除当前任务记录，已生成的成片保留，相关引用将置空，此操作不可撤销。')) {
      deleteMutation.mutate(id);
    }
  };

  const canCancel = (task: VideoTask): boolean =>
    task.status === 'queued' || task.status === 'processing';
  const canRetry = (task: VideoTask): boolean =>
    task.status === 'failed' || task.status === 'canceled';

  // 批量选择相关计算
  const itemIdsOnPage = useMemo(
    () => items.map((t: VideoTask) => t.id),
    [items],
  );

  const allSelectedOnPage =
    itemIdsOnPage.length > 0 &&
    itemIdsOnPage.every((id: string) => selectedIds.includes(id));

  const hasCancelableSelected = useMemo(
    () => selectedIds.some((id: string) => {
      const task = items.find((t: VideoTask) => t.id === id);
      return task && canCancel(task);
    }),
    [selectedIds, items],
  );

  const hasRetryableSelected = useMemo(
    () => selectedIds.some((id: string) => {
      const task = items.find((t: VideoTask) => t.id === id);
      return task && canRetry(task);
    }),
    [selectedIds, items],
  );

  const toggleSelectAll = useCallback(() => {
    if (allSelectedOnPage) {
      setSelectedIds((prev) =>
        prev.filter((id: string) => !itemIdsOnPage.includes(id)),
      );
    } else {
      setSelectedIds((prev) => {
        const set = new Set(prev);
        itemIdsOnPage.forEach((id: string) => set.add(id));
        return Array.from(set);
      });
    }
  }, [allSelectedOnPage, itemIdsOnPage]);

  const toggleSelectOne = useCallback((id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id)
        ? prev.filter((x: string) => x !== id)
        : [...prev, id],
    );
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedIds([]);
    setBatchResult(null);
    setBatchResultType(null);
  }, []);

  const handleBatchCancel = async () => {
    if (selectedIds.length === 0) return;
    try {
      setBatchCancelLoading(true);
      const result = await batchCancelVideoTasks(selectedIds);
      setBatchCancelOpen(false);
      setBatchResult(result);
      setBatchResultType('cancel');
      setSelectedIds([]);
      invalidateAll();
    } catch (err) {
      logger.error('批量取消任务失败', err);
      toast.error(getApiErrorMessage(err, '批量取消失败'));
    } finally {
      setBatchCancelLoading(false);
    }
  };

  const handleBatchRetry = async () => {
    if (selectedIds.length === 0) return;
    try {
      setBatchRetryLoading(true);
      const result = await batchRetryVideoTasks(selectedIds);
      setBatchRetryOpen(false);
      setBatchResult(result);
      setBatchResultType('retry');
      setSelectedIds([]);
      invalidateAll();
    } catch (err) {
      logger.error('批量重试任务失败', err);
      toast.error(getApiErrorMessage(err, '批量重试失败'));
    } finally {
      setBatchRetryLoading(false);
    }
  };

  const handleBatchDelete = async () => {
    if (selectedIds.length === 0) return;
    try {
      setBatchDeleteLoading(true);
      const result = await batchDeleteVideoTasks(selectedIds);
      setBatchDeleteOpen(false);
      setBatchResult(result);
      setBatchResultType('delete');
      setSelectedIds([]);
      invalidateAll();
    } catch (err) {
      logger.error('批量删除任务失败', err);
      toast.error(getApiErrorMessage(err, '批量删除失败'));
    } finally {
      setBatchDeleteLoading(false);
    }
  };

  const renderExpandedDetail = (task: VideoTask): React.ReactNode => {
    const safeStatus = isVideoTaskStatus(task.status)
      ? task.status
      : 'queued';
    return (
      <div className="px-6 py-4 bg-muted/30 border-t border-border text-sm">
        {view === 'embedded' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-3">
            <div>
              <div className="text-xs text-muted-foreground">任务编号</div>
              <div className="text-foreground">{task.taskNo}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">产品</div>
              <div className="text-foreground">
                {task.productName} ({task.productCode})
              </div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">脚本</div>
              <div className="text-foreground">
                {task.scriptName ||
                  (task.productName
                    ? `${task.productName}·直连出片`
                    : '未命名任务')}{' '}
                {task.scriptCode ? `(${task.scriptCode})` : ''}
              </div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">人物</div>
              <div className="text-foreground">{task.characterName || '—'}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">模型</div>
              <div className="text-foreground">{task.modelDisplayName || task.model || '—'}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">服务商</div>
              <div className="text-foreground">{task.provider || '—'}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">规格</div>
              <div className="text-foreground">
                {task.duration} / {task.resolution} / {task.aspectRatio}
              </div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">预估积分</div>
              <div className="text-foreground">
                {task.estimatedPoints != null ? task.estimatedPoints.toLocaleString() : '—'}
              </div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">实际扣分</div>
              <div className="text-foreground">
                {safeStatus === 'succeeded'
                  ? (task.pointsCharged != null ? task.pointsCharged.toLocaleString() : '—')
                  : '—'}
              </div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">提交时间</div>
              <div className="text-foreground">
                {formatDateTime(task.createdAt)}
              </div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">完成时间</div>
              <div className="text-foreground">
                {task.completedAt ? formatDateTime(task.completedAt) : '—'}
              </div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">状态</div>
              <div>
                <VideoTaskStatusBadge status={safeStatus} variant="outline" />
              </div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">一致性自查</div>
              <div className="mt-1">
                <ConsistencyCheckScore check={task.lastConsistencyCheck} />
              </div>
            </div>
            <div className="md:col-span-2 lg:col-span-3">
              <div className="text-xs text-muted-foreground mb-1">Prompt</div>
              <div className="text-foreground whitespace-pre-wrap break-words">
                {task.prompt || '—'}
              </div>
            </div>
            {safeStatus === 'failed' && task.errorMessage && (
              <div className="md:col-span-2 lg:col-span-3">
                <div className="text-xs text-red-400 mb-1">错误信息</div>
                <div className="text-red-300 whitespace-pre-wrap break-words bg-red-500/10 p-3 rounded-md border border-red-500/20">
                  {task.errorMessage}
                </div>
              </div>
            )}
              {safeStatus === 'succeeded' && task.resultUrl && !task.resultUnavailable && (
                <div className="md:col-span-2 lg:col-span-3">
                  <div className="text-xs text-muted-foreground mb-1">
                    成片结果
                  </div>
                  <UniversalLink
                    to={task.resultUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary hover:underline inline-flex items-center gap-1"
                  >
                    <FileVideo className="w-4 h-4" />
                    查看成片
                  </UniversalLink>
                </div>
              )}
              {safeStatus === 'succeeded' && task.resultUnavailable && (
                <div className="md:col-span-2 lg:col-span-3">
                  <div className="text-xs text-muted-foreground mb-1">
                    成片结果
                  </div>
                  <div className="text-xs text-destructive inline-flex items-center gap-1">
                    <AlertCircle className="w-4 h-4" />
                    素材已失效（原始链接过期）
                  </div>
                </div>
              )}
          </div>
        ) : (
          <div className="flex gap-6">
            <div className="w-48 flex-shrink-0">
              <div className="text-xs font-medium text-muted-foreground mb-2">
                视频预览
              </div>
              {task.resultUrl && safeStatus === 'succeeded' && !task.resultUnavailable ? (
                <div className="w-full aspect-[9/16] bg-black rounded-lg overflow-hidden">
                  <video
                    src={task.resultUrl}
                      controls
                      className="w-full h-full object-contain"
                      preload="metadata"
                  />
                </div>
              ) : task.resultUnavailable ? (
                <div className="w-full aspect-[9/16] bg-muted rounded-lg flex flex-col items-center justify-center text-muted-foreground border border-dashed border-destructive/30">
                  <AlertCircle className="w-8 h-8 text-destructive/70 mb-2" />
                  <p className="text-xs text-destructive font-medium">素材已失效</p>
                  <p className="text-[10px] text-muted-foreground mt-1">原始链接已过期</p>
                </div>
              ) : task.thumbnailUrl ? (
                <div className="w-full aspect-[9/16] bg-muted rounded-lg overflow-hidden border border-border">
                  <Image
                    src={task.thumbnailUrl}
                    alt="缩略图"
                    className="w-full h-full object-cover"
                  />
                </div>
              ) : (
                <div className="w-full aspect-[9/16] bg-muted rounded-lg flex items-center justify-center text-muted-foreground">
                  <ImageIcon className="w-8 h-8 opacity-50" />
                </div>
              )}
            </div>
            <div className="flex-1 space-y-4">
              <div>
                <div className="text-xs font-medium text-muted-foreground mb-2">
                  基本信息
                </div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <div className="bg-background border border-border rounded-md p-3">
                    <div className="text-xs text-muted-foreground">模型</div>
                    <div className="text-sm font-medium mt-0.5 truncate" title={task.model || ''}>
                      {task.modelDisplayName || task.model || '—'}
                    </div>
                  </div>
                  <div className="bg-background border border-border rounded-md p-3">
                    <div className="text-xs text-muted-foreground">
                      分辨率
                    </div>
                    <div className="text-sm font-medium mt-0.5">
                      {task.resolution || '—'}
                    </div>
                  </div>
                  <div className="bg-background border border-border rounded-md p-3">
                    <div className="text-xs text-muted-foreground">画幅</div>
                    <div className="text-sm font-medium mt-0.5">
                      {task.aspectRatio || '—'}
                    </div>
                  </div>
                  <div className="bg-background border border-border rounded-md p-3">
                    <div className="text-xs text-muted-foreground">时长</div>
                    <div className="text-sm font-medium mt-0.5">
                      {task.duration ? `${task.duration}s` : '—'}
                    </div>
                  </div>
                  <div className="bg-background border border-border rounded-md p-3">
                    <div className="text-xs text-muted-foreground">
                      预估积分
                    </div>
                    <div className="text-sm font-medium mt-0.5">
                      {task.estimatedPoints != null ? task.estimatedPoints.toLocaleString() : '—'}
                    </div>
                  </div>
                  <div className="bg-background border border-border rounded-md p-3">
                    <div className="text-xs text-muted-foreground">
                      实际扣费
                    </div>
                    <div className="text-sm font-medium mt-0.5">
                      {task.pointsCharged ?? '—'}
                    </div>
                  </div>
                  <div className="bg-background border border-border rounded-md p-3">
                    <div className="text-xs text-muted-foreground">
                      服务商
                    </div>
                    <div className="text-sm font-medium mt-0.5 truncate">
                      {task.provider || '—'}
                    </div>
                  </div>
                  <div className="bg-background border border-border rounded-md p-3">
                    <div className="text-xs text-muted-foreground">
                      服务商任务ID
                    </div>
                    <div className="text-sm font-mono mt-0.5 truncate">
                      {task.providerTaskId || '—'}
                    </div>
                  </div>
                </div>
              </div>
              <div>
                <div className="text-xs font-medium text-muted-foreground mb-1.5">
                  Prompt
                </div>
                <p className="text-sm text-foreground/80 bg-background border border-border rounded-md p-3 whitespace-pre-wrap break-words max-h-32 overflow-y-auto">
                  {task.prompt || '—'}
                </p>
              </div>
              {task.errorMessage && (
                <div className="bg-destructive/10 border border-destructive/30 rounded-md p-3">
                  <div className="text-xs font-medium text-destructive flex items-center gap-1.5 mb-1">
                    <AlertCircle className="w-3.5 h-3.5" />
                    错误信息
                  </div>
                  <p className="text-xs text-destructive/90 break-words">
                    {task.errorMessage}
                  </p>
                </div>
              )}
              {task.referenceImages && task.referenceImages.length > 0 && (
                <div>
                  <div className="text-xs font-medium text-muted-foreground mb-2">
                    产品图
                  </div>
                  <div className="flex gap-2 flex-wrap">
                    {task.referenceImages.map(
                      (
                        img: ReferenceImageItem | string,
                        idx: number,
                      ) => {
                        const url =
                          typeof img === 'string' ? img : img.localUrl || '';
                        if (!url) return null;
                        return (
                          <div
                            key={idx}
                            className="w-16 h-16 rounded-md bg-muted overflow-hidden border border-border"
                          >
                            <Image
                              src={url}
                              alt={`参考图 ${idx + 1}`}
                              className="w-full h-full object-cover"
                            />
                          </div>
                        );
                      },
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  const isEmpty = !isFetching && !tasksIsError && items.length === 0;
  const showError = !isFetching && tasksIsError && items.length === 0;
  const hasStaleData = tasksIsError && items.length > 0;

  return (
    <div className="w-full">
      {effectiveShowStats && (
        <section
          data-ai-section-type="card-stat"
          className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-6"
        >
          {[
            { label: '今日生成数', value: stats?.todayCount ?? 0, suffix: '' },
            { label: '进行中', value: stats?.processingCount ?? 0, suffix: '' },
            { label: '已完成', value: stats?.succeededCount ?? 0, suffix: '' },
            { label: '失败数', value: stats?.failedCount ?? 0, suffix: '' },
            { label: '总费用', value: (stats?.totalPoints ?? 0).toLocaleString(), suffix: ' 积分' },
          ].map((item, idx: number) => (
            <div
              key={idx}
              className="p-4 bg-card border border-border rounded-xl"
            >
              <div className="text-xs text-muted-foreground mb-1.5">
                {item.label}
              </div>
              <div className="text-2xl font-semibold tracking-tight">
                {item.value}
                {item.suffix && (
                  <span className="text-sm font-normal text-muted-foreground ml-1">
                    {item.suffix}
                  </span>
                )}
              </div>
            </div>
          ))}
        </section>
      )}

      {view === 'embedded' && (
        <div className="mb-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div></div>
          <div className="flex gap-2">
            {showComposeFinalVideo && scopeFilter?.scriptCode && (
              <Button
                onClick={() =>
                  createFinalMutation.mutate(scopeFilter.scriptCode ?? '')
                }
                disabled={createFinalMutation.isPending}
              >
                <Film className="w-4 h-4 mr-1" />
                合成成片
              </Button>
            )}
            {onCreate && (
              <Button variant="outline" onClick={onCreate}>
                <Plus className="w-4 h-4 mr-1" />
                新建视频任务
              </Button>
            )}
          </div>
        </div>
      )}

      {showFilters && (
        <section className="bg-card border border-border rounded-2xl p-6 space-y-4 mb-6">

          {/* 批量操作栏 */}
          {selectedIds.length > 0 && (
            <div className="sticky top-0 z-20 -mx-2 mb-3 flex items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/5 px-4 py-2.5 shadow-sm backdrop-blur">
              <div className="text-sm text-foreground">
                已选 <span className="font-semibold text-primary">{selectedIds.length}</span> 条
              </div>
              <div className="flex items-center gap-2">
                {showCancel && (
                  <button
                    onClick={() => hasCancelableSelected && setBatchCancelOpen(true)}
                    disabled={!hasCancelableSelected}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md bg-secondary text-foreground hover:bg-accent transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    批量取消
                  </button>
                )}
                {showRetry && (
                  <button
                    onClick={() => hasRetryableSelected && setBatchRetryOpen(true)}
                    disabled={!hasRetryableSelected}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md bg-secondary text-foreground hover:bg-accent transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    批量重试
                  </button>
                )}
                {effectiveShowDelete && (
                  <button
                    onClick={() => setBatchDeleteOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md bg-red-500/15 text-red-400 hover:bg-red-500/25 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    批量删除
                  </button>
                )}
              </div>
            </div>
          )}

          {view === 'management' && (
            <div className="flex items-center gap-1 flex-wrap">
              {STATUS_TABS.map((tab) => {
                const currentVal = status || 'all';
                const isActive = currentVal === tab.value;
                return (
                  <button
                    key={tab.value}
                    type="button"
                    onClick={() => handleStatusChange(tab.value)}
                    className={`px-3 py-1.5 text-sm rounded-md transition-colors ${
                      isActive
                        ? 'bg-primary text-primary-foreground font-medium'
                        : 'text-muted-foreground hover:text-foreground hover:bg-muted'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          )}

          <div className="flex flex-wrap items-end gap-4">
            {view === 'embedded' ? (
              <>
                <div className="relative flex-1 md:max-w-sm">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
                  <Input
                    type="text"
                    placeholder="搜索任务编号 / 产品名 / 脚本名"
                    value={keyword}
                    onChange={handleKeywordChange}
                    className="pl-10"
                  />
                </div>
                <div className="w-full md:w-44">
                  <label className="text-xs text-muted-foreground mb-1 block">
                    状态
                  </label>
                  <Select value={status} onValueChange={handleStatusChange}>
                    <SelectTrigger>
                      <SelectValue placeholder="全部状态" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="">全部</SelectItem>
                      {VIDEO_TASK_STATUSES.map((s: VideoTaskStatus) => (
                        <SelectItem key={s} value={s}>
                          {VIDEO_TASK_STATUS_LABELS[s]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </>
            ) : (
              <div className="flex-1 min-w-[200px]">
                <label className="text-xs text-muted-foreground mb-1.5 block">
                  产品名称/编码
                </label>
                <Input
                  placeholder="输入产品名称或编码，按回车筛选"
                  value={keyword}
                  onChange={handleKeywordChange}
                />
              </div>
            )}

            <div>
              <label className="text-xs text-muted-foreground mb-1.5 block">
                开始日期
              </label>
              <div className="relative">
                <Input
                  type="date"
                  value={startDate}
                  onChange={handleStartDateChange}
                  className="pl-9"
                />
                <CalendarIcon className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
              </div>
            </div>

            <div>
              <label className="text-xs text-muted-foreground mb-1.5 block">
                结束日期
              </label>
              <div className="relative">
                <Input
                  type="date"
                  value={endDate}
                  onChange={handleEndDateChange}
                  className="pl-9"
                />
                <CalendarIcon className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
              </div>
            </div>

            {view === 'embedded' && (
              <div className="flex-shrink-0 flex gap-2">
                <Button
                  variant="outline"
                  onClick={handleRefresh}
                  disabled={isFetching}
                  aria-label="刷新列表"
                >
                  <RefreshCw
                    className={`w-4 h-4 ${isFetching ? 'animate-spin' : ''}`}
                  />
                  刷新
                </Button>
              </div>
            )}
          </div>

          {enableSse && hasNonTerminal && (
            <div className="text-xs text-muted-foreground flex items-center gap-2">
              <span
                className={`inline-block w-2 h-2 rounded-full animate-pulse ${
                  useSse ? 'bg-green-500' : 'bg-blue-500'
                }`}
              />
              存在进行中的任务，{useSse ? '实时推送中' : '每 15 秒自动刷新'}
            </div>
          )}
        </section>
      )}

      {/* 错误状态：有旧数据时顶部提示 + 保留列表展示 */}
      {hasStaleData && (
        <Alert variant="destructive" className="mb-4">
          <AlertCircle className="size-4" />
          <AlertDescription className="flex items-center justify-between gap-4">
            <span>数据加载失败，当前显示的可能是过期数据</span>
            <Button
              size="sm"
              variant="outline"
              onClick={handleRefresh}
              className="shrink-0 border-destructive text-destructive hover:bg-destructive/10"
            >
              <RefreshCw className="mr-1.5 size-3.5" />
              点击重试
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* 错误状态：无旧数据时展示完整错误态 */}
      {showError && (
        <QueryErrorState
          error={tasksError}
          onRetry={handleRefresh}
          title="加载失败"
        />
      )}

      {isEmpty && (
        <div className="flex flex-col items-center justify-center py-12 text-muted-foreground gap-2">
          {view === 'embedded' ? (
            <Empty className="min-h-[400px]">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Video className="w-6 h-6" />
                </EmptyMedia>
                <EmptyTitle>暂无视频任务</EmptyTitle>
                <EmptyDescription>
                  还没有视频生成任务，去制作你的第一个视频吧
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                {onCreate && <Button onClick={onCreate}>去制作视频</Button>}
              </EmptyContent>
            </Empty>
          ) : (
            <>
              <Film className="w-12 h-12 opacity-50" />
              <p className="text-base font-medium text-foreground">
                暂无视频任务
              </p>
              <p className="text-sm">暂无符合筛选条件的任务</p>
            </>
          )}
        </div>
      )}

      {!isEmpty && (
        <>
          {/* 桌面端表格 */}
          <div className="hidden md:block bg-card border border-border rounded-2xl overflow-hidden">
            {view === 'management' ? (
              <div className="overflow-x-auto">
                <div className="min-w-[1000px]">
                <div className="px-4 py-3 bg-muted/30 border-b border-border grid gap-3 text-xs font-medium text-muted-foreground" style={{ gridTemplateColumns: '40px 1.2fr 1fr 1fr 0.9fr 0.9fr 0.9fr 0.9fr 1fr 130px 110px 200px' }}>
                  <div>
                    <input
                      type="checkbox"
                      checked={allSelectedOnPage}
                      onChange={toggleSelectAll}
                      className="h-4 w-4 cursor-pointer rounded border-border bg-background text-primary accent-primary"
                      aria-label="全选当前页"
                    />
                  </div>
                  <div>任务编号</div>
                  <div>关联产品</div>
                  <div>关联脚本</div>
                  <div>服务商</div>
                  <div>提交人</div>
                  <div>状态</div>
                  <div>进度</div>
                  <div>自查</div>
                  <div>创建时间</div>
                  <div>耗时</div>
                  <div className="text-right">操作</div>
                </div>
                <div className="divide-y divide-border">
                  {items.map((task: VideoTask) => {
                    const isExpanded = expandedIds.has(task.id);
                    const isSelected = selectedIds.includes(task.id);
                    const safeStatus = isVideoTaskStatus(task.status)
                      ? task.status
                      : 'queued';
                    const progressInfo = videoTaskProgressInfo(safeStatus);
                    return (
                      <div key={task.id} className={isSelected ? 'bg-primary/5' : ''}>
                        <div
                          className="px-4 py-3 hover:bg-muted/30 transition-colors grid gap-3 items-center cursor-pointer min-w-[1200px]"
                          style={{ gridTemplateColumns: '40px 1.2fr 1fr 1fr 0.9fr 0.9fr 0.9fr 0.9fr 1fr 130px 110px 200px' }}
                          onClick={() => toggleExpand(task.id)}
                          role="button"
                          aria-expanded={isExpanded}
                          tabIndex={0}
                          onKeyDown={(e: React.KeyboardEvent) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              toggleExpand(task.id);
                            }
                          }}
                        >
                          <div className="col-span-1 flex items-center">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={(e: React.ChangeEvent) => {
                                e.stopPropagation();
                                toggleSelectOne(task.id);
                              }}
                              onClick={(e: React.MouseEvent) => e.stopPropagation()}
                              className="h-4 w-4 cursor-pointer rounded border-border bg-background text-primary accent-primary"
                              aria-label={`选择任务 ${task.taskNo}`}
                            />
                          </div>
                          <div className="col-span-1">
                            <span className="text-sm font-mono truncate block">
                              {task.taskNo}
                            </span>
                          </div>
                          <div className="col-span-1">
                            <span className="text-sm truncate block">
                              {task.productName || '—'}
                            </span>
                          </div>
                          <div className="col-span-1">
                            <span className="text-sm truncate block">
                              {task.scriptName || task.scriptCode || '—'}
                            </span>
                          </div>
                          <div className="col-span-1">
                            <span className="text-sm text-foreground truncate block">
                              {task.provider || '—'}
                            </span>
                          </div>
                          <div className="col-span-1">
                            {task.createdBy ? (
                              <UserDisplay userId={task.createdBy} size="small" showLabel />
                            ) : (
                              <span className="text-sm text-muted-foreground">系统</span>
                            )}
                          </div>
                          <div className="col-span-1">
                            <VideoTaskStatusBadge status={safeStatus} />
                          </div>
                          <div className="col-span-1">
                            <div className="w-full h-2 bg-muted rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all ${progressInfo.barClass}`}
                                style={{ width: `${progressInfo.percent}%` }}
                              />
                            </div>
                          </div>
                          <div className="col-span-1 whitespace-nowrap text-sm text-foreground/80">
                              {formatDateTime(task.createdAt)}
                          </div>
                          <div className="col-span-1 flex justify-center">
                            <ConsistencyCheckScore check={task.lastConsistencyCheck} />
                          </div>
                          <div className="col-span-1 whitespace-nowrap text-sm text-foreground/80">
                            {formatDuration(
                              task.createdAt,
                              task.completedAt,
                              safeStatus,
                            )}
                          </div>
                          <div
                            className="col-span-1 flex items-center justify-end gap-2"
                            onClick={(e: React.MouseEvent) =>
                              e.stopPropagation()
                            }
                          >
                            {showRetry && (
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={
                                  !canRetry(task) || retryMutation.isPending
                                }
                                onClick={() => handleRetry(task.id)}
                                aria-label={`重试任务 ${task.taskNo}`}
                              >
                                <RefreshCw className="w-3.5 h-3.5" />
                                重试
                              </Button>
                            )}
                            {effectiveShowDelete && (
                              <Button
                                variant="outline"
                                size="sm"
                                className="border-red-500/50 text-red-600 hover:bg-red-50"
                                onClick={() => handleDelete(task.id)}
                                disabled={deleteMutation.isPending}
                                aria-label={`删除任务 ${task.taskNo}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                删除
                              </Button>
                            )}
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={(e: React.MouseEvent) => {
                                e.stopPropagation();
                                toggleExpand(task.id);
                              }}
                              aria-label={
                                isExpanded ? '收起详情' : '展开详情'
                              }
                            >
                              详情
                              {isExpanded ? (
                                <ChevronUp className="w-3.5 h-3.5 ml-1" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5 ml-1" />
                              )}
                            </Button>
                          </div>
                        </div>
                        {isExpanded && renderExpandedDetail(task)}
                      </div>
                    );
                  })}
                </div>
                </div>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border bg-muted/30 text-left text-xs text-muted-foreground">
                      <th className="w-10 p-3"></th>
                      <th className="w-10 p-3">
                        <input
                          type="checkbox"
                          checked={allSelectedOnPage}
                          onChange={toggleSelectAll}
                          className="h-4 w-4 cursor-pointer rounded border-border bg-background text-primary accent-primary"
                          aria-label="全选当前页"
                        />
                      </th>
                      <th className="p-3 font-medium">任务编号</th>
                      <th className="p-3 font-medium">产品</th>
                      <th className="p-3 font-medium">脚本</th>
                      <th className="p-3 font-medium">人物</th>
                      <th className="p-3 font-medium">模型</th>
                      <th className="p-3 font-medium">服务商</th>
                      <th className="p-3 font-medium">规格</th>
                      <th className="p-3 font-medium">状态</th>
                      <th className="p-3 font-medium">自查</th>
                      <th className="p-3 font-medium">消耗积分</th>
                      <th className="p-3 font-medium">费用</th>
                      <th className="p-3 font-medium">提交人</th>
                      <th className="p-3 font-medium">提交时间</th>
                      <th className="p-3 font-medium">结果</th>
                      <th className="p-3 font-medium text-right">操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((task: VideoTask) => {
                      const expanded = expandedIds.has(task.id);
                      const isSelected = selectedIds.includes(task.id);
                      const safeStatus = isVideoTaskStatus(task.status)
                        ? task.status
                        : 'queued';
                      return (
                        <React.Fragment key={task.id}>
                          <tr className={`border-b border-border hover:bg-muted/20 transition-colors ${isSelected ? 'bg-primary/5' : ''}`}>
                            <td className="p-3">
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7"
                                onClick={() => toggleExpand(task.id)}
                                aria-label={
                                  expanded ? '收起详情' : '展开详情'
                                }
                              >
                                {expanded ? (
                                  <ChevronUp className="w-4 h-4" />
                                ) : (
                                  <ChevronDown className="w-4 h-4" />
                                )}
                              </Button>
                            </td>
                            <td className="p-3">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => toggleSelectOne(task.id)}
                                className="h-4 w-4 cursor-pointer rounded border-border bg-background text-primary accent-primary"
                                aria-label={`选择任务 ${task.taskNo}`}
                              />
                            </td>
                            <td className="p-3 font-mono text-xs">
                              {task.taskNo}
                            </td>
                            <td className="p-3">{task.productName}</td>
                            <td className="p-3">
                              {task.scriptName ||
                                (task.productName
                                  ? `${task.productName}·直连出片`
                                  : '未命名任务')}
                            </td>
                            <td className="p-3">
                              {task.characterName || '—'}
                            </td>
                            <td className="p-3">{task.modelDisplayName || task.model || '—'}</td>
                            <td className="p-3">
                              {task.provider || '—'}
                            </td>
                            <td className="p-3 text-muted-foreground text-xs">
                              {task.duration} / {task.resolution}
                              <br />
                              {task.aspectRatio}
                            </td>
                            <td className="p-3">
                              <VideoTaskStatusBadge status={safeStatus} variant="outline" />
                            </td>
                            <td className="p-3">
                              <ConsistencyCheckScore check={task.lastConsistencyCheck} />
                            </td>
                            <td className="p-3 font-mono text-xs">
                              {task.pointsCharged != null &&
                              task.pointsCharged > 0
                                ? task.pointsCharged.toLocaleString()
                                : '—'}
                            </td>
                            <td className="p-3 font-mono text-xs">
                              {task.pointsCharged != null &&
                              task.pointsCharged > 0
                                ? `¥${(task.pointsCharged / 100).toFixed(2)}`
                                : '—'}
                            </td>
                            <td className="p-3">
                              {task.createdBy ? (
                                <UserDisplay userId={task.createdBy} size="small" showLabel />
                              ) : (
                                <span className="text-xs text-muted-foreground">系统</span>
                              )}
                            </td>
                            <td className="p-3 text-xs text-muted-foreground">
                              {formatDateTime(task.createdAt)}
                            </td>
                            <td className="p-3">
                              {safeStatus === 'succeeded' ? (
                                <div className="flex items-center gap-2">
                                  {task.thumbnailUrl ? (
                                    <Image
                                      src={task.thumbnailUrl}
                                      alt="视频缩略图"
                                      className="w-12 h-12 rounded object-cover"
                                      width={48}
                                      height={48}
                                    />
                                  ) : task.resultUrl && !task.resultUnavailable ? (
                                    <div className="w-12 h-12 rounded bg-muted flex items-center justify-center">
                                      <Video className="w-5 h-5 text-muted-foreground" />
                                    </div>
                                  ) : task.resultUnavailable ? (
                                    <div className="w-12 h-12 rounded bg-destructive/10 border border-dashed border-destructive/30 flex items-center justify-center">
                                      <AlertCircle className="w-5 h-5 text-destructive/70" />
                                    </div>
                                  ) : (
                                    <span className="text-muted-foreground text-xs">
                                      —
                                    </span>
                                  )}
                                  {task.resultUrl && !task.resultUnavailable && (
                                    <UniversalLink
                                      to={task.resultUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="text-primary text-xs hover:underline"
                                    >
                                      查看
                                    </UniversalLink>
                                  )}
                                  {task.resultUnavailable && (
                                    <span className="text-xs text-destructive">
                                      已失效
                                    </span>
                                  )}
                                </div>
                              ) : safeStatus === 'failed' ? (
                                <span className="text-xs text-red-400">
                                  {task.errorMessage
                                    ? '查看错误'
                                    : '生成失败'}
                                </span>
                              ) : (
                                <span className="text-xs text-muted-foreground">
                                  —
                                </span>
                              )}
                            </td>
                            <td className="p-3 text-right">
                              <div className="inline-flex gap-1">
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() =>
                                    refreshMutation.mutate(task.id)
                                  }
                                  disabled={refreshMutation.isPending}
                                  aria-label="刷新状态"
                                >
                                  <RefreshCw className="w-3 h-3" />
                                </Button>
                                {showCancel && (
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() =>
                                      cancelMutation.mutate(task.id)
                                    }
                                    disabled={
                                      !canCancel(task) ||
                                      cancelMutation.isPending
                                    }
                                    aria-label="取消任务"
                                  >
                                    <XCircle className="w-3 h-3" />
                                    取消
                                  </Button>
                                )}
                                {showRetry && (
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() =>
                                      retryMutation.mutate(task.id)
                                    }
                                    disabled={
                                      !canRetry(task) ||
                                      retryMutation.isPending
                                    }
                                    aria-label="重试任务"
                                  >
                                    <RotateCcw className="w-3 h-3" />
                                    重试
                                  </Button>
                                )}
                                {showComposeFinalVideo &&
                                  safeStatus === 'succeeded' && (
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      onClick={() =>
                                        createFinalMutation.mutate(
                                          task.scriptCode,
                                        )
                                      }
                                      disabled={createFinalMutation.isPending}
                                      aria-label="合成成片"
                                    >
                                      <Film className="w-3 h-3" />
                                    </Button>
                                  )}
                              </div>
                            </td>
                          </tr>
                          {expanded && (
                            <tr>
                              <td colSpan={16}>
                                {renderExpandedDetail(task)}
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {pagination === 'loadMore' && hasMore && (
              <div className="px-4 py-4 border-t border-border flex justify-center">
                <Button
                  variant="outline"
                  onClick={loadMore}
                  disabled={tasksLoading}
                  className="min-w-[160px]"
                >
                  {tasksLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      加载中...
                    </>
                  ) : (
                    '加载更多'
                  )}
                </Button>
              </div>
            )}
          </div>

          {/* 移动端卡片 */}
          <div className="md:hidden space-y-3">
            {items.map((task: VideoTask) => {
              const expanded = expandedIds.has(task.id);
              const isSelected = selectedIds.includes(task.id);
              const safeStatus = isVideoTaskStatus(task.status)
                ? task.status
                : 'queued';
              return (
                <div
                  key={task.id}
                  className={`rounded-2xl border border-border bg-card overflow-hidden ${isSelected ? 'border-primary bg-primary/5' : ''}`}
                >
                  <div
                    className="p-4 cursor-pointer"
                    onClick={() => toggleExpand(task.id)}
                  >
                      <div className="flex items-start justify-between gap-3 mb-2">
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={(e: React.ChangeEvent) => {
                              e.stopPropagation();
                              toggleSelectOne(task.id);
                            }}
                            onClick={(e: React.MouseEvent) => e.stopPropagation()}
                            className="h-4 w-4 cursor-pointer rounded border-border bg-background text-primary accent-primary"
                            aria-label={`选择任务 ${task.taskNo}`}
                          />
                          <div className="font-mono text-xs text-muted-foreground">
                            {task.taskNo}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <ConsistencyCheckScore check={task.lastConsistencyCheck} size="sm" />
                          <VideoTaskStatusBadge status={safeStatus} variant="outline" />
                        </div>
                    </div>
                    <div className="text-sm font-medium mb-1">
                      {task.productName}
                    </div>
                    <div className="text-xs text-muted-foreground mb-3">
                      脚本：{task.scriptName}
                    </div>
                    <div className="flex items-center justify-between text-xs text-muted-foreground mb-2">
                      <span className="flex items-center gap-1.5">
                        <span className="text-foreground">{task.modelDisplayName || task.model || '—'}</span>
                        <span className="text-border">·</span>
                        <span className="text-foreground">
                          {task.provider || '—'}
                        </span>
                      </span>
                      {task.createdBy ? (
                        <UserDisplay userId={task.createdBy} size="small" showLabel />
                      ) : (
                        <span className="text-muted-foreground">系统</span>
                      )}
                    </div>
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>
                        {task.duration} / {task.resolution} /{' '}
                        {task.aspectRatio}
                      </span>
                      <span>{formatDateTime(task.createdAt)}</span>
                    </div>
                    {safeStatus === 'succeeded' && task.thumbnailUrl && (
                      <div className="mt-3">
                        <Image
                          src={task.thumbnailUrl}
                          alt="视频缩略图"
                          className="w-full h-40 object-cover rounded"
                          width={320}
                          height={180}
                        />
                      </div>
                    )}
                    <div className="mt-2 flex justify-end">
                      {expanded ? (
                        <ChevronUp className="w-4 h-4 text-muted-foreground" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-muted-foreground" />
                      )}
                    </div>
                  </div>
                  {expanded && renderExpandedDetail(task)}
                  <div className="p-3 border-t border-border flex gap-2 justify-end bg-muted/20 flex-wrap">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => refreshMutation.mutate(task.id)}
                      disabled={refreshMutation.isPending}
                    >
                      <RefreshCw className="w-3 h-3" />
                      刷新
                    </Button>
                    {showCancel && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => cancelMutation.mutate(task.id)}
                        disabled={
                          !canCancel(task) || cancelMutation.isPending
                        }
                      >
                        <XCircle className="w-3 h-3" />
                        取消
                      </Button>
                    )}
                    {showRetry && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => retryMutation.mutate(task.id)}
                        disabled={
                          !canRetry(task) || retryMutation.isPending
                        }
                      >
                        <RotateCcw className="w-3 h-3" />
                        重试
                      </Button>
                    )}
                    {effectiveShowDelete && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="border-red-500/50 text-red-600"
                        onClick={() => handleDelete(task.id)}
                        disabled={deleteMutation.isPending}
                      >
                        <Trash2 className="w-3 h-3" />
                        删除
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {pagination === 'pager' && (
            <div className="mt-4 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="text-sm text-muted-foreground">
                共 {total} 条，第 {page} / {totalPages} 页
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handlePrevPage}
                  disabled={page <= 1 || isFetching}
                >
                  <ChevronLeft className="w-4 h-4" />
                  上一页
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleNextPage}
                  disabled={page >= totalPages || isFetching}
                >
                  下一页
                  <ChevronRight className="w-4 h-4" />
                </Button>
              </div>
            </div>
          )}
        </>
      )}

      {tasksLoading && items.length === 0 && (
        <div className="flex items-center justify-center py-12 text-muted-foreground">
          <div className="flex items-center gap-3">
            <Loader2 className="w-5 h-5 animate-spin text-primary" />
            <span>加载中...</span>
          </div>
        </div>
      )}

      {/* 批量取消确认 */}
      {batchCancelOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/60"
            onClick={() => setBatchCancelOpen(false)}
          />
          <div className="relative z-10 w-full max-w-md bg-card border border-border rounded-lg shadow-xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-border">
              <h3 className="text-lg font-semibold text-foreground">
                确认批量取消
              </h3>
              <button
                onClick={() => setBatchCancelOpen(false)}
                className="text-muted-foreground hover:text-foreground transition-colors"
                aria-label="关闭"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6">
              <p className="text-sm text-foreground">
                确认取消选中的{' '}
                <span className="font-semibold text-primary">
                  {selectedIds.length}
                </span>{' '}
                条任务？
              </p>
              <p className="mt-2 text-xs text-muted-foreground">
                只有排队中或进行中的任务可以被取消
              </p>
            </div>
            <div className="flex justify-end gap-3 px-6 py-4 border-t border-border">
              <button
                onClick={() => setBatchCancelOpen(false)}
                className="px-4 py-2 text-sm rounded-md bg-secondary text-foreground hover:bg-accent transition-colors"
              >
                取消
              </button>
              <button
                onClick={handleBatchCancel}
                disabled={batchCancelLoading}
                className="px-4 py-2 text-sm rounded-md bg-primary text-primary-foreground hover:opacity-90 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {batchCancelLoading ? '取消中...' : '确认取消'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 批量重试确认 */}
      {batchRetryOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/60"
            onClick={() => setBatchRetryOpen(false)}
          />
          <div className="relative z-10 w-full max-w-md bg-card border border-border rounded-lg shadow-xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-border">
              <h3 className="text-lg font-semibold text-foreground">
                确认批量重试
              </h3>
              <button
                onClick={() => setBatchRetryOpen(false)}
                className="text-muted-foreground hover:text-foreground transition-colors"
                aria-label="关闭"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6">
              <p className="text-sm text-foreground">
                确认重试选中的{' '}
                <span className="font-semibold text-primary">
                  {selectedIds.length}
                </span>{' '}
                条任务？
              </p>
              <p className="mt-2 text-xs text-muted-foreground">
                只有失败或已取消的任务可以被重试
              </p>
            </div>
            <div className="flex justify-end gap-3 px-6 py-4 border-t border-border">
              <button
                onClick={() => setBatchRetryOpen(false)}
                className="px-4 py-2 text-sm rounded-md bg-secondary text-foreground hover:bg-accent transition-colors"
              >
                取消
              </button>
              <button
                onClick={handleBatchRetry}
                disabled={batchRetryLoading}
                className="px-4 py-2 text-sm rounded-md bg-primary text-primary-foreground hover:opacity-90 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {batchRetryLoading ? '重试中...' : '确认重试'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 批量删除确认 */}
      {batchDeleteOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/60"
            onClick={() => setBatchDeleteOpen(false)}
          />
          <div className="relative z-10 w-full max-w-md bg-card border border-border rounded-lg shadow-xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-border">
              <h3 className="text-lg font-semibold text-foreground">
                确认批量删除
              </h3>
              <button
                onClick={() => setBatchDeleteOpen(false)}
                className="text-muted-foreground hover:text-foreground transition-colors"
                aria-label="关闭"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6">
              <p className="text-sm text-foreground">
                确认删除选中的{' '}
                <span className="font-semibold text-red-400">
                  {selectedIds.length}
                </span>{' '}
                条任务？
              </p>
              <p className="mt-2 text-xs text-muted-foreground">
                仅删除任务记录，已生成的成片保留，相关引用将置空，删除后不可恢复。
              </p>
            </div>
            <div className="flex justify-end gap-3 px-6 py-4 border-t border-border">
              <button
                onClick={() => setBatchDeleteOpen(false)}
                className="px-4 py-2 text-sm rounded-md bg-secondary text-foreground hover:bg-accent transition-colors"
              >
                取消
              </button>
              <button
                onClick={handleBatchDelete}
                disabled={batchDeleteLoading}
                className="px-4 py-2 text-sm rounded-md bg-red-500 text-white hover:bg-red-500/90 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {batchDeleteLoading ? '删除中...' : '确认删除'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 批量操作结果提示 */}
      {batchResult && batchResultType && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/60"
            onClick={clearSelection}
          />
          <div className="relative z-10 w-full max-w-md bg-card border border-border rounded-lg shadow-xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-border">
              <h3 className="text-lg font-semibold text-foreground">
                {batchResultType === 'cancel' && '批量取消结果'}
                {batchResultType === 'retry' && '批量重试结果'}
                {batchResultType === 'delete' && '批量删除结果'}
              </h3>
              <button
                onClick={clearSelection}
                className="text-muted-foreground hover:text-foreground transition-colors"
                aria-label="关闭"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6">
              <div className="flex items-center gap-4 mb-4">
                <div className="text-sm">
                  <span className="text-muted-foreground">成功：</span>
                  <span className="font-semibold text-green-500">
                    {batchResult.successCount}
                  </span>
                </div>
                <div className="text-sm">
                  <span className="text-muted-foreground">失败：</span>
                  <span className="font-semibold text-red-400">
                    {batchResult.failCount}
                  </span>
                </div>
              </div>
              {batchResult.errors && batchResult.errors.length > 0 && (
                <div>
                  <div className="text-xs font-medium text-red-400 mb-2">
                    失败详情
                  </div>
                  <div className="max-h-48 overflow-y-auto space-y-2 bg-muted/30 rounded-md p-3">
                    {batchResult.errors.map((e: { id: string; message: string }, idx: number) => (
                      <div key={idx} className="text-xs">
                        <span className="text-muted-foreground font-mono">
                          {e.id.slice(0, 8)}...
                        </span>
                        <span className="text-red-400 ml-2">{e.message}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <div className="flex justify-end gap-3 px-6 py-4 border-t border-border">
              <button
                onClick={clearSelection}
                className="px-4 py-2 text-sm rounded-md bg-primary text-primary-foreground hover:opacity-90 transition-opacity"
              >
                确定
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default VideoTaskList;
