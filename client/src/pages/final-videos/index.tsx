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
  Download,
  Plus,
  Film,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Sparkles,
} from 'lucide-react';
import { QueryErrorState } from '@client/src/components/QueryErrorState';
import {
  Alert,
  AlertDescription,
} from '@client/src/components/ui/alert';
import {
  useQuery,
  useMutation,
  useQueryClient,
  keepPreviousData,
} from '@tanstack/react-query';
import { toast } from 'sonner';
import { logger } from '@lark-apaas/client-toolkit/logger';
import { getApiErrorMessage } from '@client/src/lib/api-error';
import { Input } from '@client/src/components/ui/input';
import { Button } from '@client/src/components/ui/button';
import { Badge } from '@client/src/components/ui/badge';
import { Progress } from '@client/src/components/ui/progress';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@client/src/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogTrigger,
} from '@client/src/components/ui/dialog';
import {
  Tabs,
  TabsList,
  TabsTrigger,
} from '@client/src/components/ui/tabs';
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
  EmptyContent,
  EmptyMedia,
} from '@client/src/components/ui/empty';
import {
  listFinalVideos,
  cancelFinalVideo,
  retryFinalVideo,
  removeFinalVideo,
  createFinalVideo,
} from '@client/src/api/final-videos';
import { getTtsVoices, type TtsVoice } from '@client/src/api/tts';
import { ScriptSelect } from '@client/src/components/script-select';
import { useMarket } from '@client/src/hooks/useMarket';
import { usePolling } from '@client/src/hooks/usePolling';
import {
  FINAL_VIDEO_STATUSES,
  FINAL_VIDEO_STATUS_LABELS,
  isFinalVideoStatus,
} from '@shared/api.interface';
import type {
  FinalVideo,
  FinalVideoStatus,
  FinalVideoShotMaterial,
} from '@shared/api.interface';
import { showConfirm } from '@lark-apaas/client-toolkit';
import { UniversalLink } from '@lark-apaas/client-toolkit/components/UniversalLink';
import { formatDateTime } from '@client/src/utils/format-datetime';
import { ConsistencyCheckScore } from '@client/src/components/ui/consistency-check-score';
import PublishCopySection from '@client/src/components/ui/PublishCopySection';
import CoverFramesSection from '@client/src/components/ui/CoverFramesSection';
import { RESOLUTION_OPTIONS } from '../flow/flow-types';

// 终态：不再需要轮询
const TERMINAL_STATUSES: FinalVideoStatus[] = [
  'succeeded',
  'failed',
  'canceled',
];

// 状态标签配色
const statusBadgeClass: Record<FinalVideoStatus, string> = {
  draft: 'bg-gray-500/20 text-gray-400 border-gray-500/30',
  queued: 'bg-gray-500/20 text-gray-400 border-gray-500/30',
  prechecking: 'bg-blue-500/20 text-blue-400 border-blue-500/30',
  processing: 'bg-blue-500/20 text-blue-400 border-blue-500/30',
  succeeded: 'bg-green-500/20 text-green-400 border-green-500/30',
  failed: 'bg-red-500/20 text-red-400 border-red-500/30',
  canceled: 'bg-gray-500/20 text-gray-400 border-gray-500/30',
};

function StatusBadge({ status }: { status: FinalVideoStatus }) {
  return (
    <Badge variant="outline" className={`border ${statusBadgeClass[status]}`}>
      {FINAL_VIDEO_STATUS_LABELS[status]}
    </Badge>
  );
}

function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

type ListTab = 'all' | 'draft' | 'succeeded';

const TAB_STATUS_MAP: Record<ListTab, FinalVideoStatus | ''> = {
  all: '',
  draft: 'draft',
  succeeded: 'succeeded',
};

