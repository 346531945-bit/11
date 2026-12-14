import React, { useRef, useState, useEffect, useMemo } from 'react';
import { useMarket } from '@client/src/hooks/useMarket';
import { Plus, AlertCircle, RefreshCw } from 'lucide-react';
import { QueryErrorState } from '@client/src/components/QueryErrorState';
import {
  Alert,
  AlertDescription,
} from '@client/src/components/ui/alert';
import { toast } from 'sonner';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { logger } from '@lark-apaas/client-toolkit/logger';
import { getApiErrorMessage } from '@client/src/lib/api-error';
import PageHeader from '@client/src/components/ui/PageHeader';
import ConfirmDialog from '@client/src/components/ui/ConfirmDialog';
import {
  getScripts,
  getScript,
  createScript,
  updateScript,
  deleteScript,
  generateScript,
  analyzeVideo,
  batchGenerateScript,
  batchAdaptFromVideo,
  startViralRecreation,
  getViralRecreationTask,
  uploadVideo,
  fillChineseTranslation,
  batchLocalizeVietnamese,
  fissionScript,
} from '@client/src/api/scripts';
import { listProductsForPicker } from '@client/src/api/products-v2';
import { usePolling } from '@client/src/hooks/usePolling';
import { listCharactersForPicker } from '@client/src/api/characters-v2';
import { getAllCategories } from '@client/src/api/categories';
import {
  SCRIPT_SOURCES,
  SCRIPT_QUALITIES,
  MARKETS,
  MARKET_LABELS,
  VIRAL_REC_STAGES,
} from '@shared/api.interface';
import type {
  Script,
  ScriptListItem,
  ScriptShot,
  MasterStructure,
  Localization,
  Product,
  Character,
  GenerateScriptResponse,
  BatchGenerateScriptItem,
  VideoAnalysisStructure,
  MatchedProduct,
  ViralRecreationTask,
} from '@shared/api.interface';
import Toolbar from './Toolbar';
import ScriptCard from './ScriptCard';
import FissionDialog from './FissionDialog';
import CreateDialog, { type CreateTab } from './components/CreateDialog';
import {
  type ScriptFormState,
  initialFormState,
  emptyMasterStructure,
  emptyLocalization,
  emptyShot,
  HOOK_TYPES,
  DURATION_RANGES,
} from './scripts-types';

function getDurationBounds(range: string): { minDuration?: number; maxDuration?: number } {
  switch (range) {
    case 'under15':
      return { maxDuration: 14.999 };
    case '15to30':
      return { minDuration: 15, maxDuration: 30 };
    case '30to60':
      return { minDuration: 30.001, maxDuration: 60 };
    case 'over60':
      return { minDuration: 60.001 };
    default:
      return {};
  }
}

