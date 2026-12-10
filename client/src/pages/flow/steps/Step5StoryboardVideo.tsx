import React, { useEffect, useRef, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Sparkles,
  Play,
  CheckCircle2,
  AlertCircle,
  Loader2,
  RefreshCw,
  Film,
  ImageIcon,
  Video,
  ChevronDown,
  ChevronRight,
  XCircle,
  Clock,
  Rocket,
  Eye,
  Zap,
  Layers,
  Wand2,
  Settings,
} from 'lucide-react';
import { toast } from 'sonner';
import type {
  ScriptShot,
  Product,
  Script,
  Character,
  FlowRunDetail,
  FlowRunStage,
  FlowShotStatus,
  CreateFlowRunRequest,
} from '@shared/api.interface';
import { FLOW_RUN_STAGE_LABELS, FLOW_SHOT_STATUS_LABELS } from '@shared/api.interface';
import type { GenerateCharacterResponse } from '@shared/api.interface';
import { Badge } from '@client/src/components/ui/badge';
import { Button } from '@client/src/components/ui/button';
import { Switch } from '@client/src/components/ui/switch';
import { Checkbox } from '@client/src/components/ui/checkbox';
import { Progress } from '@client/src/components/ui/progress';
import { Textarea } from '@client/src/components/ui/textarea';
import Image from '@client/src/components/ui/image';
import { createVideoTask, refreshVideoTaskStatus } from '@client/src/api/video-tasks';
import {
  createFlowRun,
  getFlowRunDetail,
  cancelFlowRun,
  retryFlowRunShot,
} from '@client/src/api/flow-runs';
import type { ShotGenState, ShotGenStatus } from '../flow-types';
import { SHOT_GEN_STATUS_LABELS, shotGenBadgeClass } from '../flow-types';
import { logger } from '@lark-apaas/client-toolkit/logger';
import { getApiErrorMessage } from '@client/src/lib/api-error';
import { useKeyedPolling } from '@client/src/hooks/useKeyedPolling';
import { translateShotType } from '@client/src/utils/shot-type-translate';
import { validateReferenceImages } from '@client/src/utils/asset-validation';
import { useMarket } from '@client/src/hooks/useMarket';
import { useNavigate } from 'react-router-dom';

type VideoStatus =
  | 'pending'
  | 'generating'
  | 'queued'
  | 'processing'
  | 'succeeded'
  | 'failed'
  | 'canceled';

type Step5Mode = 'orchestration' | 'per_shot';

const MODE_STORAGE_KEY = 'flow_step5_mode';
const RUN_ID_STORAGE_KEY = 'flow_step5_current_run_id';

const VIDEO_STATUS_LABELS: Record<VideoStatus, string> = {
  pending: '待生成',
  queued: '排队中',
  processing: '处理中',
  generating: '生成中',
  succeeded: '已完成',
  failed: '失败',
  canceled: '已取消',
};

const videoBadgeClass: Record<VideoStatus, string> = {
  pending: 'bg-gray-500/20 text-gray-400 border-gray-500/30',
  queued: 'bg-gray-500/20 text-gray-400 border-gray-500/30',
  processing: 'bg-blue-500/20 text-blue-400 border-blue-500/30',
  generating: 'bg-blue-500/20 text-blue-400 border-blue-500/30',
  succeeded: 'bg-green-500/20 text-green-400 border-green-500/30',
  failed: 'bg-red-500/20 text-red-400 border-red-500/30',
  canceled: 'bg-gray-500/20 text-gray-400 border-gray-500/30',
};

const flowShotBadgeClass: Record<FlowShotStatus, string> = {
  pending: 'bg-gray-500/20 text-gray-500 border-gray-500/30',
  queued: 'bg-gray-500/20 text-gray-500 border-gray-500/30',
  processing: 'bg-blue-500/20 text-blue-500 border-blue-500/30',
  succeeded: 'bg-green-500/20 text-green-500 border-green-500/30',
  failed: 'bg-red-500/20 text-red-500 border-red-500/30',
  skipped: 'bg-gray-500/10 text-gray-400 border-gray-500/20',
};

const FLOW_RUN_STAGES_ORDER: FlowRunStage[] = [
  'prompt_assembly',
  'shot_generation',
  'video_editing',
  'title_generation',
  'completed',
];

const VIDEO_TERMINAL_STATUSES = new Set(['succeeded', 'failed', 'canceled']);
const VIDEO_ACTIVE_STATUSES = new Set([
  'generating',
  'queued',
  'processing',
]);

const FLOW_RUN_TERMINAL_STATUSES = new Set(['succeeded', 'failed', 'canceled']);

interface Step5StoryboardVideoProps {
  shots: ScriptShot[];
  shotGenStates: Map<number, ShotGenState>;
  setShotGenStates: React.Dispatch<React.SetStateAction<Map<number, ShotGenState>>>;
  selectedProduct: Product | null;
  selectedScript: Script | null;
  selectedCharacter: Character | null;
  autoGenerateCharacter: boolean;
  generatedCharacter: GenerateCharacterResponse | null;
  videoModel: string;
  videoDuration: string;
  resolution: string;
  aspectRatio: string;
  autoGenerateStep5: boolean;
  setAutoGenerateStep5: (val: boolean) => void;
}