const FinalVideosPage: React.FC = () => {
  const queryClient = useQueryClient();

  // 顶部 Tab 快速筛选
  const [activeTab, setActiveTab] = useState<ListTab>('all');

  // 筛选状态
  const [keyword, setKeyword] = useState<string>('');
  const [debouncedKeyword, setDebouncedKeyword] = useState<string>('');
  const [status, setStatus] = useState<string>('');
  const [productCode, setProductCode] = useState<string>('');
  const [scriptCode, setScriptCode] = useState<string>('');
  const [page, setPage] = useState<number>(1);
  const pageSize = 10;

  // 计算实际传给后端的 status 数组：Tab 优先，细粒度 Select 在 Tab 范围内进一步筛选
  const effectiveStatus = useMemo<FinalVideoStatus[] | undefined>(() => {
    const tabStatus = TAB_STATUS_MAP[activeTab];
    // 细粒度筛选有值时，用细粒度；Tab 决定可用范围
    if (status) {
      if (isFinalVideoStatus(status)) return [status];
      return undefined;
    }
    if (tabStatus) {
      return isFinalVideoStatus(tabStatus) ? [tabStatus] : undefined;
    }
    return undefined;
  }, [activeTab, status]);

  const handleTabChange = (val: string) => {
    setActiveTab(val as ListTab);
    setStatus('');
    setPage(1);
  };

  // 展开行
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  // 新建对话框
  const [createDialogOpen, setCreateDialogOpen] = useState<boolean>(false);
  const [createScriptCode, setCreateScriptCode] = useState<string>('');
  const [createBgmEnabled, setCreateBgmEnabled] = useState<boolean>(true);
  const [createBgmTrackId, setCreateBgmTrackId] = useState<string>('upbeat-pop');
  const [createBgmVolume, setCreateBgmVolume] = useState<number>(30);
  const [createCrf, setCreateCrf] = useState<number>(23);
  const [createTtsVoiceId, setCreateTtsVoiceId] = useState<string>('');
  const [createSubtitleStyle, setCreateSubtitleStyle] = useState<string>('simple');
  const [createSubtitleAnimation, setCreateSubtitleAnimation] = useState<string>('fade');
  const [createSubtitlePosition, setCreateSubtitlePosition] = useState<string>('bottom');
  const [createSubtitleHighlightColor, setCreateSubtitleHighlightColor] = useState<string>('gold');
  const [createEnableKenBurns, setCreateEnableKenBurns] = useState<boolean>(false);
  const [createColorPreset, setCreateColorPreset] = useState<string>('vivid');
  const [createResolution, setCreateResolution] = useState<string>('1080p');
  const [createTransitionStyle, setCreateTransitionStyle] = useState<string>('fade');
  const [createShowStickers, setCreateShowStickers] = useState<boolean>(true);
  const [createShowProgressBar, setCreateShowProgressBar] = useState<boolean>(false);
  const [createShowBrandWatermark, setCreateShowBrandWatermark] = useState<boolean>(false);

  const { market } = useMarket();

  // TTS 音色列表
  const { data: ttsVoices = [], isLoading: ttsVoicesLoading } = useQuery({
    queryKey: ['tts-voices', market],
    queryFn: () => getTtsVoices(market),
    staleTime: 5 * 60 * 1000,
  });

  // 自动选中默认音色
  useEffect(() => {
    if (ttsVoices.length > 0 && !createTtsVoiceId) {
      const defaultVoice = ttsVoices.find((v: TtsVoice) => v.isDefault);
      if (defaultVoice) {
        setCreateTtsVoiceId(defaultVoice.id);
      } else {
        setCreateTtsVoiceId(ttsVoices[0].id);
      }
    }
  }, [ttsVoices, createTtsVoiceId]);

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

  // 关键词防抖 300ms
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedKeyword(keyword);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [keyword]);

  // 列表查询
  const queryKey = useMemo(
    () => [
      'final-videos',
      {
        page,
        pageSize,
        keyword: debouncedKeyword,
        status: effectiveStatus,
        productCode,
        scriptCode,
      },
    ],
    [page, debouncedKeyword, effectiveStatus, productCode, scriptCode],
  );

  const { data, isFetching, isError, error, refetch, isPlaceholderData } = useQuery({
    queryKey,
    queryFn: () =>
      listFinalVideos({
        page,
        pageSize,
        keyword: debouncedKeyword.trim() || undefined,
        status: effectiveStatus,
        productCode: productCode.trim() || undefined,
        scriptCode: scriptCode.trim() || undefined,
      }),
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  });

  // 草稿 Tab 下额外展示总数（用于空状态文案区分）
  const isDraftTab = activeTab === 'draft';
  const isSucceededTab = activeTab === 'succeeded';

  const items: FinalVideo[] = data?.items ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  // 自动轮询：存在非终态任务时轮询刷新（带退避和上限）
  const hasNonTerminal = useMemo(
    () => items.some((t: FinalVideo) => !TERMINAL_STATUSES.includes(t.status)),
    [items],
  );

  usePolling({
    fn: () => refetch(),
    interval: 15_000,
    enabled: hasNonTerminal,
    maxRetries: 20,
    backoff: true,
    onError: (err: unknown) => {
      logger.error('成片列表轮询刷新失败', err);
    },
  });

  // 取消任务
  const cancelMutation = useMutation({
    mutationFn: (id: string) => cancelFinalVideo(id),
    retry: false,
    onSuccess: () => {
      toast.success('任务已取消');
      void queryClient.invalidateQueries({ queryKey: ['final-videos'] });
    },
    onError: (err: unknown) => {
      logger.error('取消任务失败', err);
      toast.error(getApiErrorMessage(err, '取消任务失败'));
    },
  });

  // 重试任务
  const retryMutation = useMutation({
    mutationFn: (id: string) => retryFinalVideo(id),
    retry: false,
    onSuccess: () => {
      toast.success('任务已重新提交');
      void queryClient.invalidateQueries({ queryKey: ['final-videos'] });
    },
    onError: (err: unknown) => {
      logger.error('重试任务失败', err);
      toast.error(getApiErrorMessage(err, '重试任务失败'));
    },
  });

  // 删除任务
  const removeMutation = useMutation({
    mutationFn: (id: string) => removeFinalVideo(id),
    retry: false,
    onSuccess: () => {
      toast.success('任务已删除');
      void queryClient.invalidateQueries({ queryKey: ['final-videos'] });
    },
    onError: (err: unknown) => {
      logger.error('删除任务失败', err);
      toast.error(getApiErrorMessage(err, '删除任务失败'));
    },
  });

  // 新建任务
  const createMutation = useMutation({
    mutationFn: (body: Parameters<typeof createFinalVideo>[0]) => createFinalVideo(body),
    retry: false,
    onSuccess: () => {
      toast.success('成片任务已创建');
      setCreateDialogOpen(false);
      setCreateScriptCode('');
      setCreateBgmEnabled(true);
      setCreateBgmTrackId('upbeat-pop');
      setCreateBgmVolume(30);
      setCreateCrf(23);
      setCreateTtsVoiceId('');
      setCreateSubtitleStyle('simple');
      setCreateSubtitleAnimation('fade');
      setCreateSubtitlePosition('bottom');
      setCreateSubtitleHighlightColor('gold');
      setCreateEnableKenBurns(false);
      setCreateColorPreset('vivid');
      setCreateResolution('1080p');
      setCreateTransitionStyle('fade');
      setCreateShowStickers(true);
      setCreateShowProgressBar(false);
      setCreateShowBrandWatermark(false);
      void queryClient.invalidateQueries({ queryKey: ['final-videos'] });
    },
    onError: (err: unknown) => {
      logger.error('创建成片任务失败', err);
      toast.error(getApiErrorMessage(err, '创建成片任务失败'));
    },
  });

  const handleRefresh = () => {
    void refetch();
  };

  // 筛选变更重置到第一页
  const handleKeywordChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setKeyword(e.target.value);
  };
  const handleStatusChange = (val: string) => {
    setStatus(val);
    setPage(1);
  };

  const handleProductCodeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setProductCode(e.target.value);
    setPage(1);
  };
  const handleScriptCodeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setScriptCode(e.target.value);
    setPage(1);
  };

  const handlePrevPage = () => {
    if (page > 1) setPage(page - 1);
  };
  const handleNextPage = () => {
    if (page < totalPages) setPage(page + 1);
  };

  const canCancel = (item: FinalVideo): boolean =>
    item.status === 'queued' ||
    item.status === 'prechecking' ||
    item.status === 'processing';
  const canRetry = (item: FinalVideo): boolean => item.status === 'failed';
  const canDownload = (item: FinalVideo): boolean =>
    item.status === 'succeeded' && !!item.resultUrl && !item.resultUnavailable;

  const handleApplyTikTokPreset = () => {
    setCreateResolution('1080p');
    setCreateColorPreset('vivid');
    setCreateBgmEnabled(true);
    setCreateBgmTrackId('upbeat-pop');
    setCreateSubtitleAnimation('pop');
    setCreateCrf(20);
    setCreateEnableKenBurns(true);
    toast.success('已应用 TikTok 高清预设');
  };

  const handleCreateSubmit = () => {
    if (!createScriptCode.trim()) {
      toast.error('请输入脚本编号');
      return;
    }
    createMutation.mutate({
      scriptCode: createScriptCode.trim(),
      bgmEnabled: createBgmEnabled,
      bgmTrackId: createBgmEnabled ? createBgmTrackId as 'upbeat-pop' | 'energetic-electronic' | 'dramatic-cinematic' | 'chill-relaxing' | 'inspiring-piano' | 'tropical-house' | 'lofi-beats' | 'epic-cinematic' | 'punchy-sales' | 'ambient-pad' : undefined,
      bgmVolume: createBgmEnabled ? createBgmVolume : undefined,
      ttsVoiceId: createTtsVoiceId || undefined,
      subtitleStyle: createSubtitleStyle as 'simple' | 'darkbg',
      subtitlePosition: createSubtitlePosition as 'top' | 'middle' | 'bottom',
      subtitleAnimation: createSubtitleAnimation as 'fade' | 'pop' | 'typewriter',
      subtitleHighlightColor: createSubtitleHighlightColor as 'gold' | 'red' | 'yellow' | 'white',
      enableKenBurns: createEnableKenBurns,
      colorPreset: createColorPreset as 'none' | 'vivid' | 'warm' | 'cool' | 'cinema',
      crf: createCrf,
      resolution: createResolution,
      transitionStyle: createTransitionStyle,
      showStickers: createShowStickers,
      showProgressBar: createShowProgressBar,
      showBrandWatermark: createShowBrandWatermark,
    });
  };

  // 渲染素材状态
  const renderShotMaterialStatus = (
    shot: FinalVideoShotMaterial,
  ): React.ReactNode => {
    const hasVideo = shot.status !== 'missing_video';
    const hasAudio = shot.status !== 'missing_audio';
    const hasSubtitle = shot.status !== 'missing_subtitle';
    return (
      <div className="flex items-center gap-2 text-xs">
        <span
          className={`inline-flex items-center gap-1 ${hasVideo ? 'text-green-400' : 'text-red-400'}`}
        >
          {hasVideo ? (
            <CheckCircle2 className="w-3 h-3" />
          ) : (
            <AlertCircle className="w-3 h-3" />
          )}
          视频
        </span>
        <span
          className={`inline-flex items-center gap-1 ${hasAudio ? 'text-green-400' : 'text-red-400'}`}
        >
          {hasAudio ? (
            <CheckCircle2 className="w-3 h-3" />
          ) : (
            <AlertCircle className="w-3 h-3" />
          )}
          音频
        </span>
        <span
          className={`inline-flex items-center gap-1 ${hasSubtitle ? 'text-green-400' : 'text-red-400'}`}
        >
          {hasSubtitle ? (
            <CheckCircle2 className="w-3 h-3" />
          ) : (
            <AlertCircle className="w-3 h-3" />
          )}
          字幕
        </span>
      </div>
    );
  };

  // 渲染详情展开内容
  const renderExpandedDetail = (item: FinalVideo): React.ReactNode => {
    const precheck = item.precheckDetail as ({
      passed?: boolean;
      readyShots?: number;
      totalShots?: number;
      missingVideoShots?: string[];
      missingAudioShots?: string[];
      missingSubtitleShots?: string[];
      resolutionMismatch?: string[];
      aspectRatioMismatch?: string[];
      warnings?: string[];
    } | null) | undefined;
    return (
      <div className="px-6 py-4 bg-muted/30 border-t border-border text-sm">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-3">
          <div>
            <div className="text-xs text-muted-foreground">任务编号</div>
            <div className="text-foreground font-mono">{item.taskNo}</div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">产品</div>
            <div className="text-foreground">
              {item.productName} ({item.productCode})
            </div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">脚本</div>
            <div className="text-foreground">
              {item.scriptName || (item.productName ? `${item.productName}·直连出片` : '未命名任务')}{' '}
              {item.scriptCode ? `(${item.scriptCode})` : ''}
            </div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">人物</div>
            <div className="text-foreground">{item.characterName || '—'}</div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">分辨率 / 比例</div>
            <div className="text-foreground">
              {item.resolution} / {item.aspectRatio}
            </div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">总镜数 / 时长</div>
            <div className="text-foreground">
              {item.totalShots} 镜 / {item.duration || '—'}
            </div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">文件大小</div>
            <div className="text-foreground">
              {formatFileSize(item.fileSize)}
            </div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">中文字幕 / BGM</div>
            <div className="text-foreground">
              {item.showChineseSubtitle ? '开启' : '关闭'} /{' '}
              {item.bgmEnabled ? '开启' : '关闭'}
            </div>
          </div>
          {item.bgmEnabled && (
            <div>
              <div className="text-xs text-muted-foreground">BGM 曲目 / 音量</div>
              <div className="text-foreground">
                {item.bgmTrackId || '默认'} / {item.bgmVolume !== undefined ? Math.round(item.bgmVolume * 100) + '%' : '—'}
              </div>
            </div>
          )}
          <div>
            <div className="text-xs text-muted-foreground">字幕样式</div>
            <div className="text-foreground">
              {item.subtitleStyle === 'darkbg' ? '深色描边' : '简约白底'}
            </div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">转场风格</div>
            <div className="text-foreground">{item.transitionStyle || '—'}</div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">提交时间</div>
            <div className="text-foreground">
              {formatDateTime(item.createdAt)}
            </div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">完成时间</div>
            <div className="text-foreground">
              {item.completedAt ? formatDateTime(item.completedAt) : '—'}
            </div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">状态</div>
            <div>
              <StatusBadge status={item.status} />
            </div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">一致性自查</div>
            <div className="mt-1">
              <ConsistencyCheckScore check={item.lastConsistencyCheck} />
            </div>
          </div>
        </div>

        {/* 进度条 */}
        {(item.status === 'processing' ||
          item.status === 'prechecking') && (
          <div className="mt-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground mb-2">
              <span>合成进度</span>
              <span>{item.progress ?? 0}%</span>
            </div>
            <Progress value={item.progress ?? 0} className="h-2" />
          </div>
        )}

        {/* 预检结果 */}
        {precheck && (
          <div className="mt-4">
            <div className="text-xs text-muted-foreground mb-2">
              素材预检结果
            </div>
            <div
              className={`p-3 rounded-md border ${
                precheck.passed
                  ? 'bg-green-500/10 border-green-500/20 text-green-300'
                  : 'bg-red-500/10 border-red-500/20 text-red-300'
              }`}
            >
              <div className="flex items-center gap-2 text-sm font-medium mb-2">
                {precheck.passed ? (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    预检通过
                  </>
                ) : (
                  <>
                    <AlertCircle className="w-4 h-4" />
                    预检未通过
                  </>
                )}
                <span className="text-xs text-muted-foreground">
                  （{precheck.readyShots ?? 0}/{precheck.totalShots ?? 0} 镜就绪）
                </span>
              </div>
              {(precheck.missingVideoShots ?? []).length > 0 && (
                <div className="text-xs mt-1">
                  缺少视频：{(precheck.missingVideoShots ?? []).join('、')}
                </div>
              )}
              {(precheck.missingAudioShots ?? []).length > 0 && (
                <div className="text-xs mt-1">
                  缺少音频：{(precheck.missingAudioShots ?? []).join('、')}
                </div>
              )}
              {(precheck.missingSubtitleShots ?? []).length > 0 && (
                <div className="text-xs mt-1">
                  缺少字幕：{(precheck.missingSubtitleShots ?? []).join('、')}
                </div>
              )}
              {(precheck.resolutionMismatch ?? []).length > 0 && (
                <div className="text-xs mt-1">
                  分辨率不匹配：{(precheck.resolutionMismatch ?? []).join('、')}
                </div>
              )}
              {(precheck.aspectRatioMismatch ?? []).length > 0 && (
                <div className="text-xs mt-1">
                  比例不匹配：{(precheck.aspectRatioMismatch ?? []).join('、')}
                </div>
              )}
              {(precheck.warnings ?? []).length > 0 && (
                <div className="text-xs mt-2 text-yellow-300">
                  警告：{(precheck.warnings ?? []).join('；')}
                </div>
              )}
            </div>
          </div>
        )}

        {/* 各镜素材状态 */}
        {item.shotMaterials && item.shotMaterials.length > 0 && (
          <div className="mt-4">
            <div className="text-xs text-muted-foreground mb-2">
              各镜素材状态
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
              {item.shotMaterials.map((shot: FinalVideoShotMaterial) => (
                <div
                  key={shot.shotNo}
                  className="p-2 rounded-md bg-card border border-border"
                >
                  <div className="text-xs font-medium mb-1">
                    第{shot.shotNo}镜
                  </div>
                  {renderShotMaterialStatus(shot)}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 错误信息 */}
        {item.status === 'failed' && item.errorMessage && (
          <div className="mt-4">
            <div className="text-xs text-red-400 mb-1">错误信息</div>
            <div className="text-red-300 whitespace-pre-wrap break-words bg-red-500/10 p-3 rounded-md border border-red-500/20">
              {item.errorMessage}
            </div>
          </div>
        )}

        {/* 成片播放器 */}
        {item.status === 'succeeded' && item.resultUrl && !item.resultUnavailable && (
          <div className="mt-4">
            <div className="text-xs text-muted-foreground mb-2">成片预览</div>
            <div className="rounded-md overflow-hidden bg-black aspect-video max-w-lg">
              <video
                src={item.resultUrl}
                controls
                className="w-full h-full object-contain"
              />
            </div>
            <div className="mt-2">
              <UniversalLink
                to={item.resultUrl}
                target="_blank"
                rel="noopener noreferrer"
                download
              >
                <Button variant="outline" size="sm">
                  <Download className="w-3 h-3 mr-1" />
                  下载成片
                </Button>
              </UniversalLink>
            </div>
          </div>
        )}
        {item.status === 'succeeded' && item.resultUnavailable && (
          <div className="mt-4">
            <div className="text-xs text-muted-foreground mb-2">成片预览</div>
            <div className="rounded-md overflow-hidden bg-muted aspect-video max-w-lg flex flex-col items-center justify-center text-muted-foreground border border-dashed border-destructive/30">
              <AlertCircle className="w-10 h-10 text-destructive/70 mb-2" />
              <p className="text-sm text-destructive font-medium">素材已失效</p>
              <p className="text-xs text-muted-foreground mt-1">原始链接已过期</p>
            </div>
          </div>
        )}

        {/* 发布素材 */}
        <div className="mt-6">
          <PublishCopySection
            data={{
              publishTitle: item.publishTitle,
              publishCaption: item.publishCaption,
              publishHashtags: item.publishHashtags,
              publishGenStatus:
                item.publishTitle || item.publishCaption || (item.publishHashtags && item.publishHashtags.length > 0)
                  ? 'success'
                  : 'idle',
            }}
            onGenerate={() => {
              toast.info('成片发布素材继承自脚本，请在脚本详情中生成');
            }}
            generating={false}
            emptyHint="暂无发布素材（继承自脚本）"
          />
        </div>

        {/* 封面候选帧 */}
        {item.status === 'succeeded' && (
          <div className="mt-6">
            <CoverFramesSection
              finalVideoId={item.id}
              videoStatus={item.status}
            />
          </div>
        )}
      </div>
    );
  };

  const isEmpty = !isFetching && !isError && items.length === 0;
  const hasStaleData = isError && items.length > 0;

  return (
    <div className="w-full">
      {/* 标题栏 */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 mb-6">
        <div>
          <h1 className="text-lg font-semibold">成片管理</h1>
          <p className="text-sm text-muted-foreground mt-1">
            成片任务队列，支持多脚本批量合成
          </p>
        </div>
        <Dialog open={createDialogOpen} onOpenChange={setCreateDialogOpen}>
          <DialogTrigger asChild>
            <Button>
              <Plus className="w-4 h-4 mr-1" />
              新建成片任务
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>新建成片任务</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              {/* TikTok 高清一键预设 */}
              <div className="flex justify-end">
                <Button
                  variant="default"
                  size="sm"
                  onClick={handleApplyTikTokPreset}
                  className="gap-1.5"
                >
                  <Sparkles className="w-4 h-4" />
                  TikTok 高清预设
                </Button>
              </div>
              <div>
                <label className="text-sm font-medium mb-1 block">
                  脚本 <span className="text-tag-red-fg">*</span>
                </label>
                <ScriptSelect
                  value={createScriptCode}
                  onChange={(code) => setCreateScriptCode(code)}
                  valueKey="code"
                  placeholder="搜索并选择脚本"
                />
                <p className="text-xs text-muted-foreground mt-1">
                  系统将自动按脚本分镜合成最终成片
                </p>
              </div>
              <div className="flex items-center justify-between">
                <label className="text-sm font-medium">开启 BGM</label>
                <button
                  type="button"
                  onClick={() => setCreateBgmEnabled(!createBgmEnabled)}
                  className={`w-11 h-6 rounded-full transition-colors relative ${
                    createBgmEnabled ? 'bg-primary' : 'bg-border'
                  }`}
                >
                  <span
                    className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${
                      createBgmEnabled ? 'translate-x-5' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>
              {createBgmEnabled && (
                <>
                  <div>
                    <label className="text-sm font-medium mb-1 block">
                      BGM 曲目
                    </label>
                    <Select value={createBgmTrackId} onValueChange={setCreateBgmTrackId}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="upbeat-pop">欢快流行（电商叫卖风）</SelectItem>
                        <SelectItem value="energetic-electronic">活力电子（快节奏卡点）</SelectItem>
                        <SelectItem value="dramatic-cinematic">紧张大气（悬念反转）</SelectItem>
                        <SelectItem value="chill-relaxing">轻松舒缓（生活方式）</SelectItem>
                        <SelectItem value="inspiring-piano">温暖励志（种草推荐）</SelectItem>
                        <SelectItem value="tropical-house">热带浩室（夏日活力）</SelectItem>
                        <SelectItem value="lofi-beats">Lo-Fi 节拍（慵懒舒适）</SelectItem>
                        <SelectItem value="epic-cinematic">史诗交响（震撼大气）</SelectItem>
                        <SelectItem value="punchy-sales">叫卖节奏（电商带货）</SelectItem>
                        <SelectItem value="ambient-pad">氛围铺底（柔和背景）</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-sm font-medium">BGM 音量</label>
                      <span className="text-xs text-muted-foreground">{createBgmVolume}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={createBgmVolume}
                      onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                        setCreateBgmVolume(Number(e.target.value))
                      }
                      className="w-full accent-primary"
                    />
                  </div>
                </>
              )}
              <div>
                <label className="text-sm font-medium mb-1 block">
                  配音音色
                </label>
                <Select
                  value={createTtsVoiceId}
                  onValueChange={setCreateTtsVoiceId}
                  disabled={ttsVoicesLoading}
                >
                  <SelectTrigger>
                    <SelectValue
                      placeholder={ttsVoicesLoading ? '加载中...' : '请选择音色'}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {ttsVoices.map((voice: TtsVoice) => (
                      <SelectItem key={voice.id} value={voice.id}>
                        {voice.style}（{voice.gender === 'female' ? '女声' : '男声'}）
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-sm font-medium mb-1 block">
                  字幕样式
                </label>
                <Select value={createSubtitleStyle} onValueChange={setCreateSubtitleStyle}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="simple">简约白底</SelectItem>
                    <SelectItem value="darkbg">深色描边</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-sm font-medium mb-1 block">
                  字幕动画
                </label>
                <Select value={createSubtitleAnimation} onValueChange={setCreateSubtitleAnimation}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="fade">淡入淡出</SelectItem>
                    <SelectItem value="pop">弹出动画</SelectItem>
                    <SelectItem value="typewriter">打字机效果</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-sm font-medium mb-1 block">
                  字幕位置
                </label>
                <Select
                  value={createSubtitlePosition}
                  onValueChange={setCreateSubtitlePosition}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="top">顶部</SelectItem>
                    <SelectItem value="middle">中部</SelectItem>
                    <SelectItem value="bottom">底部</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-sm font-medium mb-1 block">
                  高亮词颜色
                </label>
                <Select
                  value={createSubtitleHighlightColor}
                  onValueChange={setCreateSubtitleHighlightColor}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="gold">
                      <span className="inline-flex items-center gap-2">
                        <span
                          className="w-3 h-3 rounded-full"
                          style={{ backgroundColor: '#FFD700' }}
                        />
                        金色
                      </span>
                    </SelectItem>
                    <SelectItem value="red">
                      <span className="inline-flex items-center gap-2">
                        <span
                          className="w-3 h-3 rounded-full"
                          style={{ backgroundColor: '#EF4444' }}
                        />
                        红色
                      </span>
                    </SelectItem>
                    <SelectItem value="yellow">
                      <span className="inline-flex items-center gap-2">
                        <span
                          className="w-3 h-3 rounded-full"
                          style={{ backgroundColor: '#FBBF24' }}
                        />
                        黄色
                      </span>
                    </SelectItem>
                    <SelectItem value="white">
                      <span className="inline-flex items-center gap-2">
                        <span
                          className="w-3 h-3 rounded-full border border-border"
                          style={{ backgroundColor: '#FFFFFF' }}
                        />
                        白色
                      </span>
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-sm font-medium mb-1 block">
                  转场效果
                </label>
                <Select value={createTransitionStyle} onValueChange={setCreateTransitionStyle}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">无（硬切）</SelectItem>
                    <SelectItem value="fade">淡入淡出</SelectItem>
                    <SelectItem value="dissolve">叠化</SelectItem>
                    <SelectItem value="zoom">缩放</SelectItem>
                    <SelectItem value="push-left">左推</SelectItem>
                    <SelectItem value="slide-up">上滑</SelectItem>
                    <SelectItem value="slide-down">下滑</SelectItem>
                    <SelectItem value="blur-fade">模糊淡入</SelectItem>
                    <SelectItem value="glitch">故障风</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-sm font-medium mb-1 block">
                  分辨率
                </label>
                <Select value={createResolution} onValueChange={setCreateResolution}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {RESOLUTION_OPTIONS.map((r: string) => (
                      <SelectItem key={r} value={r}>
                        {r}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-sm font-medium mb-1 block">
                  调色预设
                </label>
                <Select value={createColorPreset} onValueChange={setCreateColorPreset}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">原色</SelectItem>
                    <SelectItem value="vivid">鲜艳（推荐）</SelectItem>
                    <SelectItem value="warm">暖调</SelectItem>
                    <SelectItem value="cool">冷调</SelectItem>
                    <SelectItem value="cinema">电影感</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-center justify-between">
                <label className="text-sm font-medium">Ken Burns 镜头运动</label>
                <button
                  type="button"
                  onClick={() => setCreateEnableKenBurns(!createEnableKenBurns)}
                  className={`w-11 h-6 rounded-full transition-colors relative ${
                    createEnableKenBurns ? 'bg-primary' : 'bg-border'
                  }`}
                >
                  <span
                    className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${
                      createEnableKenBurns ? 'translate-x-5' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>
              <div className="flex items-center justify-between">
                <label className="text-sm font-medium">显示卖点贴纸</label>
                <button
                  type="button"
                  onClick={() => setCreateShowStickers(!createShowStickers)}
                  className={`w-11 h-6 rounded-full transition-colors relative ${
                    createShowStickers ? 'bg-primary' : 'bg-border'
                  }`}
                >
                  <span
                    className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${
                      createShowStickers ? 'translate-x-5' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>
              <div className="flex items-center justify-between">
                <label className="text-sm font-medium">进度条</label>
                <button
                  type="button"
                  onClick={() => setCreateShowProgressBar(!createShowProgressBar)}
                  className={`w-11 h-6 rounded-full transition-colors relative ${
                    createShowProgressBar ? 'bg-primary' : 'bg-border'
                  }`}
                >
                  <span
                    className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${
                      createShowProgressBar ? 'translate-x-5' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>
              <div className="flex items-center justify-between">
                <label className="text-sm font-medium">品牌角标</label>
                <button
                  type="button"
                  onClick={() => setCreateShowBrandWatermark(!createShowBrandWatermark)}
                  className={`w-11 h-6 rounded-full transition-colors relative ${
                    createShowBrandWatermark ? 'bg-primary' : 'bg-border'
                  }`}
                >
                  <span
                    className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${
                      createShowBrandWatermark ? 'translate-x-5' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>
            </div>
            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => setCreateDialogOpen(false)}
              >
                取消
              </Button>
              <Button
                onClick={handleCreateSubmit}
                disabled={createMutation.isPending}
              >
                {createMutation.isPending && (
                  <Loader2 className="w-4 h-4 mr-1 animate-spin" />
                )}
                创建任务
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      {/* 状态 Tab 快速筛选 */}
      <div className="mb-6">
        <Tabs value={activeTab} onValueChange={handleTabChange}>
          <TabsList className="bg-transparent p-0 h-auto gap-1 border-b border-border w-full justify-start rounded-none">
            <TabsTrigger
              value="all"
              className="data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:text-foreground data-[state=active]:border-b-2 data-[state=active]:border-primary rounded-none px-4 py-2.5 text-sm font-medium relative -mb-px"
            >
              全部
            </TabsTrigger>
            <TabsTrigger
              value="draft"
              className="data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:text-foreground data-[state=active]:border-b-2 data-[state=active]:border-primary rounded-none px-4 py-2.5 text-sm font-medium relative -mb-px"
            >
              草稿
            </TabsTrigger>
            <TabsTrigger
              value="succeeded"
              className="data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:text-foreground data-[state=active]:border-b-2 data-[state=active]:border-primary rounded-none px-4 py-2.5 text-sm font-medium relative -mb-px"
            >
              已完成
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {/* 筛选区 */}
      <div className="mb-6 p-4 md:p-5 rounded-lg border border-border bg-card">
        <div className="flex flex-col md:flex-row md:items-end gap-3 md:gap-4">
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
              状态细分
            </label>
            <Select value={status} onValueChange={handleStatusChange}>
              <SelectTrigger>
                <SelectValue placeholder={activeTab === 'all' ? '全部状态' : '当前Tab'} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="">{activeTab === 'all' ? '全部状态' : '仅当前Tab'}</SelectItem>
                {FINAL_VIDEO_STATUSES.filter((s: FinalVideoStatus) => {
                  if (activeTab === 'draft') return s === 'draft';
                  if (activeTab === 'succeeded') return s === 'succeeded';
                  return true;
                }).map((s: FinalVideoStatus) => (
                  <SelectItem key={s} value={s}>
                    {FINAL_VIDEO_STATUS_LABELS[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="w-full md:w-40">
            <label className="text-xs text-muted-foreground mb-1 block">
              产品编号
            </label>
            <Input
              type="text"
              placeholder="产品编号"
              value={productCode}
              onChange={handleProductCodeChange}
            />
          </div>
          <div className="w-full md:w-40">
            <label className="text-xs text-muted-foreground mb-1 block">
              脚本编号
            </label>
            <Input
              type="text"
              placeholder="脚本编号"
              value={scriptCode}
              onChange={handleScriptCodeChange}
            />
          </div>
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
        </div>
        {hasNonTerminal && (
          <div className="mt-3 text-xs text-muted-foreground flex items-center gap-2">
            <span className="inline-block w-2 h-2 rounded-full bg-blue-500 animate-pulse" />
            存在进行中的任务，每 15 秒自动刷新
          </div>
        )}
      </div>

      {/* 错误状态：有旧数据时顶部提示 + 保留列表展示 */}
      {hasStaleData && (
        <Alert variant="destructive" className="mb-4">
          <AlertCircle className="size-4" />
          <AlertDescription className="flex items-center justify-between gap-4">
            <span>
              数据加载失败，当前显示的可能是过期数据
            </span>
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
      {isError && items.length === 0 && (
        <QueryErrorState
          error={error}
          onRetry={handleRefresh}
          title="加载失败"
        />
      )}

      {/* 空状态 */}
      {isEmpty && (
        <Empty className="min-h-[400px]">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Film className="w-6 h-6" />
            </EmptyMedia>
            <EmptyTitle>
              {isDraftTab ? '暂无草稿' : isSucceededTab ? '暂无已完成成片' : '暂无成片任务'}
            </EmptyTitle>
            <EmptyDescription>
              {isDraftTab
                ? '还没有保存的剪辑草稿，开始制作视频后会自动保存'
                : isSucceededTab
                  ? '还没有已完成的成片任务'
                  : '还没有成片任务，创建第一个成片任务吧'}
            </EmptyDescription>
          </EmptyHeader>
          {!isDraftTab && (
            <EmptyContent>
              <Button onClick={() => setCreateDialogOpen(true)}>
                新建成片任务
              </Button>
            </EmptyContent>
          )}
        </Empty>
      )}

      {/* 列表区 - 桌面端表格 */}
      {!isEmpty && (
        <>
          {/* 桌面端表格 */}
          <div className="hidden md:block rounded-lg border border-border bg-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/30 text-left text-xs text-muted-foreground">
                    <th className="w-10 p-3"></th>
                    <th className="p-3 font-medium">任务编号</th>
                    <th className="p-3 font-medium">产品</th>
                    <th className="p-3 font-medium">脚本</th>
                    <th className="p-3 font-medium">人物</th>
                    <th className="p-3 font-medium">状态</th>
                    <th className="p-3 font-medium">自查</th>
                    <th className="p-3 font-medium">总镜数</th>
                    <th className="p-3 font-medium">分辨率</th>
                    <th className="p-3 font-medium">时长</th>
                    <th className="p-3 font-medium">大小</th>
                    <th className="p-3 font-medium">创建时间</th>
                    <th className="p-3 font-medium text-right">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item: FinalVideo) => {
                    const expanded = expandedIds.has(item.id);
                    const isDraftRow = item.status === 'draft';
                    return (
                      <React.Fragment key={item.id}>
                        <tr className={`border-b border-border hover:bg-muted/20 transition-colors ${isDraftRow ? 'bg-amber-500/5' : ''}`}>
                          <td className="p-3">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7"
                              onClick={() => toggleExpand(item.id)}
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
                          <td className="p-3 font-mono text-xs">
                            {item.taskNo}
                          </td>
                          <td className="p-3">{item.productName}</td>
                          <td className="p-3">
                            {item.scriptName ||
                              (item.productName
                                ? `${item.productName}·直连出片`
                                : '未命名任务')}
                          </td>
                          <td className="p-3">
                            {item.characterName || '—'}
                          </td>
                          <td className="p-3">
                            <StatusBadge status={item.status} />
                          </td>
                          <td className="p-3">
                            <ConsistencyCheckScore check={item.lastConsistencyCheck} />
                          </td>
                          <td className="p-3 text-muted-foreground">
                            {item.totalShots}
                          </td>
                          <td className="p-3 text-muted-foreground">
                            {item.resolution}
                          </td>
                          <td className="p-3 text-muted-foreground">
                            {item.duration || '—'}
                          </td>
                          <td className="p-3 text-muted-foreground text-xs">
                            {formatFileSize(item.fileSize)}
                          </td>
                          <td className="p-3 text-xs text-muted-foreground">
                            {formatDateTime(item.createdAt)}
                          </td>
                          <td className="p-3 text-right">
                            <div className="inline-flex gap-1">
                              {canDownload(item) && (
                                <UniversalLink
                                  to={item.resultUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  download
                                >
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    aria-label="下载成片"
                                  >
                                    <Download className="w-3 h-3" />
                                    下载
                                  </Button>
                                </UniversalLink>
                              )}
                              {canCancel(item) && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() =>
                                    cancelMutation.mutate(item.id)
                                  }
                                  disabled={cancelMutation.isPending}
                                  aria-label="取消任务"
                                >
                                  <XCircle className="w-3 h-3" />
                                  取消
                                </Button>
                              )}
                              {canRetry(item) && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() =>
                                    retryMutation.mutate(item.id)
                                  }
                                  disabled={retryMutation.isPending}
                                  aria-label="重试任务"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  重试
                                </Button>
                              )}
                              {['succeeded', 'failed', 'canceled'].includes(item.status) && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={async () => {
                                    if (
                                      await showConfirm('仅删除成片任务记录，已生成的成片保留，相关引用将置空，此操作不可撤销。')
                                    ) {
                                      removeMutation.mutate(item.id);
                                    }
                                  }}
                                  disabled={removeMutation.isPending}
                                  aria-label="删除任务"
                                >
                                  <XCircle className="w-3 h-3" />
                                  删除
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                        {expanded && (
                          <tr>
                            <td colSpan={12}>
                              {renderExpandedDetail(item)}
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* 移动端卡片 */}
          <div className="md:hidden space-y-3">
            {items.map((item: FinalVideo) => {
              const expanded = expandedIds.has(item.id);
              const isDraftRow = item.status === 'draft';
              return (
                <div
                  key={item.id}
                  className={`rounded-lg border border-border bg-card overflow-hidden ${isDraftRow ? 'ring-1 ring-amber-500/20' : ''}`}
                >
                  <div
                    className="p-4 cursor-pointer"
                    onClick={() => toggleExpand(item.id)}
                  >
                    <div className="flex items-start justify-between gap-3 mb-2">
                      <div className="font-mono text-xs text-muted-foreground">
                        {item.taskNo}
                      </div>
                      <div className="flex items-center gap-2">
                        <ConsistencyCheckScore check={item.lastConsistencyCheck} size="sm" />
                        <StatusBadge status={item.status} />
                      </div>
                    </div>
                    <div className="text-sm font-medium mb-1">
                      {item.productName}
                    </div>
                    <div className="text-xs text-muted-foreground mb-1">
                      脚本：
                      {item.scriptName ||
                        (item.productName
                          ? `${item.productName}·直连出片`
                          : '未命名任务')}
                    </div>
                    <div className="text-xs text-muted-foreground mb-3">
                      {item.totalShots} 镜 / {item.resolution} /{' '}
                      {item.duration || '—'}
                    </div>
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>{formatFileSize(item.fileSize)}</span>
                      <span>{formatDateTime(item.createdAt)}</span>
                    </div>
                    <div className="mt-2 flex justify-end">
                      {expanded ? (
                        <ChevronUp className="w-4 h-4 text-muted-foreground" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-muted-foreground" />
                      )}
                    </div>
                  </div>
                  {expanded && renderExpandedDetail(item)}
                  <div className="p-3 border-t border-border flex gap-2 justify-end bg-muted/20 flex-wrap">
                    {canDownload(item) && (
                      <UniversalLink
                        to={item.resultUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        download
                      >
                        <Button variant="outline" size="sm">
                          <Download className="w-3 h-3 mr-1" />
                          下载
                        </Button>
                      </UniversalLink>
                    )}
                    {canCancel(item) && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => cancelMutation.mutate(item.id)}
                        disabled={cancelMutation.isPending}
                      >
                        <XCircle className="w-3 h-3 mr-1" />
                        取消
                      </Button>
                    )}
                    {canRetry(item) && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => retryMutation.mutate(item.id)}
                        disabled={retryMutation.isPending}
                      >
                        <RotateCcw className="w-3 h-3 mr-1" />
                        重试
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* 分页 */}
          {total > 0 && (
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
    </div>
  );
};

export default FinalVideosPage;