const ScriptsPage: React.FC = () => {
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);

  // === 列表筛选与分页 state ===
  const [filterSource, setFilterSource] = useState<string>('');
  const [filterCategory, setFilterCategory] = useState<string>('');
  const [filterMarket, setFilterMarket] = useState<string>('');
  const [filterHookType, setFilterHookType] = useState<string>('');
  const [filterDurationRange, setFilterDurationRange] = useState<string>('');
  const [filterQuality, setFilterQuality] = useState<string>('');
  const [filterKeyword, setFilterKeyword] = useState<string>('');
  const [allScripts, setAllScripts] = useState<ScriptListItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [listError, setListError] = useState<unknown>(null);
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(20);
  const [total, setTotal] = useState<number>(0);

  // === 展开详情 state：已加载的完整脚本详情 Map（展开时按需拉取） ===
  const [scriptDetails, setScriptDetails] = useState<Map<string, Script>>(new Map());
  const [detailLoadingIds, setDetailLoadingIds] = useState<Set<string>>(new Set());

  // === 展开详情 state ===
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  // === 创建/编辑对话框 state ===
  const [dialogOpen, setDialogOpen] = useState<boolean>(false);
  const [editingScript, setEditingScript] = useState<Script | null>(null);
  const [formState, setFormState] = useState<ScriptFormState>(initialFormState);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [activeCreateTab, setActiveCreateTab] = useState<CreateTab>('manual');

  // === 删除确认 state ===
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleteLoading, setDeleteLoading] = useState<boolean>(false);

  // === AI 生成相关 state ===
  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [selectedCharacterId, setSelectedCharacterId] = useState<string>('');
  const { market: globalMarket } = useMarket();
  const [generateMarket, setGenerateMarket] = useState<string>(globalMarket);
  const hasManualGenerateMarketRef = useRef<boolean>(false);
  const [generateLoading, setGenerateLoading] = useState<boolean>(false);
  const [hasGenerated, setHasGenerated] = useState<boolean>(false);

  // === 视频分析 / 爆款复刻 state ===
  const [videoUrlInput, setVideoUrlInput] = useState<string>('');
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState<string>('');
  const [videoUploading, setVideoUploading] = useState<boolean>(false);
  const [videoUploadProgress, setVideoUploadProgress] = useState<number>(0);
  const [videoDuration, setVideoDuration] = useState<number>(0);
  const [videoFilePath, setVideoFilePath] = useState<string>('');
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [videoAnalysisResult, setVideoAnalysisResult] = useState<VideoAnalysisStructure | null>(null);
  const [matchedProducts, setMatchedProducts] = useState<MatchedProduct[]>([]);
  const [recommendedSelectedIds, setRecommendedSelectedIds] = useState<string[]>([]);
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [batchGeneratedItems, setBatchGeneratedItems] = useState<BatchGenerateScriptItem[]>([]);
  const [batchSaving, setBatchSaving] = useState<boolean>(false);
  const [batchSaveProgress, setBatchSaveProgress] = useState<number>(0);
  const [expandedBatchProductIds, setExpandedBatchProductIds] = useState<Set<string>>(new Set());
  const [viralTaskId, setViralTaskId] = useState<string>('');
  const [viralTask, setViralTask] = useState<ViralRecreationTask | null>(null);
  const [viralTaskError, setViralTaskError] = useState<string>('');

  // === 翻译 / 批量本地化 state ===
  const [fillTranslationLoading, setFillTranslationLoading] = useState<boolean>(false);
  const [batchLocalizeLoading, setBatchLocalizeLoading] = useState<boolean>(false);
  const [batchLocalizeConfirmOpen, setBatchLocalizeConfirmOpen] = useState<boolean>(false);

  // === 脚本裂变 state ===
  const [selectedScriptIds, setSelectedScriptIds] = useState<Set<string>>(new Set());
  const [fissionOpen, setFissionOpen] = useState<boolean>(false);

  // === useQuery 数据 ===
  const { data: productsData } = useQuery({
    queryKey: ['products', 'all'],
    queryFn: () => listProductsForPicker({ page: 1, pageSize: 500 }),
    staleTime: 5 * 60 * 1000,
  });
  const products: Product[] = productsData?.items || [];

  const { data: categoriesData, isLoading: categoriesLoading } = useQuery({
    queryKey: ['categories', 'all'],
    queryFn: () => getAllCategories(),
    staleTime: 10 * 60 * 1000,
  });
  const categories = categoriesData?.items || [];

  const { data: charactersData } = useQuery({
    queryKey: ['characters', generateMarket || 'all'],
    queryFn: () => listCharactersForPicker(generateMarket || undefined),
    staleTime: 5 * 60 * 1000,
  });
  const characters: Character[] = charactersData?.items || [];

  const selectedProduct = products.find((p: Product) => p.id === selectedProductId);

  // === 加载脚本列表 ===
  const loadScripts = async () => {
    setLoading(true);
    try {
      const { minDuration, maxDuration } = getDurationBounds(filterDurationRange);
      const result = await getScripts({
        page,
        pageSize,
        source: filterSource || undefined,
        category: filterCategory || undefined,
        market: filterMarket || undefined,
        hookType: filterHookType || undefined,
        quality: filterQuality || undefined,
        keyword: filterKeyword || undefined,
        minDuration,
        maxDuration,
      });
      setAllScripts(result.items);
      setTotal(result.total);
      setListError(null);
    } catch (error: unknown) {
      logger.error('加载脚本列表失败', error);
      setListError(error);
      toast.error('加载脚本列表失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadScripts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, pageSize, filterSource, filterCategory, filterMarket, filterHookType, filterQuality, filterKeyword, filterDurationRange]);

  const handlePageSizeChange = (value: string) => {
    const size = Number(value);
    if (size > 0) {
      setPageSize(size);
      setPage(1);
    }
  };

  // === 翻译相关 ===
  const handleFillChineseTranslation = async () => {
    if (fillTranslationLoading) return;
    setFillTranslationLoading(true);
    try {
      const result = await fillChineseTranslation();
      toast.success(result.message || `已补全 ${result.total} 条翻译`);
      void loadScripts();
    } catch (error: unknown) {
      logger.error('补全中文翻译失败', error);
      const err = error as { response?: { data?: { error?: { message?: string } } } };
      const msg = err.response?.data?.error?.message || '补全中文翻译失败';
      toast.error(msg);
    } finally {
      setFillTranslationLoading(false);
    }
  };

  const handleBatchLocalizeVietnamese = async () => {
    if (batchLocalizeLoading) return;
    setBatchLocalizeLoading(true);
    try {
      const result = await batchLocalizeVietnamese([]);
      toast.success(`已开始批量本地化，共 ${result.total} 条脚本`);
      void loadScripts();
      setBatchLocalizeConfirmOpen(false);
    } catch (error: unknown) {
      logger.error('批量生成越南语失败', error);
      const err = error as { response?: { data?: { error?: { message?: string } } } };
      const msg = err.response?.data?.error?.message || '批量生成越南语失败';
      toast.error(msg);
    } finally {
      setBatchLocalizeLoading(false);
    }
  };

  // === 展开/收起：展开时异步拉取详情 ===
  const loadScriptDetail = async (id: string): Promise<Script | null> => {
    if (scriptDetails.has(id)) return scriptDetails.get(id) ?? null;
    if (detailLoadingIds.has(id)) return null;
    setDetailLoadingIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
    try {
      const detail = await getScript(id);
      setScriptDetails((prev) => {
        const next = new Map(prev);
        next.set(id, detail);
        return next;
      });
      return detail;
    } catch (error: unknown) {
      logger.error('加载脚本详情失败', error);
      toast.error('加载脚本详情失败');
      return null;
    } finally {
      setDetailLoadingIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  };

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
        void loadScriptDetail(id);
      }
      return next;
    });
  };

  const handleRefreshDetail = async (id: string) => {
    setDetailLoadingIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
    try {
      const detail = await getScript(id);
      setScriptDetails((prev) => {
        const next = new Map(prev);
        next.set(id, detail);
        return next;
      });
    } catch (error: unknown) {
      logger.error('刷新脚本详情失败', error);
      toast.error('刷新脚本详情失败');
    } finally {
      setDetailLoadingIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  };

  // === 创建/编辑对话框 ===
  const resetBranchState = () => {
    setSelectedProductId('');
    setSelectedCharacterId('');
    setGenerateMarket(globalMarket);
    hasManualGenerateMarketRef.current = false;
    setHasGenerated(false);
    setGenerateLoading(false);
    setVideoUrlInput('');
    setVideoFile(null);
    setVideoPreviewUrl('');
    setVideoUploading(false);
    setVideoUploadProgress(0);
    setVideoDuration(0);
    setVideoFilePath('');
    setAnalyzeError(null);
    setVideoAnalysisResult(null);
    setMatchedProducts([]);
    setRecommendedSelectedIds([]);
    setSelectedProductIds([]);
    setBatchGeneratedItems([]);
    setBatchSaving(false);
    setBatchSaveProgress(0);
    setExpandedBatchProductIds(new Set());
    setViralTaskId('');
    setViralTask(null);
    setViralTaskError('');
    setViralTaskError('');
  };

  const openCreateDialog = () => {
    setEditingScript(null);
    setFormState({ ...initialFormState, source: 'manual' });
    setActiveCreateTab('manual');
    resetBranchState();
    setDialogOpen(true);
  };

  const openEditDialog = async (script: ScriptListItem) => {
    const detail = await loadScriptDetail(script.id);
    const full: Script = detail ?? ({
      ...script,
      referenceVideo: '',
      referenceVideoUrl: '',
      masterStructure: { ...emptyMasterStructure },
      localization: { ...emptyLocalization },
      beforeAfter: '',
      shots: [],
      fullNarration: '',
      negativePrompts: [],
      callToAction: '',
      stickerConfig: {},
    } as Script);
    setEditingScript(full);
    setFormState({
      code: full.code,
      source: full.source,
      category: full.category,
      market: full.market,
      duration: full.duration,
      hookType: full.hookType,
      quality: full.quality,
      relatedProductCode: full.relatedProductCode || '',
      referenceVideo: full.referenceVideo || '',
      referenceVideoUrl: full.referenceVideoUrl || '',
      characterId: full.characterId || '',
      characterName: full.characterName || '',
      masterStructure: { ...emptyMasterStructure, ...full.masterStructure },
      localization: { ...emptyLocalization, ...full.localization },
      beforeAfter: full.beforeAfter,
      shots: full.shots.length > 0
        ? full.shots.map((s: ScriptShot) => ({ ...s }))
        : [{ ...emptyShot }],
      fullNarration: full.fullNarration,
      negativePromptsText: (full.negativePrompts || []).join('\n'),
      title: full.title || '',
      description: full.description || '',
      callToAction: full.callToAction || '',
      stickerConfig: full.stickerConfig || {},
      status: full.status || 'completed',
    });
    resetBranchState();
    // 编辑时直接展示表单
    setHasGenerated(full.source !== 'manual');
    setDialogOpen(true);
  };

  const closeDialog = () => {
    if (submitting) return;
    setDialogOpen(false);
    setEditingScript(null);
    resetBranchState();
  };

  const handleCreateTabChange = (tab: CreateTab) => {
    setActiveCreateTab(tab);
    const sourceMap: Record<CreateTab, string> = {
      manual: '人工上传',
      ai: 'AI生成',
      viral: '爆款复刻',
    };
    const newSource = sourceMap[tab];
    // 切换 tab 时保留基础字段，清空生成内容
    setFormState((prev) => ({
      ...prev,
      source: newSource,
      masterStructure: { ...emptyMasterStructure },
      localization: { ...emptyLocalization },
      beforeAfter: '',
      shots: [],
      fullNarration: '',
      negativePromptsText: '',
      relatedProductCode: '',
      referenceVideo: '',
      referenceVideoUrl: '',
      title: '',
      description: '',
      status: 'completed',
    }));
    setHasGenerated(tab === 'manual');
    setSelectedProductId('');
    setSelectedProductIds([]);
    setVideoUrlInput('');
    setVideoFile(null);
    setVideoPreviewUrl('');
    setAnalyzeError(null);
    setBatchGeneratedItems([]);
    setBatchSaving(false);
    setExpandedBatchProductIds(new Set());
  };

  // === 视频上传 ===
  const viralAutoStartedRef = useRef<boolean>(false);

  const handleVideoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const MAX_SIZE = 100 * 1024 * 1024;
    const ALLOWED_TYPES = ['video/mp4', 'video/quicktime', 'video/webm'];

    if (!ALLOWED_TYPES.includes(file.type)) {
      toast.error(`不支持的视频格式，仅支持 MP4、MOV、WebM`);
      return;
    }

    if (file.size > MAX_SIZE) {
      toast.error(`视频文件过大（${(file.size / 1024 / 1024).toFixed(1)}MB），最大支持 100MB`);
      return;
    }

    setVideoFile(file);
    const preview = URL.createObjectURL(file);
    setVideoPreviewUrl(preview);
    setAnalyzeError(null);
    setVideoFilePath('');
    setVideoDuration(0);
    setViralTaskError('');

    const video = document.createElement('video');
    video.preload = 'metadata';
    video.onloadedmetadata = () => {
      const dur = video.duration;
      setVideoDuration(dur);
      if (dur > 60) {
        toast.warning(`视频时长 ${dur.toFixed(1)} 秒，建议控制在 60 秒以内`);
      }
      URL.revokeObjectURL(preview);
    };
    video.onerror = () => {
      URL.revokeObjectURL(preview);
    };
    video.src = preview;

    // 选择文件后自动开始爆款复刻全流程
    if (viralAutoStartedRef.current) return;
    viralAutoStartedRef.current = true;
    void handleStartViralRecreation({ fileOverride: file });
  };

  // === 视频分析 mutation ===
  const analyzeVideoMutation = useMutation({
    mutationFn: async () => {
      let filePath = videoFilePath;
      let videoUrl = videoUrlInput.trim();

      if (videoFile) {
        setVideoUploading(true);
        setVideoUploadProgress(0);
        try {
          const result = await uploadVideo(videoFile, (p) => setVideoUploadProgress(p));
          filePath = result.filePath;
          setVideoFilePath(result.filePath);
          setVideoUploadProgress(100);
        } finally {
          setVideoUploading(false);
        }
      }

      return analyzeVideo({
        videoUrl: videoUrl || undefined,
        videoFilePath: filePath || undefined,
      });
    },
    onSuccess: (data) => {
      if (data.structure) {
        setVideoAnalysisResult(data.structure);
      }
      const matched = data.matchedProducts || [];
      setMatchedProducts(matched);
      const topIds = matched.slice(0, 3).map((p: MatchedProduct) => p.productId);
      setRecommendedSelectedIds(topIds);
      if (matched.length > 0) {
        setSelectedProductIds((prev) => {
          const set = new Set(prev);
          topIds.forEach((id: string) => set.add(id));
          return Array.from(set);
        });
      }
      toast.success('视频分析成功');
    },
    onError: (error: unknown) => {
      logger.error('视频分析失败', error);
      const err = error as { response?: { data?: { error?: { message?: string } } } };
      const msg = err.response?.data?.error?.message || '视频分析失败，请重试';
      setAnalyzeError(msg);
      setVideoAnalysisResult(null);
    },
  });

  const handleAnalyzeVideo = () => {
    if (!videoFile && !videoUrlInput.trim()) return;
    setAnalyzeError(null);
    setVideoAnalysisResult(null);
    setMatchedProducts([]);
    setRecommendedSelectedIds([]);
    analyzeVideoMutation.mutate();
  };

  // === 爆款复刻任务轮询（带退避和上限）===
  const viralPolling = usePolling({
    fn: async () => {
      const task = await getViralRecreationTask(viralTaskId);
      return task;
    },
    interval: 3000,
    enabled: !!viralTaskId && viralTaskId.length > 0,
    maxRetries: 30,
    backoff: true,
    stopOnTerminal: true,
    isTerminal: (data) => data.status === 'succeeded' || data.status === 'failed',
    onSuccess: (task: ViralRecreationTask) => {
      setViralTask(task);
      if (task.status === 'succeeded') {
        const matched = task.matchedProducts || [];
        setMatchedProducts(matched);
        const top3Ids = matched.slice(0, 3).map((p: MatchedProduct) => p.productId);
        setRecommendedSelectedIds(top3Ids);
        setSelectedProductIds(top3Ids);
        const scripts = task.generatedScripts || [];
        setBatchGeneratedItems(scripts);
        setHasGenerated(true);
        if (scripts.length > 0) {
          setExpandedBatchProductIds(new Set([scripts[0].productId]));
        }
        if (task.analysisStructure) {
          setVideoAnalysisResult(task.analysisStructure);
        }
        toast.success(`分析完成，已生成 ${scripts.length} 条脚本`);
      } else if (task.status === 'failed') {
        setViralTaskError(task.errorMessage || '任务执行失败');
        toast.error(task.errorMessage || '任务执行失败');
      }
    },
    onError: (pollError: unknown) => {
      logger.error('轮询一键任务状态失败', pollError);
    },
  });

  const handleStartViralRecreation = async (opts?: { fileOverride?: File | null; urlOverride?: string }) => {
    const file = opts?.fileOverride !== undefined ? opts.fileOverride : videoFile;
    const url = opts?.urlOverride !== undefined ? opts.urlOverride : videoUrlInput;
    if (!file && !url.trim()) {
      return;
    }
    if (viralTask && (viralTask.status === 'running' || viralTask.status === 'pending')) {
      return;
    }
    if (viralAutoStartedRef.current) {
      return;
    }

    setViralTaskError('');
    setViralTask(null);
    setMatchedProducts([]);
    setRecommendedSelectedIds([]);
    setSelectedProductIds([]);
    setBatchGeneratedItems([]);
    setHasGenerated(false);
    setVideoAnalysisResult(null);
    setAnalyzeError(null);

    let filePath = videoFilePath;

    if (file) {
      setVideoUploading(true);
      setVideoUploadProgress(0);
      try {
        const result = await uploadVideo(file, (p) => setVideoUploadProgress(p));
        filePath = result.filePath;
        setVideoFilePath(result.filePath);
        setVideoUploadProgress(100);
      } catch (uploadErr: unknown) {
        logger.error('视频上传失败', uploadErr);
        const err = uploadErr as { response?: { data?: { error?: { message?: string } } } };
        const msg = err.response?.data?.error?.message || '视频上传失败';
        toast.error(msg);
        setViralTaskError(msg);
        setVideoUploading(false);
        viralAutoStartedRef.current = false;
        return;
      } finally {
        setVideoUploading(false);
      }
    }

    try {
      const result = await startViralRecreation({
        videoUrl: url.trim() || undefined,
        videoFilePath: filePath || undefined,
      });
      setViralTaskId(result.taskId);
      viralAutoStartedRef.current = false;
      setViralTask({
        id: result.taskId,
        status: 'pending',
        currentStage: 'uploading',
        stageProgress: 5,
        errorMessage: '',
        videoUrl: url.trim(),
        videoFilePath: filePath,
        referenceVideoUrl: '',
        asrText: '',
        analysisStructure: null,
        matchedProducts: [],
        generatedScripts: [],
        selectedProductIds: [],
        duration: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        isStuck: false,
      });
      viralPolling.reset();
    } catch (startErr: unknown) {
      logger.error('创建一键任务失败', startErr);
      const err = startErr as { response?: { data?: { error?: { message?: string } } } };
      const msg = err.response?.data?.error?.message || '创建一键任务失败';
      setViralTaskError(msg);
      toast.error(msg);
      viralAutoStartedRef.current = false;
    }
  };

  // === AI 生成 market 选择 ===
  const handleGenerateMarketChange = (value: string) => {
    hasManualGenerateMarketRef.current = true;
    setGenerateMarket(value);
  };

  useEffect(() => {
    if (!hasManualGenerateMarketRef.current) {
      setGenerateMarket(globalMarket);
    }
  }, [globalMarket]);

  // === AI 单条生成 ===
  const handleGenerateScript = async () => {
    if (!selectedProductId) {
      toast.error('请先选择产品');
      return;
    }
    const isAiGenerate = formState.source === 'AI生成';
    const isCompetitor = formState.source === '爆款复刻';
    if (!isAiGenerate && !isCompetitor) return;

    const apiSource: 'ai' | 'competitor' = isCompetitor ? 'competitor' : 'ai';

    setGenerateLoading(true);
    try {
      const result: GenerateScriptResponse = await generateScript({
        productId: selectedProductId,
        source: apiSource,
        characterId: selectedCharacterId || undefined,
        referenceVideoUrl:
          isCompetitor ? videoUrlInput || undefined : undefined,
        market: generateMarket,
      });

      const product = selectedProduct;

      setFormState((prev) => ({
        ...prev,
        code: prev.code,
        category: result.category || product?.category || prev.category,
        market: result.market || globalMarket,
        duration: result.duration || prev.duration,
        hookType: result.hookType || prev.hookType,
        title: result.title || prev.title,
        description: result.description || prev.description,
        relatedProductCode: product?.code || prev.relatedProductCode,
        referenceVideoUrl:
          isCompetitor ? videoUrlInput : prev.referenceVideoUrl,
        characterId: result.characterId || prev.characterId,
        characterName: result.characterName || prev.characterName,
        masterStructure: result.masterStructure || { ...emptyMasterStructure },
        localization: result.localization || { ...emptyLocalization },
        beforeAfter: result.beforeAfter || '',
        shots: result.shots && result.shots.length > 0
          ? result.shots.map((s: ScriptShot) => ({ ...s }))
          : [{ ...emptyShot }],
        fullNarration: result.fullNarration || '',
        negativePromptsText: (result.negativePrompts || []).join('\n'),
      }));

      setHasGenerated(true);
      toast.success('脚本生成成功');
    } catch (error: unknown) {
      logger.error('生成脚本失败', error);
      const err = error as { response?: { data?: { error?: { message?: string } } } };
      toast.error(err.response?.data?.error?.message || '生成脚本失败');
    } finally {
      setGenerateLoading(false);
    }
  };

  // === 提交创建/编辑 ===
  const handleSubmit = async () => {
    if (!formState.category.trim()) {
      toast.error('请输入适配类目');
      return;
    }
    if (!formState.market.trim()) {
      toast.error('请输入市场');
      return;
    }
    if (!formState.title.trim()) {
      toast.error('请输入脚本标题');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        code: editingScript ? formState.code.trim() : '',
        source: formState.source,
        category: formState.category.trim(),
        market: formState.market.trim(),
        duration: formState.duration.trim(),
        hookType: formState.hookType.trim(),
        quality: formState.quality,
        relatedProductCode: formState.relatedProductCode.trim() || undefined,
        referenceVideo: formState.referenceVideo.trim() || undefined,
        referenceVideoUrl: formState.referenceVideoUrl.trim() || undefined,
        characterId: formState.characterId || undefined,
        characterName: formState.characterName || undefined,
        masterStructure: formState.masterStructure,
        localization: formState.localization,
        beforeAfter: formState.beforeAfter,
        shots: formState.shots.filter(
          (s: ScriptShot) => s.shotNo.trim() || s.description.trim(),
        ),
        fullNarration: formState.fullNarration,
        negativePrompts: formState.negativePromptsText
          .split('\n')
          .map((s: string) => s.trim())
          .filter(Boolean),
        title: formState.title.trim(),
        description: formState.description.trim(),
        callToAction: formState.callToAction,
        stickerConfig: formState.stickerConfig,
        status: formState.status || 'completed',
      };

      if (editingScript) {
        await updateScript(editingScript.id, payload);
        toast.success('脚本更新成功');
      } else {
        await createScript(payload);
        toast.success('脚本创建成功');
      }
      setDialogOpen(false);
      setEditingScript(null);
      resetBranchState();
      void loadScripts();
      void queryClient.invalidateQueries({ queryKey: ['scripts'] });
    } catch (error: unknown) {
      logger.error('保存脚本失败', error);
      const err = error as { response?: { data?: { error?: { message?: string } } } };
      toast.error(err.response?.data?.error?.message || '保存脚本失败');
    } finally {
      setSubmitting(false);
    }
  };

  // === 删除 ===
  const handleDelete = async () => {
    if (!deleteId) return;
    setDeleteLoading(true);
    try {
      await deleteScript(deleteId);
      toast.success('删除成功');
      setDeleteId(null);
      void loadScripts();
    } catch (error: unknown) {
      logger.error('删除脚本失败', error);
      toast.error(getApiErrorMessage(error, '删除脚本失败'));
    } finally {
      setDeleteLoading(false);
    }
  };

  // === 表单字段更新 ===
  const updateFormField = <K extends keyof ScriptFormState>(
    key: K,
    value: ScriptFormState[K],
  ) => {
    setFormState((prev) => ({ ...prev, [key]: value }));
  };

  const updateMasterField = <K extends keyof MasterStructure>(
    key: K,
    value: MasterStructure[K],
  ) => {
    setFormState((prev) => ({
      ...prev,
      masterStructure: { ...prev.masterStructure, [key]: value },
    }));
  };

  const updateLocalizationField = <K extends keyof Localization>(
    key: K,
    value: Localization[K],
  ) => {
    setFormState((prev) => ({
      ...prev,
      localization: { ...prev.localization, [key]: value },
    }));
  };

  const addShot = () => {
    setFormState((prev) => ({
      ...prev,
      shots: [...prev.shots, { ...emptyShot }],
    }));
  };

  const removeShot = (index: number) => {
    setFormState((prev) => {
      const next = [...prev.shots];
      next.splice(index, 1);
      return { ...prev, shots: next };
    });
  };

  const updateShotField = (
    index: number,
    key: keyof ScriptShot,
    value: string,
  ) => {
    setFormState((prev) => {
      const next = [...prev.shots];
      next[index] = { ...next[index], [key]: value };
      return { ...prev, shots: next };
    });
  };

  // === 爆款复刻：产品选择 ===
  const toggleProductSelect = (productId: string) => {
    setSelectedProductIds((prev) => {
      if (prev.includes(productId)) {
        return prev.filter((id: string) => id !== productId);
      }
      return [...prev, productId];
    });
  };

  const removeProduct = (productId: string) => {
    setSelectedProductIds((prev) => prev.filter((id: string) => id !== productId));
  };

  const toggleRecommendedProduct = (productId: string) => {
    setRecommendedSelectedIds((prev) => {
      if (prev.includes(productId)) {
        return prev.filter((id: string) => id !== productId);
      }
      return [...prev, productId];
    });
    setSelectedProductIds((prev) => {
      if (prev.includes(productId)) {
        return prev.filter((id: string) => id !== productId);
      }
      return [...prev, productId];
    });
  };

  const addAllRecommended = () => {
    const allIds = matchedProducts.map((p: MatchedProduct) => p.productId);
    setRecommendedSelectedIds(allIds);
    setSelectedProductIds((prev) => {
      const set = new Set(prev);
      allIds.forEach((id: string) => set.add(id));
      return Array.from(set);
    });
  };

  const removeAllRecommended = () => {
    setRecommendedSelectedIds([]);
    setSelectedProductIds((prev) =>
      prev.filter(
        (id: string) =>
          !matchedProducts.some((p: MatchedProduct) => p.productId === id),
      ),
    );
  };

  const addSelectedRecommendedToList = () => {
    if (recommendedSelectedIds.length === 0) {
      toast.error('请先勾选推荐产品');
      return;
    }
    setSelectedProductIds((prev) => {
      const set = new Set(prev);
      recommendedSelectedIds.forEach((id: string) => set.add(id));
      return Array.from(set);
    });
    toast.success(`已添加 ${recommendedSelectedIds.length} 个产品到生成列表`);
  };

  // === 爆款复刻：批量生成 ===
  const handleBatchGenerateScript = async () => {
    if (selectedProductIds.length === 0) {
      toast.error('请至少选择一个产品');
      return;
    }
    setGenerateLoading(true);
    try {
      const isCompetitor = formState.source === '爆款复刻';
      let result: { items: BatchGenerateScriptItem[] };

      if (isCompetitor && videoAnalysisResult) {
        result = await batchAdaptFromVideo({
          productIds: selectedProductIds,
          analysisStructure: videoAnalysisResult,
          referenceVideoUrl:
            videoUrlInput || videoFilePath || undefined,
        });
      } else {
        result = await batchGenerateScript({
          productIds: selectedProductIds,
          referenceVideoUrl: videoUrlInput || undefined,
          analysisStructure: videoAnalysisResult || undefined,
        });
      }
      setBatchGeneratedItems(result.items);
      setHasGenerated(true);
      toast.success(`成功生成 ${result.items.length} 条脚本`);
    } catch (error: unknown) {
      logger.error('批量生成脚本失败', error);
      const err = error as { response?: { data?: { error?: { message?: string } } } };
      toast.error(err.response?.data?.error?.message || '批量生成脚本失败');
    } finally {
      setGenerateLoading(false);
    }
  };

  const toggleBatchItemExpand = (productId: string) => {
    setExpandedBatchProductIds((prev) => {
      const next = new Set(prev);
      if (next.has(productId)) {
        next.delete(productId);
      } else {
        next.add(productId);
      }
      return next;
    });
  };

  const updateBatchItemScript = <K extends keyof GenerateScriptResponse>(
    productId: string,
    key: K,
    value: GenerateScriptResponse[K],
  ) => {
    setBatchGeneratedItems((prev) =>
      prev.map((item: BatchGenerateScriptItem) =>
        item.productId === productId
          ? { ...item, script: { ...item.script, [key]: value } }
          : item,
      ),
    );
  };

  const updateBatchItemMasterStructure = <K extends keyof MasterStructure>(
    productId: string,
    key: K,
    value: MasterStructure[K],
  ) => {
    setBatchGeneratedItems((prev) =>
      prev.map((item: BatchGenerateScriptItem) =>
        item.productId === productId
          ? {
              ...item,
              script: {
                ...item.script,
                masterStructure: { ...item.script.masterStructure, [key]: value },
              },
            }
          : item,
      ),
    );
  };

  const updateBatchItemLocalization = <K extends keyof Localization>(
    productId: string,
    key: K,
    value: Localization[K],
  ) => {
    setBatchGeneratedItems((prev) =>
      prev.map((item: BatchGenerateScriptItem) =>
        item.productId === productId
          ? {
              ...item,
              script: {
                ...item.script,
                localization: { ...item.script.localization, [key]: value },
              },
            }
          : item,
      ),
    );
  };

  const updateBatchItemShot = (
    productId: string,
    index: number,
    key: keyof ScriptShot,
    value: string,
  ) => {
    setBatchGeneratedItems((prev) =>
      prev.map((item: BatchGenerateScriptItem) => {
        if (item.productId !== productId) return item;
        const nextShots = [...item.script.shots];
        nextShots[index] = { ...nextShots[index], [key]: value };
        return { ...item, script: { ...item.script, shots: nextShots } };
      }),
    );
  };

  const addBatchItemShot = (productId: string) => {
    setBatchGeneratedItems((prev) =>
      prev.map((item: BatchGenerateScriptItem) =>
        item.productId === productId
          ? { ...item, script: { ...item.script, shots: [...item.script.shots, { ...emptyShot }] } }
          : item,
      ),
    );
  };

  const removeBatchItemShot = (productId: string, index: number) => {
    setBatchGeneratedItems((prev) =>
      prev.map((item: BatchGenerateScriptItem) => {
        if (item.productId !== productId) return item;
        const nextShots = [...item.script.shots];
        nextShots.splice(index, 1);
        return { ...item, script: { ...item.script, shots: nextShots } };
      }),
    );
  };

  const handleSaveSingleBatchItem = async (productId: string) => {
    const item = batchGeneratedItems.find((i: BatchGenerateScriptItem) => i.productId === productId);
    if (!item) return;
    const { script } = item;
    setBatchSaving(true);
    try {
      await createScript({
        code: '',
        source: formState.source,
        category: script.category,
        market: script.market,
        duration: script.duration,
        hookType: script.hookType,
        quality: script.quality,
        title: script.title || `${item.productCode} 脚本`,
        description: script.description || '',
        relatedProductCode: item.productCode,
        referenceVideoUrl: videoUrlInput || undefined,
        masterStructure: script.masterStructure,
        localization: script.localization,
        beforeAfter: script.beforeAfter,
        shots: script.shots.filter(
          (s: ScriptShot) => s.shotNo.trim() || s.description.trim(),
        ),
        fullNarration: script.fullNarration,
        negativePrompts: script.negativePrompts,
      });
      toast.success(`「${item.productCode}」脚本保存成功`);
      setBatchGeneratedItems((prev) =>
        prev.filter((i: BatchGenerateScriptItem) => i.productId !== productId),
      );
      setRecommendedSelectedIds((prev) => prev.filter((id: string) => id !== productId));
      void loadScripts();
      void queryClient.invalidateQueries({ queryKey: ['scripts'] });
    } catch (error: unknown) {
      logger.error('保存脚本失败', error);
      const err = error as { response?: { data?: { error?: { message?: string } } } };
      toast.error(err.response?.data?.error?.message || '保存脚本失败');
    } finally {
      setBatchSaving(false);
    }
  };

  const handleBatchSaveAll = async () => {
    // 只保存勾选的产品脚本
    const itemsToSave = batchGeneratedItems.filter(
      (item: BatchGenerateScriptItem) => recommendedSelectedIds.includes(item.productId),
    );
    if (itemsToSave.length === 0) {
      toast.error('请至少勾选一个产品');
      return;
    }
    setBatchSaving(true);
    setBatchSaveProgress(0);
    let successCount = 0;
    const total = itemsToSave.length;
    try {
      for (const item of itemsToSave) {
        const { script } = item;
        await createScript({
          code: '',
          source: formState.source,
          category: script.category,
          market: script.market,
          duration: script.duration,
          hookType: script.hookType,
          quality: script.quality,
          relatedProductCode: item.productCode,
          referenceVideoUrl: videoUrlInput || undefined,
          masterStructure: script.masterStructure,
          localization: script.localization,
          beforeAfter: script.beforeAfter,
          shots: script.shots.filter(
            (s: ScriptShot) => s.shotNo.trim() || s.description.trim(),
          ),
          fullNarration: script.fullNarration,
          negativePrompts: script.negativePrompts,
          title: script.title || `${item.productCode} 脚本`,
          description: script.description || '',
          status: 'completed',
        });
        successCount += 1;
        setBatchSaveProgress(Math.round((successCount / total) * 100));
      }
      toast.success(`成功保存 ${successCount} 条脚本`);
      // 从列表中移除已保存的项
      setBatchGeneratedItems((prev) =>
        prev.filter(
          (item: BatchGenerateScriptItem) => !recommendedSelectedIds.includes(item.productId),
        ),
      );
      setRecommendedSelectedIds([]);
      void loadScripts();
      void queryClient.invalidateQueries({ queryKey: ['scripts'] });
    } catch (error: unknown) {
      logger.error('批量保存脚本失败', error);
      const err = error as { response?: { data?: { error?: { message?: string } } } };
      toast.error(
        `${err.response?.data?.error?.message || '批量保存失败'}（已保存 ${successCount}/${total} 条）`,
      );
    } finally {
      setBatchSaving(false);
      setBatchSaveProgress(0);
    }
  };

  // === URL 输入后自动开始分析 ===
  const urlDebounceRef = useRef<number | null>(null);

  const handleViralUrlChange = (val: string) => {
    setVideoUrlInput(val);
    if (urlDebounceRef.current) {
      window.clearTimeout(urlDebounceRef.current);
      urlDebounceRef.current = null;
    }
    const trimmed = val.trim();
    if (!trimmed) return;
    // 简单校验 URL 格式
    if (!/^https?:\/\//i.test(trimmed)) return;

    urlDebounceRef.current = window.setTimeout(() => {
      // debounce 回调内再校验状态，避免 timeout 期间状态已变化
      if (viralTask && (viralTask.status === 'running' || viralTask.status === 'pending')) return;
      if (viralTask && viralTask.status === 'succeeded') return;
      if (viralAutoStartedRef.current) return;
      viralAutoStartedRef.current = true;
      void handleStartViralRecreation({ urlOverride: trimmed });
    }, 800);
  };

  // === 计算值 ===
  const canGenerate = activeCreateTab === 'viral'
    ? selectedProductIds.length > 0
    : !!selectedProductId;

  // 清理 debounce
  useEffect(() => {
    return () => {
      if (urlDebounceRef.current) {
        window.clearTimeout(urlDebounceRef.current);
      }
    };
  }, []);

  return (
    <div className="p-6">
      <PageHeader
        title="脚本库"
        description="主表 9 项＋分镜＋本地化预设＋译文四层。展开看逐镜，一条视频只有一个钩子"
        action={
          <button
            onClick={openCreateDialog}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-md bg-primary text-primary-foreground hover:opacity-90 transition-opacity"
          >
            <Plus className="w-4 h-4" />
            新增脚本
          </button>
        }
      />

      <Toolbar
        filterSource={filterSource}
        onFilterSourceChange={(v) => { setFilterSource(v); setPage(1); }}
        filterCategory={filterCategory}
        onFilterCategoryChange={(v) => { setFilterCategory(v); setPage(1); }}
        filterMarket={filterMarket}
        onFilterMarketChange={(v) => { setFilterMarket(v); setPage(1); }}
        filterHookType={filterHookType}
        onFilterHookTypeChange={(v) => { setFilterHookType(v); setPage(1); }}
        filterDurationRange={filterDurationRange}
        onFilterDurationRangeChange={(v) => { setFilterDurationRange(v); setPage(1); }}
        filterQuality={filterQuality}
        onFilterQualityChange={(v) => { setFilterQuality(v); setPage(1); }}
        filterKeyword={filterKeyword}
        onFilterKeywordChange={(v) => { setFilterKeyword(v); setPage(1); }}
        categories={categories}
        categoriesLoading={categoriesLoading}
        resultCount={total}
        onReset={() => {
          setFilterSource('');
          setFilterCategory('');
          setFilterMarket('');
          setFilterHookType('');
          setFilterDurationRange('');
          setFilterQuality('');
          setFilterKeyword('');
          setPage(1);
        }}
        onBatchLocalize={() => setBatchLocalizeConfirmOpen(true)}
        batchLocalizeLoading={batchLocalizeLoading}
        onFillTranslation={handleFillChineseTranslation}
        fillTranslationLoading={fillTranslationLoading}
        onCreateClick={openCreateDialog}
        onFissionClick={() => setFissionOpen(true)}
        fissionDisabled={selectedScriptIds.size === 0}
      />

      {/* 错误状态：有旧数据时顶部提示 */}
      {listError && allScripts.length > 0 && (
        <Alert variant="destructive" className="mb-4">
          <AlertCircle className="size-4" />
          <AlertDescription className="flex items-center justify-between gap-4">
            <span>数据加载失败，当前显示的可能是过期数据</span>
            <button
              onClick={() => { void loadScripts(); }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md border border-destructive text-destructive hover:bg-destructive/10 transition-colors shrink-0"
            >
              <RefreshCw className="size-3.5" />
              点击重试
            </button>
          </AlertDescription>
        </Alert>
      )}

      {/* 错误状态：无旧数据时展示完整错误态 */}
      {listError && allScripts.length === 0 && !loading && (
        <QueryErrorState
          error={listError}
          onRetry={() => { void loadScripts(); }}
          title="加载失败"
        />
      )}

      {(!listError || allScripts.length > 0) && (
        <>
      {/* 概览条：口径说明 + 当前页分布，不改任何数据 */}
      {allScripts.length > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-3">
          <div className="bg-card border border-border rounded-lg px-4 py-3">
            <div className="text-[11.5px] text-muted-foreground">脚本总数</div>
            <div className="text-xl font-semibold font-mono tabular-nums mt-0.5">{total}</div>
            <div className="text-[11px] text-muted-foreground mt-0.5">含全部来源与状态</div>
          </div>
          <div className="bg-card border border-border rounded-lg px-4 py-3">
            <div className="text-[11.5px] text-muted-foreground">本页已投产</div>
            <div className="text-xl font-semibold font-mono tabular-nums mt-0.5">
              {allScripts.filter((s) => s.status === 'produced' || s.status === '已投产').length}
            </div>
            <div className="text-[11px] text-muted-foreground mt-0.5">已进过出片队列</div>
          </div>
          <div className="bg-card border border-border rounded-lg px-4 py-3">
            <div className="text-[11.5px] text-muted-foreground">本页裂变</div>
            <div className="text-xl font-semibold font-mono tabular-nums mt-0.5">
              {allScripts.filter((s) => s.source === 'fission' || s.source === '裂变' || s.parentScriptId).length}
            </div>
            <div className="text-[11px] text-muted-foreground mt-0.5">由母版派生而来</div>
          </div>
          <div className="bg-card border border-border rounded-lg px-4 py-3">
            <div className="text-[11.5px] text-muted-foreground">本页未完成</div>
            <div className="text-xl font-semibold font-mono tabular-nums mt-0.5">
              {allScripts.filter((s) => !['completed', 'produced', '已完成', '已投产'].includes(s.status)).length}
            </div>
            <div className="text-[11px] text-muted-foreground mt-0.5">草稿与失败，不能出片</div>
          </div>
        </div>
      )}

      {/* 列表表头：字段口径与数据表清单 V1.1 对齐 */}
      {allScripts.length > 0 && (
        <div className="hidden md:flex items-center gap-3 px-4 py-2 mb-1.5 text-[11px] text-muted-foreground bg-muted/40 rounded-md">
          <span className="w-4 shrink-0" />
          <span className="w-4 shrink-0" />
          <span className="w-[100px] shrink-0">脚本编号</span>
          <span className="w-[64px] shrink-0">来源</span>
          <span className="flex-1 min-w-0">概念 · 人物 · 分镜参数</span>
          <span className="w-[84px] shrink-0">类目</span>
          <span className="w-[64px] shrink-0">市场</span>
          <span className="flex-1 min-w-0">标题</span>
          <span className="w-[56px] shrink-0">镜数</span>
          <span className="w-[56px] shrink-0">质量</span>
          <span className="w-[80px] shrink-0 text-right">操作</span>
        </div>
      )}

      {/* 脚本列表 */}
      <div className="space-y-2">
        {loading && allScripts.length === 0 ? (
          <div className="text-center py-12 text-sm text-muted-foreground">
            加载中...
          </div>
        ) : allScripts.length === 0 ? (
          <div className="text-center py-16 text-sm text-muted-foreground border border-dashed border-border rounded-lg bg-card">
            暂无脚本，点击右上角「新增脚本」创建
          </div>
        ) : (
          allScripts.map((script: ScriptListItem) => (
            <ScriptCard
              key={script.id}
              script={script}
              detail={scriptDetails.get(script.id) ?? null}
              detailLoading={detailLoadingIds.has(script.id)}
              isExpanded={expandedIds.has(script.id)}
              onToggleExpand={() => toggleExpand(script.id)}
              onEdit={() => openEditDialog(script)}
              onDelete={() => setDeleteId(script.id)}
              selectable
              isSelected={selectedScriptIds.has(script.id)}
              onSelect={(selected: boolean) => {
                setSelectedScriptIds((prev) => {
                  const next = new Set(prev);
                  if (selected) next.add(script.id);
                  else next.delete(script.id);
                  return next;
                });
              }}
              onRefreshDetail={() => void handleRefreshDetail(script.id)}
            />
          ))
        )}
      </div>

      {/* 分页 */}
      {total > 0 && (
        <div className="flex flex-col md:flex-row items-center justify-between gap-3 mt-6 pt-4 border-t border-border">
          <div className="text-sm text-muted-foreground">
            共 {total} 条记录
          </div>
          <div className="flex items-center gap-2">
            <select
              value={String(pageSize)}
              onChange={(e: React.ChangeEvent<HTMLSelectElement>) => handlePageSizeChange(e.target.value)}
              className="px-2 py-1.5 text-sm bg-background border border-border rounded-md text-foreground focus:outline-none focus:border-primary"
            >
              {[10, 20, 50, 100].map((n) => (
                <option key={n} value={n}>{n} 条/页</option>
              ))}
            </select>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
                className="px-3 py-1.5 text-sm bg-secondary text-foreground rounded-md hover:bg-accent transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                上一页
              </button>
              <span className="px-3 py-1.5 text-sm text-foreground">
                {page} / {Math.ceil(total / pageSize) || 1}
              </span>
              <button
                onClick={() => setPage((p) => p + 1)}
                disabled={page >= Math.ceil(total / pageSize)}
                className="px-3 py-1.5 text-sm bg-secondary text-foreground rounded-md hover:bg-accent transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                下一页
              </button>
            </div>
          </div>
        </div>
      )}
        </>
      )}

      {/* 创建/编辑对话框 */}
      <CreateDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        activeTab={activeCreateTab}
        onTabChange={handleCreateTabChange}
        editingScript={!!editingScript}
        submitting={submitting}
        onSubmit={handleSubmit}
        products={products}
        characters={characters}
        categories={categories}
        categoriesLoading={categoriesLoading}
        formState={formState}
        onUpdateField={updateFormField}
        onUpdateMasterField={updateMasterField}
        onUpdateLocalizationField={updateLocalizationField}
        onAddShot={addShot}
        onRemoveShot={removeShot}
        onUpdateShotField={updateShotField}
        selectedProductId={selectedProductId}
        onSelectedProductChange={setSelectedProductId}
        generateMarket={generateMarket}
        onGenerateMarketChange={handleGenerateMarketChange}
        selectedCharacterId={selectedCharacterId}
        onSelectedCharacterChange={setSelectedCharacterId}
        selectedProduct={selectedProduct}
        hasGenerated={hasGenerated}
        generateLoading={generateLoading}
        canGenerate={canGenerate}
        onGenerateScript={handleGenerateScript}
        videoUrlInput={videoUrlInput}
        onVideoUrlChange={handleViralUrlChange}
        videoFile={videoFile}
        videoPreviewUrl={videoPreviewUrl}
        videoUploading={videoUploading}
        videoUploadProgress={videoUploadProgress}
        videoDuration={videoDuration}
        viralTaskError={viralTaskError}
        viralTask={viralTask}
        fileInputRef={fileInputRef}
        onVideoFileChange={handleVideoFileChange}
        videoAnalysisResult={videoAnalysisResult}
        matchedProducts={matchedProducts}
        recommendedSelectedIds={recommendedSelectedIds}
        onToggleRecommendedProduct={toggleRecommendedProduct}
        onAddAllRecommended={addAllRecommended}
        onRemoveAllRecommended={removeAllRecommended}
        batchGeneratedItems={batchGeneratedItems}
        expandedBatchProductIds={expandedBatchProductIds}
        batchSaving={batchSaving}
        batchSaveProgress={batchSaveProgress}
        onToggleBatchItemExpand={toggleBatchItemExpand}
        onUpdateBatchItemScript={updateBatchItemScript}
        onUpdateBatchItemMasterStructure={updateBatchItemMasterStructure}
        onUpdateBatchItemLocalization={updateBatchItemLocalization}
        onUpdateBatchItemShot={updateBatchItemShot}
        onAddBatchItemShot={addBatchItemShot}
        onRemoveBatchItemShot={removeBatchItemShot}
        onSaveSingleBatchItem={handleSaveSingleBatchItem}
        onBatchSaveAll={handleBatchSaveAll}
      />

      {/* 删除确认 */}
      <ConfirmDialog
        open={deleteId !== null}
        title="确认删除"
        message="仅删除当前脚本记录，已生成的分镜视频、成片保留，相关引用将置空，无法恢复。"
        confirmText="确认删除"
        cancelText="取消"
        loading={deleteLoading}
        onConfirm={handleDelete}
        onCancel={() => setDeleteId(null)}
      />

      {/* 批量生成越南语确认 */}
      <ConfirmDialog
        open={batchLocalizeConfirmOpen}
        title="批量生成越南语"
        message={`将对当前脚本库中的脚本批量生成越南语本地化版本（建议先确认越南语 TTS 服务商配置可用），确认继续？`}
        confirmText="确认生成"
        cancelText="取消"
        loading={batchLocalizeLoading}
        onConfirm={handleBatchLocalizeVietnamese}
        onCancel={() => setBatchLocalizeConfirmOpen(false)}
      />

      {/* 脚本裂变 */}
      <FissionDialog
        open={fissionOpen}
        onClose={() => setFissionOpen(false)}
        selectedScripts={allScripts.filter((s: ScriptListItem) => selectedScriptIds.has(s.id))}
        categories={categories.map((c) => ({ id: c.id, name: c.name }))}
        onSuccess={() => {
          setSelectedScriptIds(new Set());
          void loadScripts();
        }}
      />
    </div>
  );
};

export default ScriptsPage;
