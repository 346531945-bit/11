import React, { useState, useMemo, useRef } from 'react';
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
  Upload,
  Search,
  Play,
  RefreshCw,
  Trash2,
  FileText,
  AlertCircle,
  PlayCircle,
} from 'lucide-react';
import { Button } from '@client/src/components/ui/button';
import { Input } from '@client/src/components/ui/input';
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from '@client/src/components/ui/select';
import { Badge } from '@client/src/components/ui/badge';
import { Checkbox } from '@client/src/components/ui/checkbox';
import { Skeleton } from '@client/src/components/ui/skeleton';
import {
  Card,
  CardContent,
} from '@client/src/components/ui/card';
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
  EmptyContent,
  EmptyMedia,
} from '@client/src/components/ui/empty';
import ConfirmDialog from '@client/src/components/ui/ConfirmDialog';
import {
  creativeTracking,
} from '@client/src/api';
import type { CreativeTrackingModelOverrides } from '@client/src/api/creative-tracking';
import { useTaskModelSelector } from '@client/src/hooks/useTaskModelSelector';
import {
  CREATOR_PLATFORMS,
  CREATOR_PLATFORM_LABELS,
  CREATIVE_ANALYSIS_STATUSES,
  CREATIVE_ANALYSIS_STATUS_LABELS,
  CREATIVE_SCRIPT_STATUSES,
  CREATIVE_SCRIPT_STATUS_LABELS,
  CREATIVE_CONTENT_TYPE_LABELS,
} from '@shared/api.interface';
import type {
  CreativeVideo,
  CreativeAnalysisStatus,
  CreativeScriptStatus,
  ImportResult,
  CreatorAccount,
} from '@shared/api.interface';
import ImportDialog from './ImportDialog';
import VideoDetailDrawer from './VideoDetailDrawer';
import { useNavigate } from 'react-router-dom';

const PAGE_SIZE = 10;

const analysisVariant = (
  status: CreativeAnalysisStatus,
): 'success' | 'destructive' | 'info' | 'muted' | 'warning' => {
  switch (status) {
    case 'succeeded':
      return 'success';
    case 'failed':
      return 'destructive';
    case 'analyzing':
      return 'info';
    case 'pending':
      return 'muted';
    case 'skipped':
      return 'warning';
  }
};

const scriptVariant = (
  status: CreativeScriptStatus,
): 'success' | 'destructive' | 'info' | 'muted' => {
  switch (status) {
    case 'succeeded':
      return 'success';
    case 'failed':
      return 'destructive';
    case 'generating':
      return 'info';
    case 'none':
      return 'muted';
  }
};