const Step5StoryboardVideo: React.FC<Step5StoryboardVideoProps> = ({
  shots,
  shotGenStates,
  setShotGenStates,
  selectedProduct,
  selectedScript,
  selectedCharacter,
  autoGenerateCharacter,
  generatedCharacter,
  videoModel,
  videoDuration,
  resolution,
  aspectRatio,
  autoGenerateStep5,
  setAutoGenerateStep5,
}) => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const videoStartedRef = useRef<Set<number>>(new Set());
  const videoTaskIdByIndexRef = useRef<Map<number, string>>(new Map());
  const [autoStarted, setAutoStarted] = useState<boolean>(false);
  const { market } = useMarket();

  // ===== 模式切换 =====
  const [mode, setMode] = useState<Step5Mode>(() => {
    try {
      const saved = localStorage.getItem(MODE_STORAGE_KEY);
      if (saved === 'per_shot') return 'per_shot';
      return 'orchestration';
    } catch {
      return 'orchestration';
    }
  });
  const [advancedExpanded, setAdvancedExpanded] = useState<boolean>(false);

  const handleModeChange = (newMode: Step5Mode) => {
    setMode(newMode);
    try {
      localStorage.setItem(MODE_STORAGE_KEY, newMode);
    } catch {
      // ignore
    }
  };

  // ===== 编排模式：选中的分镜 =====
  const [selectedShotNos, setSelectedShotNos] = useState<Set<string>>(new Set());
  const [stylePrompt, setStylePrompt] = useState<string>('');
  const [subtitleEnabled, setSubtitleEnabled] = useState<boolean>(true);
  const [bgmEnabled, setBgmEnabled] = useState<boolean>(false);
  const [autoGenerateTitleEnabled, setAutoGenerateTitleEnabled] = useState<boolean>(true);
  const [paramsExpanded, setParamsExpanded] = useState<boolean>(false);
  const [currentRunId, setCurrentRunId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(RUN_ID_STORAGE_KEY);
    } catch {
      return null;
    }
  });

  // 有分镜图的镜号列表（可勾选）
  const availableShots: Array<{ shot: ScriptShot; index: number; state: ShotGenState }> = [];
  shots.forEach((shot: ScriptShot, i: number) => {
    const state = shotGenStates.get(i);
    if (state?.status === 'succeeded' && state.imageUrl) {
      availableShots.push({ shot, index: i, state });
    }
  });

  // 选中数量
  const selectedCount = selectedShotNos.size;
  const totalAvailable = availableShots.length;

  // 全选状态
  const allSelected = totalAvailable > 0 && selectedCount === totalAvailable;
  const someSelected = selectedCount > 0 && selectedCount < totalAvailable;

  // 切换单个
  const toggleShot = (shotNo: string) => {
    setSelectedShotNos((prev) => {
      const next = new Set(prev);
      if (next.has(shotNo)) {
        next.delete(shotNo);
      } else {
        next.add(shotNo);
      }
      return next;
    });
  };

  // 全选 / 取消全选
  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedShotNos(new Set());
    } else {
      const allNos = new Set(availableShots.map((s) => s.shot.shotNo));
      setSelectedShotNos(allNos);
    }
  };

  // 初始化：当 availableShots 变化时，如果没有选中，默认全选所有可生成的
  useEffect(() => {
    if (selectedShotNos.size === 0 && availableShots.length > 0 && mode === 'orchestration') {
      const allNos = new Set(availableShots.map((s) => s.shot.shotNo));
      setSelectedShotNos(allNos);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [availableShots.length, mode]);

  // ===== 分镜视频多镜头轮询管理器（带退避和上限） =====
  const videoPollingMgr = useKeyedPolling({
    fn: async (key: string) => {
      const shotIndex = Number(key);
      const taskId = videoTaskIdByIndexRef.current.get(shotIndex);
      if (!taskId) throw new Error(`no taskId for shotIndex=${shotIndex}`);
      return refreshVideoTaskStatus(taskId);
    },
    interval: 5000,
    maxRetries: 20,
    backoff: true,
    isTerminal: (task) => VIDEO_TERMINAL_STATUSES.has(task.status),
    onSuccess: (key, task) => {
      const shotIndex = Number(key);
      if (task.status === 'succeeded') {
        updateVideoState(shotIndex, {
          videoStatus: 'succeeded',
          videoUrl: task.resultUrl,
          videoModel: task.model,
        });
      } else if (task.status === 'failed') {
        updateVideoState(shotIndex, {
          videoStatus: 'failed',
          videoError: task.errorMessage || '生成失败',
        });
      } else if (task.status === 'canceled') {
        updateVideoState(shotIndex, {
          videoStatus: 'canceled',
        });
      } else if (task.status === 'processing' || task.status === 'queued') {
        const currentState = shotGenStates.get(shotIndex);
        if (currentState?.videoStatus !== task.status) {
          updateVideoState(shotIndex, {
            videoStatus: task.status as VideoStatus,
          });
        }
      }
    },
    onError: (key, err) => {
      const taskId = videoTaskIdByIndexRef.current.get(Number(key)) || 'unknown';
      logger.error(`轮询视频状态失败 taskId=${taskId}`, err);
    },
  });

  // 统计
  const successCount = Array.from(shotGenStates.values()).filter(
    (s: ShotGenState) => s.videoStatus === 'succeeded',
  ).length;
  const errorCount = Array.from(shotGenStates.values()).filter(
    (s: ShotGenState) => s.videoStatus === 'failed',
  ).length;
  const generatingCount = Array.from(shotGenStates.values()).filter(
    (s: ShotGenState) =>
      s.videoStatus === 'generating' ||
      s.videoStatus === 'queued' ||
      s.videoStatus === 'processing',
  ).length;
  const totalWithImage = Array.from(shotGenStates.values()).filter(
    (s: ShotGenState) => s.status === 'succeeded' && s.imageUrl,
  ).length;
  const canceledCount = Array.from(shotGenStates.values()).filter(
    (s: ShotGenState) => s.videoStatus === 'canceled',
  ).length;
  const pendingCount = Array.from(shotGenStates.values()).filter(
    (s: ShotGenState) =>
      s.status === 'succeeded' &&
      s.imageUrl &&
      !s.videoStatus,
  ).length;
  const allDone =
    totalWithImage > 0 &&
    successCount + errorCount + canceledCount === totalWithImage;

  // 更新单个镜头的视频状态
  const updateVideoState = (shotIndex: number, patch: Partial<ShotGenState>) => {
    setShotGenStates((prev) => {
      const next = new Map(prev);
      const current = next.get(shotIndex) || { status: 'pending' as ShotGenStatus };
      next.set(shotIndex, { ...current, ...patch });
      return next;
    });
  };

  // 生成单个分镜视频
  const generateOneVideo = async (shotIndex: number) => {
    if (!selectedProduct || !selectedScript) return;
    const state = shotGenStates.get(shotIndex);
    if (!state?.imageUrl) return;

    videoStartedRef.current.add(shotIndex);
    updateVideoState(shotIndex, { videoStatus: 'generating' });

    try {
      const characterId = autoGenerateCharacter
        ? generatedCharacter?.characterId
        : selectedCharacter?.id;
      const characterName = autoGenerateCharacter
        ? generatedCharacter?.characterName
        : selectedCharacter?.name;
      void characterName; // TS noUnusedLocals

      const shot = shots[shotIndex];
      const refImages = state.imageUrl ? [state.imageUrl] : [];
      const imgCheck = validateReferenceImages(refImages);
      if (!imgCheck.valid) {
        toast.error(`素材校验不通过：${imgCheck.errors.join('；')}`);
        updateVideoState(shotIndex, {
          videoStatus: 'failed',
          videoError: imgCheck.errors.join('；'),
          videoTaskId: undefined,
        });
        videoStartedRef.current.delete(shotIndex);
        return;
      }
      const result = await createVideoTask({
        productId: selectedProduct.id,
        scriptId: selectedScript.id,
        characterId,
        model: videoModel,
        duration: videoDuration,
        resolution,
        aspectRatio,
        prompt: shot.description || shot.subtitle || '',
        referenceImages: refImages.length > 0 ? refImages : undefined,
        shotNo: String(shotIndex + 1),
        storyboardImageUrl: state.imageUrl,
        market: selectedScript.market || market,
        aiTaskType: 'video_generation_storyboard',
      });

      updateVideoState(shotIndex, {
        videoTaskId: result.id,
        videoStatus: 'generating',
        videoModel: result.model,
      });

      // 启动轮询
      startPolling(shotIndex, result.id);
    } catch (err: unknown) {
      logger.error(`生成分镜视频失败 shotIndex=${shotIndex}`, err);
      const msg = getApiErrorMessage(err, '分镜视频生成失败');
      updateVideoState(shotIndex, {
        videoStatus: 'failed',
        videoError: msg,
        videoTaskId: undefined,
      });
      videoStartedRef.current.delete(shotIndex);
    }
  };

  // 停止单个镜头的轮询
  const stopPolling = (shotIndex: number) => {
    videoPollingMgr.stop(String(shotIndex));
    videoTaskIdByIndexRef.current.delete(shotIndex);
  };

  // 轮询视频任务状态
  const startPolling = (shotIndex: number, taskId: string) => {
    videoTaskIdByIndexRef.current.set(shotIndex, taskId);
    videoPollingMgr.start(String(shotIndex));
  };

  // 组件卸载时停止所有轮询（useKeyedPolling 自身也会清理，这里做显式状态同步）
  useEffect(() => {
    return () => {
      videoPollingMgr.stopAll();
      videoTaskIdByIndexRef.current.clear();
    };
  }, []);

  // P0-2: 切换脚本时清理所有轮询定时器和状态，防止旧脚本数据串扰
  useEffect(() => {
    // 清理所有轮询
    videoPollingMgr.stopAll();
    videoTaskIdByIndexRef.current.clear();
    videoStartedRef.current.clear();
    setAutoStarted(false);
    // 清空 shotGenStates 中与视频生成相关的状态（保留分镜图状态）
    setShotGenStates((prev) => {
      const next = new Map(prev);
      for (const [idx, state] of next) {
        next.set(idx, {
          ...state,
          videoStatus: undefined,
          videoUrl: undefined,
          videoTaskId: undefined,
          videoError: undefined,
          videoModel: undefined,
        });
      }
      return next;
    });
    // 切换脚本时清理编排 run 状态
    setCurrentRunId(null);
    setSelectedShotNos(new Set());
    try {
      localStorage.removeItem(RUN_ID_STORAGE_KEY);
    } catch {
      // ignore
    }
  }, [selectedScript?.id, setShotGenStates]);

  // 组件挂载 / shots 变化时恢复轮询：检测有 videoTaskId 且状态非终态的镜头
  useEffect(() => {
    let mounted = true;
    shots.forEach((_shot: ScriptShot, i: number) => {
      const state = shotGenStates.get(i);
      if (!state?.videoTaskId) return;
      if (!state.videoStatus) return;
      if (VIDEO_TERMINAL_STATUSES.has(state.videoStatus)) return;

      // 已有轮询在跑，跳过
      if (videoPollingMgr.isActive(String(i))) return;

      // 恢复轮询
      const taskId = state.videoTaskId;
      logger.info(`恢复分镜视频轮询 shotIndex=${i} taskId=${taskId}`);
      startPolling(i, taskId);
    });
    return () => {
      mounted = false;
      // 注意：不在这里清理定时器，由顶层 cleanup 统一处理
      void mounted; // TS noUnusedLocals
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shots.length, shotGenStates]);

  // 并发控制工具
  const pMap = async <T,>(
    items: T[],
    fn: (item: T, index: number) => Promise<void>,
    concurrency: number = 2,
  ): Promise<void> => {
    let index = 0;
    async function worker() {
      while (index < items.length) {
        const i = index++;
        await fn(items[i], i);
      }
    }
    const workers = Array.from(
      { length: Math.min(concurrency, items.length) },
      () => worker(),
    );
    await Promise.all(workers);
  };

  // 重新生成失败和已取消的分镜视频（仅失败+取消态）
  const regenerateFailedVideos = () => {
    if (!selectedScript || shots.length === 0) return;

    const failedIndices: number[] = [];
    shots.forEach((_shot: ScriptShot, i: number) => {
      const state = shotGenStates.get(i);
      if (
        state?.status === 'succeeded' &&
        state.imageUrl &&
        (state.videoStatus === 'failed' || state.videoStatus === 'canceled')
      ) {
        failedIndices.push(i);
      }
    });

    if (failedIndices.length === 0) {
      toast.info('没有失败的分镜视频');
      return;
    }

    for (const idx of failedIndices) {
      stopPolling(idx);
      videoStartedRef.current.delete(idx);
    }

    void pMap(
      failedIndices,
      (idx: number) => generateOneVideo(idx),
      2,
    );
    toast.success(`已启动 ${failedIndices.length} 个失败分镜视频重生成`);
  };

  // 一键生成所有未开始的分镜视频（失败/取消的走 regenerateFailedVideos）
  const generateAllVideos = () => {
    if (!selectedScript || shots.length === 0) return;

    const pendingIndices: number[] = [];
    shots.forEach((_shot: ScriptShot, i: number) => {
      const state = shotGenStates.get(i);
      if (
        state?.status === 'succeeded' &&
        state.imageUrl &&
        !state.videoStatus &&
        !videoStartedRef.current.has(i)
      ) {
        pendingIndices.push(i);
      }
    });

    if (pendingIndices.length === 0) {
      toast.info('没有可生成的分镜视频');
      return;
    }

    void pMap(
      pendingIndices,
      (idx: number) => generateOneVideo(idx),
      2,
    );
  };

  // 重试单个视频
  const retryVideo = (shotIndex: number) => {
    stopPolling(shotIndex);
    videoStartedRef.current.delete(shotIndex);
    void generateOneVideo(shotIndex);
  };

  // 手动刷新单个镜头的视频状态（用于恢复轮询失败或用户主动刷新）
  const manualRefreshVideo = async (shotIndex: number) => {
    const state = shotGenStates.get(shotIndex);
    if (!state?.videoTaskId) return;

    try {
      const task = await refreshVideoTaskStatus(state.videoTaskId);
      if (task.status === 'succeeded') {
        stopPolling(shotIndex);
        updateVideoState(shotIndex, {
          videoStatus: 'succeeded',
          videoUrl: task.resultUrl,
          videoModel: task.model,
        });
      } else if (task.status === 'failed') {
        stopPolling(shotIndex);
        updateVideoState(shotIndex, {
          videoStatus: 'failed',
          videoError: task.errorMessage || '生成失败',
        });
      } else if (task.status === 'canceled') {
        stopPolling(shotIndex);
        updateVideoState(shotIndex, {
          videoStatus: 'canceled',
        });
      } else {
        // 仍在进行中，启动/恢复轮询
        startPolling(shotIndex, state.videoTaskId);
      }
    } catch (err: unknown) {
      logger.error(`手动刷新视频状态失败 shotIndex=${shotIndex}`, err);
      toast.error(getApiErrorMessage(err, '刷新失败'));
    }
  };

  // 自动生成 effect
  useEffect(() => {
    // 用一个独立的 ref 追踪自动启动状态，避免闭包问题
    if (!autoGenerateStep5) {
      setAutoStarted(false);
      return;
    }
    if (autoStarted) return;
    if (shots.length === 0) return;

    // 检查是否有已成功的分镜图可以生成视频
    const hasReadyShots = Array.from(shotGenStates.values()).some(
      (s: ShotGenState) => s.status === 'succeeded' && s.imageUrl,
    );
    if (!hasReadyShots) return;

    setAutoStarted(true);
    generateAllVideos();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoGenerateStep5, autoStarted, shots.length, shotGenStates]);

  // 当进入第5步时重置自动启动标记（由父组件通过 autoGenerateStep5 控制）
  // 这里通过监听 shotGenStates 变化，在有新的分镜图完成时自动开始视频生成
  useEffect(() => {
    if (!autoGenerateStep5) return;
    // 持续检测：如果有新完成的分镜图且对应视频未开始，则自动生成
    shots.forEach((_shot: ScriptShot, i: number) => {
      const state = shotGenStates.get(i);
      if (
        state?.status === 'succeeded' &&
        state.imageUrl &&
        !state.videoStatus &&
        !videoStartedRef.current.has(i)
      ) {
        videoStartedRef.current.add(i);
        void generateOneVideo(i);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shotGenStates, autoGenerateStep5]);

  // ========== 编排模式：Flow Run 相关 ==========

  // Flow Run 详情轮询
  const { data: flowRunDetail, isFetching: runDetailLoading } = useQuery({
    queryKey: ['flow-run-detail', currentRunId],
    queryFn: async () => {
      if (!currentRunId) throw new Error('no runId');
      return getFlowRunDetail(currentRunId);
    },
    enabled: !!currentRunId,
    refetchInterval: 3000,
    staleTime: 0,
  });

  // run 完成时清理 localStorage
  useEffect(() => {
    if (
      flowRunDetail &&
      FLOW_RUN_TERMINAL_STATUSES.has(flowRunDetail.status)
    ) {
      try {
        localStorage.removeItem(RUN_ID_STORAGE_KEY);
      } catch {
        // ignore
      }
    }
  }, [flowRunDetail?.status]);

  // 提交编排
  const submitRunMutation = useMutation({
    mutationFn: async (body: CreateFlowRunRequest) => createFlowRun(body),
    onSuccess: (data) => {
      setCurrentRunId(data.runId);
      try {
        localStorage.setItem(RUN_ID_STORAGE_KEY, data.runId);
      } catch {
        // ignore
      }
      toast.success(`编排任务已提交：${data.runNo}`);
      queryClient.invalidateQueries({ queryKey: ['flow-run-detail'] });
    },
    onError: (err: unknown) => {
      const msg = getApiErrorMessage(err, '提交编排任务失败');
      toast.error(msg);
    },
  });

  // 取消编排
  const cancelRunMutation = useMutation({
    mutationFn: async (id: string) => cancelFlowRun(id),
    onSuccess: () => {
      toast.success('已取消编排任务');
      queryClient.invalidateQueries({ queryKey: ['flow-run-detail'] });
    },
    onError: (err: unknown) => {
      const msg = getApiErrorMessage(err, '取消失败');
      toast.error(msg);
    },
  });

  // 重试单个分镜
  const retryShotMutation = useMutation({
    mutationFn: async ({ id, shotNo }: { id: string; shotNo: string }) =>
      retryFlowRunShot(id, shotNo),
    onSuccess: () => {
      toast.success('已提交重试');
      queryClient.invalidateQueries({ queryKey: ['flow-run-detail'] });
    },
    onError: (err: unknown) => {
      const msg = getApiErrorMessage(err, '重试失败');
      toast.error(msg);
    },
  });

  // 提交编排
  const handleSubmitOrchestration = () => {
    if (!selectedScript) {
      toast.error('请先选择脚本');
      return;
    }
    if (selectedShotNos.size === 0) {
      toast.error('请至少选择一个分镜');
      return;
    }

    const characterId = autoGenerateCharacter
      ? generatedCharacter?.characterId
      : selectedCharacter?.id;

    const shotNosArray = Array.from(selectedShotNos).sort((a, b) => {
      const numA = parseInt(a, 10);
      const numB = parseInt(b, 10);
      return numA - numB;
    });

    submitRunMutation.mutate({
      scriptId: selectedScript.id,
      productId: selectedProduct?.id,
      characterId,
      market: selectedScript.market || market,
      shotNos: shotNosArray,
      resolution,
      aspectRatio,
      duration: videoDuration,
      stylePrompt: stylePrompt || undefined,
      autoGenerateTitle: autoGenerateTitleEnabled,
      showChineseSubtitle: subtitleEnabled,
      bgmEnabled,
      dryRun: true,
    });
  };

  // 查看成片
  const handleViewFinalVideo = () => {
    if (flowRunDetail?.finalVideoId) {
      navigate(`/final-videos?id=${flowRunDetail.finalVideoId}`);
    } else {
      toast.info('成片尚未生成，请稍候');
    }
  };

  // 关闭进度面板，返回设置
  const handleCloseProgress = () => {
    setCurrentRunId(null);
    try {
      localStorage.removeItem(RUN_ID_STORAGE_KEY);
    } catch {
      // ignore
    }
    queryClient.invalidateQueries({ queryKey: ['flow-run-detail'] });
  };

  // 计算阶段进度条位置
  const getStageIndex = (stage: FlowRunStage): number => {
    const idx = FLOW_RUN_STAGES_ORDER.indexOf(stage);
    return idx === -1 ? 0 : idx;
  };

  // ========== 渲染 ==========

  // 逐镜模式的原始内容（封装为组件以便复用）
  const renderPerShotMode = () => (
    <div className="space-y-6">
      {/* ===== 自动生成开关 ===== */}
      <div className="flex items-center justify-between px-4 py-3 bg-muted/50 border border-border rounded-lg">
        <div className="flex items-center gap-3">
          <Sparkles className="w-4 h-4 text-primary" />
          <div>
            <span className="text-sm font-medium text-foreground">
              自动生成分镜视频
            </span>
            <p className="text-xs text-muted-foreground">
              分镜图生成完成后自动开始生成视频，关闭后需手动点击开始
            </p>
          </div>
        </div>
        <Switch
          checked={autoGenerateStep5}
          onCheckedChange={setAutoGenerateStep5}
        />
      </div>

      {/* ===== 分镜视频部分 ===== */}
      <div>
        {/* 顶部状态栏 */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
          <div className="flex flex-wrap items-center gap-3">
            <Badge variant="outline" className="border-blue-500/30 bg-blue-500/10 text-blue-400">
              共 {totalWithImage} 镜可生成
            </Badge>
            {successCount > 0 && (
              <Badge variant="outline" className="border-green-500/30 bg-green-500/10 text-green-400 gap-1">
                <CheckCircle2 className="w-3 h-3" />
                成功 {successCount}
              </Badge>
            )}
            {errorCount > 0 && (
              <Badge variant="outline" className="border-red-500/30 bg-red-500/10 text-red-400 gap-1">
                <AlertCircle className="w-3 h-3" />
                失败 {errorCount}
              </Badge>
            )}
            {generatingCount > 0 && (
              <Badge variant="outline" className="border-blue-500/30 bg-blue-500/10 text-blue-400 gap-1">
                <Loader2 className="w-3 h-3 animate-spin" />
                生成中 {generatingCount}
              </Badge>
            )}
          </div>
          <div className="flex items-center gap-2">
            {errorCount + canceledCount > 0 && (
              <Button
                size="sm"
                onClick={regenerateFailedVideos}
                className="gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                重新生成失败项
              </Button>
            )}
            <Button
              size="sm"
              variant={errorCount + canceledCount > 0 ? 'secondary' : 'default'}
              onClick={generateAllVideos}
              disabled={totalWithImage === 0 || pendingCount === 0}
              className="gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              {successCount === 0 && pendingCount > 0
                ? '一键生成全部视频'
                : pendingCount > 0
                  ? '生成未开始视频'
                  : '全部已完成'}
            </Button>
          </div>
        </div>

        {allDone && (
          <div className={`rounded-lg px-4 py-2.5 mb-3 text-sm flex items-center gap-2 ${
            errorCount === 0
              ? 'bg-green-500/10 border border-green-500/30 text-green-400'
              : 'bg-yellow-500/10 border border-yellow-500/30 text-yellow-400'
          }`}>
            {errorCount === 0 && canceledCount === 0 ? (
              <><CheckCircle2 className="w-4 h-4" /> 全部 {successCount} 个分镜视频已生成完成</>
            ) : (
              <><AlertCircle className="w-4 h-4" /> 生成完成：成功 {successCount} 个，失败 {errorCount} 个{canceledCount > 0 ? `，已取消 ${canceledCount} 个` : ''}</>
            )}
          </div>
        )}
      </div>

      {shots.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-muted-foreground gap-2">
          <div className="w-16 h-16 rounded-full bg-muted flex items-center justify-center mb-2">
            <Film className="w-8 h-8" />
          </div>
          <p className="text-base font-medium text-foreground">暂无分镜数据</p>
          <p className="text-sm">请先在第三步选择脚本</p>
        </div>
      ) : totalWithImage === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-muted-foreground gap-2">
          <div className="w-16 h-16 rounded-full bg-muted flex items-center justify-center mb-2">
            <ImageIcon className="w-8 h-8" />
          </div>
          <p className="text-base font-medium text-foreground">暂无可用分镜图</p>
          <p className="text-sm">请先回到第 4 步生成分镜图</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
          {shots.map((shot: ScriptShot, index: number) => {
            const state = shotGenStates.get(index);
            const shotStatus: ShotGenStatus = state?.status || 'pending';
            const hasImage = shotStatus === 'succeeded' && state?.imageUrl;
            const rawVideoStatus = state?.videoStatus as VideoStatus | undefined;
            const videoStatus: VideoStatus =
              rawVideoStatus || 'pending';
            const isPolling = videoPollingMgr.isActive(String(index));

            return (
              <div
                key={index}
                className={`bg-card border border-border rounded-lg overflow-hidden flex flex-col ${
                  !hasImage ? 'opacity-50' : ''
                }`}
              >
                {/* 缩略图区域 */}
                <div className="aspect-video bg-muted relative overflow-hidden">
                  {videoStatus === 'succeeded' && state?.videoUrl ? (
                    <video
                      src={state.videoUrl}
                      className="w-full h-full object-cover"
                      controls
                      preload="metadata"
                    />
                  ) : hasImage && state?.imageUrl ? (
                    <Image
                      src={state.imageUrl}
                      alt={`${shot.shotNo} 分镜图`}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-muted">
                      <ImageIcon className="w-8 h-8 text-muted-foreground/40" />
                    </div>
                  )}
                  {/* 视频状态角标 */}
                  <div className="absolute top-2 left-2">
                    <Badge
                      variant="outline"
                      className={`text-[10px] px-1.5 py-0.5 border ${
                        hasImage ? videoBadgeClass[videoStatus] : 'bg-gray-500/20 text-gray-400 border-gray-500/30'
                      }`}
                    >
                      {hasImage
                        ? `视频：${VIDEO_STATUS_LABELS[videoStatus]}`
                        : `分镜：${SHOT_GEN_STATUS_LABELS[shotStatus]}`}
                    </Badge>
                  </div>
                  {/* 视频图标覆盖 */}
                  {hasImage && videoStatus !== 'succeeded' && (
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                      <div className="w-10 h-10 rounded-full bg-black/40 flex items-center justify-center">
                        <Video className="w-5 h-5 text-white" />
                      </div>
                    </div>
                  )}
                </div>

                {/* 信息区域 */}
                <div className="p-2 flex flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-foreground">
                      {shot.shotNo}
                    </span>
                    <span className="text-[10px] px-1.5 py-0.5 bg-muted text-muted-foreground rounded">
                      {translateShotType(shot.shotType) || '—'}
                    </span>
                  </div>
                  <div className="flex flex-col gap-0.5 min-h-[2.8em]">
                    <p className="text-xs text-foreground line-clamp-2">
                      {shot.dialogueOriginal || shot.subtitle || shot.description?.slice(0, 30) || '—'}
                    </p>
                    {shot.dialogueChinese && (
                      <p className="text-[11px] text-muted-foreground line-clamp-1">
                        {shot.dialogueChinese}
                      </p>
                    )}
                  </div>
                  {!hasImage ? (
                    <div className="text-[11px] text-muted-foreground text-center py-1">
                      等待分镜图生成
                    </div>
                  ) : videoStatus === 'failed' ? (
                    <div className="space-y-1">
                      <p className="text-[11px] text-red-400 line-clamp-1">
                        {state?.videoError || '生成失败'}
                      </p>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => retryVideo(index)}
                        className="w-full h-6 text-[11px] gap-1"
                      >
                        <RefreshCw className="w-3 h-3" />
                        重试
                      </Button>
                    </div>
                  ) : videoStatus === 'canceled' ? (
                    <div className="space-y-1">
                      <p className="text-[11px] text-gray-400 text-center">
                        已取消
                      </p>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => retryVideo(index)}
                        className="w-full h-6 text-[11px] gap-1"
                      >
                        <RefreshCw className="w-3 h-3" />
                        重新生成
                      </Button>
                    </div>
                  ) : videoStatus === 'generating' ||
                    videoStatus === 'queued' ||
                    videoStatus === 'processing' ? (
                    <div className="flex items-center gap-1.5 text-xs text-blue-400 h-7 justify-center">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      <span>
                        {videoStatus === 'queued'
                          ? '排队中'
                          : videoStatus === 'processing'
                            ? '处理中'
                            : '生成中...'}
                      </span>
                      {!isPolling && state?.videoTaskId && (
                        <Button
                          size="icon"
                          variant="ghost"
                          className="w-5 h-5 ml-1 text-blue-400 hover:text-blue-300 hover:bg-blue-500/10"
                          onClick={() => void manualRefreshVideo(index)}
                          aria-label="刷新视频状态"
                        >
                          <RefreshCw className="w-3 h-3" />
                        </Button>
                      )}
                    </div>
                  ) : videoStatus === 'succeeded' ? (
                    <div className="flex items-center justify-between text-xs text-green-400 h-7">
                      <div className="flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>视频已生成</span>
                      </div>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="w-5 h-5 text-green-400 hover:text-green-300 hover:bg-green-500/10"
                        onClick={() => retryVideo(index)}
                        aria-label="重新生成分镜视频"
                      >
                        <RefreshCw className="w-3 h-3" />
                      </Button>
                    </div>
                  ) : (
                    <Button
                      size="sm"
                      onClick={() => {
                        videoStartedRef.current.delete(index);
                        void generateOneVideo(index);
                      }}
                      className="w-full h-6 text-[11px] gap-1"
                    >
                      <Play className="w-3 h-3" />
                      生成视频
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  // 编排模式：进度面板
  const renderOrchestrationProgress = () => {
    if (!currentRunId) return null;
    const detail: FlowRunDetail | undefined = flowRunDetail;
    const isTerminal = detail && FLOW_RUN_TERMINAL_STATUSES.has(detail.status);
    const isSucceeded = detail?.status === 'succeeded';
    const isFailed = detail?.status === 'failed';
    const isCanceled = detail?.status === 'canceled';

    const currentStageIdx = detail
      ? getStageIndex(detail.currentStage)
      : 0;
    const overallProgress = detail?.totalProgress ?? 0;

    return (
      <div className="space-y-4">
        {/* 标题栏 */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
              <Rocket className="w-5 h-5 text-primary" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-foreground">
                编排进行中
              </h3>
              <p className="text-xs text-muted-foreground">
                任务编号：{detail?.runNo || currentRunId.slice(0, 8)}
              </p>
            </div>
          </div>
          {isTerminal && (
            <Button
              size="sm"
              variant="ghost"
              onClick={handleCloseProgress}
              className="gap-1"
            >
              返回设置
            </Button>
          )}
        </div>

        {/* 阶段进度 */}
        <div className="bg-card border border-border rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-foreground">
              整体进度
            </span>
            <span className="text-sm font-mono text-muted-foreground">
              {Math.round(overallProgress)}%
            </span>
          </div>
          <Progress value={overallProgress} className="h-2" />

          {/* 阶段步骤 */}
          <div className="flex items-center justify-between pt-2">
            {FLOW_RUN_STAGES_ORDER.map((stage, idx) => {
              const isDone = idx < currentStageIdx;
              const isCurrent = idx === currentStageIdx;
              const isLast = idx === FLOW_RUN_STAGES_ORDER.length - 1;

              return (
                <React.Fragment key={stage}>
                  <div className="flex flex-col items-center gap-1.5 flex-shrink-0">
                    <div
                      className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-mono font-semibold transition-all ${
                        isDone
                          ? 'bg-green-500/20 text-green-500 border border-green-500/30'
                          : isCurrent
                            ? 'bg-primary text-primary-foreground animate-pulse'
                            : 'bg-muted text-muted-foreground border border-border'
                      }`}
                    >
                      {isDone ? (
                        <CheckCircle2 className="w-4 h-4" />
                      ) : (
                        idx + 1
                      )}
                    </div>
                    <span
                      className={`text-[10px] font-medium text-center w-16 ${
                        isCurrent
                          ? 'text-foreground'
                          : isDone
                            ? 'text-green-500'
                            : 'text-muted-foreground'
                      }`}
                    >
                      {FLOW_RUN_STAGE_LABELS[stage]}
                    </span>
                  </div>
                  {!isLast && (
                    <div
                      className={`flex-1 h-[2px] mx-1 rounded-full transition-all ${
                        isDone ? 'bg-green-500/40' : 'bg-border'
                      }`}
                    />
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </div>

        {/* 状态横幅 */}
        {isSucceeded && (
          <div className="bg-green-500/10 border border-green-500/30 rounded-xl px-4 py-3 flex items-center gap-3">
            <CheckCircle2 className="w-5 h-5 text-green-500 flex-shrink-0" />
            <div className="flex-1">
              <p className="text-sm font-medium text-green-600">编排完成</p>
              <p className="text-xs text-green-500/80">
                所有分镜视频已生成并剪辑完成
              </p>
            </div>
          </div>
        )}
        {isFailed && (
          <div className="bg-red-500/10 border border-red-500/30 rounded-xl px-4 py-3 flex items-center gap-3">
            <AlertCircle className="w-5 h-5 text-red-500 flex-shrink-0" />
            <div className="flex-1">
              <p className="text-sm font-medium text-red-600">编排失败</p>
              <p className="text-xs text-red-500/80">
                {detail?.errorMessage || '未知错误'}
              </p>
            </div>
          </div>
        )}
        {isCanceled && (
          <div className="bg-gray-500/10 border border-gray-500/30 rounded-xl px-4 py-3 flex items-center gap-3">
            <XCircle className="w-5 h-5 text-gray-500 flex-shrink-0" />
            <div className="flex-1">
              <p className="text-sm font-medium text-gray-600">编排已取消</p>
            </div>
          </div>
        )}

        {/* 分镜状态列表 */}
        {detail && (
          <div className="bg-card border border-border rounded-2xl overflow-hidden">
            <div className="px-5 py-3 border-b border-border flex items-center justify-between">
              <span className="text-sm font-medium text-foreground">
                分镜状态
              </span>
              <span className="text-xs text-muted-foreground font-mono">
                {detail.completedShots}/{detail.totalShots} 完成
                {detail.failedShots > 0 && ` · ${detail.failedShots} 失败`}
              </span>
            </div>
            <div className="max-h-[400px] overflow-y-auto divide-y divide-border">
              {detail.shots.map((shot) => (
                <div
                  key={shot.id}
                  className="px-5 py-3 flex items-center gap-3 hover:bg-muted/30 transition-colors"
                >
                  <div className="w-8 h-8 rounded-md bg-muted flex items-center justify-center flex-shrink-0">
                    {shot.status === 'succeeded' ? (
                      <CheckCircle2 className="w-4 h-4 text-green-500" />
                    ) : shot.status === 'failed' ? (
                      <XCircle className="w-4 h-4 text-red-500" />
                    ) : shot.status === 'processing' ? (
                      <Loader2 className="w-4 h-4 text-blue-500 animate-spin" />
                    ) : shot.status === 'queued' || shot.status === 'pending' ? (
                      <Clock className="w-4 h-4 text-gray-400" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-gray-400" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-foreground font-mono">
                        {shot.shotNo}
                      </span>
                      <Badge
                        variant="outline"
                        className={`text-[10px] px-1.5 py-0 border ${
                          flowShotBadgeClass[shot.status]
                        }`}
                      >
                        {FLOW_SHOT_STATUS_LABELS[shot.status]}
                      </Badge>
                    </div>
                    {shot.errorMessage && (
                      <p className="text-[11px] text-red-500 mt-1 line-clamp-1">
                        {shot.errorMessage}
                      </p>
                    )}
                  </div>
                  {shot.status === 'failed' && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        retryShotMutation.mutate({
                          id: currentRunId,
                          shotNo: shot.shotNo,
                        })
                      }
                      disabled={retryShotMutation.isPending}
                      className="h-7 text-[11px] gap-1 flex-shrink-0"
                    >
                      <RefreshCw className="w-3 h-3" />
                      重试
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 底部操作 */}
        <div className="flex items-center justify-between pt-2">
          <div className="text-xs text-muted-foreground">
            {runDetailLoading && !detail && (
              <span className="flex items-center gap-1.5">
                <Loader2 className="w-3 h-3 animate-spin" />
                加载中...
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {!isTerminal && (
              <Button
                variant="secondary"
                onClick={() => cancelRunMutation.mutate(currentRunId)}
                disabled={cancelRunMutation.isPending}
                className="gap-1.5"
              >
                <XCircle className="w-4 h-4" />
                取消编排
              </Button>
            )}
            {isSucceeded && (
              <Button onClick={handleViewFinalVideo} className="gap-1.5">
                <Eye className="w-4 h-4" />
                查看成片
              </Button>
            )}
          </div>
        </div>
      </div>
    );
  };

  // 编排模式：分镜清单 + 参数 + 提交
  const renderOrchestrationSetup = () => (
    <div className="space-y-4">
      {/* 分镜清单 */}
      <div className="bg-card border border-border rounded-2xl overflow-hidden">
        <div className="px-5 py-3 border-b border-border flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-primary" />
            <span className="text-sm font-medium text-foreground">
              分镜清单
            </span>
          </div>
          <span className="text-xs text-muted-foreground font-mono">
            已选 {selectedCount}/{totalAvailable} 镜
          </span>
        </div>

        {/* 全选栏 */}
        <div className="px-5 py-2.5 border-b border-border bg-muted/30 flex items-center justify-between">
          <label className="flex items-center gap-2.5 cursor-pointer">
            <Checkbox
              checked={allSelected}
              onCheckedChange={toggleSelectAll}
              disabled={totalAvailable === 0}
              aria-label={allSelected ? '取消全选' : '全选'}
            />
            <span className="text-xs font-medium text-foreground">
              {allSelected ? '取消全选' : someSelected ? '部分选中' : '全选'}
            </span>
          </label>
          <span className="text-[11px] text-muted-foreground">
            {totalAvailable === 0 ? '暂无可用分镜图' : ''}
          </span>
        </div>

        {/* 分镜列表 */}
        <div className="max-h-[380px] overflow-y-auto divide-y divide-border">
          {shots.map((shot: ScriptShot, index: number) => {
            const state = shotGenStates.get(index);
            const hasImage = state?.status === 'succeeded' && state.imageUrl;
            const isChecked = selectedShotNos.has(shot.shotNo);
            const disabled = !hasImage;

            return (
              <div
                key={`${shot.shotNo}-${index}`}
                className={`px-5 py-3 flex items-center gap-3 transition-colors ${
                  disabled
                    ? 'opacity-50 cursor-not-allowed'
                    : 'hover:bg-muted/30 cursor-pointer'
                }`}
                onClick={() => {
                  if (!disabled) toggleShot(shot.shotNo);
                }}
              >
                <Checkbox
                  checked={isChecked}
                  onCheckedChange={() => {
                    if (!disabled) toggleShot(shot.shotNo);
                  }}
                  disabled={disabled}
                  aria-label={`选择 ${shot.shotNo}`}
                />

                {/* 分镜缩略图 */}
                <div className="w-14 h-10 rounded-md bg-muted overflow-hidden flex-shrink-0">
                  {hasImage && state?.imageUrl ? (
                    <Image
                      src={state.imageUrl}
                      alt={shot.shotNo}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <ImageIcon className="w-4 h-4 text-muted-foreground/40" />
                    </div>
                  )}
                </div>

                {/* 分镜信息 */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-0.5">
                    <span className="text-xs font-semibold text-foreground font-mono">
                      {shot.shotNo}
                    </span>
                    <span className="text-[10px] px-1.5 py-0.5 bg-muted text-muted-foreground rounded">
                      {translateShotType(shot.shotType) || '—'}
                    </span>
                    <span className="text-[10px] text-muted-foreground">
                      {shot.duration || '—'}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground line-clamp-1">
                    {shot.dialogueOriginal || shot.subtitle || shot.description?.slice(0, 40) || '—'}
                  </p>
                </div>

                {/* 状态指示 */}
                {disabled && (
                  <span className="text-[10px] text-muted-foreground flex-shrink-0">
                    等待分镜图
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* 生成参数（折叠） */}
      <div className="bg-card border border-border rounded-2xl overflow-hidden">
        <button
          type="button"
          className="w-full px-5 py-3 flex items-center justify-between hover:bg-muted/20 transition-colors"
          onClick={() => setParamsExpanded(!paramsExpanded)}
        >
          <div className="flex items-center gap-2">
            <Settings className="w-4 h-4 text-primary" />
            <span className="text-sm font-medium text-foreground">
              生成参数
            </span>
          </div>
          {paramsExpanded ? (
            <ChevronDown className="w-4 h-4 text-muted-foreground" />
          ) : (
            <ChevronRight className="w-4 h-4 text-muted-foreground" />
          )}
        </button>

        {paramsExpanded && (
          <div className="px-5 pb-5 space-y-4 border-t border-border pt-4">
            {/* 分辨率 / 比例 / 时长 */}
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="text-xs text-muted-foreground mb-1.5 block">
                  分辨率
                </label>
                <div className="px-3 py-2 bg-muted rounded-md text-sm text-foreground font-mono">
                  {resolution}
                </div>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1.5 block">
                  比例
                </label>
                <div className="px-3 py-2 bg-muted rounded-md text-sm text-foreground font-mono">
                  {aspectRatio}
                </div>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1.5 block">
                  单镜时长
                </label>
                <div className="px-3 py-2 bg-muted rounded-md text-sm text-foreground font-mono">
                  {videoDuration}s
                </div>
              </div>
            </div>

            {/* 画面风格 */}
            <div>
              <label className="text-xs text-muted-foreground mb-1.5 block">
                画面风格提示（可选）
              </label>
              <Textarea
                value={stylePrompt}
                onChange={(e) => setStylePrompt(e.target.value)}
                placeholder="例如：电影感调色、暖色调、柔焦背景..."
                className="min-h-[72px] resize-none text-sm"
              />
            </div>

            {/* 开关项 */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-foreground">字幕</p>
                  <p className="text-xs text-muted-foreground">
                    生成字幕并压制到视频中
                  </p>
                </div>
                <Switch
                  checked={subtitleEnabled}
                  onCheckedChange={setSubtitleEnabled}
                />
              </div>
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-foreground">背景音乐</p>
                  <p className="text-xs text-muted-foreground">
                    添加 BGM 背景音轨
                  </p>
                </div>
                <Switch
                  checked={bgmEnabled}
                  onCheckedChange={setBgmEnabled}
                />
              </div>
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-foreground">自动生成标题</p>
                  <p className="text-xs text-muted-foreground">
                    AI 生成发布标题与文案
                  </p>
                </div>
                <Switch
                  checked={autoGenerateTitleEnabled}
                  onCheckedChange={setAutoGenerateTitleEnabled}
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 提交按钮 */}
      <div className="flex items-center justify-between pt-2">
        <p className="text-xs text-muted-foreground">
          <Zap className="w-3.5 h-3.5 inline-block mr-1 -mt-0.5" />
          单镜约消耗若干积分，共 {selectedCount} 镜
        </p>
        <Button
          onClick={handleSubmitOrchestration}
          disabled={
            selectedCount === 0 ||
            submitRunMutation.isPending ||
            !selectedScript
          }
          className="gap-2 px-6"
          size="default"
        >
          {submitRunMutation.isPending ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Rocket className="w-4 h-4" />
          )}
          生成并出片
        </Button>
      </div>
    </div>
  );

  // 编排模式主视图
  const renderOrchestrationMode = () => (
    <div className="space-y-6">
      {currentRunId
        ? renderOrchestrationProgress()
        : renderOrchestrationSetup()}

      {/* 高级选项：逐镜模式 */}
      <div className="border border-border rounded-2xl overflow-hidden">
        <button
          type="button"
          className="w-full px-5 py-3 flex items-center justify-between hover:bg-muted/20 transition-colors bg-muted/10"
          onClick={() => setAdvancedExpanded(!advancedExpanded)}
        >
          <div className="flex items-center gap-2">
            <Wand2 className="w-4 h-4 text-muted-foreground" />
            <span className="text-sm font-medium text-foreground">
              高级选项
            </span>
            <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4 border-border text-muted-foreground">
              逐镜生成
            </Badge>
          </div>
          {advancedExpanded ? (
            <ChevronDown className="w-4 h-4 text-muted-foreground" />
          ) : (
            <ChevronRight className="w-4 h-4 text-muted-foreground" />
          )}
        </button>
        {advancedExpanded && (
          <div className="px-5 py-5 border-t border-border">
            {renderPerShotMode()}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="space-y-5">
      {/* 模式切换 */}
      <div className="flex items-center gap-1 p-1 bg-muted rounded-lg w-fit">
        <button
          type="button"
          onClick={() => handleModeChange('orchestration')}
          className={`px-4 py-1.5 rounded-md text-sm font-medium transition-all flex items-center gap-1.5 ${
            mode === 'orchestration'
              ? 'bg-background text-foreground shadow-sm'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          编排模式
        </button>
        <button
          type="button"
          onClick={() => handleModeChange('per_shot')}
          className={`px-4 py-1.5 rounded-md text-sm font-medium transition-all flex items-center gap-1.5 ${
            mode === 'per_shot'
              ? 'bg-background text-foreground shadow-sm'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <Film className="w-3.5 h-3.5" />
          逐镜模式（高级）
        </button>
      </div>

      {mode === 'orchestration'
        ? renderOrchestrationMode()
        : renderPerShotMode()}
    </div>
  );
};

export default Step5StoryboardVideo;
