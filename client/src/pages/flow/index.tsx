import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import _debounce from 'lodash/debounce';
import PageHeader from '@client/src/components/ui/PageHeader';
import { Button } from '@client/src/components/ui/button';
import { useNavigate } from 'react-router-dom';
import { listProductsForPicker } from '@client/src/api/products-v2';
import {
  getScripts,
  generateTts,
  batchGenerateTts,
  matchScript,
  generateScript,
  startStoryboardBatch,
  getStoryboardStatus,
  getStoryboardLatestStatus,
  getScript,
} from '@client/src/api/script-legacy';
import { generateCharacter, getRecommended } from '@client/src/api/characters';
import { listCharactersForPicker } from '@client/src/api/characters-v2';
import {
  runConsistencyCheck,
  getLatestConsistencyCheck,
} from '@client/src/api/consistency-check';
import { videoTasks, finalVideos } from '@client/src/api';
import { refreshVideoTaskStatus } from '@client/src/api/video-tasks';
import type {
  Product,
  Script,
  ScriptListItem,
  ScriptShot,
  Character,
  GenerateCharacterResponse,
  GenerateTtsResponse,
  BatchGenerateTtsResponse,
  ConsistencyCheckResult,
  CreateVideoTaskRequest,
  MatchScriptResponse,
  FinalVideo,
} from '@shared/api.interface';
import { MARKETS } from '@shared/api.interface';
import type { Market, VideoModelOption } from '@shared/api.interface';
import { useMarket } from '@client/src/hooks/useMarket';
import { logger } from '@lark-apaas/client-toolkit/logger';
import { getApiErrorMessage } from '@client/src/lib/api-error';
import { usePolling } from '@client/src/hooks/usePolling';
import { useKeyedPolling } from '@client/src/hooks/useKeyedPolling';
import VideoTaskList from '@client/src/components/video-task-list/VideoTaskList';

import StepProgressBar from './StepProgressBar';
import { isValidImageUrl, marketToLanguage } from './flow-utils';
import { validateReferenceAssets, validateReferenceImages } from '@client/src/utils/asset-validation';
import type { ShotGenState, TtsState } from './flow-types';
import { Eraser, Sparkles, FileVideo, PlayCircle, ArrowRight } from 'lucide-react';

import Step1ProductSelect from './steps/Step1ProductSelect';
import Step2MarketSelect from './steps/Step2MarketSelect';
import Step2CharacterSelect from './steps/Step2CharacterSelect';
import Step3ScriptSelect from './steps/Step3ScriptSelect';
import Step4StoryboardImage from './steps/Step4StoryboardImage';
import Step5StoryboardVideo from './steps/Step5StoryboardVideo';
import Step5Consistency from './steps/Step5Consistency';
import Step7Editing from './steps/Step7Editing';
import Step7FinalVideo from './steps/Step7FinalVideo';

const DRAFT_STORAGE_KEY = 'flow_wizard_draft';

interface FlowDraft {
  currentStep: number;
  selectedProduct: Product | null;
  selectedScript: Script | null;
  selectedCharacterId: string | null;
  autoGenerateCharacter: boolean;
  characterSkipped: boolean;
  generatedCharacter: GenerateCharacterResponse | null;
  shotGenStates: Array<[number, ShotGenState]>;
  ttsStates: Array<[number, TtsState]>;
  ttsLanguage: string;
  ttsVoice: string;
  consistencyResult: ConsistencyCheckResult | null;
  consistencySkipped: boolean;
  confirmedWarnings: string[];
  editShotOrder: string[];
  editResolution: string;
  editTransitionStyle: string;
  editBgmEnabled: boolean;
  editBgmTrackId: string;
  editBgmVolume: string;
  editShowSubtitle: boolean;
  editSubtitlePosition: string;
  editSubtitleAnimation: string;
  editShowStickers: boolean;
  taskModel: string;
  taskDuration: string;
  taskResolution: string;
  taskAspectRatio: string;
  autoGenerateStep5: boolean;
  videoModel: string;
  videoDuration: string;
  editColorPreset?: string;
  editEnableKenBurns?: boolean;
  editCrf?: number;
  editSubtitleStyle?: string;
  storyboardBatchStatus: 'idle' | 'generating' | 'completed' | 'error';
  storyboardScriptId: string | null;
}

const FlowPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'create' | 'list'>('create');
  const [currentStep, setCurrentStep] = useState<number>(1);
  const [draftRestored, setDraftRestored] = useState<boolean>(false);
  const { market: currentMarket, setMarket: setCurrentMarket } = useMarket();
  // step4 自动生成开关（localStorage 持久化）
  const [autoGenerateStep4, setAutoGenerateStep4] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('flow_step4_auto_generate');
      return saved !== 'false'; // 默认开启
    } catch {
      return true;
    }
  });
  // step5 自动生成开关（localStorage 持久化）
  const [autoGenerateStep5, setAutoGenerateStep5] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('flow_step5_auto_generate');
      return saved !== 'false'; // 默认开启
    } catch {
      return true;
    }
  });
  // 分镜视频参数
  const [videoModel, setVideoModel] = useState<string>('sd-2.5-fullblood-line2');
  const [videoDuration, setVideoDuration] = useState<string>('5');
  const [videoResolution] = useState<string>('720p');
  const [videoAspectRatio] = useState<string>('9:16');
  const [scripts, setScripts] = useState<ScriptListItem[]>([]);
  const [characters, setCharacters] = useState<Character[]>([]);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [selectedScript, setSelectedScript] = useState<Script | null>(null);
  const [selectedCharacterId, setSelectedCharacterId] = useState<string | null>(null);
  const [autoGenerateCharacter, setAutoGenerateCharacter] = useState<boolean>(false);
  const [characterSkipped, setCharacterSkipped] = useState<boolean>(false);
  const [scriptsLoading, setScriptsLoading] = useState<boolean>(false);
  const [charactersLoading, setCharactersLoading] = useState<boolean>(false);
  // 脚本自动匹配状态
  const [matchLoading, setMatchLoading] = useState<boolean>(false);
  const [matchResult, setMatchResult] = useState<MatchScriptResponse | null>(null);
  const autoMatchStartedRef = useRef<boolean>(false);
  const [searchKeyword, setSearchKeyword] = useState<string>('');
  const [debouncedKeyword, setDebouncedKeyword] = useState<string>('');
  const [productPage, setProductPage] = useState<number>(1);
  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [productsLoadingMore, setProductsLoadingMore] = useState<boolean>(false);
  const userSelectedCharacterRef = useRef<boolean>(false);
  // P0-3: 草稿恢复时跳过 product effect 的全量 reset
  const skipProductResetRef = useRef<boolean>(false);

  // AI 生成人物（flowState.character 扩展）
  const [generatedCharacter, setGeneratedCharacter] = useState<GenerateCharacterResponse | null>(null);
  const [generatingCharacter, setGeneratingCharacter] = useState<boolean>(false);
  const [generateCharacterError, setGenerateCharacterError] = useState<string | null>(null);
  const generatedCharacterStartedRef = useRef<boolean>(false);

  // 分镜图生成状态
  const [shotGenStates, setShotGenStates] = useState<Map<number, ShotGenState>>(new Map());
  const shotGenStatesRef = useRef<Map<number, ShotGenState>>(shotGenStates);
  const shotGenStartedRef = useRef<Set<number>>(new Set());

  // 同步 shotGenStates 到 ref，供定时器回调读取最新值
  useEffect(() => {
    shotGenStatesRef.current = shotGenStates;
  }, [shotGenStates]);
  const [storyboardAutoStarted, setStoryboardAutoStarted] = useState<boolean>(false);

  // 分镜图批量异步生成（轮询状态）
  const storyboardBatchTaskIdRef = useRef<string | null>(null);
  const storyboardBatchScriptIdRef = useRef<string | null>(null);
  const storyboardPollingActiveRef = useRef<boolean>(false);
  const [storyboardBatchStatus, setStoryboardBatchStatus] = useState<
    'idle' | 'generating' | 'completed' | 'error'
  >('idle');
  const [storyboardBatchProgress, setStoryboardBatchProgress] = useState<{
    total: number;
    completed: number;
  }>({ total: 0, completed: 0 });

  // 分镜图批量状态轮询（带退避和上限）
  const storyboardPolling = usePolling({
    fn: async () => {
      const scriptId = storyboardBatchScriptIdRef.current;
      const taskId = storyboardBatchTaskIdRef.current;
      if (!scriptId || !taskId) throw new Error('missing storyboard task info');
      return getStoryboardStatus(scriptId, taskId);
    },
    interval: 3000,
    enabled: storyboardBatchStatus === 'generating',
    maxRetries: 30,
    backoff: true,
    onSuccess: (status) => {
      setStoryboardBatchProgress({
        total: status.totalShots,
        completed: status.completedCount,
      });

      // 更新单镜头状态
      if (status.shots && status.shots.length > 0) {
        setShotGenStates((prev) => {
          const next = new Map(prev);
          for (const shot of status.shots) {
            const idx = shot.shotIndex;
            if (shot.status === 'succeeded' && shot.imageUrl) {
              next.set(idx, {
                status: 'succeeded',
                imageUrl: shot.imageUrl,
                model: shot.model,
              });
              shotGenStartedRef.current.add(idx);
            } else if (shot.status === 'failed') {
              next.set(idx, {
                status: 'failed',
                error: shot.error || '生成失败',
              });
              shotGenStartedRef.current.add(idx);
            } else if (shot.status === 'generating') {
              if (!next.has(idx) || next.get(idx)?.status !== 'succeeded') {
                next.set(idx, { status: 'generating' });
              }
              shotGenStartedRef.current.add(idx);
            }
          }
          return next;
        });
      }

      if (status.status === 'completed') {
        storyboardPollingActiveRef.current = false;
        setStoryboardBatchStatus('completed');
        toast.success(`分镜图生成完成：${status.completedCount}/${status.totalShots}`);
      } else if (status.status === 'error') {
        storyboardPollingActiveRef.current = false;
        setStoryboardBatchStatus('error');
        const msg = status.errorMessage || '分镜图生成失败';
        toast.error(msg);
      }
    },
    onError: (err: unknown) => {
      const taskId = storyboardBatchTaskIdRef.current;
      logger.error(`轮询分镜图状态失败 taskId=${taskId}`, err);
    },
    onMaxRetries: () => {
      storyboardPollingActiveRef.current = false;
      setStoryboardBatchStatus('error');
      toast.error('分镜图生成状态查询超时，请稍后重试或刷新页面');
    },
  });

  // 分镜视频生成状态（顶层，供一致性重生视频使用）
  const videoStartedRef = useRef<Set<number>>(new Set());
  const videoTaskIdByIndexRef = useRef<Map<number, string>>(new Map());

  // 分镜视频多镜头轮询管理器（带退避和上限）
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
    isTerminal: (task) => ['succeeded', 'failed', 'canceled'].includes(task.status),
    onSuccess: (key, task) => {
      const shotIndex = Number(key);
      if (task.status === 'succeeded') {
        setShotGenStates((prev) => {
          const next = new Map(prev);
          const state = next.get(shotIndex) || { status: 'succeeded' };
          next.set(shotIndex, {
            ...state,
            videoStatus: 'succeeded',
            videoUrl: task.resultUrl,
            videoModel: task.model,
          });
          return next;
        });
      } else if (task.status === 'failed') {
        setShotGenStates((prev) => {
          const next = new Map(prev);
          const state = next.get(shotIndex) || { status: 'succeeded' };
          next.set(shotIndex, {
            ...state,
            videoStatus: 'failed',
            videoError: task.errorMessage || '生成失败',
          });
          return next;
        });
        videoStartedRef.current.delete(shotIndex);
      } else if (task.status === 'canceled') {
        setShotGenStates((prev) => {
          const next = new Map(prev);
          const state = next.get(shotIndex) || { status: 'succeeded' };
          next.set(shotIndex, {
            ...state,
            videoStatus: 'canceled',
          });
          return next;
        });
      } else if (task.status === 'processing' || task.status === 'queued') {
        setShotGenStates((prev) => {
          const next = new Map(prev);
          const state = next.get(shotIndex);
          if (state && state.videoStatus !== task.status) {
            next.set(shotIndex, {
              ...state,
              videoStatus: task.status as ShotGenState['videoStatus'],
            });
          }
          return next;
        });
      }
    },
    onError: (key, err) => {
      const taskId = videoTaskIdByIndexRef.current.get(Number(key)) || 'unknown';
      logger.error(`轮询视频状态失败 taskId=${taskId}`, err);
    },
  });

  // TTS 配音状态
  const [ttsStates, setTtsStates] = useState<Map<number, TtsState>>(new Map());
  const ttsStartedRef = useRef<Set<number>>(new Set());
  const [ttsLanguage, setTtsLanguage] = useState<string>('vi');
  const [ttsVoice, setTtsVoice] = useState<string>('');
  const [ttsBatchGenerating, setTtsBatchGenerating] = useState<boolean>(false);

  // 一致性检查状态
  const [consistencyLevel, setConsistencyLevel] = useState<'image' | 'video'>('image');
  const [consistencyResult, setConsistencyResult] = useState<ConsistencyCheckResult | null>(null);
  const [consistencyLoading, setConsistencyLoading] = useState<boolean>(false);
  const [consistencyError, setConsistencyError] = useState<string | null>(null);
  const consistencyAutoStartedRef = useRef<boolean>(false);
  const consistencyRegenIndicesRef = useRef<number[]>([]);
  const [consistencyRegenActive, setConsistencyRegenActive] = useState<boolean>(false);

  // 一致性重生检测轮询（检查图生成完成后触发视频重生成）
  const consistencyRegenPolling = usePolling({
    fn: async () => {
      const indices = consistencyRegenIndicesRef.current;
      const states = shotGenStatesRef.current;
      let allDone = true;
      for (const idx of indices) {
        const state = states.get(idx);
        if (state?.status === 'succeeded') {
          if (!videoStartedRef.current.has(idx)) {
            void generateOneVideo(idx);
          }
        } else if (state?.status !== 'failed') {
          allDone = false;
        }
      }
      if (allDone) {
        setConsistencyRegenActive(false);
      }
      return { allDone };
    },
    interval: 3000,
    enabled: consistencyRegenActive,
    maxRetries: 60,
    backoff: false,
    stopOnTerminal: true,
    isTerminal: (data) => data.allDone,
  });

  // 警告确认（step6 warningsToConfirm + step8 风险确认）
  const [confirmedWarnings, setConfirmedWarnings] = useState<Set<string>>(new Set());
  const [confirmSubmitRisk, setConfirmSubmitRisk] = useState<boolean>(false);
  const [consistencySkipped, setConsistencySkipped] = useState<boolean>(false);

  // 第 7 步：剪辑参数
  const [editShotOrder, setEditShotOrder] = useState<string[]>([]);
  const [editResolution, setEditResolution] = useState<string>('1080p');
  const [editTransitionStyle, setEditTransitionStyle] = useState<string>('fade');
  const [editBgmEnabled, setEditBgmEnabled] = useState<boolean>(true);
  const [editBgmTrackId, setEditBgmTrackId] = useState<string>('upbeat-pop');
  const [editBgmVolume, setEditBgmVolume] = useState<string>('low');
  const [editShowSubtitle, setEditShowSubtitle] = useState<boolean>(true);
  const [editSubtitlePosition, setEditSubtitlePosition] = useState<string>('bottom');
  const [editSubtitleAnimation, setEditSubtitleAnimation] = useState<string>('fade');
  const [editShowStickers, setEditShowStickers] = useState<boolean>(true);
  const [editDragOverIndex, setEditDragOverIndex] = useState<number | null>(null);
  const [editDragSourceIndex, setEditDragSourceIndex] = useState<number | null>(null);
  const [editCoverType, setEditCoverType] = useState<'auto' | 'ai' | 'custom'>('auto');
  const [editCoverCustomUrl, setEditCoverCustomUrl] = useState<string>('');
  const [editCoverAiText, setEditCoverAiText] = useState<string>('');

  // 第 8 步：成片生成参数
  const [taskModel, setTaskModel] = useState<string>('SD-特价');
  const [taskProviderId, setTaskProviderId] = useState<string>('');
  const [taskDuration, setTaskDuration] = useState<string>('30s');
  const [taskResolution, setTaskResolution] = useState<string>('1080p');
  const [taskAspectRatio, setTaskAspectRatio] = useState<string>('9:16');
  // 剪辑调色与动效参数
  const [editColorPreset, setEditColorPreset] = useState<string>('vivid');
  const [editEnableKenBurns, setEditEnableKenBurns] = useState<boolean>(false);
  const [editCrf, setEditCrf] = useState<number>(23);
  const [editSubtitleStyle, setEditSubtitleStyle] = useState<string>('simple');

  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const debouncedSearch = useMemo(
    () =>
      _debounce((val: string) => {
        setDebouncedKeyword(val);
      }, 300),
    [],
  );

  useEffect(() => {
    debouncedSearch(searchKeyword);
    return () => {
      debouncedSearch.cancel();
    };
  }, [searchKeyword, debouncedSearch]);

  const {
    data: productsData,
    isLoading: productsLoading,
    error: productsError,
  } = useQuery({
    queryKey: ['flow-products', debouncedKeyword, currentMarket],
    queryFn: () =>
      listProductsForPicker({
        keyword: debouncedKeyword || undefined,
        page: 1,
        pageSize: 100,
      }),
    });

  // 关键词变化时重置分页，用第一页数据作为初始列表
  useEffect(() => {
    setProductPage(1);
    setAllProducts(productsData?.items ?? []);
  }, [productsData?.items, debouncedKeyword]);

  const products: Product[] = allProducts;
  const productsTotal: number = productsData?.total ?? 0;
  const hasMoreProducts: boolean = allProducts.length < productsTotal;
  const productsErrorMsg: string | null = productsError ? '产品加载失败' : null;

  // ===== 改动2：最近草稿列表（用于制作视频页入口）=====
  const {
    data: draftsData,
    isLoading: draftsLoading,
  } = useQuery({
    queryKey: ['flow-drafts'],
    queryFn: () =>
      finalVideos.listFinalVideos({
        page: 1,
        pageSize: 3,
        status: ['draft'],
      }),
    staleTime: 30_000,
    enabled: activeTab === 'create' && currentStep === 1,
  });

  const recentDrafts = draftsData?.items ?? [];

  const handleContinueDraft = useCallback(
    (draft: FinalVideo) => {
      // 找产品：从已加载的产品列表中匹配
      const matchedProduct = allProducts.find(
        (p: Product) => p.code === draft.productCode,
      );
      if (matchedProduct) {
        setSelectedProduct(matchedProduct);
      } else {
        // 没找到就先去产品选择第一步，用户自己选
        toast.info('未找到对应产品，请手动选择');
        return;
      }

      // 加载脚本并跳转到剪辑步骤
      let cancelled = false;
      const loadScriptAndGo = async () => {
        try {
          const scriptsResult = await getScripts({
            keyword: draft.scriptCode,
            page: 1,
            pageSize: 20,
          });
          if (cancelled) return;
          const matchedListItem = scriptsResult.items.find(
            (s: ScriptListItem) => s.code === draft.scriptCode,
          );
          if (!matchedListItem) {
            toast.error('未找到对应脚本');
            return;
          }
          const matchedScript = await getScript(matchedListItem.id);
          setSelectedScript(matchedScript);
          setCharacterSkipped(true);
          // 跳转到剪辑设置步骤（跳过人物/分镜/一致性，直接到剪辑）
          // 有 characterSkipped 时，Step 7 对应剪辑步骤
          setCurrentStep(8);
          toast.success(`已加载草稿：${draft.scriptName}`);
        } catch (err: unknown) {
          logger.error('加载草稿脚本失败', err);
          toast.error(getApiErrorMessage(err, '加载草稿失败'));
        }
      };
      void loadScriptAndGo();
    },
    [allProducts],
  );

  const handleLoadMoreProducts = async () => {
    if (productsLoadingMore || !hasMoreProducts) return;
    const nextPage = productPage + 1;
    setProductsLoadingMore(true);
    try {
      const data = await listProductsForPicker({
        keyword: debouncedKeyword || undefined,
        page: nextPage,
        pageSize: 100,
      });
      setAllProducts((prev) => [...prev, ...data.items]);
      setProductPage(nextPage);
    } catch (err: unknown) {
      logger.error('加载更多产品失败', err);
      toast.error('加载更多产品失败，请重试');
    } finally {
      setProductsLoadingMore(false);
    }
  };

  const [scriptsFallback, setScriptsFallback] = useState<boolean>(false);

  // 选中产品变化时，重置人物/脚本相关状态，加载对应脚本（按产品市场过滤）
  useEffect(() => {
    // P0-3: 草稿恢复期间跳过 reset，避免反向清空刚恢复的状态
    if (skipProductResetRef.current) {
      return;
    }
    // 切换产品时重置人物相关状态
    setSelectedCharacterId(null);
    setGeneratedCharacter(null);
    setGenerateCharacterError(null);
    setAutoGenerateCharacter(false);
    setCharacterSkipped(false);
    generatedCharacterStartedRef.current = false;
    userSelectedCharacterRef.current = false;

    // 切换产品时重置所有下游状态
    setSelectedScript(null);
    setShotGenStates(new Map());
    shotGenStartedRef.current.clear();
    setStoryboardAutoStarted(false);
    setTtsStates(new Map());
    ttsStartedRef.current.clear();
    setConsistencyResult(null);
    setConsistencyError(null);
    consistencyAutoStartedRef.current = false;
    setConsistencySkipped(false);
    setConsistencyLevel('image');
    setConfirmedWarnings(new Set());
    setConfirmSubmitRisk(false);
    clearAllVideoPolling();
    setMatchResult(null);
    setMatchLoading(false);
    autoMatchStartedRef.current = false;

    if (!selectedProduct) {
      setScripts([]);
      setScriptsFallback(false);
      return;
    }
    let mounted = true;
    const loadScripts = async () => {
      try {
        setScriptsLoading(true);
        setSelectedScript(null);
        setScriptsFallback(false);
        const data = await getScripts({
          category: selectedProduct.category,
          market: currentMarket,
        });
        if (!mounted) return;
        if (data.items.length > 0) {
          setScripts(data.items);
        } else {
          // 同市场无匹配时，降级为全市场匹配
          const allData = await getScripts({
            category: selectedProduct.category,
          });
          if (mounted) {
            setScripts(allData.items.slice(0, 10));
            setScriptsFallback(true);
          }
        }
      } catch (err) {
        if (mounted) {
          logger.error('加载脚本列表失败', err);
          toast.error(getApiErrorMessage(err, '加载脚本列表失败'));
        }
      } finally {
        if (mounted) {
          setScriptsLoading(false);
        }
      }
    };
    loadScripts();
    return () => {
      mounted = false;
    };
  }, [selectedProduct, currentMarket]);

  const loadCharacters = async (countryCode?: string) => {
    try {
      setCharactersLoading(true);
      const data = await listCharactersForPicker(countryCode || undefined);
      setCharacters(data.items);
    } catch (err) {
      logger.error('加载人物列表失败', err);
      toast.error(getApiErrorMessage(err, '加载人物列表失败'));
    } finally {
      setCharactersLoading(false);
    }
  };

  useEffect(() => {
    void loadCharacters(currentMarket || undefined);
  }, [currentMarket]);

  // 选中产品变化时，自动带出推荐人物（仅展示推荐，不自动选中）
  useEffect(() => {
    if (!selectedProduct) {
      return;
    }
    // P1-2: 不再自动选中推荐人物，改为仅加载推荐列表用于高亮展示
    // 保持 Step2 的「跳过」按钮始终可见，让路径B入口不被隐藏
    if (!userSelectedCharacterRef.current && !selectedCharacterId) {
      let mounted = true;
      const loadRecommended = async () => {
        try {
          const result = await getRecommended(selectedProduct.code);
          if (!mounted) return;
          // 仅记录推荐人物信息，不自动 setSelectedCharacterId
          if (result.character) {
            // 推荐人物信息可用于后续展示（如高亮标签），此处暂不做 UI 改动
            void result.character;
          }
        } catch (err) {
          if (mounted) {
            logger.error('加载推荐人物失败', err);
            // 推荐人物加载失败不阻塞主流程，静默降级
          }
        }
      };
      loadRecommended();
      return () => {
        mounted = false;
      };
    }
  }, [selectedProduct, selectedCharacterId]);

  const handleGenerateCharacter = async () => {
    if (!selectedProduct) {
      toast.error('请先选择产品');
      return;
    }
    try {
      setGeneratingCharacter(true);
      setGenerateCharacterError(null);
      const result = await generateCharacter({
        productCode: selectedProduct.code,
        scriptId: selectedScript?.id,
        market: currentMarket,
      });
      if (result.success && result.characterId) {
        setGeneratedCharacter(result);
        toast.success('人物形象生成成功');
      } else {
        setGenerateCharacterError(result.error || '生成失败');
        toast.error(result.error || '人物形象生成失败');
      }
    } catch (err: unknown) {
      logger.error('生成人物形象失败', err);
      const msg = getApiErrorMessage(err, '人物形象生成失败，请稍后重试');
      setGenerateCharacterError(msg);
      toast.error(msg);
    } finally {
      setGeneratingCharacter(false);
    }
  };

  // ===== 分镜图批量异步生成（轮询模式）=====
  const stopStoryboardPolling = () => {
    storyboardPollingActiveRef.current = false;
    setStoryboardBatchStatus((prev) => (prev === 'generating' ? 'idle' : prev));
  };

  const startStoryboardPolling = (scriptId: string, taskId: string) => {
    storyboardBatchScriptIdRef.current = scriptId;
    storyboardBatchTaskIdRef.current = taskId;
    storyboardPollingActiveRef.current = true;
    setStoryboardBatchStatus('generating');
    storyboardPolling.reset();
  };

  // 提交批量生成分镜图
  const startStoryboardGeneration = async (shotIndices?: number[]) => {
    if (!selectedScript || !selectedProduct) {
      toast.error('请先选择产品和脚本再生成分镜图');
      return;
    }
    if (storyboardPollingActiveRef.current) {
      toast.info('分镜图生成正在进行中，请稍候');
      return;
    }

    const shots = selectedScript.shots || [];
    const indices = shotIndices ?? shots.map((_s: ScriptShot, i: number) => i);
    if (indices.length === 0) return;

    // 标记所有待生成镜头为 generating
    setShotGenStates((prev) => {
      const next = new Map(prev);
      for (const idx of indices) {
        if (next.get(idx)?.status !== 'succeeded') {
          next.set(idx, { status: 'generating' });
        }
        shotGenStartedRef.current.add(idx);
      }
      return next;
    });

    try {
      const characterId = autoGenerateCharacter
        ? generatedCharacter?.characterId
        : selectedCharacterId ?? undefined;

      const result = await startStoryboardBatch(selectedScript.id, {
        productCode: selectedProduct.code,
        characterId,
        shotIndices: indices,
      });

      if (result.status === 'completed') {
        // 已经完成（缓存/快速路径）
        setStoryboardBatchStatus('completed');
        setStoryboardBatchProgress({ total: result.totalShots, completed: result.totalShots });
      } else {
        // 开始轮询
        startStoryboardPolling(selectedScript.id, result.taskId);
      }
    } catch (err: unknown) {
      logger.error('提交分镜图批量生成失败', err);
      const msg = getApiErrorMessage(err, '分镜图生成提交失败');
      toast.error(msg);
      setStoryboardBatchStatus('error');
      // 重置状态
      setShotGenStates((prev) => {
        const next = new Map(prev);
        for (const idx of indices) {
          if (next.get(idx)?.status === 'generating') {
            next.set(idx, { status: 'failed', error: msg });
          }
        }
        return next;
      });
    }
  };

  // 单张重试（加入批量生成）
  const retryShot = (shotIndex: number) => {
    if (!selectedScript) return;
    shotGenStartedRef.current.delete(shotIndex);
    void startStoryboardGeneration([shotIndex]);
  };

  // 重新生成所有失败的分镜图
  const regenerateFailedShots = () => {
    const shots = selectedScript?.shots || [];
    if (!selectedScript || shots.length === 0) return;
    const failedIndices: number[] = [];
    shots.forEach((_shot: ScriptShot, i: number) => {
      const state = shotGenStates.get(i);
      if (state?.status === 'failed') {
        failedIndices.push(i);
      }
    });
    if (failedIndices.length === 0) {
      toast.info('没有失败的分镜图');
      return;
    }
    for (const idx of failedIndices) {
      shotGenStartedRef.current.delete(idx);
    }
    void startStoryboardGeneration(failedIndices);
    toast.success(`已启动 ${failedIndices.length} 个失败分镜图重生成`);
  };

  // 并发控制工具：限制同时运行的 Promise 数量
  const pMap = async <T, R>(
    items: T[],
    fn: (item: T, index: number) => Promise<R>,
    concurrency: number = 2,
  ): Promise<R[]> => {
    const results: R[] = new Array(items.length);
    let index = 0;
    async function worker() {
      while (index < items.length) {
        const i = index++;
        results[i] = await fn(items[i], i);
      }
    }
    const workers = Array.from(
      { length: Math.min(concurrency, items.length) },
      () => worker(),
    );
    await Promise.all(workers);
    return results;
  };

  // ===== 脚本自动匹配 =====
  const autoMatchScript = async (productCode: string, market: string) => {
    if (autoMatchStartedRef.current) return;
    autoMatchStartedRef.current = true;
    setMatchLoading(true);
    setMatchResult(null);

    try {
      const characterId = autoGenerateCharacter
        ? generatedCharacter?.characterId
        : selectedCharacterId ?? undefined;

      const result: MatchScriptResponse = await matchScript({
        productCode,
        market,
        characterId,
      });
      setMatchResult(result);

      if (result.matched && result.script) {
        setSelectedScript(result.script);
        toast.success(`AI 已为你匹配最优脚本：${result.script.title || result.script.code}`);
        // 匹配成功，自动推进到下一步
        // 正常路径：脚本(3) → 分镜图(4)
        // 跳过人物路径：脚本(3) → AI生成人物(4) → 分镜图(5)
        setCurrentStep((prev) => prev + 1);
      } else {
        // 匹配失败，触发 AI 生成新脚本
        toast.info(`未找到匹配脚本，AI 正在为你生成新脚本...`);
        // 调用现有脚本生成逻辑
        const generateResult = await generateScript({
          productId: selectedProduct?.id || '',
          source: 'ai',
          characterId,
          market,
        });
        if (generateResult && generateResult.shots) {
          // 生成成功后构造一个 Script 对象设为选中
          const newScript: Script = {
            id: generateResult.id || 'ai-generated-' + Date.now(),
            code: generateResult.code || 'AI-' + Date.now(),
            source: 'ai',
            category: generateResult.category,
            market: generateResult.market,
            duration: generateResult.duration,
            hookType: generateResult.hookType,
            quality: generateResult.quality,
            title: generateResult.title || 'AI 生成脚本',
            description: generateResult.description || '',
            status: 'completed',
            masterStructure: generateResult.masterStructure,
            localization: generateResult.localization,
            beforeAfter: generateResult.beforeAfter,
            shots: generateResult.shots,
            fullNarration: generateResult.fullNarration,
            negativePrompts: generateResult.negativePrompts,
            callToAction: '',
            stickerConfig: {},
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          };
          setSelectedScript(newScript);
          toast.success('AI 已为你生成新脚本');
          // P1-3: 如果后端返回了 characterId（autoCreateCharacter 已生成），
          // 跳过人物路径直接复用，不再重复调用 generateCharacter
          if (characterSkipped && generateResult.characterId) {
            setGeneratedCharacter({
              success: true,
              characterId: generateResult.characterId,
              characterName: generateResult.characterName,
            });
            // 人物已在脚本生成时一并创建，跳过「生成人物」步直接到分镜图
            setCurrentStep((prev) => prev + 2);
          } else {
            setCurrentStep((prev) => prev + 1);
          }
        }
      }
    } catch (err: unknown) {
      logger.error('自动匹配脚本失败', err);
      const msg = getApiErrorMessage(err, 'AI 匹配脚本失败，请手动选择');
      toast.error(msg);
      setMatchResult(null);
    } finally {
      setMatchLoading(false);
    }
  };

  // ===== TTS 配音 =====
  const generateOneTts = async (scriptId: string, shotIndex: number) => {
    setTtsStates((prev) => {
      const next = new Map(prev);
      next.set(shotIndex, { status: 'generating' });
      return next;
    });
    ttsStartedRef.current.add(shotIndex);

    try {
      const result: GenerateTtsResponse = await generateTts(scriptId, {
        scriptId,
        shotIndex,
        language: ttsLanguage,
        voice: ttsVoice,
      });
      if (result.success && result.audioUrl) {
        setTtsStates((prev) => {
          const next = new Map(prev);
          next.set(shotIndex, {
            status: 'succeeded',
            audioUrl: result.audioUrl,
            duration: result.duration,
            model: result.model,
            language: result.language,
          });
          return next;
        });
      } else {
        setTtsStates((prev) => {
          const next = new Map(prev);
          next.set(shotIndex, {
            status: 'failed',
            error: result.error || '生成失败',
          });
          return next;
        });
      }
    } catch (err: unknown) {
      logger.error(`生成配音失败 shotIndex=${shotIndex}`, err);
      const msg = getApiErrorMessage(err, '配音生成失败');
      setTtsStates((prev) => {
        const next = new Map(prev);
        next.set(shotIndex, { status: 'failed', error: msg });
        return next;
      });
    }
  };

  const generateAllTts = async () => {
    if (!selectedScript || ttsBatchGenerating) return;
    setTtsBatchGenerating(true);
    try {
      const result: BatchGenerateTtsResponse = await batchGenerateTts(selectedScript.id, {
        language: ttsLanguage,
        voice: ttsVoice,
      });
      setTtsStates((prev) => {
        const next = new Map(prev);
        for (const item of result.items) {
          if (item.success && item.audioUrl) {
            next.set(item.shotIndex, {
              status: 'succeeded',
              audioUrl: item.audioUrl,
              duration: item.duration,
            });
          } else {
            next.set(item.shotIndex, {
              status: 'failed',
              error: item.error || '生成失败',
            });
          }
          ttsStartedRef.current.add(item.shotIndex);
        }
        return next;
      });
      const successCount = result.items.filter((i) => i.success).length;
      toast.success(`批量配音完成：成功 ${successCount} / 共 ${result.items.length}`);
    } catch (err: unknown) {
      logger.error('批量生成配音失败', err);
      const msg = getApiErrorMessage(err, '批量配音生成失败');
      toast.error(msg);
    } finally {
      setTtsBatchGenerating(false);
    }
  };

  const retryTts = (shotIndex: number) => {
    if (!selectedScript) return;
    ttsStartedRef.current.delete(shotIndex);
    void generateOneTts(selectedScript.id, shotIndex);
  };

  // ===== 分镜视频生成（顶层，供一致性重生视频使用） =====
  const stopVideoPolling = (shotIndex: number) => {
    videoPollingMgr.stop(String(shotIndex));
    videoTaskIdByIndexRef.current.delete(shotIndex);
  };

  const clearAllVideoPolling = () => {
    videoPollingMgr.stopAll();
    videoTaskIdByIndexRef.current.clear();
    videoStartedRef.current.clear();
  };

  const startVideoPolling = (shotIndex: number, taskId: string) => {
    videoTaskIdByIndexRef.current.set(shotIndex, taskId);
    videoPollingMgr.start(String(shotIndex));
  };

  const generateOneVideo = async (shotIndex: number) => {
    if (!selectedProduct || !selectedScript) return;
    const state = shotGenStates.get(shotIndex);
    if (!state?.imageUrl) return;

    videoStartedRef.current.add(shotIndex);
    setShotGenStates((prev) => {
      const next = new Map(prev);
      const cur = next.get(shotIndex) || { status: 'succeeded' };
      next.set(shotIndex, { ...cur, videoStatus: 'generating' });
      return next;
    });

    try {
      const characterId = autoGenerateCharacter
        ? generatedCharacter?.characterId
        : selectedCharacterId ?? undefined;
      const characterName = autoGenerateCharacter
        ? generatedCharacter?.characterName
        : selectedCharacter?.name;

      const shot = selectedScript.shots[shotIndex];
      const refImages = state.imageUrl ? [state.imageUrl] : [];
      const imgCheck = validateReferenceImages(refImages);
      if (!imgCheck.valid) {
        throw new Error(`素材校验不通过：${imgCheck.errors.join('；')}`);
      }
      const result = await videoTasks.createVideoTask({
        productId: selectedProduct.id,
        source: 'production',
        scriptId: selectedScript.id,
        characterId,
      model: videoModel,
      duration: videoDuration,
        resolution: videoResolution,
        aspectRatio: videoAspectRatio,
        prompt: shot.description || shot.subtitle || '',
        referenceImages: refImages.length > 0 ? refImages : undefined,
        shotNo: String(shotIndex + 1),
        storyboardImageUrl: state.imageUrl,
        market: currentMarket,
      });

      setShotGenStates((prev) => {
        const next = new Map(prev);
        const cur = next.get(shotIndex) || { status: 'succeeded' };
        next.set(shotIndex, {
          ...cur,
          videoTaskId: result.id,
          videoStatus: 'generating',
          videoModel: result.model,
        });
        return next;
      });

      startVideoPolling(shotIndex, result.id);
    } catch (err: unknown) {
      logger.error(`生成分镜视频失败 shotIndex=${shotIndex}`, err);
      const msg = getApiErrorMessage(err, '分镜视频生成失败');
      setShotGenStates((prev) => {
        const next = new Map(prev);
        const cur = next.get(shotIndex) || { status: 'succeeded' };
        next.set(shotIndex, {
          ...cur,
          videoStatus: 'failed',
          videoError: msg,
          videoTaskId: undefined,
        });
        return next;
      });
      videoStartedRef.current.delete(shotIndex);
    }
  };

  // ===== 一致性检查 =====
  const doConsistencyCheck = async (level?: 'image' | 'video') => {
    if (!selectedScript) return;
    const checkLevel = level ?? consistencyLevel;
    setConsistencyLoading(true);
    setConsistencyError(null);
    try {
      const characterId = autoGenerateCharacter
        ? generatedCharacter?.characterId
        : selectedCharacterId ?? undefined;
      const result: ConsistencyCheckResult = await runConsistencyCheck({
        scriptId: selectedScript.id,
        characterId,
        checkLevel,
      });
      setConsistencyResult(result);
      setConfirmedWarnings(new Set());
    } catch (err: unknown) {
      logger.error('一致性检查失败', err);
      const msg = getApiErrorMessage(err, '一致性检查失败');
      setConsistencyError(msg);
      toast.error(msg);
    } finally {
      setConsistencyLoading(false);
    }
  };

  const loadLatestConsistencyCheck = async (): Promise<ConsistencyCheckResult | null> => {
    if (!selectedScript) return null;
    try {
      const result: ConsistencyCheckResult | null = await getLatestConsistencyCheck(
        selectedScript.id,
      );
      if (result) {
        setConsistencyResult(result);
      }
      return result;
    } catch (err: unknown) {
      logger.error('获取最新一致性检查结果失败', err);
      return null;
    }
  };

  const handleConsistencyRecheck = (level: 'image' | 'video') => {
    setConsistencyLevel(level);
    void doConsistencyCheck(level);
  };

  const handleConsistencySwitchLevel = async (level: 'image' | 'video') => {
    setConsistencyLevel(level);
    setConsistencyResult(null);
    setConsistencyError(null);
    setConfirmedWarnings(new Set());
    if (!selectedScript) return;
    try {
      const result = await getLatestConsistencyCheck(selectedScript.id);
      if (result && result.checkLevel === level) {
        setConsistencyResult(result);
      } else if (level === 'video') {
        const hasVideo = Array.from(shotGenStates.values()).some(
          (s: ShotGenState) => s.videoStatus === 'succeeded',
        );
        if (hasVideo) {
          void doConsistencyCheck('video');
        } else {
          toast.info('请先生成分镜视频');
        }
      }
    } catch {
      // 忽略错误
    }
  };

  const regenerateProblemShots = (level: 'image' | 'video') => {
    if (!selectedScript || !consistencyResult) return;
    if (level === 'image') {
      const problemIndices = consistencyResult.shotResults
        .filter((s) => s.issues.some((i) => i.severity === 'error' && i.source === 'image'))
        .map((s) => s.shotIndex);
      if (problemIndices.length === 0) {
        toast.info('没有需要重生成的错误分镜');
        return;
      }
      for (const idx of problemIndices) {
        shotGenStartedRef.current.delete(idx);
      }
      setConsistencyResult(null);
      setConsistencyError(null);
      consistencyAutoStartedRef.current = false;
      setConfirmedWarnings(new Set());
      setConsistencySkipped(false);

      // 问题分镜图重生成：先批量重生成图，再逐个重生成视频
      void startStoryboardGeneration(problemIndices);
      // 轮询检测：当图生成完成后自动触发视频重生成
      consistencyRegenIndicesRef.current = problemIndices;
      setConsistencyRegenActive(true);
      consistencyRegenPolling.reset();
      toast.success(`已启动 ${problemIndices.length} 个问题分镜图重生成，成功后自动重生成视频`);
    } else {
      const problemIndices = consistencyResult.shotResults
        .filter((s) => s.issues.some((i) => i.severity === 'error' && i.source === 'video'))
        .map((s) => s.shotIndex);
      if (problemIndices.length === 0) {
        toast.info('没有需要重生成的问题分镜视频');
        return;
      }
      for (const idx of problemIndices) {
        videoStartedRef.current.delete(idx);
        stopVideoPolling(idx);
      }
      setConsistencyResult(null);
      setConsistencyError(null);
      consistencyAutoStartedRef.current = false;
      setConfirmedWarnings(new Set());
      setConsistencySkipped(false);

      void pMap(
        problemIndices,
        (idx: number) => generateOneVideo(idx),
        2,
      );
      toast.success(`已启动 ${problemIndices.length} 个问题分镜视频重生成`);
    }
  };

  const isStoryboardStep = characterSkipped ? currentStep === 6 : currentStep === 5;

  // 进入分镜图步骤时自动开始逐镜生成（并发限制 2）
  useEffect(() => {
    if (!isStoryboardStep) {
      setStoryboardAutoStarted(false);
      return;
    }
    if (!autoGenerateStep4) return;
    if (storyboardAutoStarted) return;
    const shots = selectedScript?.shots || [];
    if (shots.length === 0) return;
    setStoryboardAutoStarted(true);

    // 分镜图自动生成（并发限制 2）
    const shotIndices: number[] = [];
    shots.forEach((_shot: ScriptShot, i: number) => {
      if (!shotGenStartedRef.current.has(i)) {
        shotIndices.push(i);
      }
    });
    if (shotIndices.length > 0) {
      void startStoryboardGeneration(shotIndices);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentStep, selectedScript?.id, autoGenerateStep4]);

  // 进入分镜图步骤时，如果有进行中的批量任务，自动恢复轮询
  useEffect(() => {
    if (!isStoryboardStep) return;
    if (storyboardPollingActiveRef.current) return;
    if (storyboardBatchStatus !== 'generating') return;
    const taskId = storyboardBatchTaskIdRef.current;
    const scriptId = selectedScript?.id;
    if (!taskId || !scriptId) return;
    // 恢复轮询
    startStoryboardPolling(scriptId, taskId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentStep, selectedScript?.id, storyboardBatchStatus]);

  // ===== 改动3：分镜图步骤刷新恢复 =====
  // 进入分镜图步骤时，从后端查询当前脚本的分镜图生成状态，刷新页面后能正确恢复
  const storyboardStatusFetchedRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!isStoryboardStep) return;
    if (!selectedScript?.id) return;
    // 已经查过该脚本就不重复查
    if (storyboardStatusFetchedRef.current.has(selectedScript.id)) return;
    // 如果本地已经有生成结果且不在生成中，也不用查
    const allSucceeded = shotGenStates.size > 0 &&
      Array.from(shotGenStates.values()).every(
        (s: ShotGenState) => s.status === 'succeeded' || s.status === 'failed',
      );
    if (storyboardBatchStatus === 'idle' && allSucceeded) return;

    storyboardStatusFetchedRef.current.add(selectedScript.id);
    let cancelled = false;

    const checkStatus = async () => {
      try {
        const result = await getStoryboardLatestStatus(selectedScript.id);
        if (cancelled) return;

        if (result.status === 'completed' && result.shots && result.shots.length > 0) {
          // 已完成：把结果写入 shotGenStates
          setShotGenStates((prev) => {
            const next = new Map(prev);
            result.shots?.forEach((shot: ScriptShot, index: number) => {
              if (shot.imageUrl) {
                next.set(index, {
                  status: 'succeeded',
                  imageUrl: shot.imageUrl,
                  model: shot.imageModel,
                });
                shotGenStartedRef.current.add(index);
              }
            });
            return next;
          });
          setStoryboardBatchStatus('completed');
          setStoryboardBatchProgress({ total: result.total, completed: result.completed });
        } else if (result.status === 'processing' || result.status === 'pending') {
          // 进行中：如果有 taskId，启动轮询；否则只标记状态
          setStoryboardBatchStatus('generating');
          setStoryboardBatchProgress({ total: result.total, completed: result.completed });
          // 标记为已自动启动，避免再次触发生成
          setStoryboardAutoStarted(true);
          // 把有进度的标记为 generating
          setShotGenStates((prev) => {
            const next = new Map(prev);
            const shotsLen = selectedScript.shots?.length || 0;
            for (let i = 0; i < shotsLen; i += 1) {
              if (!next.has(i)) {
                next.set(i, { status: 'generating' });
              }
              shotGenStartedRef.current.add(i);
            }
            return next;
          });
          // 尝试从后端返回的 shots 中恢复详细状态
          if (result.shots && result.shots.length > 0) {
            setShotGenStates((prev) => {
              const next = new Map(prev);
              result.shots?.forEach((shot: ScriptShot, index: number) => {
                if (shot.imageUrl) {
                  next.set(index, {
                    status: 'succeeded',
                    imageUrl: shot.imageUrl,
                    model: shot.imageModel,
                  });
                } else if (shot.imageError) {
                  next.set(index, {
                    status: 'failed',
                    error: shot.imageError,
                  });
                } else {
                  next.set(index, { status: 'generating' });
                }
                shotGenStartedRef.current.add(index);
              });
              return next;
            });
          }
          toast.info('检测到进行中的分镜图生成任务，已自动恢复');
        } else if (result.status === 'failed') {
          setStoryboardBatchStatus('error');
          setStoryboardBatchProgress({ total: result.total, completed: result.completed });
          if (result.errorMessage) {
            toast.error(`分镜图生成失败：${result.errorMessage}`);
          }
        }
        // idle 状态：什么都不做，展示初始界面
      } catch (err: unknown) {
        logger.error('查询分镜图状态失败', err);
        // 失败不阻断，用户可以手动生成
      }
    };

    void checkStatus();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentStep, selectedScript?.id]);

  // 切换脚本时重置分镜生成状态
  useEffect(() => {
    setShotGenStates(new Map());
    shotGenStartedRef.current.clear();
    setStoryboardAutoStarted(false);
    // 重置批量分镜图生成状态
    stopStoryboardPolling();
    storyboardBatchTaskIdRef.current = null;
    setStoryboardBatchStatus('idle');
    setStoryboardBatchProgress({ total: 0, completed: 0 });
    // 同时重置 TTS 和一致性检查状态
    setTtsStates(new Map());
    ttsStartedRef.current.clear();
    setConsistencyResult(null);
    setConsistencyError(null);
    consistencyAutoStartedRef.current = false;
    setConsistencySkipped(false);
    setConsistencyLevel('image');
    setConfirmedWarnings(new Set());
    setConfirmSubmitRisk(false);
    // 清理视频生成相关状态
    clearAllVideoPolling();
    // 重置自动匹配状态
    setMatchResult(null);
    setMatchLoading(false);
    autoMatchStartedRef.current = false;
    // 同步语言为脚本市场对应语言，音色会在 Step7 动态加载后自动选中默认音色
    if (selectedScript?.market) {
      setTtsLanguage(marketToLanguage(selectedScript.market));
      setTtsVoice('');
    }
  }, [selectedScript?.id]);

  const isScriptStep = currentStep === 4;

  // 进入脚本步骤时，如已选产品且未选脚本且未在匹配中，自动触发 AI 匹配
  useEffect(() => {
    if (!isScriptStep) return;
    if (!selectedProduct) return;
    if (selectedScript) return;
    if (matchLoading) return;
    if (autoMatchStartedRef.current) return;
    if (scriptsLoading) return; // 等脚本列表加载完再匹配
    void autoMatchScript(selectedProduct.code, currentMarket);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentStep, selectedProduct?.code, selectedScript?.id, scriptsLoading]);

  const isCharacterStep = characterSkipped ? currentStep === 5 : currentStep === 3;

  // 人物步骤进入时，如开启 AI 自动生成且未生成过，自动触发（需已选脚本）
  useEffect(() => {
    if (!isCharacterStep) return;
    if (!selectedScript) return;
    if (!autoGenerateCharacter) return;
    if (generatedCharacter?.characterId) return;
    if (generatingCharacter) return;
    if (generatedCharacterStartedRef.current) return;
    generatedCharacterStartedRef.current = true;
    void handleGenerateCharacter();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentStep, autoGenerateCharacter, selectedScript]);

  // step4 自动生成开关持久化
  useEffect(() => {
    try {
      localStorage.setItem(
        'flow_step4_auto_generate',
        String(autoGenerateStep4),
      );
    } catch {
      // ignore storage errors
    }
  }, [autoGenerateStep4]);

  // step5 自动生成开关持久化
  useEffect(() => {
    try {
      localStorage.setItem(
        'flow_step5_auto_generate',
        String(autoGenerateStep5),
      );
    } catch {
      // ignore storage errors
    }
  }, [autoGenerateStep5]);

  // 剪辑配置草稿本地存储（Step7）
  const EDIT_DRAFT_STORAGE_PREFIX = 'flow_edit_draft_';
  const [editDraftSaveStatus, setEditDraftSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  // 防抖保存剪辑配置到 localStorage
  const saveEditDraftDebounced = useMemo(
    () =>
      _debounce(() => {
        if (activeTab !== 'create') return;
        if (!selectedScript) return;
        const isEditStep = characterSkipped ? currentStep === 9 : currentStep === 8;
        if (!isEditStep) return;

        setEditDraftSaveStatus('saving');
        try {
          const config = {
            scriptCode: selectedScript.code,
            resolution: editResolution,
            transitionStyle: editTransitionStyle,
            bgmEnabled: editBgmEnabled,
            bgmTrackId: editBgmTrackId,
            bgmVolume: editBgmVolume === 'low' ? 0.2 : editBgmVolume === 'medium' ? 0.4 : 0.6,
            showChineseSubtitle: editShowSubtitle,
            subtitlePosition: editSubtitlePosition,
            subtitleAnimation: editSubtitleAnimation,
            showStickers: editShowStickers,
            shotOrder: editShotOrder.join(','),
            colorPreset: editColorPreset,
            enableKenBurns: editEnableKenBurns,
            crf: editCrf,
            subtitleStyle: editSubtitleStyle,
          };
          const key = EDIT_DRAFT_STORAGE_PREFIX + selectedScript.code;
          localStorage.setItem(key, JSON.stringify(config));
          setEditDraftSaveStatus('saved');
        } catch (err: unknown) {
          logger.error('保存剪辑草稿失败', err);
          setEditDraftSaveStatus('error');
        }
      }, 500),
    [
      activeTab,
      currentStep,
      selectedScript,
      characterSkipped,
      editResolution,
      editTransitionStyle,
      editBgmEnabled,
      editBgmTrackId,
      editBgmVolume,
      editShowSubtitle,
      editSubtitlePosition,
      editSubtitleAnimation,
      editShowStickers,
      editShotOrder,
      editColorPreset,
      editEnableKenBurns,
      editCrf,
      editSubtitleStyle,
    ],
  );

  // 剪辑配置变更时自动保存草稿
  useEffect(() => {
    const isEditStep = characterSkipped ? currentStep === 9 : currentStep === 8;
    if (!isEditStep) return;
    if (!selectedScript) return;
    saveEditDraftDebounced();
    return () => {
      saveEditDraftDebounced.cancel();
    };
  }, [
    saveEditDraftDebounced,
    currentStep,
    characterSkipped,
    selectedScript?.id,
    editResolution,
    editTransitionStyle,
    editBgmEnabled,
    editBgmTrackId,
    editBgmVolume,
    editShowSubtitle,
    editSubtitlePosition,
    editSubtitleAnimation,
    editShowStickers,
    editShotOrder,
    editColorPreset,
    editEnableKenBurns,
    editCrf,
    editSubtitleStyle,
  ]);

  // 进入剪辑步骤时，从 localStorage 回填剪辑草稿
  useEffect(() => {
    const isEditStep = characterSkipped ? currentStep === 9 : currentStep === 8;
    if (!isEditStep) return;
    if (!selectedScript) return;

    try {
      const key = EDIT_DRAFT_STORAGE_PREFIX + selectedScript.code;
      const raw = localStorage.getItem(key);
      if (!raw) return;
      const config = JSON.parse(raw) as {
        resolution?: string;
        transitionStyle?: string;
        bgmEnabled?: boolean;
        bgmTrackId?: string;
        bgmVolume?: number;
        showChineseSubtitle?: boolean;
        subtitlePosition?: string;
        subtitleAnimation?: string;
        showStickers?: boolean;
        shotOrder?: string;
        colorPreset?: string;
        enableKenBurns?: boolean;
        crf?: number;
        subtitleStyle?: string;
      };
      if (config.resolution) setEditResolution(config.resolution);
      if (config.transitionStyle) setEditTransitionStyle(config.transitionStyle);
      if (config.bgmEnabled !== undefined) setEditBgmEnabled(config.bgmEnabled);
      if (config.bgmTrackId) setEditBgmTrackId(config.bgmTrackId);
      if (config.showChineseSubtitle !== undefined)
        setEditShowSubtitle(config.showChineseSubtitle);
      if (config.subtitlePosition) setEditSubtitlePosition(config.subtitlePosition);
      if (config.subtitleAnimation) setEditSubtitleAnimation(config.subtitleAnimation);
      if (config.showStickers !== undefined) setEditShowStickers(config.showStickers);
      if (config.shotOrder) {
        setEditShotOrder(config.shotOrder.split(',').filter(Boolean));
      }
      if (config.colorPreset) setEditColorPreset(config.colorPreset);
      if (config.enableKenBurns !== undefined) setEditEnableKenBurns(config.enableKenBurns);
      if (config.crf !== undefined) setEditCrf(config.crf);
      if (config.subtitleStyle) setEditSubtitleStyle(config.subtitleStyle);
      if (config.bgmVolume !== undefined) {
        const v = config.bgmVolume;
        setEditBgmVolume(v <= 0.2 ? 'low' : v <= 0.4 ? 'medium' : 'high');
      }
    } catch (err: unknown) {
      logger.error('加载剪辑草稿失败', err);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentStep, characterSkipped, selectedScript?.id]);

  // ===== 草稿自动保存 =====
  const saveDraft = useMemo(
    () =>
      _debounce(() => {
        try {
          const draft: FlowDraft = {
            currentStep,
            selectedProduct,
            selectedScript,
            selectedCharacterId,
            autoGenerateCharacter,
            characterSkipped,
            generatedCharacter,
            shotGenStates: Array.from(shotGenStates.entries()),
            ttsStates: Array.from(ttsStates.entries()),
            ttsLanguage,
            ttsVoice,
            consistencyResult,
            consistencySkipped,
            confirmedWarnings: Array.from(confirmedWarnings.values()),
            editShotOrder,
            editResolution,
            editTransitionStyle,
            editBgmEnabled,
            editBgmTrackId,
            editBgmVolume,
            editShowSubtitle,
            editSubtitlePosition,
            editSubtitleAnimation,
            editShowStickers,
            taskModel,
            taskDuration,
            taskResolution,
            taskAspectRatio,
            autoGenerateStep5,
            videoModel,
            videoDuration,
            editColorPreset,
            editEnableKenBurns,
            editCrf,
            editSubtitleStyle,
            storyboardBatchStatus,
            storyboardScriptId: selectedScript?.id ?? null,
          };
          localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
        } catch {
          // ignore storage errors
        }
      }, 500),
    [
      activeTab,
      currentStep,
      selectedProduct,
      selectedScript,
      selectedCharacterId,
      autoGenerateCharacter,
      generatedCharacter,
      shotGenStates,
      ttsStates,
      ttsLanguage,
      ttsVoice,
      consistencyResult,
      consistencySkipped,
      confirmedWarnings,
      editShotOrder,
      editResolution,
      editTransitionStyle,
      editBgmEnabled,
      editBgmTrackId,
      editBgmVolume,
      editShowSubtitle,
      editSubtitlePosition,
      editSubtitleAnimation,
      editShowStickers,
      taskModel,
      taskDuration,
      taskResolution,
      taskAspectRatio,
      autoGenerateStep5,
      videoModel,
      videoDuration,
      editColorPreset,
      editEnableKenBurns,
      editCrf,
      editSubtitleStyle,
      storyboardBatchStatus,
    ],
  );

  useEffect(() => {
    saveDraft();
    return () => {
      try {
        saveDraft.flush();
      } catch {
        // ignore flush errors on unmount
      }
    };
  }, [saveDraft]);

  // 卸载时清理（usePolling/useKeyedPolling 自身会清理定时器）
  useEffect(() => {
    return () => {
      stopStoryboardPolling();
      clearAllVideoPolling();
      setConsistencyRegenActive(false);
    };
  }, []);

  const clearDraft = useCallback(() => {
    try {
      localStorage.removeItem(DRAFT_STORAGE_KEY);
      toast.success('草稿已清除');
    } catch {
      // ignore
    }
  }, []);

  const handleClearDraft = () => {
    setCurrentStep(1);
    setSelectedProduct(null);
    setSelectedScript(null);
    setSelectedCharacterId(null);
    setAutoGenerateCharacter(false);
    setCharacterSkipped(false);
    setGeneratedCharacter(null);
    setShotGenStates(new Map());
    shotGenStartedRef.current.clear();
    setStoryboardAutoStarted(false);
    setTtsStates(new Map());
    ttsStartedRef.current.clear();
    setConsistencyResult(null);
    setConsistencyError(null);
    consistencyAutoStartedRef.current = false;
    setConfirmedWarnings(new Set());
    setConfirmSubmitRisk(false);
    setConsistencySkipped(false);
    setConsistencyLevel('image');
    setEditShotOrder([]);
    setEditResolution('720p');
    setEditTransitionStyle('fade');
    setEditBgmEnabled(true);
    setEditBgmTrackId('upbeat-pop');
    setEditBgmVolume('low');
    setEditShowSubtitle(true);
    setEditSubtitlePosition('bottom');
    setEditSubtitleAnimation('fade');
    setEditShowStickers(true);
    setEditColorPreset('vivid');
    setEditEnableKenBurns(false);
    setEditCrf(23);
    setEditSubtitleStyle('simple');
    setMatchLoading(false);
    setMatchResult(null);
    autoMatchStartedRef.current = false;
    userSelectedCharacterRef.current = false;
    generatedCharacterStartedRef.current = false;
    setAutoGenerateStep5(true);
    setVideoModel('sd-2.5-fullblood-line2');
    setVideoDuration('5');
    clearDraft();
  };

  // 挂载时恢复草稿
  useEffect(() => {
    if (draftRestored) return;
    try {
      const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
      if (!raw) {
        setDraftRestored(true);
        return;
      }
      const draft: FlowDraft = JSON.parse(raw);
      const hasProduct = draft.selectedProduct != null;
      const hasScript = draft.selectedScript != null;
      const skipped = draft.characterSkipped === true;
      const hasGenerated = draft.generatedCharacter?.characterId != null;
      const hasSelected = draft.selectedCharacterId != null;
      const hasCharacter = hasSelected || (skipped && hasGenerated) || (!skipped && draft.autoGenerateCharacter);
      const hasStoryboard = (draft.shotGenStates?.length ?? 0) > 0 &&
        (draft.shotGenStates ?? []).some(
          (s: [number, ShotGenState]) => s[1].status === 'succeeded',
        );
      const hasVideo = (draft.shotGenStates ?? []).some(
        (s: [number, ShotGenState]) => s[1].videoStatus === 'succeeded',
      );
      const hasConsistency = draft.consistencyResult != null;
      const hasTts = (draft.ttsStates ?? []).some(
        (s: [number, TtsState]) => s[1].status === 'succeeded',
      );
      let restoredStep = 1;
      if (skipped) {
        if (hasProduct && !hasScript) restoredStep = 3;
        else if (hasScript && !hasGenerated) restoredStep = 5;
        else if (hasGenerated && !hasStoryboard) restoredStep = 6;
        else if (hasStoryboard && !hasVideo) restoredStep = 7;
        else if (hasVideo && !hasConsistency) restoredStep = 8;
        else if (hasConsistency && !hasTts) restoredStep = 9;
        else if (hasTts) restoredStep = 9;
      } else {
        if (hasProduct && !hasCharacter) restoredStep = 3;
        else if (hasCharacter && !hasScript) restoredStep = 4;
        else if (hasScript && !hasStoryboard) restoredStep = 5;
        else if (hasStoryboard && !hasVideo) restoredStep = 6;
        else if (hasVideo && !hasConsistency) restoredStep = 7;
        else if (hasConsistency && !hasTts) restoredStep = 8;
        else if (hasTts) restoredStep = 8;
      }
      // P0-3: 恢复状态前设置跳过标记，防止 product effect 反向清空刚恢复的状态
      skipProductResetRef.current = true;
      setCurrentStep(restoredStep);
      if (draft.characterSkipped != null) setCharacterSkipped(draft.characterSkipped);
      if (draft.selectedProduct != null) setSelectedProduct(draft.selectedProduct);
      if (draft.selectedScript != null) setSelectedScript(draft.selectedScript);
      if (draft.selectedCharacterId != null) {
        setSelectedCharacterId(draft.selectedCharacterId);
        userSelectedCharacterRef.current = true;
      }
      if (draft.autoGenerateCharacter != null)
        setAutoGenerateCharacter(draft.autoGenerateCharacter);
      if (draft.generatedCharacter != null)
        setGeneratedCharacter(draft.generatedCharacter);
      if (draft.shotGenStates?.length) {
        setShotGenStates(new Map(draft.shotGenStates));
        for (const [idx, state] of draft.shotGenStates) {
          if (state.status === 'succeeded' || state.status === 'generating') {
            shotGenStartedRef.current.add(idx);
          }
        }
      }
      if (draft.ttsStates?.length) {
        setTtsStates(new Map(draft.ttsStates));
        for (const [idx, state] of draft.ttsStates) {
          if (state.status === 'succeeded' || state.status === 'generating') {
            ttsStartedRef.current.add(idx);
          }
        }
      }
      if (draft.ttsLanguage) setTtsLanguage(draft.ttsLanguage);
      if (draft.ttsVoice) setTtsVoice(draft.ttsVoice);
      if (draft.consistencyResult) setConsistencyResult(draft.consistencyResult);
      if (draft.consistencySkipped) setConsistencySkipped(draft.consistencySkipped);
      if (draft.confirmedWarnings?.length)
        setConfirmedWarnings(new Set(draft.confirmedWarnings));
      if (draft.editShotOrder?.length) setEditShotOrder(draft.editShotOrder);
      if (draft.editResolution) setEditResolution(draft.editResolution);
      if (draft.editTransitionStyle) setEditTransitionStyle(draft.editTransitionStyle);
      if (draft.editBgmEnabled != null) setEditBgmEnabled(draft.editBgmEnabled);
      if (draft.editBgmTrackId) setEditBgmTrackId(draft.editBgmTrackId);
      if (draft.editBgmVolume) setEditBgmVolume(draft.editBgmVolume);
      if (draft.editShowSubtitle != null) setEditShowSubtitle(draft.editShowSubtitle);
      if (draft.editSubtitlePosition) setEditSubtitlePosition(draft.editSubtitlePosition);
      if (draft.editSubtitleAnimation) setEditSubtitleAnimation(draft.editSubtitleAnimation);
      if (draft.editShowStickers != null) setEditShowStickers(draft.editShowStickers);
      if (draft.editColorPreset) setEditColorPreset(draft.editColorPreset);
      if (draft.editEnableKenBurns != null) setEditEnableKenBurns(draft.editEnableKenBurns);
      if (draft.editCrf != null) setEditCrf(draft.editCrf);
      if (draft.editSubtitleStyle) setEditSubtitleStyle(draft.editSubtitleStyle);
      if (draft.taskModel) setTaskModel(draft.taskModel);
      if (draft.taskDuration) setTaskDuration(draft.taskDuration);
      if (draft.taskResolution) setTaskResolution(draft.taskResolution);
      if (draft.taskAspectRatio) setTaskAspectRatio(draft.taskAspectRatio);
      if (draft.autoGenerateStep5 != null) setAutoGenerateStep5(draft.autoGenerateStep5);
      if (draft.videoModel) setVideoModel(draft.videoModel);
      if (draft.videoDuration) setVideoDuration(draft.videoDuration);
      if (draft.storyboardBatchStatus) {
        setStoryboardBatchStatus(draft.storyboardBatchStatus);
      }
      if (draft.storyboardScriptId && draft.storyboardBatchStatus === 'generating') {
        storyboardBatchTaskIdRef.current = draft.storyboardScriptId;
        setStoryboardAutoStarted(true);
      }
      // P0-3: 在下一个宏任务中重置跳过标记，确保所有 setState 的 effect 都已执行
      // 用 setTimeout(0) 而不是 queueMicrotask，保证在 React 所有微任务（effects）之后执行
      setTimeout(() => {
        skipProductResetRef.current = false;
      }, 0);
      logger.info('已恢复向导草稿', { step: draft.currentStep });
    } catch (err) {
      logger.error('恢复草稿失败', err);
      skipProductResetRef.current = false;
    } finally {
      setDraftRestored(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 关闭 step4 自动生成时，重置自动启动标记
  useEffect(() => {
    if (!autoGenerateStep4) {
      setStoryboardAutoStarted(false);
    }
  }, [autoGenerateStep4]);

  const handleNext = () => {
    if (currentStep < totalSteps) {
      setCurrentStep(currentStep + 1);
    }
  };

  const isConsistencyStep = characterSkipped ? currentStep === 8 : currentStep === 7;
  const isEditingStep = characterSkipped ? currentStep === 9 : currentStep === 8;
  const isFinalStep = characterSkipped ? currentStep === 10 : currentStep === 9;

  // 进入一致性步骤时自动触发检查（如无结果），默认只检查 image 级别
  useEffect(() => {
    if (!isConsistencyStep) return;
    if (!selectedScript) return;
    if (consistencyLoading) return;
    if (consistencyAutoStartedRef.current) return;
    consistencyAutoStartedRef.current = true;
    void (async () => {
      const existing = await loadLatestConsistencyCheck();
      if (existing && existing.checkLevel === 'image') return;
      // 默认检查 image 级别
      setConsistencyLevel('image');
      void doConsistencyCheck('image');
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentStep, selectedScript?.id]);

  // 进入剪辑步骤时初始化剪辑顺序（shotNo 列表，与后端 shotNo 匹配）
  useEffect(() => {
    if (!isEditingStep) return;
    if (!selectedScript) return;
    const shots = selectedScript.shots || [];
    if (
      editShotOrder.length === shots.length &&
      editShotOrder.every((no: string, i: number) => no === shots[i]?.shotNo)
    )
      return;
    setEditShotOrder(shots.map((s: ScriptShot) => s.shotNo));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentStep, selectedScript?.id]);

  // 进入最后一步时加载最新一致性检查结果
  useEffect(() => {
    if (!isFinalStep) return;
    if (!selectedScript) return;
    if (consistencyResult) return;
    void loadLatestConsistencyCheck();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentStep, selectedScript?.id]);

  const handlePrev = () => {
    if (currentStep > 1) {
      setCurrentStep(currentStep - 1);
    }
  };

  const canNext = (): boolean => {
    if (characterSkipped) {
      if (currentStep === 1) return !!selectedProduct;
      if (currentStep === 2) return true;
      if (currentStep === 3) return true;
      if (currentStep === 4) return !!selectedScript;
      if (currentStep === 5) return !!generatedCharacter?.characterId;
      if (currentStep === 6) {
        const shots = selectedScript?.shots || [];
        if (shots.length === 0) return false;
        const successCount = Array.from(shotGenStates.values()).filter(
          (s: ShotGenState) => s.status === 'succeeded' && s.imageUrl,
        ).length;
        return successCount === shots.length;
      }
      if (currentStep === 7) {
        const hasVideo = Array.from(shotGenStates.values()).some(
          (s: ShotGenState) => s.videoStatus === 'succeeded' && s.videoUrl,
        );
        return hasVideo;
      }
      if (currentStep === 8) {
        if (consistencySkipped) return true;
        if (!consistencyResult) return false;
        if (consistencyResult.status !== 'succeeded') return false;
        if (consistencyResult.canSubmit) return true;
        const warnings = consistencyResult.warningsToConfirm || [];
        if (warnings.length === 0) return true;
        return warnings.every((w) => confirmedWarnings.has(w));
      }
      if (currentStep === 9) {
        const shots = selectedScript?.shots || [];
        if (shots.length === 0) return false;
        const hasVideo = Array.from(shotGenStates.values()).some(
          (s: ShotGenState) => s.videoStatus === 'succeeded' && s.videoUrl,
        );
        const hasTtsAudio = Array.from(ttsStates.values()).some(
          (s: TtsState) => s.status === 'succeeded' && s.audioUrl,
        );
        return hasVideo && hasTtsAudio;
      }
      return true;
    }
    if (currentStep === 1) return !!selectedProduct;
    if (currentStep === 2) return true;
    if (currentStep === 3) return !!selectedCharacterId || autoGenerateCharacter;
    if (currentStep === 4) return !!selectedScript;
    if (currentStep === 5) {
      // 分镜图生成：所有镜头分镜图生成都成功
      const shots = selectedScript?.shots || [];
      if (shots.length === 0) return false;
      const successCount = Array.from(shotGenStates.values()).filter(
        (s: ShotGenState) => s.status === 'succeeded' && s.imageUrl,
      ).length;
      return successCount === shots.length;
    }
    if (currentStep === 6) {
      // 分镜视频生成：至少有一个分镜视频生成成功
      const hasVideo = Array.from(shotGenStates.values()).some(
        (s: ShotGenState) => s.videoStatus === 'succeeded' && s.videoUrl,
      );
      return hasVideo;
    }
    if (currentStep === 7) {
      // 一致性检查：
      // - 用户主动跳过后，始终允许进入下一步
      // - canSubmit=true：直接通过
      // - 有 warningsToConfirm：全部勾选后才能进入下一步
      // - 检查失败（status='failed'）：用户可选择跳过继续
      if (consistencySkipped) return true;
      if (!consistencyResult) return false;
      if (consistencyResult.status !== 'succeeded') return false;
      if (consistencyResult.canSubmit) return true;
      const warnings = consistencyResult.warningsToConfirm || [];
      if (warnings.length === 0) return true;
      return warnings.every((w) => confirmedWarnings.has(w));
    }
    if (currentStep === 8) {
      // 剪辑设置：至少有一条TTS配音成功 + 分镜视频存在
      const shots = selectedScript?.shots || [];
      if (shots.length === 0) return false;
      const hasVideo = Array.from(shotGenStates.values()).some(
        (s: ShotGenState) => s.videoStatus === 'succeeded' && s.videoUrl,
      );
      const hasTtsAudio = Array.from(ttsStates.values()).some(
        (s: TtsState) => s.status === 'succeeded' && s.audioUrl,
      );
      return hasVideo && hasTtsAudio;
    }
    return true;
  };

  const stepTitles = useMemo(() => {
    if (characterSkipped) {
      return ['选产品', '选国家', '跳过人物', '匹配脚本', '生成人物', '分镜图生成', '分镜视频生成', '一致性检查', '剪辑设置', '生成成片'];
    }
    return ['选产品', '选国家', '选人物', '匹配脚本', '分镜图生成', '分镜视频生成', '一致性检查', '剪辑设置', '生成成片'];
  }, [characterSkipped]);

  const totalSteps = stepTitles.length;

  // 已完成的步骤集合（用于进度条点击跳转）
  const completedSteps = useMemo(() => {
    const s = new Set<number>();
    for (let i = 1; i < currentStep; i++) {
      s.add(i);
    }
    return s;
  }, [currentStep]);

  const handleStepClick = (step: number) => {
    if (step <= currentStep) {
      setCurrentStep(step);
    }
  };

  // 模型列表
  const { data: modelsData } = useQuery({
    queryKey: ['video-models'],
    queryFn: () => videoTasks.getVideoModels(),
  });
  const modelOptions: VideoModelOption[] = modelsData?.models ?? [];

  useEffect(() => {
    if (!taskModel && modelOptions.length > 0) {
      const primary = modelOptions.find((m) => m.isPrimary) ?? modelOptions[0];
      setTaskModel(primary.model);
      setTaskProviderId(primary.providerId);
    }
  }, [modelOptions, taskModel]);

  // 预计积分
  const { data: estimateData, isLoading: estimateLoading } = useQuery({
    queryKey: ['video-task-estimate', taskModel, taskDuration, taskResolution, taskAspectRatio],
    queryFn: () =>
      videoTasks.estimateVideoTask({
        model: taskModel,
        duration: taskDuration,
        resolution: taskResolution,
        aspectRatio: taskAspectRatio,
      }),
  });

  // 提交任务 mutation
  const createTaskMutation = useMutation({
    mutationFn: (body: CreateVideoTaskRequest) =>
      videoTasks.createVideoTask(body),
    retry: false,
    onSuccess: (data) => {
      void queryClient.invalidateQueries({ queryKey: ['video-tasks'] });
      toast.success(`任务提交成功！任务编号：${data.taskNo}`, {
        action: {
          label: '查看任务列表',
          onClick: () => setActiveTab('list'),
        },
      });
    },
    onError: (err: unknown) => {
      logger.error('提交视频任务失败', err);
      const msg = getApiErrorMessage(err, '任务提交失败，请稍后重试');
      toast.error(msg);
    },
  });

  // 合成成片 mutation
  const createFinalVideoMutation = useMutation({
    mutationFn: () => {
      if (!selectedScript) {
        return Promise.reject(new Error('请先选择脚本'));
      }
      const bgmVolumeMap: Record<string, number> = { low: 20, medium: 40, high: 60 };
      return finalVideos.createFinalVideo({
        scriptCode: selectedScript.code,
        resolution: editResolution,
        transitionStyle: editTransitionStyle,
        bgmEnabled: editBgmEnabled,
        bgmTrackId: editBgmTrackId as 'upbeat-pop' | 'energetic-electronic' | 'dramatic-cinematic' | 'chill-relaxing' | 'inspiring-piano',
        bgmVolume: bgmVolumeMap[editBgmVolume] ?? 30,
        showChineseSubtitle: editShowSubtitle,
        subtitlePosition: editSubtitlePosition as 'top' | 'middle' | 'bottom',
        subtitleAnimation: editSubtitleAnimation as 'fade' | 'pop' | 'typewriter',
        showStickers: editShowStickers,
        shotOrder: editShotOrder.length > 0 ? editShotOrder.join(',') : undefined,
        colorPreset: editColorPreset as 'none' | 'vivid' | 'warm' | 'cool' | 'cinema',
        enableKenBurns: editEnableKenBurns,
        crf: editCrf,
        subtitleStyle: editSubtitleStyle as 'simple' | 'darkbg',
        ttsVoiceId: ttsVoice || undefined,
      });
    },
    retry: false,
    onSuccess: (data) => {
      void queryClient.invalidateQueries({ queryKey: ['final-videos'] });
      toast.success(`成片任务已提交！任务编号：${data.taskNo}`, {
        action: {
          label: '查看成片',
          onClick: () => navigate('/final-videos'),
        },
      });
    },
    onError: (err: unknown) => {
      logger.error('合成成片失败', err);
      const msg = getApiErrorMessage(err, '成片任务提交失败，请稍后重试');
      toast.error(msg);
    },
  });

  // 提交任务成功后清除草稿
  useEffect(() => {
    if (createTaskMutation.isSuccess || createFinalVideoMutation.isSuccess) {
      clearDraft();
    }
  }, [createTaskMutation.isSuccess, createFinalVideoMutation.isSuccess, clearDraft]);

  const buildCreateTaskBody = (): CreateVideoTaskRequest | null => {
    if (!selectedProduct) {
      return null;
    }
    const refImages = selectedProduct.refImages || [];
    const imageUrls: string[] = [];
    for (const url of refImages) {
      if (url && url.trim() && isValidImageUrl(url)) {
        imageUrls.push(url);
      }
    }
    const body: CreateVideoTaskRequest = {
      productId: selectedProduct.id,
      model: taskModel,
      providerConfigId: taskProviderId || undefined,
      duration: taskDuration,
      resolution: taskResolution,
      aspectRatio: taskAspectRatio,
      prompt:
        selectedScript?.fullNarration ||
        selectedProduct.uniqueSellingPoint ||
        selectedProduct.name,
      referenceImages: imageUrls.length > 0 ? imageUrls : undefined,
      source: 'production',
    };
    if (selectedScript?.id) {
      body.scriptId = selectedScript.id;
    }
    if (selectedCharacterId && !autoGenerateCharacter) {
      body.characterId = selectedCharacterId;
    }
    if (autoGenerateCharacter && generatedCharacter?.characterId) {
      body.characterId = generatedCharacter.characterId;
    }
    return body;
  };

  const handleSubmitTask = () => {
    const body = buildCreateTaskBody();
    if (!body) {
      toast.error('请先选择产品');
      return;
    }
    // ===== 素材前置校验 =====
    const assetCheck = validateReferenceAssets({
      referenceImages: body.referenceImages ?? [],
      referenceVideos: [],
    });
    if (!assetCheck.valid) {
      toast.error(`素材校验不通过：${assetCheck.errors.join('；')}`);
      return;
    }
    toast.info('正在提交视频任务...');
    void createTaskMutation.mutate(body);
  };

  const handleSubmitFinalVideo = () => {
    if (!selectedScript) {
      toast.error('请先选择脚本');
      return;
    }
    toast.info('正在提交成片任务...');
    void createFinalVideoMutation.mutate();
  };

  // ===== Step2 事件处理（脚本选择）=====
  const handleSelectScript = (script: Script | null) => {
    setSelectedScript(script);
    if (script) {
      if (characterSkipped) {
        setGeneratedCharacter(null);
        generatedCharacterStartedRef.current = false;
      } else {
        setSelectedCharacterId(null);
        setAutoGenerateCharacter(false);
        setGeneratedCharacter(null);
        userSelectedCharacterRef.current = false;
      }
      setShotGenStates(new Map());
      shotGenStartedRef.current.clear();
      setTtsStates(new Map());
      ttsStartedRef.current.clear();
      setConsistencyResult(null);
      setConsistencySkipped(false);
      setConfirmedWarnings(new Set());
      setStoryboardAutoStarted(false);
      consistencyAutoStartedRef.current = false;
      setConsistencyLevel('image');
      setConsistencyError(null);
      setConfirmSubmitRisk(false);
      clearAllVideoPolling();
    }
  };

  // ===== Step3 事件处理（人物选择）=====
  const handleSelectCharacter = (id: string) => {
    if (selectedCharacterId === id) {
      setSelectedCharacterId(null);
    } else {
      userSelectedCharacterRef.current = true;
      setSelectedCharacterId(id);
      setAutoGenerateCharacter(false);
    }
  };

  const handleToggleAutoGenerate = () => {
    if (autoGenerateCharacter) {
      setAutoGenerateCharacter(false);
    } else {
      setAutoGenerateCharacter(true);
      setSelectedCharacterId(null);
    }
  };

  const handleClearCharacterSelection = () => {
    setSelectedCharacterId(null);
    setAutoGenerateCharacter(false);
    setCharacterSkipped(false);
  };

  const handleSkipCharacter = () => {
    setCharacterSkipped(true);
    setAutoGenerateCharacter(true);
    setSelectedCharacterId(null);
    setGeneratedCharacter(null);
    userSelectedCharacterRef.current = false;
    // P1-1: 跳过人物后自动进入脚本匹配步骤（第4步）
    setCurrentStep(4);
  };

  // ===== Step4 一键生成（手动触发，仅未开始的） =====
  const handleGenerateAllManually = () => {
    if (!selectedScript) return;
    setStoryboardAutoStarted(true);
    const shots = selectedScript?.shots || [];
    const pendingIndices: number[] = [];
    shots.forEach((_shot: ScriptShot, i: number) => {
      const state = shotGenStates.get(i);
      if (
        state?.status !== 'succeeded' &&
        state?.status !== 'failed' &&
        state?.status !== 'generating' &&
        !shotGenStartedRef.current.has(i)
      ) {
        pendingIndices.push(i);
      }
    });
      if (pendingIndices.length > 0) {
      void startStoryboardGeneration(pendingIndices);
    } else {
      const allGenerating = shots.length > 0 && shots.every((_s: ScriptShot, i: number) => {
        const st = shotGenStates.get(i);
        return st?.status === 'generating' || shotGenStartedRef.current.has(i);
      });
      if (allGenerating) {
        toast.info('分镜图正在生成中，请稍候查看结果');
      } else if (shots.length === 0) {
        toast.warning('当前脚本没有分镜，无法生成');
      } else {
        toast.info('所有分镜已处理完毕');
      }
    }
  };

  const handleToggleWarning = (warning: string) => {
    setConfirmedWarnings((prev) => {
      const next = new Set(prev);
      if (next.has(warning)) {
        next.delete(warning);
      } else {
        next.add(warning);
      }
      return next;
    });
  };

  const selectedCharacter = characters.find((c: Character) => c.id === selectedCharacterId) || null;
  const shots = selectedScript?.shots || [];

  const handleGoCreate = () => {
    setActiveTab('create');
  };

  const handleGoFinalVideos = () => {
    navigate('/final-videos');
  };

  // 标记 MARKETS 为已使用（避免未使用变量警告，实际在 flow-utils 的 LANGUAGE_OPTIONS 中使用）
  void MARKETS;

  return (
    <div className="min-h-screen">
      <PageHeader
        title="制作视频"
        description="八步向导，从选品到成片，一站式完成带货视频生产"
      />

      {/* Tab 切换 */}
      <div className="bg-card border border-border rounded-lg mb-6 overflow-hidden">
        <div className="flex border-b border-border">
          <button
            type="button"
            onClick={() => setActiveTab('create')}
            className={`flex-1 px-4 py-3 text-sm font-medium transition-colors border-b-2 ${activeTab === 'create' ? 'text-primary border-primary' : 'text-muted-foreground border-transparent hover:text-foreground'}`}
          >
            制作视频
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('list')}
            className={`flex-1 px-4 py-3 text-sm font-medium transition-colors border-b-2 ${activeTab === 'list' ? 'text-primary border-primary' : 'text-muted-foreground border-transparent hover:text-foreground'}`}
          >
            视频任务列表
          </button>
        </div>
      </div>

      {activeTab === 'create' ? (
        <>
          {/* 步骤条 */}
          <div className="bg-card border border-border rounded-lg p-4 mb-6">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs text-muted-foreground">
                第 {currentStep} 步 / 共 {totalSteps} 步
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={handleClearDraft}
                className="text-xs text-muted-foreground hover:text-foreground h-7 px-2"
              >
                <Eraser size={12} className="mr-1" />
                清除草稿
              </Button>
            </div>
            <StepProgressBar
              currentStep={currentStep}
              completedSteps={completedSteps}
              stepTitles={stepTitles}
              onStepClick={handleStepClick}
            />
          </div>

          {/* 最近草稿（只在第1步显示） */}
          {currentStep === 1 && recentDrafts.length > 0 && (
            <div className="bg-card border border-border rounded-lg p-5 mb-6">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <FileVideo className="w-4 h-4 text-primary" />
                  <span className="text-sm font-medium text-foreground">
                    继续编辑草稿
                  </span>
                  <span className="text-xs text-muted-foreground">
                    （{recentDrafts.length} 个未完成）
                  </span>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleGoFinalVideos}
                  className="text-xs h-7"
                >
                  查看全部
                  <ArrowRight className="w-3 h-3 ml-1" />
                </Button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {recentDrafts.map((draft: FinalVideo) => (
                  <button
                    key={draft.id}
                    type="button"
                    onClick={() => handleContinueDraft(draft)}
                    className="text-left p-4 rounded-lg border border-border bg-muted/20 hover:bg-muted/40 hover:border-primary/30 transition-all group"
                  >
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <div className="text-xs font-mono text-muted-foreground truncate flex-1">
                        {draft.taskNo}
                      </div>
                      <span className="text-[10px] px-1.5 py-0.5 bg-amber-500/10 text-amber-500 rounded-full border border-amber-500/20 whitespace-nowrap">
                        草稿
                      </span>
                    </div>
                    <div className="text-sm font-medium text-foreground mb-1 line-clamp-1 group-hover:text-primary transition-colors">
                      {draft.scriptName || draft.productName}
                    </div>
                    <div className="text-xs text-muted-foreground line-clamp-1">
                      {draft.productName} · {draft.totalShots} 镜
                    </div>
                    <div className="mt-2 flex items-center gap-1 text-xs text-primary opacity-0 group-hover:opacity-100 transition-opacity">
                      <PlayCircle className="w-3 h-3" />
                      继续编辑
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* 步骤内容 */}
          <div className="bg-card border border-border rounded-lg p-6 mb-6">
            {currentStep === 1 && (
              <Step1ProductSelect
                products={products}
                loading={productsLoading}
                error={productsErrorMsg}
                searchKeyword={searchKeyword}
                onSearchChange={setSearchKeyword}
                onLoadMore={handleLoadMoreProducts}
                hasMore={hasMoreProducts}
                loadingMore={productsLoadingMore}
                selectedProduct={selectedProduct}
                onSelectProduct={setSelectedProduct}
                total={productsTotal}
              />
            )}
            {currentStep === 2 && (
              <Step2MarketSelect
                currentMarket={currentMarket}
                onSelect={(m: string) => setCurrentMarket(m as Market)}
              />
            )}
            {currentStep === 3 && !characterSkipped && (
              <Step2CharacterSelect
                characters={characters}
                loading={charactersLoading}
                selectedId={selectedCharacterId}
                onSelect={handleSelectCharacter}
                autoGenerate={autoGenerateCharacter}
                onToggleAuto={handleToggleAutoGenerate}
                generatedCharacter={generatedCharacter}
                generating={generatingCharacter}
                generateError={generateCharacterError}
                onGenerate={handleGenerateCharacter}
                onClearSelection={handleClearCharacterSelection}
                scriptCharacterSetting={selectedScript?.localization?.characterSetting}
                onSkip={handleSkipCharacter}
              />
            )}
            {currentStep === 3 && characterSkipped && (
              <div className="text-center py-16">
                <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-secondary flex items-center justify-center">
                  <Sparkles className="w-8 h-8 text-muted-foreground" />
                </div>
                <h3 className="text-lg font-semibold text-foreground mb-2">
                  已跳过人物选择
                </h3>
                <p className="text-sm text-muted-foreground mb-6 max-w-md mx-auto">
                  下一步匹配脚本后，将根据脚本中的人物设定自动 AI 生成对应形象
                </p>
                <div className="flex justify-center gap-3">
                  <Button variant="outline" onClick={handleClearCharacterSelection}>
                    取消跳过，返回选择
                  </Button>
                </div>
              </div>
            )}
            {currentStep === 4 && (
              <Step3ScriptSelect
                scripts={scripts}
                loading={scriptsLoading}
                selectedId={selectedScript?.id ?? null}
                onSelect={handleSelectScript}
                selectedProduct={selectedProduct}
                scriptsFallback={scriptsFallback}
                products={products}
                matchLoading={matchLoading}
                matchResult={matchResult}
                onRematch={() => {
                  autoMatchStartedRef.current = false;
                  setMatchResult(null);
                  setMatchLoading(false);
                  if (selectedProduct) {
                    void autoMatchScript(selectedProduct.code, currentMarket);
                  }
                }}
              />
            )}
            {currentStep === 5 && characterSkipped && (
              <Step2CharacterSelect
                characters={characters}
                loading={charactersLoading}
                selectedId={selectedCharacterId}
                onSelect={handleSelectCharacter}
                autoGenerate={autoGenerateCharacter}
                onToggleAuto={handleToggleAutoGenerate}
                generatedCharacter={generatedCharacter}
                generating={generatingCharacter}
                generateError={generateCharacterError}
                onGenerate={handleGenerateCharacter}
                onClearSelection={handleClearCharacterSelection}
                scriptCharacterSetting={selectedScript?.localization?.characterSetting}
                hideCharacterList
                title="AI 生成人物形象"
                description="根据脚本人物设定，AI 自动生成匹配的人物形象"
              />
            )}
            {((currentStep === 5 && !characterSkipped) || (currentStep === 6 && characterSkipped)) && (
              <Step4StoryboardImage
                shots={shots}
                shotGenStates={shotGenStates}
                autoGenerateStep4={autoGenerateStep4}
                setAutoGenerateStep4={setAutoGenerateStep4}
                storyboardAutoStarted={storyboardAutoStarted}
                onGenerateAllShots={handleGenerateAllManually}
                onRetryShot={retryShot}
                onRegenerateFailed={regenerateFailedShots}
              />
            )}
            {((currentStep === 6 && !characterSkipped) || (currentStep === 7 && characterSkipped)) && (
              <Step5StoryboardVideo
                shots={shots}
                shotGenStates={shotGenStates}
                setShotGenStates={setShotGenStates}
                selectedProduct={selectedProduct}
                selectedScript={selectedScript}
                selectedCharacter={selectedCharacter}
                autoGenerateCharacter={autoGenerateCharacter}
                generatedCharacter={generatedCharacter}
                videoModel={videoModel}
                videoDuration={videoDuration}
                resolution={videoResolution}
                aspectRatio={videoAspectRatio}
                autoGenerateStep5={autoGenerateStep5}
                setAutoGenerateStep5={setAutoGenerateStep5}
              />
            )}
            {((currentStep === 7 && !characterSkipped) || (currentStep === 8 && characterSkipped)) && (
              <Step5Consistency
                result={consistencyResult}
                loading={consistencyLoading}
                error={consistencyError}
                confirmedWarnings={confirmedWarnings}
                skipped={consistencySkipped}
                currentLevel={consistencyLevel}
                onToggleWarning={handleToggleWarning}
                onSkip={() => setConsistencySkipped(true)}
                onSwitchLevel={handleConsistencySwitchLevel}
                onRecheck={handleConsistencyRecheck}
                onRegenerateProblemShots={regenerateProblemShots}
              />
            )}
            {((currentStep === 8 && !characterSkipped) || (currentStep === 9 && characterSkipped)) && (
              <Step7Editing
                shots={shots}
                shotStates={shotGenStates}
                ttsStates={ttsStates}
                ttsLanguage={ttsLanguage}
                setTtsLanguage={setTtsLanguage}
                ttsVoice={ttsVoice}
                setTtsVoice={setTtsVoice}
                ttsBatchGenerating={ttsBatchGenerating}
                onGenerateAllTts={generateAllTts}
                onRetryTts={retryTts}
                editShotOrder={editShotOrder}
                setEditShotOrder={setEditShotOrder}
                editResolution={editResolution}
                setEditResolution={setEditResolution}
                editTransitionStyle={editTransitionStyle}
                setEditTransitionStyle={setEditTransitionStyle}
                editBgmEnabled={editBgmEnabled}
                setEditBgmEnabled={setEditBgmEnabled}
                editBgmTrackId={editBgmTrackId}
                setEditBgmTrackId={setEditBgmTrackId}
                editBgmVolume={editBgmVolume}
                setEditBgmVolume={setEditBgmVolume}
                editShowSubtitle={editShowSubtitle}
                setEditShowSubtitle={setEditShowSubtitle}
                editSubtitlePosition={editSubtitlePosition}
                setEditSubtitlePosition={setEditSubtitlePosition}
                editSubtitleAnimation={editSubtitleAnimation}
                setEditSubtitleAnimation={setEditSubtitleAnimation}
                editShowStickers={editShowStickers}
                setEditShowStickers={setEditShowStickers}
                editColorPreset={editColorPreset}
                setEditColorPreset={setEditColorPreset}
                editEnableKenBurns={editEnableKenBurns}
                setEditEnableKenBurns={setEditEnableKenBurns}
                editCrf={editCrf}
                setEditCrf={setEditCrf}
                editSubtitleStyle={editSubtitleStyle}
                setEditSubtitleStyle={setEditSubtitleStyle}
                editDragOverIndex={editDragOverIndex}
                setEditDragOverIndex={setEditDragOverIndex}
                editDragSourceIndex={editDragSourceIndex}
                setEditDragSourceIndex={setEditDragSourceIndex}
                productThumb={selectedProduct?.refImages?.[0] || ''}
                currentMarket={currentMarket}
                productMarket={currentMarket}
                editCoverType={editCoverType}
                setEditCoverType={setEditCoverType}
                editCoverCustomUrl={editCoverCustomUrl}
                setEditCoverCustomUrl={setEditCoverCustomUrl}
                editCoverAiText={editCoverAiText}
                setEditCoverAiText={setEditCoverAiText}
                draftSaveStatus={editDraftSaveStatus}
              />
            )}
            {((currentStep === 9 && !characterSkipped) || (currentStep === 10 && characterSkipped)) && (
              <Step7FinalVideo
                taskModel={taskModel}
                setTaskModel={(val, providerId) => {
                  setTaskModel(val);
                  if (providerId) setTaskProviderId(providerId);
                }}
                taskDuration={taskDuration}
                setTaskDuration={setTaskDuration}
                taskResolution={taskResolution}
                setTaskResolution={setTaskResolution}
                taskAspectRatio={taskAspectRatio}
                setTaskAspectRatio={setTaskAspectRatio}
                modelOptions={modelOptions}
                estimateData={estimateData}
                estimateLoading={estimateLoading}
                selectedProduct={selectedProduct}
                selectedScript={selectedScript}
                selectedCharacter={selectedCharacter}
                autoGenerateCharacter={autoGenerateCharacter}
                generatedCharacter={generatedCharacter}
                consistencyResult={consistencyResult}
                confirmSubmitRisk={confirmSubmitRisk}
                setConfirmSubmitRisk={setConfirmSubmitRisk}
                onSubmitTask={handleSubmitTask}
                onSubmitFinalVideo={handleSubmitFinalVideo}
                submittingTask={createTaskMutation.isPending}
                submittingFinalVideo={createFinalVideoMutation.isPending}
              />
            )}
          </div>

          {/* 操作按钮 */}
          <div className="flex justify-between">
            <Button
              variant="secondary"
              onClick={handlePrev}
              disabled={currentStep === 1}
            >
              上一步
            </Button>
            <Button
              onClick={handleNext}
              disabled={currentStep === totalSteps || !canNext()}
            >
              {currentStep === totalSteps ? '已到最后一步' : '下一步'}
            </Button>
          </div>
        </>
      ) : (
        <VideoTaskList
          view="embedded"
          enableSse
          showCancel
          showDelete
          showComposeFinalVideo
          pagination="pager"
          pageSize={10}
          onCreate={handleGoCreate}
          onGoFinalVideos={handleGoFinalVideos}
          scopeFilter={{ scriptCode: selectedScript?.code, source: 'production' }}
        />
      )}
    </div>
  );
};

export default FlowPage;