const VideosTab: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [creatorId, setCreatorId] = useState('');
  const [analysisStatus, setAnalysisStatus] = useState('');
  const [scriptStatus, setScriptStatus] = useState('');
  const [batchDate, setBatchDate] = useState('');
  const [keyword, setKeyword] = useState('');
  const [keywordInput, setKeywordInput] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [videoUnderstandingModel, setVideoUnderstandingModel] = useState<string>('');
  const [scriptGenerationModel, setScriptGenerationModel] = useState<string>('');
  const [importOpen, setImportOpen] = useState(false);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [detailVideoId, setDetailVideoId] = useState<string | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  // 模型选择
  const {
    options: videoUnderstandingOptions,
    primaryModel: videoUnderstandingPrimary,
    primaryLabel: videoUnderstandingPrimaryLabel,
    isLoading: videoUnderstandingLoading,
  } = useTaskModelSelector('video_understanding_creative_tracking');
  const {
    options: scriptGenerationOptions,
    primaryModel: scriptGenerationPrimary,
    primaryLabel: scriptGenerationPrimaryLabel,
    isLoading: scriptGenerationLoading,
  } = useTaskModelSelector('text_creative_tracking_analysis');
  const {
    primaryModel: asrPrimary,
    primaryLabel: asrPrimaryLabel,
    isLoading: asrLoading,
  } = useTaskModelSelector('asr_creative_tracking');

  const buildModelOverrides = (): CreativeTrackingModelOverrides | undefined => {
    const overrides: CreativeTrackingModelOverrides = {};
    if (videoUnderstandingModel) overrides.videoUnderstanding = videoUnderstandingModel;
    if (scriptGenerationModel) overrides.scriptGeneration = scriptGenerationModel;
    return Object.keys(overrides).length > 0 ? overrides : undefined;
  };

  // 本地上传状态
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadVideoDuration, setUploadVideoDuration] = useState<number>(0);
  const [uploadPlatform, setUploadPlatform] = useState('douyin');
  const [uploadPlatformVideoId, setUploadPlatformVideoId] = useState('');
  const [uploadCreatorAccountId, setUploadCreatorAccountId] = useState('');

  // 博主列表用于筛选下拉
  const { data: creatorsData } = useQuery({
    queryKey: ['creativeTrackingCreatorsAll'],
    queryFn: () =>
      creativeTracking.getCreators({ page: 1, pageSize: 100 }),
    staleTime: 60 * 1000,
  });

  const creators: CreatorAccount[] = creatorsData?.items ?? [];

  const queryParams = useMemo(() => {
    const params: Record<string, unknown> = {
      page,
      pageSize: PAGE_SIZE,
    };
    if (creatorId) params.creatorId = creatorId;
    if (analysisStatus) params.analysisStatus = analysisStatus;
    if (scriptStatus) params.scriptStatus = scriptStatus;
    if (batchDate) params.batchDate = batchDate;
    if (keyword) params.keyword = keyword;
    return params;
  }, [page, creatorId, analysisStatus, scriptStatus, batchDate, keyword]);

  const { data, isLoading, isError, error, refetch, isPlaceholderData } = useQuery({
    queryKey: ['creativeTrackingVideos', queryParams],
    queryFn: () =>
      creativeTracking.getVideos({
        page,
        pageSize: PAGE_SIZE,
        creatorId: creatorId || undefined,
        analysisStatus:
          (analysisStatus as CreativeAnalysisStatus) || undefined,
        scriptStatus: (scriptStatus as CreativeScriptStatus) || undefined,
        batchDate: batchDate || undefined,
        keyword: keyword || undefined,
      }),
    placeholderData: keepPreviousData,
  });

  const items: CreativeVideo[] = data?.items ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const hasStaleData = isError && items.length > 0;

  const invalidateList = () => {
    void queryClient.invalidateQueries({
      queryKey: ['creativeTrackingVideos'],
    });
    void queryClient.invalidateQueries({
      queryKey: ['creativeTrackingRuns'],
    });
  };

  // 本地上传
  const uploadMutation = useMutation({
    mutationFn: () => {
      if (!uploadFile) return Promise.reject(new Error('请选择文件'));
      return creativeTracking.uploadLocalVideo(
        uploadFile,
        uploadPlatform,
        uploadPlatformVideoId,
        uploadCreatorAccountId || undefined,
        uploadVideoDuration > 0 ? uploadVideoDuration : undefined,
      );
    },
    onSuccess: () => {
      toast.success('视频上传成功，已加入待分析队列');
      setUploadFile(null);
      setUploadPlatformVideoId('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      invalidateList();
    },
    onError: (error: unknown) => {
      toast.error(getApiErrorMessage(error, '上传失败'));
      logger.error('本地上传视频失败', error);
    },
    retry: false,
  });

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // 格式校验
    if (!file.type.startsWith('video/')) {
      toast.error('请选择视频文件');
      e.target.value = '';
      return;
    }

    // 大小校验（默认上限 200MB，浏览器环境限制，仅做基础校验）
    const maxSize = 200 * 1024 * 1024;
    if (file.size > maxSize) {
      toast.error('视频大小不能超过 200MB');
      e.target.value = '';
      return;
    }

    setUploadFile(file);

    // 预读视频时长，上传时一并提交（线上无 ffprobe 时兜底）
    const url = URL.createObjectURL(file);
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.src = url;
    v.onloadedmetadata = () => {
      const d = v.duration;
      if (isFinite(d) && d > 0) {
        setUploadVideoDuration(Math.round(d * 100) / 100);
      }
      URL.revokeObjectURL(url);
    };
    v.onerror = () => {
      setUploadVideoDuration(0);
      URL.revokeObjectURL(url);
    };
  };

  const handleUpload = () => {
    if (!uploadFile) {
      toast.error('请先选择视频文件');
      return;
    }
    if (!uploadPlatformVideoId.trim()) {
      toast.error('请填写视频编号');
      return;
    }
    uploadMutation.mutate();
  };

  // 手动运行批次
  const runDailyMutation = useMutation({
    mutationFn: () => creativeTracking.triggerRunDaily(),
    onSuccess: (run) => {
      toast.success(`已启动当日批次（状态：${run.status}）`);
      invalidateList();
    },
    onError: (error: unknown) => {
      toast.error(getApiErrorMessage(error, '启动批次失败'));
      logger.error('启动每日批次失败', error);
    },
    retry: false,
  });

  // 导入
  const importMutation = useMutation({
    mutationFn: (body: Parameters<typeof creativeTracking.importVideos>[0]) =>
      creativeTracking.importVideos(body),
    onSuccess: (result: ImportResult) => {
      setImportResult(result);
      toast.success(
        `导入完成：成功 ${result.imported} 条，跳过 ${result.skipped} 条，失败 ${result.failed} 条`,
      );
      invalidateList();
    },
    onError: (error: unknown) => {
      toast.error(getApiErrorMessage(error, '导入视频失败'));
      logger.error('导入视频失败', error);
    },
    retry: false,
  });

  // 单条分析
  const analyzeMutation = useMutation({
    mutationFn: (id: string) =>
      creativeTracking.analyzeVideo(id, buildModelOverrides()),
    onSuccess: () => {
      toast.success('已开始分析');
      invalidateList();
      void queryClient.invalidateQueries({
        queryKey: ['creativeTrackingVideo'],
      });
    },
    onError: (error: unknown) => {
      toast.error(getApiErrorMessage(error, '启动分析失败'));
      logger.error('启动视频分析失败', error);
    },
    retry: false,
  });

  // 批量分析
  const batchAnalyzeMutation = useMutation({
    mutationFn: (ids: string[]) =>
      creativeTracking.batchAnalyzeVideos(ids, buildModelOverrides()),
    onSuccess: (r) => {
      toast.success(`已触发 ${r.triggered} 条视频分析`);
      setSelectedIds(new Set());
      invalidateList();
    },
    onError: (error: unknown) => {
      toast.error(getApiErrorMessage(error, '批量分析失败'));
      logger.error('批量分析失败', error);
    },
    retry: false,
  });

  // 重试
  const retryMutation = useMutation({
    mutationFn: (id: string) => creativeTracking.retryVideo(id),
    onSuccess: () => {
      toast.success('已重新触发');
      invalidateList();
    },
    onError: (error: unknown) => {
      toast.error(getApiErrorMessage(error, '重试失败'));
      logger.error('重试视频分析失败', error);
    },
    retry: false,
  });

  // 删除
  const deleteMutation = useMutation({
    mutationFn: (id: string) => creativeTracking.deleteVideo(id),
    onSuccess: () => {
      toast.success('视频已删除');
      setDeleteId(null);
      invalidateList();
    },
    onError: (error: unknown) => {
      toast.error(getApiErrorMessage(error, '删除失败'));
      logger.error('删除视频失败', error);
    },
    retry: false,
  });

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setKeyword(keywordInput.trim());
    setPage(1);
  };

  const handleOpenImport = () => {
    setImportResult(null);
    setImportOpen(true);
  };

  const handleImport = async (params: {
    urls: string[];
    creatorId?: string;
    platform?: Parameters<typeof creativeTracking.importVideos>[0]['platform'];
  }): Promise<ImportResult> => {
    return importMutation.mutateAsync(params);
  };

  const handleOpenDetail = (id: string) => {
    setDetailVideoId(id);
    setDetailOpen(true);
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === items.length && items.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(items.map((v) => v.id)));
    }
  };

  const handleBatchAnalyze = () => {
    if (selectedIds.size === 0) return;
    batchAnalyzeMutation.mutate(Array.from(selectedIds));
  };

  const pendingOrFailedCount = useMemo(() => {
    return Array.from(selectedIds).filter((id) => {
      const v = items.find((item) => item.id === id);
      return v && (v.analysisStatus === 'pending' || v.analysisStatus === 'failed');
    }).length;
  }, [selectedIds, items]);

  return (
    <div className="space-y-6">
      {/* 上传本地视频 */}
      <Card className="shadow-sm">
        <CardContent className="p-4">
          <h3 className="text-base font-semibold mb-3 flex items-center gap-2">
            <Upload className="w-4 h-4" />
            上传本地视频
          </h3>
          <div className="flex flex-col md:flex-row flex-wrap items-start md:items-end gap-3">
            <div className="flex-1 min-w-[200px]">
              <label className="text-xs text-muted-foreground mb-1 block">
                视频文件
              </label>
              <Input
                ref={fileInputRef}
                type="file"
                accept="video/*"
                onChange={handleFileSelect}
                className="text-xs"
              />
              {uploadFile && (
                <p className="text-xs text-muted-foreground mt-1">
                  已选择：{uploadFile.name}（
                  {(uploadFile.size / 1024 / 1024).toFixed(2)} MB）
                </p>
              )}
            </div>
            <div className="w-[140px]">
              <label className="text-xs text-muted-foreground mb-1 block">
                平台
              </label>
              <Select
                value={uploadPlatform}
                onValueChange={setUploadPlatform}
              >
                <SelectTrigger>
                  <SelectValue placeholder="选择平台" />
                </SelectTrigger>
                <SelectContent>
                  {CREATOR_PLATFORMS.map((p) => (
                    <SelectItem key={p} value={p}>
                      {CREATOR_PLATFORM_LABELS[p]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="w-[180px]">
              <label className="text-xs text-muted-foreground mb-1 block">
                视频编号
              </label>
              <Input
                value={uploadPlatformVideoId}
                onChange={(e) => setUploadPlatformVideoId(e.target.value)}
                placeholder="平台视频唯一ID"
                className="text-xs"
              />
            </div>
            <div className="w-[180px]">
              <label className="text-xs text-muted-foreground mb-1 block">
                关联博主（可选）
              </label>
              <Select
                value={uploadCreatorAccountId}
                onValueChange={setUploadCreatorAccountId}
              >
                <SelectTrigger>
                  <SelectValue placeholder="不关联" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">不关联</SelectItem>
                  {creators.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button
              onClick={handleUpload}
              disabled={uploadMutation.isPending || !uploadFile}
            >
              {uploadMutation.isPending ? (
                <>
                  <RefreshCw className="w-4 h-4 mr-2 animate-spin" />
                  上传中...
                </>
              ) : (
                <>
                  <Upload className="w-4 h-4 mr-2" />
                  上传
                </>
              )}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground mt-2">
            支持常见视频格式，单文件最大 200MB；上传后自动进入待分析队列
          </p>
        </CardContent>
      </Card>

      {/* 顶部操作栏 */}
      <Card className="shadow-sm">
        <CardContent className="p-4 flex flex-col md:flex-row items-start md:items-center gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={handleOpenImport}>
              <Upload className="w-4 h-4 mr-2" />
              导入视频
            </Button>
            <Button
              variant="secondary"
              onClick={handleBatchAnalyze}
              disabled={
                selectedIds.size === 0 ||
                pendingOrFailedCount === 0 ||
                batchAnalyzeMutation.isPending
              }
            >
              <Play className="w-4 h-4 mr-2" />
              批量分析
              {selectedIds.size > 0 && (
                <span className="ml-1 text-xs opacity-70">
                  （{selectedIds.size}）
                </span>
              )}
            </Button>
            <Button
              variant="outline"
              onClick={() => runDailyMutation.mutate()}
              disabled={runDailyMutation.isPending}
            >
              <PlayCircle className="w-4 h-4 mr-2" />
              手动运行批次
            </Button>
          </div>
          <div className="md:ml-auto text-xs text-muted-foreground">
            选中可批量分析待分析/失败的视频
          </div>
        </CardContent>
      </Card>

      {/* 模型配置 */}
      <Card className="shadow-sm">
        <CardContent className="p-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs text-muted-foreground block">
                视频理解模型
              </label>
              <Select
                value={videoUnderstandingModel}
                onValueChange={(value: string) =>
                  setVideoUnderstandingModel(value === '' ? '' : value)
                }
                disabled={videoUnderstandingLoading}
              >
                <SelectTrigger>
                  <SelectValue
                    placeholder={
                      videoUnderstandingLoading
                        ? '加载中...'
                        : `默认模型 · ${videoUnderstandingPrimaryLabel || videoUnderstandingPrimary}`
                    }
                  />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">使用默认模型</SelectItem>
                  {videoUnderstandingOptions.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                      {opt.isPrimary ? '（主）' : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs text-muted-foreground block">
                脚本生成模型
              </label>
              <Select
                value={scriptGenerationModel}
                onValueChange={(value: string) =>
                  setScriptGenerationModel(value === '' ? '' : value)
                }
                disabled={scriptGenerationLoading}
              >
                <SelectTrigger>
                  <SelectValue
                    placeholder={
                      scriptGenerationLoading
                        ? '加载中...'
                        : `默认模型 · ${scriptGenerationPrimaryLabel || scriptGenerationPrimary}`
                    }
                  />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">使用默认模型</SelectItem>
                  {scriptGenerationOptions.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                      {opt.isPrimary ? '（主）' : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs text-muted-foreground block">
                ASR 转写模型
              </label>
              <div className="px-3 py-2 rounded-md bg-secondary/50 border border-border text-xs text-foreground/80 truncate">
                {asrLoading ? '加载中...' : asrPrimaryLabel || asrPrimary || '未配置'}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 筛选栏 */}
      <Card className="shadow-sm">
        <CardContent className="p-4 flex flex-col md:flex-row flex-wrap items-start md:items-center gap-3">
          <Select value={creatorId} onValueChange={(v) => { setCreatorId(v); setPage(1); }}>
            <SelectTrigger className="w-[160px]">
              <SelectValue placeholder="全部博主" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="">全部博主</SelectItem>
              {creators.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={analysisStatus}
            onValueChange={(v) => {
              setAnalysisStatus(v);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-[140px]">
              <SelectValue placeholder="分析状态" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="">全部状态</SelectItem>
              {CREATIVE_ANALYSIS_STATUSES.map((s) => (
                <SelectItem key={s} value={s}>
                  {CREATIVE_ANALYSIS_STATUS_LABELS[s]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={scriptStatus}
            onValueChange={(v) => {
              setScriptStatus(v);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-[140px]">
              <SelectValue placeholder="脚本状态" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="">全部状态</SelectItem>
              {CREATIVE_SCRIPT_STATUSES.map((s) => (
                <SelectItem key={s} value={s}>
                  {CREATIVE_SCRIPT_STATUS_LABELS[s]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <div>
            <Input
              type="date"
              value={batchDate}
              onChange={(e) => {
                setBatchDate(e.target.value);
                setPage(1);
              }}
              className="w-[160px]"
            />
          </div>

          <form onSubmit={handleSearch} className="flex-1 max-w-xs ml-auto">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                value={keywordInput}
                onChange={(e) => setKeywordInput(e.target.value)}
                placeholder="搜索视频标题"
                className="pl-9"
              />
            </div>
          </form>
        </CardContent>
      </Card>

      {/* 错误状态：有旧数据时顶部提示 + 保留列表展示 */}
      {hasStaleData && (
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
      )}

      {/* 错误状态：无旧数据时展示完整错误态 */}
      {isError && items.length === 0 && (
        <QueryErrorState
          error={error}
          onRetry={() => refetch()}
          title="加载失败"
        />
      )}

      {/* 列表 */}
      {isLoading && items.length === 0 ? (
        <Card className="shadow-sm overflow-hidden">
          <div className="divide-y divide-border">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="p-4 flex items-center gap-4">
                <Skeleton className="h-4 w-4" />
                <Skeleton className="h-5 w-48 flex-1" />
                <Skeleton className="h-5 w-20" />
                <Skeleton className="h-5 w-16" />
                <Skeleton className="h-5 w-20" />
                <Skeleton className="h-5 w-20" />
                <Skeleton className="h-5 w-16" />
              </div>
            ))}
          </div>
        </Card>
      ) : items.length === 0 ? (
        <Card className="shadow-sm">
          <CardContent className="p-8">
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Upload />
                </EmptyMedia>
                <EmptyTitle>还没有采集视频</EmptyTitle>
              </EmptyHeader>
              <EmptyContent>
                <EmptyDescription>
                  点击「导入视频」开始采集爆款视频素材
                </EmptyDescription>
                <Button onClick={handleOpenImport} className="mt-2">
                  <Upload className="w-4 h-4 mr-2" />
                  导入视频
                </Button>
              </EmptyContent>
            </Empty>
          </CardContent>
        </Card>
      ) : (
        <>
          <Card className="shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-muted-foreground">
                  <tr>
                    <th className="w-10 px-4 py-3">
                      <Checkbox
                        checked={
                          items.length > 0 &&
                          selectedIds.size === items.length
                        }
                        onCheckedChange={toggleSelectAll}
                        aria-label="全选"
                      />
                    </th>
                    <th className="text-left font-medium px-4 py-3 min-w-[200px]">
                      视频标题
                    </th>
                    <th className="text-left font-medium px-4 py-3">博主</th>
                    <th className="text-left font-medium px-4 py-3">平台</th>
                    <th className="text-left font-medium px-4 py-3">类型</th>
                    <th className="text-left font-medium px-4 py-3">
                      分析状态
                    </th>
                    <th className="text-left font-medium px-4 py-3">
                      脚本状态
                    </th>
                    <th className="text-left font-medium px-4 py-3">
                      脚本数
                    </th>
                    <th className="text-left font-medium px-4 py-3">
                      批次日期
                    </th>
                    <th className="text-right font-medium px-4 py-3">
                      操作
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {items.map((video) => (
                    <tr key={video.id} className="hover:bg-muted/30">
                      <td className="px-4 py-3">
                        <Checkbox
                          checked={selectedIds.has(video.id)}
                          onCheckedChange={() => toggleSelect(video.id)}
                          aria-label={`选择 ${video.title}`}
                        />
                      </td>
                      <td className="px-4 py-3">
                        <button
                          onClick={() => handleOpenDetail(video.id)}
                          className="text-left text-foreground font-medium hover:text-primary transition-colors line-clamp-1 max-w-xs"
                          title={video.title}
                        >
                          {video.title || '未命名视频'}
                        </button>
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {video.creatorName || '—'}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {CREATOR_PLATFORM_LABELS[video.platform] ?? '—'}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant="secondary">
                          {CREATIVE_CONTENT_TYPE_LABELS[video.contentType]}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={analysisVariant(video.analysisStatus)}
                          title={video.errorMessage || undefined}
                        >
                          {CREATIVE_ANALYSIS_STATUS_LABELS[video.analysisStatus]}
                        </Badge>
                        {video.analysisStatus === 'failed' && video.errorMessage && (
                          <div
                            className="text-xs text-destructive mt-1 line-clamp-2 max-w-[200px]"
                            title={video.errorMessage}
                          >
                            {video.errorMessage}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={scriptVariant(video.scriptStatus)}
                          title={video.errorMessage || undefined}
                        >
                          {CREATIVE_SCRIPT_STATUS_LABELS[video.scriptStatus]}
                        </Badge>
                        {video.scriptStatus === 'failed' && video.errorMessage && (
                          <div
                            className="text-xs text-destructive mt-1 line-clamp-2 max-w-[200px]"
                            title={video.errorMessage}
                          >
                            {video.errorMessage}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {video.generatedScriptIds?.length || 0}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {video.batchDate || '-'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          {(video.analysisStatus === 'pending' ||
                            video.analysisStatus === 'failed') && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() =>
                                analyzeMutation.mutate(video.id)
                              }
                              disabled={analyzeMutation.isPending}
                              aria-label="分析视频"
                            >
                              <Play className="w-4 h-4" />
                            </Button>
                          )}
                          {video.analysisStatus === 'failed' && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => retryMutation.mutate(video.id)}
                              disabled={retryMutation.isPending}
                              aria-label="重试分析"
                            >
                              <RefreshCw className="w-4 h-4" />
                            </Button>
                          )}
                          {(video.generatedScriptIds ?? []).length > 0 && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() =>
                                navigate(
                                  `/scripts-v2?scriptId=${encodeURIComponent(video.generatedScriptIds[0])}`,
                                )
                              }
                              aria-label="在脚本库查看脚本"
                            >
                              <FileText className="w-4 h-4" />
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => handleOpenDetail(video.id)}
                            aria-label="查看详情"
                          >
                            <PlayCircle className="w-4 h-4" />
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setDeleteId(video.id)}
                            className="text-destructive hover:text-destructive"
                            aria-label="删除视频"
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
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
        </>
      )}

      {/* 导入弹窗 */}
      <ImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        creators={creators}
        onImport={handleImport}
        isImporting={importMutation.isPending}
        importResult={importResult}
      />

      {/* 详情抽屉 */}
      <VideoDetailDrawer
        open={detailOpen}
        onOpenChange={setDetailOpen}
        videoId={detailVideoId}
      />

      {/* 删除确认 */}
      <ConfirmDialog
        open={!!deleteId}
        title="删除视频"
        message="仅删除视频记录，相关引用将置空，已关联的脚本保留，此操作不可撤销。"
        confirmText="确认删除"
        onConfirm={() => deleteId && deleteMutation.mutate(deleteId)}
        onCancel={() => setDeleteId(null)}
        loading={deleteMutation.isPending}
      />
    </div>
  );
};

export default VideosTab;
