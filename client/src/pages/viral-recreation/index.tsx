import React, { useState, useEffect, useRef } from 'react';
import {
  Upload,
  Play,
  Wand2,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Video,
  FileText,
  Target,
  ShoppingBag,
  Languages,
  ArrowRight,
  RefreshCw,
  Check,
  Plus,
  Clock,
  History,
  Trash2,
  Settings,
  Globe,
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { logger } from '@lark-apaas/client-toolkit/logger';
import { getApiErrorMessage } from '@client/src/lib/api-error';
import { showConfirm } from '@lark-apaas/client-toolkit';
import { getDataloom } from '@lark-apaas/client-toolkit/dataloom';
import { getDefaultBucketId } from '@lark-apaas/client-toolkit/tools/storage';
import { useNavigate } from 'react-router-dom';
import PageHeader from '@client/src/components/ui/PageHeader';
import { Button } from '@client/src/components/ui/button';
import { Card, CardContent } from '@client/src/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@client/src/components/ui/select';
import { Image } from '@client/src/components/ui/image';
import Tag from '@client/src/components/ui/Tag';
import {
  viralRecreation,
} from '@client/src/api';
import type { ModelOverrides } from '@client/src/api/viral-recreation';
import { useTaskModelSelector } from '@client/src/hooks/useTaskModelSelector';
import type {
  ViralRecreationTask,
  MatchedProduct,
  BatchGenerateScriptItem,
} from '@shared/api.interface';
import { usePolling } from '@client/src/hooks/usePolling';
import {
  VIRAL_REC_STATUS_LABELS,
  VIRAL_REC_STAGE_LABELS,
  MARKET_LABELS,
  DEFAULT_MARKET,
  MARKETS,
} from '@shared/api.interface';
import type { Market } from '@shared/api.interface';

type Step = 1 | 2 | 3;

const STEPS = [
  { num: 1, title: '上传竞品视频' },
  { num: 2, '分析报告': '分析报告', title: '分析报告' },
  { num: 3, title: '生成脚本' },
];

const ViralRecreationPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [currentStep, setCurrentStep] = useState<Step>(1);
  const [taskId, setTaskId] = useState<string | null>(null);
  const [market, setMarket] = useState<Market>(DEFAULT_MARKET);
  const [isUploading, setIsUploading] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [isGeneratingScript, setIsGeneratingScript] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [pollingEnabled, setPollingEnabled] = useState<boolean>(false);

  const [modelOverrides, setModelOverrides] = useState<ModelOverrides>({});
  const [videoResolution, setVideoResolution] = useState<string>('720p');
  const {
    options: videoUnderstandingOptions,
    primaryModel: videoUnderstandingPrimary,
    primaryLabel: videoUnderstandingPrimaryLabel,
    isLoading: videoUnderstandingLoading,
  } = useTaskModelSelector('video_understanding_viral_recreation');
  const {
    options: scriptGenerationOptions,
    primaryModel: scriptGenerationPrimary,
    primaryLabel: scriptGenerationPrimaryLabel,
    isLoading: scriptGenerationLoading,
  } = useTaskModelSelector('text_viral_script_generate');
  const {
    primaryModel: asrPrimary,
    primaryLabel: asrPrimaryLabel,
    isLoading: asrLoading,
  } = useTaskModelSelector('asr_viral_recreation');
  const {
    options: videoGenerationOptions,
    primaryModel: videoGenerationPrimary,
    primaryLabel: videoGenerationPrimaryLabel,
    isLoading: videoGenerationLoading,
  } = useTaskModelSelector('video_generation_viral_recreation');

  const buildModelOverrides = (): ModelOverrides | undefined => {
    const overrides: ModelOverrides = {};
    if (modelOverrides.videoUnderstanding) overrides.videoUnderstanding = modelOverrides.videoUnderstanding;
    if (modelOverrides.scriptGeneration) overrides.scriptGeneration = modelOverrides.scriptGeneration;
    if (modelOverrides.videoGeneration) overrides.videoGeneration = modelOverrides.videoGeneration;
    return Object.keys(overrides).length > 0 ? overrides : undefined;
  };

  // 任务历史列表
  const {
    data: tasksData,
    isLoading: tasksLoading,
    refetch: refetchTasks,
  } = useQuery({
    queryKey: ['viralRecreationTasks'],
    queryFn: () => viralRecreation.getViralRecreationTasks(),
  });

  const historyTasks: ViralRecreationTask[] = tasksData?.items ?? [];

  const handleSelectTask = (id: string) => {
    setTaskId(id);
    setSelectedProductId(null);
    const t = historyTasks.find((task) => task.id === id);
    if (t) {
      if (t.status === 'succeeded') {
        setCurrentStep(3);
        setIsAnalyzing(false);
        setPollingEnabled(false);
      } else if (t.status === 'failed') {
        setCurrentStep(2);
        setIsAnalyzing(false);
        setPollingEnabled(false);
      } else if (t.status === 'running') {
        setCurrentStep(2);
        setIsAnalyzing(true);
        setPollingEnabled(true);
      taskPolling.reset();
      } else {
        // pending 等状态：停在 step2，不自动开始分析
        setCurrentStep(2);
        setIsAnalyzing(false);
        setPollingEnabled(false);
      }
    }
  };

  const handleNewTask = () => {
    setTaskId(null);
    setCurrentStep(1);
    setSelectedProductId(null);
    setIsAnalyzing(false);
    setPollingEnabled(false);
  };

  // 拉取任务详情
  const {
    data: task,
    refetch: refetchTask,
    isLoading: taskLoading,
  } = useQuery({
    queryKey: ['viralRecreation', taskId],
    queryFn: () => viralRecreation.getViralRecreationTask(taskId!),
    enabled: !!taskId,
    refetchInterval: false,
  });

  // 轮询任务状态（带退避和上限）
  const taskPolling = usePolling({
    fn: async () => {
      const result = await viralRecreation.getViralRecreationTask(taskId!);
      return result;
    },
    interval: 3000,
    enabled: pollingEnabled && !!taskId,
    maxRetries: 30,
    backoff: true,
    stopOnTerminal: true,
    isTerminal: (data) => data.status === 'succeeded' || data.status === 'failed',
    onSuccess: (data) => {
      // 将轮询结果同步到 query cache
      queryClient.setQueryData(['viralRecreation', taskId], data);
    },
    onError: (err: unknown) => {
      logger.error('爆款复刻任务轮询失败', err);
    },
  });

  // 自动停止轮询 & 自动流转步骤
  useEffect(() => {
    if (task && task.status === 'succeeded') {
      setPollingEnabled(false);
      setIsAnalyzing(false);
      const scripts = task.generatedScripts || [];
      if (scripts.length > 0 && !selectedProductId) {
        setSelectedProductId(scripts[0].productId);
      }
      setCurrentStep(3);
    } else if (task && task.status === 'failed') {
      setPollingEnabled(false);
      setIsAnalyzing(false);
      setCurrentStep(2);
    }
    // 从任务记录同步市场选择（analysis_structure.market 软字段）
    if (task?.analysisStructure) {
      const raw = task.analysisStructure as unknown as Record<string, unknown>;
      if (raw.market && typeof raw.market === 'string') {
        const m = raw.market as Market;
        if (MARKETS.includes(m)) {
          setMarket(m);
        }
      }
    }
  }, [task, selectedProductId]);

  // 创建任务
  const createMutation = useMutation({
    mutationFn: (body: { videoUrl?: string; videoFilePath?: string; market?: string; duration?: number }) =>
      viralRecreation.createViralRecreationTask(body),
    onSuccess: (data: ViralRecreationTask) => {
      setTaskId(data.id);
      logger.info('爆款复刻任务创建成功', data.id);
      void queryClient.invalidateQueries({ queryKey: ['viralRecreationTasks'] });
    },
    onError: (error: unknown) => {
      toast.error(getApiErrorMessage(error, '创建任务失败'));
      logger.error('创建爆款复刻任务失败', error);
    },
  });

  // 上传视频
  const handleFileUpload = async (file: File) => {
    if (!file) return;
    if (!file.type.startsWith('video/')) {
      toast.error('请上传视频文件');
      return;
    }
    if (file.size > 200 * 1024 * 1024) {
      toast.error('视频文件不能超过 200MB');
      return;
    }

    setIsUploading(true);

    try {
      // 预读视频时长（上传端兜底，避免线上无 ffprobe 时分析失败）
      let videoDuration = 0;
      try {
        const url = URL.createObjectURL(file);
        videoDuration = await new Promise<number>((resolve) => {
          const v = document.createElement('video');
          v.preload = 'metadata';
          v.src = url;
          v.onloadedmetadata = () => {
            const d = v.duration;
            if (isFinite(d) && d > 0) {
              resolve(Math.round(d * 100) / 100);
            } else {
              resolve(0);
            }
            URL.revokeObjectURL(url);
          };
          v.onerror = () => {
            resolve(0);
            URL.revokeObjectURL(url);
          };
        });
      } catch (metaErr) {
        logger.warn('读取视频元数据失败，跳过时长预填', metaErr);
      }

      const dataloom = await getDataloom();
      const bucketId = await getDefaultBucketId();
      const uploadResult = await dataloom
        .storage.from(bucketId)
        .uploadFile(file);
      if (uploadResult.error) {
        throw uploadResult.error;
      }

      const downloadUrl = uploadResult.data?.download_url || '';
      const filePath = uploadResult.data?.file_path || '';

      const taskData = await createMutation.mutateAsync({
        videoUrl: downloadUrl,
        videoFilePath: filePath,
        market,
        duration: videoDuration > 0 ? videoDuration : undefined,
      });

      toast.success('视频上传成功，开始分析...');
      setCurrentStep(2);
      setIsAnalyzing(true);
      setTimeout(() => {
        analyzeMutation.mutate(taskData.id);
      }, 300);
    } catch (error: unknown) {
      const msg =
        error instanceof Error ? error.message : '上传失败，请重试';
      toast.error(msg);
      logger.error('视频上传失败', error);
    } finally {
      setIsUploading(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
      handleFileUpload(files[0]);
    }
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
  };

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      handleFileUpload(files[0]);
    }
    e.target.value = '';
  };

  // 一键分析
  const analyzeMutation = useMutation({
    mutationFn: (id: string) =>
      viralRecreation.analyzeViralRecreation(id, buildModelOverrides()),
    onSuccess: () => {
      setIsAnalyzing(true);
      setPollingEnabled(true);
      taskPolling.reset();
      toast.info('已开始分析，请稍候...');
    },
    onError: (error: unknown) => {
      toast.error(getApiErrorMessage(error, '启动分析失败'));
      logger.error('启动分析失败', error);
    },
    retry: false,
  });

  const handleAnalyze = () => {
    if (!taskId) return;
    analyzeMutation.mutate(taskId);
  };

  // 生成脚本
  const generateScriptMutation = useMutation({
    mutationFn: (productId: string) =>
      viralRecreation.generateRecreationScript(
        taskId!,
        {
          productId,
          market,
          modelOverrides: buildModelOverrides(),
        },
      ),
    onSuccess: () => {
      setCurrentStep(3);
      queryClient.invalidateQueries({ queryKey: ['viralRecreation', taskId] });
      toast.success('脚本生成完成');
    },
    onError: (error: unknown) => {
      toast.error(getApiErrorMessage(error, '生成脚本失败'));
      logger.error('生成脚本失败', error);
    },
    retry: false,
    onSettled: () => {
      setIsGeneratingScript(false);
    },
  });

  // 选中产品时自动进入 step3（脚本已生成则直接展示，未生成则触发生成）
  const handleProductClick = (productId: string) => {
    setSelectedProductId(productId);
    setCurrentStep(3);
    const hasScript = generatedScripts.some(
      (s: BatchGenerateScriptItem) => s.productId === productId,
    );
    if (!hasScript && !isGeneratingScript) {
      setIsGeneratingScript(true);
      generateScriptMutation.mutate(productId);
    }
  };

  // 去视频生成
  const handleGoToFlow = () => {
    navigate('/flow');
  };

  // 一键生成视频任务
  const [isCreatingVideo, setIsCreatingVideo] = useState(false);
  const handleCreateVideo = async () => {
    if (!taskId || !currentScript) return;
    setIsCreatingVideo(true);
    try {
      await viralRecreation.createVideoFromRecreation(
        taskId,
        {
          productId: currentScript.productId,
          resolution: videoResolution,
          modelOverrides: buildModelOverrides(),
        },
      );
      toast.success('视频任务已创建');
      navigate('/flow?tab=tasks');
    } catch (error: unknown) {
      const msg =
        error instanceof Error ? error.message : '创建视频任务失败';
      toast.error(msg);
      logger.error('一键生成视频失败', error);
    } finally {
      setIsCreatingVideo(false);
    }
  };

  // 删除复刻任务
  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      viralRecreation.deleteViralRecreationTask(id),
    retry: false,
    onSuccess: (_, id) => {
      toast.success('删除成功');
      if (taskId === id) {
        setTaskId(null);
        setCurrentStep(1);
        setSelectedProductId(null);
        setIsAnalyzing(false);
        setPollingEnabled(false);
      }
      void queryClient.invalidateQueries({
        queryKey: ['viralRecreationTasks'],
      });
    },
    onError: (error: unknown) => {
      logger.error('删除复刻任务失败', error);
      toast.error(getApiErrorMessage(error, '删除失败'));
    },
  });

  const handleDeleteTask = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (
      await showConfirm(
        '仅删除该复刻任务记录，已生成的脚本、视频保留，相关引用将置空，此操作不可撤销。',
      )
    ) {
      deleteMutation.mutate(id);
    }
  };

  const statusLabel = task ? (VIRAL_REC_STATUS_LABELS[task.status] ?? '未知') : '';
  const stageLabel = task ? (VIRAL_REC_STAGE_LABELS[task.currentStage] ?? '未知') : '';

  const matchedProducts: MatchedProduct[] = task?.matchedProducts || [];
  const generatedScripts: BatchGenerateScriptItem[] =
    task?.generatedScripts || [];
  const currentScript = selectedProductId
    ? generatedScripts.find((s) => s.productId === selectedProductId)
    : generatedScripts[0];

  return (
    <div className="min-h-screen">
      <PageHeader
        title="爆款复刻视频"
        description="上传竞品视频 → AI 拆解结构 → 匹配产品 → 生成多语种脚本"
      />

      <div className="px-6 md:px-8 pb-12">
        <div className="flex flex-col lg:flex-row gap-6">
          {/* 左侧：任务历史列表 */}
          <aside className="w-full lg:w-80 xl:w-96 flex-shrink-0">
            <div className="bg-card border border-border rounded-2xl p-4 sticky top-4">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-base font-semibold tracking-tight flex items-center gap-2">
                  <History size={16} className="text-primary" />
                  历史任务
                </h3>
                <div className="flex items-center gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => refetchTasks()}
                    className="h-7 w-7 p-0"
                    aria-label="刷新历史任务"
                  >
                    <RefreshCw size={14} className={tasksLoading ? 'animate-spin' : ''} />
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleNewTask}
                    className="h-7"
                  >
                    <Plus size={14} className="mr-1" />
                    新建
                  </Button>
                </div>
              </div>

              <div className="space-y-2 max-h-[calc(100vh-200px)] overflow-y-auto pr-1">
                {tasksLoading && historyTasks.length === 0 ? (
                  <div className="text-center py-8 text-muted-foreground">
                    <Loader2 size={20} className="mx-auto mb-2 animate-spin" />
                    <p className="text-xs">加载中...</p>
                  </div>
                ) : historyTasks.length === 0 ? (
                  <div className="text-center py-8 text-muted-foreground">
                    <Clock size={20} className="mx-auto mb-2 opacity-50" />
                    <p className="text-xs">暂无历史任务</p>
                  </div>
                ) : (
                  historyTasks.map((t) => {
                    const isActive = taskId === t.id;
                    const statusLabel = VIRAL_REC_STATUS_LABELS[t.status] ?? '未知';
                    const isRunning = t.status === 'pending' || t.status === 'running';
                    const stageLabel = VIRAL_REC_STAGE_LABELS[t.currentStage] ?? '未知';
                    const dateStr = t.createdAt
                      ? new Date(t.createdAt).toLocaleString('zh-CN', {
                          month: '2-digit',
                          day: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : '';
                    return (
                      <div
                        key={t.id}
                        onClick={() => handleSelectTask(t.id)}
                        className={`rounded-lg border p-3 cursor-pointer transition-all hover:shadow-sm group ${
                          isActive
                            ? 'border-primary bg-primary/5 ring-1 ring-primary/20'
                            : 'border-border hover:border-primary/40 bg-card'
                        }`}
                      >
                        <div className="flex gap-3">
                          <div className="w-16 h-16 rounded-md bg-muted overflow-hidden flex-shrink-0 relative">
                            {t.videoUrl ? (
                              <video
                                src={t.videoUrl}
                                className="w-full h-full object-cover"
                                muted
                                playsInline
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-muted-foreground/50">
                                <Video size={18} />
                              </div>
                            )}
                            {isRunning && (
                              <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
                                <Loader2 size={18} className="text-white animate-spin" />
                              </div>
                            )}
                          </div>
                          <div className="flex-1 min-w-0 space-y-1">
                            <div className="flex items-center gap-1.5 justify-between">
                              <span
                                className={`text-xs font-medium px-1.5 py-0.5 rounded ${
                                  t.status === 'succeeded'
                                    ? 'bg-green-500/20 text-green-600'
                                    : t.status === 'failed'
                                      ? 'bg-red-500/20 text-red-600'
                                      : 'bg-blue-500/20 text-blue-600'
                                }`}
                              >
                                {statusLabel}
                              </span>
                              {(t.status === 'succeeded' || t.status === 'failed') && (
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-6 w-6"
                                  aria-label="删除复刻任务"
                                  onClick={(e) => handleDeleteTask(t.id, e)}
                                >
                                  <Trash2 className="w-3.5 h-3.5 text-muted-foreground hover:text-destructive" />
                                </Button>
                              )}
                            </div>
                            <p className="text-xs text-muted-foreground truncate">
                              {isRunning && t.currentStage
                                ? `${stageLabel} · ${t.stageProgress}%`
                                : t.analysisStructure?.overallStructure ||
                                  t.asrText?.slice(0, 30) ||
                                  '视频分析任务'}
                            </p>
                            <p className="text-xs text-muted-foreground/70 font-mono">
                              {dateStr}
                            </p>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </aside>

          {/* 右侧：当前任务详情 */}
          <main className="flex-1 min-w-0">
            {!taskId ? (
              <div className="space-y-6">
                {/* 上传引导 */}
                <div className="rounded-2xl border border-border bg-card/50 p-6">
                  <h2 className="text-xl font-semibold tracking-tight mb-2 flex items-center gap-2">
                    <Upload size={20} className="text-primary" />
                    新建爆款复刻任务
                  </h2>
                  <p className="text-sm text-muted-foreground mb-6">
                    上传竞品视频，AI 自动拆解结构并生成同款越南语带货脚本
                  </p>
                  <div
                    onDrop={handleDrop}
                    onDragOver={handleDragOver}
                    onDragEnter={handleDragEnter}
                    onDragLeave={handleDragLeave}
                    onClick={() =>
                      !isUploading && fileInputRef.current?.click()
                    }
                    className={`border-2 border-dashed rounded-xl p-12 text-center cursor-pointer transition-all ${
                      dragActive
                        ? 'border-primary bg-primary/5'
                        : 'border-border hover:border-primary/50 hover:bg-muted/30'
                    }`}
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="video/*"
                      className="hidden"
                      onChange={handleFileInput}
                    />
                    {isUploading ? (
                      <div className="space-y-3">
                        <Loader2
                          size={36}
                          className="mx-auto text-primary animate-spin"
                        />
                        <p className="text-sm font-medium">上传中...</p>
                        <div className="w-full max-w-xs mx-auto h-1.5 bg-border rounded-full overflow-hidden">
                          <div
                            className="h-full w-1/3 bg-primary animate-indeterminate"
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <Video
                          size={36}
                          className="mx-auto text-muted-foreground"
                        />
                        <div>
                          <p className="text-sm font-medium mb-1">
                            拖拽视频到此处，或点击上传
                          </p>
                          <p className="text-xs text-muted-foreground">
                            支持 MP4、MOV 等常见格式，最大 200MB
                          </p>
                        </div>
                        <Button size="sm" variant="default">
                          <Upload size={14} className="mr-1.5" />
                          选择视频
                        </Button>
                      </div>
                    )}
                  </div>
                </div>

                {tasksLoading && historyTasks.length === 0 && (
                  <div className="text-center py-12 text-muted-foreground">
                    <Loader2 size={32} className="mx-auto mb-3 animate-spin" />
                    <p className="text-sm">加载历史任务中...</p>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-6">
                {/* 步骤条 */}
                <div className="flex items-start w-full max-w-3xl mx-auto">
                  {STEPS.map((step, idx) => {
                    const isActive = currentStep === step.num;
                    const isCompleted = currentStep > step.num;
                    const isLast = idx === STEPS.length - 1;
                    return (
                      <div key={step.num} className="flex-1 flex items-start">
                        <div className="flex flex-col items-center gap-2 flex-1">
                          <div
                            className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold border-2 transition-colors ${
                              isActive
                                ? 'bg-primary text-primary-foreground border-primary'
                                : isCompleted
                                  ? 'bg-primary/20 text-primary border-primary/50'
                                  : 'bg-card text-muted-foreground border-border'
                            }`}
                          >
                            {isCompleted ? <Check size={18} /> : step.num}
                          </div>
                          <span
                            className={`text-xs whitespace-nowrap ${
                              isActive
                                ? 'text-foreground font-medium'
                                : isCompleted
                                  ? 'text-primary'
                                  : 'text-muted-foreground'
                            }`}
                          >
                            {step.title}
                          </span>
                        </div>
                        {!isLast && (
                          <div
                            className={`flex-1 h-0.5 mx-2 mt-5 ${
                              isCompleted ? 'bg-primary' : 'bg-border'
                            }`}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Step 1: 上传视频 */}
          <div
            className={`rounded-2xl border border-border bg-card/50 p-6 transition-all ${
              currentStep >= 1 ? 'opacity-100' : 'opacity-60'
            }`}
          >
            <h2 className="text-xl font-semibold tracking-tight mb-4 flex items-center gap-2">
              <Upload size={20} className="text-primary" />
              上传竞品视频
            </h2>

            {/* 市场选择 */}
            <div className="mb-6">
              <p className="text-sm font-medium text-foreground mb-3 flex items-center gap-1.5">
                <Globe size={14} className="text-muted-foreground" />
                目标市场
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
                {MARKETS.map((m: Market) => {
                  const isSelected = market === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMarket(m)}
                      className="text-left focus:outline-none"
                    >
                      <Card
                        className={`h-full transition-all cursor-pointer hover:shadow-sm ${
                          isSelected
                            ? 'ring-2 ring-primary border-primary'
                            : 'border-border hover:border-primary/50'
                        }`}
                      >
                        <CardContent className="p-3 flex flex-col items-center text-center gap-1.5">
                          <div
                            className={`w-8 h-8 rounded-full flex items-center justify-center ${
                              isSelected
                                ? 'bg-primary text-primary-foreground'
                                : 'bg-secondary text-muted-foreground'
                            }`}
                          >
                            <Globe className="w-4 h-4" />
                          </div>
                          <div>
                            <h4 className="text-xs font-medium text-foreground">
                              {MARKET_LABELS[m]}
                            </h4>
                            <p className="text-[10px] text-muted-foreground uppercase mt-0.5">
                              {m}
                            </p>
                          </div>
                        </CardContent>
                      </Card>
                    </button>
                  );
                })}
              </div>
            </div>

            {task?.videoUrl ? (
              <div className="space-y-4">
                <div className="aspect-video max-w-md rounded-lg overflow-hidden bg-black/5 relative">
                  <video
                    src={task.videoUrl}
                    controls
                    className="w-full h-full object-contain"
                  />
                </div>
                <p className="text-sm text-muted-foreground">
                  视频已上传，可继续下一步分析
                </p>
                <div className="flex gap-3">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isAnalyzing}
                  >
                    <RefreshCw size={14} className="mr-1.5" />
                    重新上传
                  </Button>
                </div>
              </div>
            ) : (
              <div
                onDrop={handleDrop}
                onDragOver={handleDragOver}
                onDragEnter={handleDragEnter}
                onDragLeave={handleDragLeave}
                onClick={() =>
                  !isUploading && fileInputRef.current?.click()
                }
                className={`border-2 border-dashed rounded-xl p-12 text-center cursor-pointer transition-all ${
                  dragActive
                    ? 'border-primary bg-primary/5'
                    : 'border-border hover:border-primary/50 hover:bg-muted/30'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="video/*"
                  className="hidden"
                  onChange={handleFileInput}
                />
                {isUploading ? (
                  <div className="space-y-3">
                    <Loader2
                      size={36}
                      className="mx-auto text-primary animate-spin"
                    />
                    <p className="text-sm font-medium">上传中...</p>
                    <div className="w-full max-w-xs mx-auto h-1.5 bg-border rounded-full overflow-hidden">
                      <div className="h-full w-1/3 bg-primary animate-indeterminate" />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <Video
                      size={36}
                      className="mx-auto text-muted-foreground"
                    />
                    <div>
                      <p className="text-sm font-medium mb-1">
                        拖拽视频到此处，或点击上传
                      </p>
                      <p className="text-xs text-muted-foreground">
                        支持 MP4、MOV 等常见格式，最大 200MB
                      </p>
                    </div>
                    <Button size="sm" variant="default">
                      <Upload size={14} className="mr-1.5" />
                      选择视频
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 模型配置 */}
          {taskId && task && (
            <div className="rounded-2xl border border-border bg-card/50 p-6 mb-6">
              <p className="text-xs font-medium text-muted-foreground flex items-center gap-1.5 mb-4">
                <Settings size={12} />
                模型配置（仅当次任务生效，不影响全局）
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs text-muted-foreground block">
                    视频理解模型
                  </label>
                  <Select
                    value={modelOverrides.videoUnderstanding ?? ''}
                    onValueChange={(value: string) =>
                      setModelOverrides((prev) => ({
                        ...prev,
                        videoUnderstanding: value || undefined,
                      }))
                    }
                    disabled={videoUnderstandingLoading}
                  >
                    <SelectTrigger>
                      <SelectValue
                        placeholder={
                          videoUnderstandingLoading
                            ? '加载中...'
                            : `默认 · ${videoUnderstandingPrimaryLabel || videoUnderstandingPrimary}`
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
                    value={modelOverrides.scriptGeneration ?? ''}
                    onValueChange={(value: string) =>
                      setModelOverrides((prev) => ({
                        ...prev,
                        scriptGeneration: value || undefined,
                      }))
                    }
                    disabled={scriptGenerationLoading}
                  >
                    <SelectTrigger>
                      <SelectValue
                        placeholder={
                          scriptGenerationLoading
                            ? '加载中...'
                            : `默认 · ${scriptGenerationPrimaryLabel || scriptGenerationPrimary}`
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
                    ASR 转写（只读）
                  </label>
                  <div className="px-3 py-2 rounded-md bg-secondary/50 border border-border text-xs text-foreground/80 truncate">
                    {asrLoading ? '加载中...' : asrPrimaryLabel || asrPrimary || '未配置'}
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs text-muted-foreground block">
                    出片分辨率
                  </label>
                  <Select value={videoResolution} onValueChange={setVideoResolution}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {['480p', '720p', '1080p'].map((res) => (
                        <SelectItem key={res} value={res}>{res}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs text-muted-foreground block">
                    出片视频模型
                  </label>
                  <Select
                    value={modelOverrides.videoGeneration ?? ''}
                    onValueChange={(value: string) =>
                      setModelOverrides((prev) => ({
                        ...prev,
                        videoGeneration: value || undefined,
                      }))
                    }
                    disabled={videoGenerationLoading}
                  >
                    <SelectTrigger>
                      <SelectValue
                        placeholder={
                          videoGenerationLoading
                            ? '加载中...'
                            : `默认 · ${videoGenerationPrimaryLabel || videoGenerationPrimary}`
                        }
                      />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="">使用默认模型</SelectItem>
                      {videoGenerationOptions.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value}>
                          {opt.label}
                          {opt.isPrimary ? '（主）' : ''}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
          )}

          {/* Step 2: 分析报告 */}
          <div
            className={`rounded-2xl border border-border bg-card/50 p-6 transition-all ${
              currentStep >= 2 ? 'opacity-100' : 'opacity-60'
            }`}
          >
            <h2 className="text-xl font-semibold tracking-tight mb-4 flex items-center gap-2">
              <FileText size={20} className="text-primary" />
              分析报告
            </h2>

            {!taskId || !task ? (
              <div className="text-center py-12 text-muted-foreground">
                <Sparkles size={32} className="mx-auto mb-3 opacity-50" />
                <p className="text-sm">请先上传视频</p>
              </div>
            ) : task.status === 'pending' || task.status === 'running' ? (
              <div className="text-center py-12 space-y-4">
                {isAnalyzing || task.status === 'running' ? (
                  <>
                    <Loader2
                      size={36}
                      className="mx-auto text-primary animate-spin"
                    />
                    <div>
                      <p className="text-sm font-medium">
                        正在分析：{stageLabel}
                      </p>
                      <p className="text-xs text-muted-foreground mt-1">
                        进度 {task.stageProgress}%
                      </p>
                    </div>
                    <div className="w-full max-w-md mx-auto h-1.5 bg-border rounded-full overflow-hidden">
                      <div
                        className="h-full bg-primary transition-all duration-500"
                        style={{ width: `${task.stageProgress}%` }}
                      />
                    </div>
                  </>
                ) : (
                  <>
                    <Wand2 size={32} className="mx-auto mb-2 text-primary/70" />
                    <p className="text-sm text-muted-foreground mb-4">
                      上传完成，点击下方按钮开始分析
                    </p>
                    <Button onClick={handleAnalyze} disabled={isAnalyzing}>
                      <Wand2 size={16} className="mr-2" />
                      一键分析视频
                    </Button>
                  </>
                )}
              </div>
            ) : task.status === 'failed' ? (
              <div className="text-center py-12 space-y-3">
                <AlertCircle
                  size={36}
                  className="mx-auto text-destructive"
                />
                <p className="text-sm font-medium">分析失败</p>
                <p className="text-xs text-muted-foreground max-w-md mx-auto">
                  {task.errorMessage}
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleAnalyze}
                  disabled={isAnalyzing}
                >
                  <RefreshCw size={14} className="mr-1.5" />
                  重新分析
                </Button>
              </div>
            ) : (
              task.status === 'succeeded' && (
                <div className="space-y-6">
                  {/* ASR 文本 */}
                  {task.asrText && (
                    <div className="space-y-2">
                      <h3 className="text-base font-medium flex items-center gap-2">
                        <Languages size={16} className="text-primary" />
                        口播原文（ASR）
                      </h3>
                      <div className="bg-muted/50 rounded-lg p-4 text-sm text-foreground/90 leading-relaxed max-h-40 overflow-y-auto">
                        {task.asrText}
                      </div>
                    </div>
                  )}

                  {/* 结构分析 */}
                  {task.analysisStructure && (
                    <div className="space-y-4">
                      <h3 className="text-base font-medium flex items-center gap-2">
                        <Target size={16} className="text-primary" />
                        结构化拆解
                      </h3>
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                        {[
                          { label: '开头钩子', value: task.analysisStructure.hookType },
                          { label: '整体结构', value: task.analysisStructure.overallStructure },
                          { label: '整体节奏', value: task.analysisStructure.pacing },
                          { label: '镜头数量', value: task.analysisStructure.shotCount },
                          { label: '镜头语言', value: task.analysisStructure.lensLanguage },
                          { label: '转场风格', value: task.analysisStructure.transitionStyle },
                          { label: 'BGM 风格', value: task.analysisStructure.bgmStyle },
                          { label: '口播风格', value: task.analysisStructure.dialogueStyle },
                          { label: '转化话术', value: task.analysisStructure.callToAction },
                          { label: '产品类目', value: task.analysisStructure.category },
                          { label: '目标市场', value: task.analysisStructure.targetMarket },
                          { label: '目标人群', value: task.analysisStructure.targetAudienceDesc },
                        ].map(
                          (item) =>
                            item.value && (
                              <div
                                key={item.label}
                                className="bg-muted/30 rounded-lg p-3 border border-border/50"
                              >
                                <p className="text-xs text-muted-foreground mb-1">
                                  {item.label}
                                </p>
                                <p className="text-sm font-medium line-clamp-2">
                                  {item.value}
                                </p>
                              </div>
                            ),
                        )}
                      </div>

                      {task.analysisStructure.sellingPoints &&
                        task.analysisStructure.sellingPoints.length > 0 && (
                          <div className="bg-muted/30 rounded-lg p-4 border border-border/50">
                            <p className="text-xs text-muted-foreground mb-2">
                              产品卖点
                            </p>
                            <div className="flex flex-wrap gap-2">
                              {task.analysisStructure.sellingPoints.map(
                                (sp: string, idx: number) => (
                                  <Tag key={idx} color="blue">
                                    {sp}
                                  </Tag>
                                ),
                              )}
                            </div>
                          </div>
                        )}

                      {task.analysisStructure.painPoints &&
                        task.analysisStructure.painPoints.length > 0 && (
                          <div className="bg-muted/30 rounded-lg p-4 border border-border/50">
                            <p className="text-xs text-muted-foreground mb-2">
                              痛点切入
                            </p>
                            <div className="flex flex-wrap gap-2">
                              {task.analysisStructure.painPoints.map(
                                (pp: string, idx: number) => (
                                  <Tag key={idx} color="red">
                                    {pp}
                                  </Tag>
                                ),
                              )}
                            </div>
                          </div>
                        )}

                      {task.analysisStructure.keyMoments &&
                        task.analysisStructure.keyMoments.length > 0 && (
                          <div className="bg-muted/30 rounded-lg p-4 border border-border/50">
                            <p className="text-xs text-muted-foreground mb-2">
                              关键时间点 / 节奏节点
                            </p>
                            <div className="flex flex-wrap gap-2">
                              {task.analysisStructure.keyMoments.map(
                                (km: string, idx: number) => (
                                  <Tag key={idx} color="yellow">
                                    {km}
                                  </Tag>
                                ),
                              )}
                            </div>
                          </div>
                        )}
                    </div>
                  )}

                  {/* 匹配产品 */}
                  {matchedProducts.length > 0 && (
                    <div className="space-y-3">
                      <h3 className="text-base font-medium flex items-center gap-2">
                        <ShoppingBag size={16} className="text-primary" />
                        匹配产品（点击选择）
                      </h3>
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                        {matchedProducts.slice(0, 6).map((product) => {
                          const isSelected =
                            selectedProductId === product.productId;
                          return (
                            <div
                              key={product.productId}
                              onClick={() => handleProductClick(product.productId)}
                              className={`rounded-xl border p-3 cursor-pointer transition-all hover:shadow-md ${
                                isSelected
                                  ? 'border-primary ring-2 ring-primary/20'
                                  : 'border-border hover:border-primary/40'
                              }`}
                            >
                              <div className="aspect-square rounded-md bg-muted overflow-hidden mb-3">
                                {product.thumbnail ? (
                                  <Image
                                    src={product.thumbnail}
                                    alt={product.productName}
                                    className="w-full h-full object-cover"
                                    width={200}
                                    height={200}
                                  />
                                ) : (
                                  <div className="w-full h-full flex items-center justify-center text-muted-foreground/50">
                                    <ShoppingBag size={24} />
                                  </div>
                                )}
                              </div>
                              <div className="space-y-1">
                                <div className="flex items-start justify-between gap-2">
                                  <p className="text-sm font-medium line-clamp-1">
                                    {product.productName}
                                  </p>
                                  {isSelected && (
                                    <CheckCircle2
                                      size={16}
                                      className="text-primary flex-shrink-0 mt-0.5"
                                    />
                                  )}
                                </div>
                                <p className="text-xs text-muted-foreground">
                                  {product.productCode} · {product.category}
                                </p>
                                <div className="flex items-center gap-1 pt-1">
                                  <Tag color="yellow">
                                    {product.matchScore} 分匹配
                                  </Tag>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <div className="pt-2 flex justify-between items-center">
                        <p className="text-xs text-muted-foreground">
                          分析已自动为 Top 3 匹配产品生成越南语脚本，点击产品卡片或下方按钮查看
                        </p>
                        <Button
                          onClick={() => {
                            if (selectedProductId) setCurrentStep(3);
                          }}
                          disabled={!selectedProductId}
                        >
                          查看脚本
                          <ArrowRight size={14} className="ml-2" />
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )
            )}
          </div>

          {/* Step 3: 生成脚本 */}
          <div
            className={`rounded-2xl border border-border bg-card/50 p-6 transition-all ${
              currentStep >= 3 ? 'opacity-100' : 'opacity-60'
            }`}
          >
            <h2 className="text-xl font-semibold tracking-tight mb-4 flex items-center gap-2">
              <Sparkles size={20} className="text-primary" />
              生成脚本
            </h2>

            {currentScript ? (
              <div className="space-y-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium">
                      {currentScript.productName}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {currentScript.productCode} ·{' '}
                      {MARKET_LABELS[currentScript.script.market as keyof typeof MARKET_LABELS] || currentScript.script.market}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Tag color="green">
                      {MARKET_LABELS[currentScript.script.market as keyof typeof MARKET_LABELS] || currentScript.script.market}
                    </Tag>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        if (!selectedProductId) return;
                        setIsGeneratingScript(true);
                        generateScriptMutation.mutate(selectedProductId);
                      }}
                      disabled={isGeneratingScript}
                    >
                      <RefreshCw size={14} className="mr-1.5" />
                      重新生成
                    </Button>
                  </div>
                </div>

                {/* 完整口播 */}
                <div className="space-y-2">
                  <h3 className="text-sm font-medium">完整口播文案</h3>
                  <div className="bg-muted/50 rounded-lg p-4 text-sm leading-relaxed max-h-48 overflow-y-auto font-medium">
                    {currentScript.script.fullNarration ||
                      '暂无口播文案'}
                  </div>
                </div>

                {/* 分镜列表 */}
                <div className="space-y-2">
                  <h3 className="text-sm font-medium">
                    分镜拆解（{currentScript.script.shots?.length || 0} 个镜头）
                  </h3>
                  <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                    {(currentScript.script.shots || []).map(
                      (shot, idx: number) => (
                        <div
                          key={idx}
                          className="bg-muted/30 rounded-lg p-3 border border-border/50"
                        >
                          <div className="flex items-center gap-2 mb-2">
                            <span className="w-6 h-6 rounded-full bg-primary/10 text-primary text-xs font-bold flex items-center justify-center">
                              {idx + 1}
                            </span>
                            <span className="text-xs text-muted-foreground">
                              {shot.shotType} · {shot.duration}s
                            </span>
                          </div>
                          <p className="text-xs text-muted-foreground mb-1">
                            画面：{shot.description}
                          </p>
                          <p className="text-sm font-medium">
                            {shot.dialogueOriginal}
                          </p>
                          {shot.dialogueChinese && (
                            <p className="text-xs text-muted-foreground mt-1">
                              中文：{shot.dialogueChinese}
                            </p>
                          )}
                        </div>
                      ),
                    )}
                  </div>
                </div>

                <div className="flex justify-end gap-3 pt-2">
                  <Button
                    variant="secondary"
                    onClick={handleGoToFlow}
                    disabled={isCreatingVideo}
                  >
                    <Play size={16} className="mr-2" />
                    去视频制作页
                  </Button>
                  <Button
                    onClick={handleCreateVideo}
                    disabled={isCreatingVideo}
                  >
                    {isCreatingVideo ? (
                      <>
                        <Loader2 size={16} className="mr-2 animate-spin" />
                        创建中...
                      </>
                    ) : (
                      <>
                        <Sparkles size={16} className="mr-2" />
                        一键生成视频
                        <ArrowRight size={14} className="ml-2" />
                      </>
                    )}
                  </Button>
                </div>
              </div>
            ) : (
              (() => {
                if (isGeneratingScript) {
                  return (
                    <div className="text-center py-12 space-y-3">
                      <Loader2 size={32} className="mx-auto text-primary animate-spin" />
                      <p className="text-sm font-medium">正在生成越南语脚本...</p>
                      <p className="text-xs text-muted-foreground">AI 正在基于爆款结构为该产品创作脚本，请稍候</p>
                    </div>
                  );
                }
                if (currentStep < 3) {
                  return (
                    <div className="text-center py-12 text-muted-foreground">
                      <Sparkles size={32} className="mx-auto mb-3 opacity-50" />
                      <p className="text-sm">请先完成视频分析并选择产品</p>
                    </div>
                  );
                }
                if (task?.status === 'failed') {
                  return (
                    <div className="text-center py-12 space-y-3">
                      <AlertCircle size={32} className="mx-auto text-destructive" />
                      <p className="text-sm font-medium">分析失败</p>
                      <p className="text-xs text-muted-foreground max-w-md mx-auto">
                        {task.errorMessage || '未知错误'}
                      </p>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={handleAnalyze}
                        disabled={isAnalyzing}
                      >
                        <RefreshCw size={14} className="mr-1.5" />
                        重新分析
                      </Button>
                    </div>
                  );
                }
                if (task?.status === 'succeeded') {
                  const noMatch = matchedProducts.length === 0;
                  return (
                    <div className="text-center py-12 space-y-3">
                      <AlertCircle size={32} className="mx-auto text-amber-500" />
                      <p className="text-sm font-medium">
                        {noMatch ? '未匹配到合适产品' : '未生成有效脚本'}
                      </p>
                      <p className="text-xs text-muted-foreground max-w-md mx-auto">
                        {noMatch
                          ? '当前产品库中未找到与该视频类目、卖点、目标市场匹配度达标的产品（最低 40 分）。请先在产品库中添加相关产品后重试。'
                          : task.errorMessage || '分析已完成，但未能生成有效脚本，请重试。'}
                      </p>
                      <div className="flex items-center justify-center gap-2 pt-1">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={handleAnalyze}
                          disabled={isAnalyzing}
                        >
                          <RefreshCw size={14} className="mr-1.5" />
                          重新分析
                        </Button>
                      </div>
                    </div>
                  );
                }
                return (
                  <div className="text-center py-12 text-muted-foreground">
                    <Sparkles size={32} className="mx-auto mb-3 opacity-50" />
                    <p className="text-sm">请先完成视频分析并选择产品</p>
                  </div>
                );
              })()
            )}
          </div>
            </div>
          )}
        </main>
        </div>
      </div>
    </div>
  );
};

export default ViralRecreationPage;
