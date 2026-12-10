import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  ImageIcon,
  Volume2,
  Layers,
  Film,
  Scissors,
  Music,
  Subtitles,
  Play,
  Loader2,
  RefreshCw,
  AlertCircle,
  Wand2,
  Upload,
  Image as ImageIcon2,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { logger } from '@lark-apaas/client-toolkit/logger';
import { getApiErrorMessage } from '@client/src/lib/api-error';
import {
  generateCover as generateCoverApi,
  uploadCover as uploadCoverApi,
  getCoverInfo,
} from '@client/src/api/final-videos';
import { getTtsVoices, type TtsVoice } from '@client/src/api/tts';
import type { ScriptShot } from '@shared/api.interface';
import type { Market } from '@shared/api.interface';
import type { ShotGenState, TtsState, TtsStatus } from '../flow-types';
import {
  TTS_STATUS_LABELS,
  ttsBadgeClass,
  RESOLUTION_OPTIONS,
  TRANSITION_OPTIONS,
  BGM_TRACK_OPTIONS,
  BGM_VOLUME_OPTIONS,
  SUBTITLE_POSITION_OPTIONS,
  SUBTITLE_ANIMATION_OPTIONS,
} from '../flow-types';
import { LANGUAGE_OPTIONS } from '../flow-utils';
import { Badge } from '@client/src/components/ui/badge';
import { Button } from '@client/src/components/ui/button';
import { Switch } from '@client/src/components/ui/switch';
import Image from '@client/src/components/ui/image';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@client/src/components/ui/select';
import { Input } from '@client/src/components/ui/input';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@client/src/components/ui/tabs';

interface Step7EditingProps {
  shots: ScriptShot[];
  shotStates: Map<number, ShotGenState>;
  ttsStates: Map<number, TtsState>;
  ttsLanguage: string;
  setTtsLanguage: (val: string) => void;
  ttsVoice: string;
  setTtsVoice: (val: string) => void;
  ttsBatchGenerating: boolean;
  onGenerateAllTts: () => void;
  onRetryTts: (shotIndex: number) => void;
  editShotOrder: string[];
  setEditShotOrder: (order: string[]) => void;
  editResolution: string;
  setEditResolution: (val: string) => void;
  editTransitionStyle: string;
  setEditTransitionStyle: (val: string) => void;
  editBgmEnabled: boolean;
  setEditBgmEnabled: (val: boolean) => void;
  editBgmTrackId: string;
  setEditBgmTrackId: (val: string) => void;
  editBgmVolume: string;
  setEditBgmVolume: (val: string) => void;
  editShowSubtitle: boolean;
  setEditShowSubtitle: (val: boolean) => void;
  editSubtitlePosition: string;
  setEditSubtitlePosition: (val: string) => void;
  editSubtitleAnimation: string;
  setEditSubtitleAnimation: (val: string) => void;
  editShowStickers: boolean;
  setEditShowStickers: (val: boolean) => void;
  editColorPreset?: string;
  setEditColorPreset?: (val: string) => void;
  editEnableKenBurns?: boolean;
  setEditEnableKenBurns?: (val: boolean) => void;
  editCrf?: number;
  setEditCrf?: (val: number) => void;
  editSubtitleStyle?: string;
  setEditSubtitleStyle?: (val: string) => void;
  editDragOverIndex: number | null;
  setEditDragOverIndex: (val: number | null) => void;
  editDragSourceIndex: number | null;
  setEditDragSourceIndex: (val: number | null) => void;
  productThumb: string;
  currentMarket: Market;
  productMarket?: string;
  editCoverType: 'auto' | 'ai' | 'custom';
  setEditCoverType: (val: 'auto' | 'ai' | 'custom') => void;
  editCoverCustomUrl: string;
  setEditCoverCustomUrl: (val: string) => void;
  editCoverAiText: string;
  setEditCoverAiText: (val: string) => void;
  finalVideoId?: string;
  draftSaveStatus?: 'idle' | 'saving' | 'saved' | 'error';
}

const Step7Editing: React.FC<Step7EditingProps> = ({
  shots,
  shotStates,
  ttsStates,
  ttsLanguage,
  setTtsLanguage,
  ttsVoice,
  setTtsVoice,
  ttsBatchGenerating,
  onGenerateAllTts,
  onRetryTts,
  editShotOrder,
  setEditShotOrder,
  editResolution,
  setEditResolution,
  editTransitionStyle,
  setEditTransitionStyle,
  editBgmEnabled,
  setEditBgmEnabled,
  editBgmTrackId,
  setEditBgmTrackId,
  editBgmVolume,
  setEditBgmVolume,
  editShowSubtitle,
  setEditShowSubtitle,
  editSubtitlePosition,
  setEditSubtitlePosition,
  editSubtitleAnimation,
  setEditSubtitleAnimation,
  editShowStickers,
  setEditShowStickers,
  editColorPreset = 'vivid',
  setEditColorPreset,
  editEnableKenBurns = false,
  setEditEnableKenBurns,
  editCrf = 23,
  setEditCrf,
  editSubtitleStyle = 'simple',
  setEditSubtitleStyle,
  editDragOverIndex,
  setEditDragOverIndex,
  editDragSourceIndex,
  setEditDragSourceIndex,
  productThumb,
  currentMarket,
  productMarket,
  editCoverType,
  setEditCoverType,
  editCoverCustomUrl,
  setEditCoverCustomUrl,
  editCoverAiText,
  setEditCoverAiText,
  finalVideoId,
  draftSaveStatus = 'idle',
}) => {
  const queryClient = useQueryClient();
  const [customCoverUrlInput, setCustomCoverUrlInput] = useState<string>('');
  const shotByNo = useMemo(() => {
    const map = new Map<string, ScriptShot>();
    for (const shot of shots) {
      map.set(shot.shotNo, shot);
    }
    return map;
  }, [shots]);

  const shotIndexByNo = useMemo(() => {
    const map = new Map<string, number>();
    shots.forEach((s: ScriptShot, i: number) => {
      map.set(s.shotNo, i);
    });
    return map;
  }, [shots]);

  const orderedShots = editShotOrder.length > 0
    ? editShotOrder.map((no: string) => shotByNo.get(no)).filter(Boolean) as ScriptShot[]
    : shots;

  // 素材状态统计
  const shotWithVideo = Array.from(shotStates.values()).filter(
    (s: ShotGenState) => s.videoStatus === 'succeeded' && s.videoUrl,
  ).length;
  const shotWithTts = Array.from(ttsStates.values()).filter(
    (s: TtsState) => s.status === 'succeeded' && s.audioUrl,
  ).length;
  const materialReady = shotWithVideo > 0 && shotWithTts > 0;

  // TTS 统计
  const ttsSuccess = Array.from(ttsStates.values()).filter(
    (s: TtsState) => s.status === 'succeeded',
  ).length;
  const ttsError = Array.from(ttsStates.values()).filter(
    (s: TtsState) => s.status === 'failed',
  ).length;
  const ttsGenerating = Array.from(ttsStates.values()).filter(
    (s: TtsState) => s.status === 'generating',
  ).length;

  const voiceMarket = (productMarket as Market) || currentMarket;

  // 动态拉取当前市场可用音色列表
  const {
    data: ttsVoices = [],
    isLoading: ttsVoicesLoading,
  } = useQuery({
    queryKey: ['tts-voices', voiceMarket],
    queryFn: () => getTtsVoices(voiceMarket),
  });

  // 音色列表加载完成后，若当前 ttsVoice 不在列表中，自动选中默认音色或第一个
  useEffect(() => {
    if (ttsVoices.length === 0) return;
    const currentValid = ttsVoices.some((v: TtsVoice) => v.id === ttsVoice);
    if (currentValid) return;
    const defaultVoice = ttsVoices.find((v: TtsVoice) => v.isDefault);
    setTtsVoice(defaultVoice ? defaultVoice.id : ttsVoices[0].id);
  }, [ttsVoices, ttsVoice, setTtsVoice]);

  const voiceOptions = ttsVoices.map((v: TtsVoice) => ({
    value: v.id,
    label: `${v.name}（${v.style}）`,
  }));

  const totalDuration = orderedShots.reduce((acc: number, shot: ScriptShot) => {
    const m = (shot.duration || '').match(/([\d.]+)/);
    if (m) return acc + Number(m[1]);
    return acc;
  }, 0);

  const handleDragStart = (e: React.DragEvent, index: number) => {
    setEditDragSourceIndex(index);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setEditDragOverIndex(index);
  };

  const handleDragLeave = () => {
    setEditDragOverIndex(null);
  };

  const handleDrop = (e: React.DragEvent, targetIndex: number) => {
    e.preventDefault();
    const sourceIndex = editDragSourceIndex;
    if (
      sourceIndex === null ||
      sourceIndex === targetIndex ||
      sourceIndex < 0 ||
      targetIndex < 0
    ) {
      setEditDragOverIndex(null);
      setEditDragSourceIndex(null);
      return;
    }
    // 使用 shotNo 数组操作顺序
    const orderArr = editShotOrder.length > 0 ? [...editShotOrder] : shots.map((s: ScriptShot) => s.shotNo);
    if (sourceIndex >= orderArr.length || targetIndex >= orderArr.length) {
      setEditDragOverIndex(null);
      setEditDragSourceIndex(null);
      return;
    }
    const [moved] = orderArr.splice(sourceIndex, 1);
    orderArr.splice(targetIndex, 0, moved);
    setEditShotOrder(orderArr);
    setEditDragOverIndex(null);
    setEditDragSourceIndex(null);
  };

  const handleDragEnd = () => {
    setEditDragOverIndex(null);
    setEditDragSourceIndex(null);
  };

  // ===== 封面相关 =====
  // 如果有 finalVideoId，从服务端拉取封面信息
  const { data: coverInfoData } = useQuery({
    queryKey: ['final-video-cover', finalVideoId],
    queryFn: () => {
      if (!finalVideoId) return Promise.reject(new Error('no id'));
      return getCoverInfo(finalVideoId);
    },
    enabled: !!finalVideoId,
    staleTime: 60_000,
  });

  useEffect(() => {
    if (coverInfoData) {
      setEditCoverType(coverInfoData.coverType);
      setEditCoverCustomUrl(coverInfoData.coverCustomUrl);
      setEditCoverAiText(coverInfoData.coverAiText);
    }
  }, [coverInfoData, setEditCoverType, setEditCoverCustomUrl, setEditCoverAiText]);

  // AI 生成封面
  const generateCoverMutation = useMutation({
    mutationFn: () => {
      if (finalVideoId) {
        return generateCoverApi(finalVideoId);
      }
      return Promise.reject(new Error('暂无成片 ID，无法生成'));
    },
    retry: false,
    onSuccess: (data) => {
      setEditCoverType('ai');
      setEditCoverCustomUrl(data.coverUrl);
      setEditCoverAiText(data.coverText);
      toast.success('AI 封面生成成功');
      if (finalVideoId) {
        void queryClient.invalidateQueries({
          queryKey: ['final-video-cover', finalVideoId],
        });
        void queryClient.invalidateQueries({
          queryKey: ['final-videos'],
        });
      }
    },
    onError: (err: unknown) => {
      logger.error('生成封面失败', err);
      toast.error(getApiErrorMessage(err, '生成封面失败'));
    },
  });

  // 上传自定义封面
  const uploadCoverMutation = useMutation({
    mutationFn: (url: string) => {
      if (finalVideoId) {
        return uploadCoverApi(finalVideoId, url);
      }
      return Promise.reject(new Error('暂无成片 ID'));
    },
    retry: false,
    onSuccess: (data) => {
      setEditCoverType('custom');
      setEditCoverCustomUrl(data.coverCustomUrl);
      toast.success('封面已更新');
      if (finalVideoId) {
        void queryClient.invalidateQueries({
          queryKey: ['final-video-cover', finalVideoId],
        });
        void queryClient.invalidateQueries({
          queryKey: ['final-videos'],
        });
      }
    },
    onError: (err: unknown) => {
      logger.error('更新封面失败', err);
      toast.error(getApiErrorMessage(err, '更新封面失败'));
    },
  });

  const handleUploadCustomCover = () => {
    const url = customCoverUrlInput.trim();
    if (!url) {
      toast.error('请输入封面图片 URL');
      return;
    }
    if (finalVideoId) {
      void uploadCoverMutation.mutate(url);
    } else {
      // 无 ID 时仅本地设置
      setEditCoverType('custom');
      setEditCoverCustomUrl(url);
      toast.success('封面已设置');
    }
  };

  const handleUseAutoCover = () => {
    setEditCoverType('auto');
  };

  // 封面预览图
  const coverPreviewUrl = useMemo(() => {
    if (editCoverType === 'auto') {
      // 自动抽帧：用第一镜缩略图或产品图占位
      const firstShot = orderedShots[0];
      if (firstShot) {
        const shotIndex = shotIndexByNo.get(firstShot.shotNo) ?? 0;
        const state = shotStates.get(shotIndex);
        return state?.videoUrl || state?.imageUrl || productThumb;
      }
      return productThumb;
    }
    return editCoverCustomUrl || productThumb;
  }, [editCoverType, editCoverCustomUrl, orderedShots, shotStates, shotIndexByNo, productThumb]);

  return (
    <div className="space-y-6">
      {/* 素材状态条 */}
      <div className={`rounded-lg p-4 border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
        materialReady
          ? 'bg-green-500/10 border-green-500/30'
          : 'bg-yellow-500/10 border-yellow-500/30'
      }`}>
        <div className="flex items-center gap-3 flex-wrap">
          {materialReady ? (
            <CheckCircle2 className="w-5 h-5 text-green-400 flex-shrink-0" />
          ) : (
            <AlertTriangle className="w-5 h-5 text-yellow-400 flex-shrink-0" />
          )}
          <span className={`text-sm font-medium ${materialReady ? 'text-green-400' : 'text-yellow-400'}`}>
            {materialReady ? '素材就绪，可以进入下一步合成成片' : '素材不完整，请先生成分镜视频与配音'}
          </span>
        </div>
        <div className="flex items-center gap-4 text-xs">
          {draftSaveStatus === 'saving' && (
            <div className="flex items-center gap-1.5 text-muted-foreground">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              保存中...
            </div>
          )}
          {draftSaveStatus === 'saved' && (
            <div className="flex items-center gap-1.5 text-green-500">
              <CheckCircle2 className="w-3.5 h-3.5" />
              已自动保存
            </div>
          )}
          {draftSaveStatus === 'error' && (
            <div className="flex items-center gap-1.5 text-red-400">
              <AlertCircle className="w-3.5 h-3.5" />
              保存失败
            </div>
          )}
          <div className="flex items-center gap-1.5">
            <Film className="w-3.5 h-3.5 text-muted-foreground" />
            <span className="text-muted-foreground">分镜视频：</span>
            <span className={`font-semibold ${shotWithVideo > 0 ? 'text-green-400' : 'text-red-400'}`}>
              {shotWithVideo}/{shots.length}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <Volume2 className="w-3.5 h-3.5 text-muted-foreground" />
            <span className="text-muted-foreground">配音：</span>
            <span className={`font-semibold ${shotWithTts > 0 ? 'text-green-400' : 'text-red-400'}`}>
              {shotWithTts}/{shots.length}
            </span>
          </div>
        </div>
      </div>

      {/* ===== 配音设置区块 ===== */}
      <div className="bg-card border border-border rounded-lg p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2">
            <Volume2 className="w-4 h-4 text-primary" />
            <h3 className="text-base font-semibold text-foreground">配音设置</h3>
            <div className="flex items-center gap-2 ml-2">
              {ttsSuccess > 0 && (
                <Badge variant="outline" className="border-green-500/30 bg-green-500/10 text-green-400 text-[11px]">
                  成功 {ttsSuccess}
                </Badge>
              )}
              {ttsError > 0 && (
                <Badge variant="outline" className="border-red-500/30 bg-red-500/10 text-red-400 text-[11px]">
                  失败 {ttsError}
                </Badge>
              )}
              {ttsGenerating > 0 && (
                <Badge variant="outline" className="border-blue-500/30 bg-blue-500/10 text-blue-400 text-[11px] gap-1">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  生成中 {ttsGenerating}
                </Badge>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground">语言</span>
              <Select value={ttsLanguage} onValueChange={setTtsLanguage}>
                <SelectTrigger className="w-24 h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {LANGUAGE_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value} className="text-xs">
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground">音色</span>
              <Select value={ttsVoice} onValueChange={setTtsVoice} disabled={ttsVoicesLoading}>
                <SelectTrigger className="w-36 h-8 text-xs">
                  <SelectValue placeholder={ttsVoicesLoading ? '加载中...' : '选择音色'} />
                </SelectTrigger>
                <SelectContent>
                  {voiceOptions.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value} className="text-xs">
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button
              size="sm"
              onClick={onGenerateAllTts}
              disabled={ttsBatchGenerating || shots.length === 0}
              className="gap-1.5"
            >
              {ttsBatchGenerating ? (
                <><Loader2 className="w-3.5 h-3.5 animate-spin" /> 生成中...</>
              ) : (
                <><Play className="w-3.5 h-3.5" /> 一键生成全部配音</>
              )}
            </Button>
          </div>
        </div>

        {/* 每镜配音状态列表 */}
        {shots.length > 0 && (
          <div className="space-y-2">
            {shots.map((shot: ScriptShot, index: number) => {
              const ttsState = ttsStates.get(index);
              const ttsStatus: TtsStatus = ttsState?.status || 'pending';
              const narration = shot.dialogueOriginal || shot.subtitle || shot.description || '';
              const shortNarration = narration.length > 40
                ? narration.slice(0, 40) + '...'
                : narration || '—';

              return (
                <div
                  key={index}
                  className="flex items-center gap-3 p-2 rounded-lg border border-border bg-muted/20"
                >
                  <Badge variant="outline" className="text-[10px] flex-shrink-0">
                    镜头 {index + 1}
                  </Badge>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-muted-foreground truncate">{shortNarration}</p>
                  </div>
                  <Badge
                    variant="outline"
                    className={`text-[10px] px-1.5 py-0.5 border flex-shrink-0 ${ttsBadgeClass[ttsStatus]}`}
                  >
                    {TTS_STATUS_LABELS[ttsStatus]}
                  </Badge>
                  {ttsStatus === 'succeeded' && ttsState?.audioUrl ? (
                    <audio controls className="h-7 w-28 flex-shrink-0" src={ttsState.audioUrl} preload="none">
                      您的浏览器不支持音频播放
                    </audio>
                  ) : ttsStatus === 'failed' ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => onRetryTts(index)}
                      className="h-7 text-[11px] gap-1 flex-shrink-0"
                    >
                      <RefreshCw className="w-3 h-3" />
                      重试
                    </Button>
                  ) : ttsStatus === 'generating' ? (
                    <div className="flex items-center gap-1.5 text-xs text-blue-400 h-7 flex-shrink-0">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      <span>生成中</span>
                    </div>
                  ) : (
                    <div className="text-[11px] text-muted-foreground h-7 flex items-center flex-shrink-0">
                      待生成
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {ttsError > 0 && (
          <div className="text-xs text-yellow-400 mt-3 flex items-center gap-1.5">
            <AlertCircle className="w-3.5 h-3.5" />
            有 {ttsError} 条配音生成失败，可在上方单镜重试
          </div>
        )}
      </div>

      {/* 区块1：时间线预览 */}
      <div className="bg-card border border-border rounded-lg p-5">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-primary" />
            <h3 className="text-base font-semibold text-foreground">时间线预览</h3>
          </div>
          <Badge variant="outline" className="text-xs font-mono">
            总时长 {totalDuration > 0 ? `${totalDuration.toFixed(1)}s` : '—'}
          </Badge>
        </div>
        <p className="text-xs text-muted-foreground mb-3">拖拽卡片调整分镜顺序</p>
        <div className="overflow-x-auto pb-3">
          <div className="flex items-start gap-3 min-w-min">
            {orderedShots.map((shot: ScriptShot | undefined, idx: number) => {
              if (!shot) return null;
              const shotNo = editShotOrder[idx] ?? shots[idx]?.shotNo;
              const shotIndex = shotIndexByNo.get(shotNo) ?? idx;
              const state = shotStates.get(shotIndex);
              const thumbUrl = state?.videoUrl || state?.imageUrl || productThumb;
              const durationMatch = (shot.duration || '').match(/([\d.]+)/);
              const durationText = durationMatch ? `${durationMatch[1]}s` : '—';
              const narration = shot.dialogueOriginal || shot.subtitle || shot.description || '';
              const shortNarration = narration.length > 20
                ? narration.slice(0, 20) + '...'
                : narration || '—';
              const isDragging = editDragSourceIndex === idx;
              const isDropTarget = editDragOverIndex === idx && editDragSourceIndex !== idx;

              return (
                <React.Fragment key={shotIndex}>
                  {idx > 0 && (
                    <div className="flex-shrink-0 flex flex-col items-center justify-center pt-8 px-1">
                      <Badge variant="secondary" className="text-[10px] px-1.5 py-0.5 whitespace-nowrap">
                        {TRANSITION_OPTIONS.find((t) => t.value === editTransitionStyle)?.label || '转场'}
                      </Badge>
                    </div>
                  )}
                  <div
                    draggable
                    onDragStart={(e) => handleDragStart(e, idx)}
                    onDragOver={(e) => handleDragOver(e, idx)}
                    onDragLeave={handleDragLeave}
                    onDrop={(e) => handleDrop(e, idx)}
                    onDragEnd={handleDragEnd}
                    className={`w-[160px] flex-shrink-0 bg-card border rounded-lg overflow-hidden flex flex-col cursor-grab active:cursor-grabbing transition-all ${
                      isDragging ? 'opacity-40' : ''
                    } ${
                      isDropTarget
                        ? 'border-primary border-dashed border-2 scale-[1.02]'
                        : 'border-border'
                    }`}
                  >
                    <div className="aspect-video bg-muted relative overflow-hidden">
                      {thumbUrl ? (
                        state?.videoUrl ? (
                          <video
                            src={state.videoUrl}
                            className="w-full h-full object-cover"
                            preload="metadata"
                          />
                        ) : (
                          <Image
                            src={thumbUrl}
                            alt={`镜头 ${idx + 1}`}
                            className="w-full h-full object-cover"
                          />
                        )
                      ) : (
                        <div className="w-full h-full flex items-center justify-center bg-muted">
                          <ImageIcon className="w-6 h-6 text-muted-foreground/40" />
                        </div>
                      )}
                      <div className="absolute top-1.5 left-1.5">
                        <Badge className="text-[10px] px-1.5 py-0.5 bg-black/60 text-white border-0">
                          镜头 {idx + 1} · {durationText}
                        </Badge>
                      </div>
                    </div>
                    <div className="p-2 flex flex-col gap-1">
                      <span className="text-xs font-medium text-foreground">
                        {shot.shotNo} · {shot.shotType || '—'}
                      </span>
                      <p className="text-xs text-muted-foreground line-clamp-2 min-h-[2em] leading-tight">
                        {shortNarration}
                      </p>
                    </div>
                  </div>
                </React.Fragment>
              );
            })}
          </div>
        </div>
      </div>

      {/* 区块2：TikTok 高清一键预设 */}
      <div className="bg-card border border-border rounded-lg p-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Wand2 className="w-4 h-4 text-primary" />
            <div>
              <h3 className="text-base font-semibold text-foreground">一键预设</h3>
              <p className="text-xs text-muted-foreground mt-0.5">快速应用常用的高质量输出配置</p>
            </div>
          </div>
          <Button
            onClick={() => {
              setEditResolution?.('1080p');
              setEditColorPreset?.('vivid');
              setEditBgmEnabled(true);
              setEditBgmTrackId('upbeat-pop');
              setEditSubtitleAnimation('pop');
              setEditCrf?.(20);
              setEditEnableKenBurns?.(true);
              toast.success('已应用 TikTok 高清预设');
            }}
            className="gap-1.5"
          >
            <Sparkles className="w-4 h-4" />
            TikTok 高清
          </Button>
        </div>
      </div>

      {/* 区块3：分辨率 */}
      <div className="bg-card border border-border rounded-lg p-5">
        <div className="flex items-center gap-2 mb-4">
          <Film className="w-4 h-4 text-primary" />
          <h3 className="text-base font-semibold text-foreground">分辨率</h3>
        </div>
        <div className="max-w-xs">
          <label className="text-xs font-medium text-foreground mb-1.5 block">输出分辨率</label>
          <Select value={editResolution} onValueChange={setEditResolution}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder="选择分辨率" />
            </SelectTrigger>
            <SelectContent>
              {RESOLUTION_OPTIONS.map((r: string) => (
                <SelectItem key={r} value={r}>
                  {r}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground mt-2">1080p 清晰度更高，但渲染时间更长、文件更大</p>
        </div>
      </div>

      {/* 区块3：转场效果 */}
      <div className="bg-card border border-border rounded-lg p-5">
        <div className="flex items-center gap-2 mb-4">
          <Scissors className="w-4 h-4 text-primary" />
          <h3 className="text-base font-semibold text-foreground">转场效果</h3>
        </div>
        <div className="max-w-xs">
          <label className="text-xs font-medium text-foreground mb-1.5 block">镜头之间转场方式</label>
          <Select value={editTransitionStyle} onValueChange={setEditTransitionStyle}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder="选择转场效果" />
            </SelectTrigger>
            <SelectContent>
              {TRANSITION_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* 区块4：BGM 配置 */}
      <div className="bg-card border border-border rounded-lg p-5">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Music className="w-4 h-4 text-primary" />
            <h3 className="text-base font-semibold text-foreground">BGM 配置</h3>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">开启 BGM</span>
            <Switch
              checked={editBgmEnabled}
              onCheckedChange={setEditBgmEnabled}
            />
          </div>
        </div>
        {editBgmEnabled && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">曲目选择</label>
              <Select value={editBgmTrackId} onValueChange={setEditBgmTrackId}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="选择曲目" />
                </SelectTrigger>
                <SelectContent>
                  {BGM_TRACK_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">音量</label>
              <Select value={editBgmVolume} onValueChange={setEditBgmVolume}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="选择音量" />
                </SelectTrigger>
                <SelectContent>
                  {BGM_VOLUME_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        )}
        {!editBgmEnabled && (
          <p className="text-xs text-muted-foreground">开启后可选择 BGM 曲目与音量</p>
        )}
      </div>

      {/* 区块5：字幕配置 */}
      <div className="bg-card border border-border rounded-lg p-5">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Subtitles className="w-4 h-4 text-primary" />
            <h3 className="text-base font-semibold text-foreground">字幕配置</h3>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">显示字幕</span>
            <Switch
              checked={editShowSubtitle}
              onCheckedChange={setEditShowSubtitle}
            />
          </div>
        </div>
        {editShowSubtitle && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">字幕位置</label>
              <Select value={editSubtitlePosition} onValueChange={setEditSubtitlePosition}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="选择位置" />
                </SelectTrigger>
                <SelectContent>
                  {SUBTITLE_POSITION_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">动画模式</label>
              <Select value={editSubtitleAnimation} onValueChange={setEditSubtitleAnimation}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="选择动画" />
                </SelectTrigger>
                <SelectContent>
                  {SUBTITLE_ANIMATION_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        )}
        {!editShowSubtitle && (
          <p className="text-xs text-muted-foreground">关闭后视频将不显示字幕</p>
        )}
      </div>

      {/* 区块6：贴纸开关 */}
      <div className="bg-card border border-border rounded-lg p-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-primary" />
            <div>
              <h3 className="text-base font-semibold text-foreground">卖点贴纸</h3>
              <p className="text-xs text-muted-foreground mt-0.5">价格标签、卖点气泡、限时徽章等浮动元素</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">开启贴纸</span>
            <Switch
              checked={editShowStickers}
              onCheckedChange={setEditShowStickers}
            />
          </div>
        </div>
      </div>

      {/* 区块7：封面设置 */}
      <div className="bg-card border border-border rounded-lg p-5">
        <div className="flex items-center gap-2 mb-4">
          <ImageIcon2 className="w-4 h-4 text-primary" />
          <h3 className="text-base font-semibold text-foreground">封面设置</h3>
        </div>

        <div className="flex flex-col lg:flex-row gap-5">
          {/* 封面预览 */}
          <div className="w-full lg:w-48 flex-shrink-0">
            <div className="relative aspect-[9/16] w-40 mx-auto lg:mx-0 rounded-lg overflow-hidden border border-border bg-muted">
              {coverPreviewUrl ? (
                <Image
                  src={coverPreviewUrl}
                  alt="封面预览"
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center">
                  <ImageIcon className="w-8 h-8 text-muted-foreground/40" />
                </div>
              )}
              {/* 安全区示意 */}
              <div className="absolute top-0 left-0 right-0 border-b border-dashed border-yellow-400/40 bg-yellow-400/5" style={{ height: '8%' }} />
              <div className="absolute bottom-0 left-0 right-0 border-t border-dashed border-yellow-400/40 bg-yellow-400/5" style={{ height: '105px' }} />
              <div className="absolute top-1.5 left-1.5">
                <Badge variant="outline" className="text-[10px] px-1.5 py-0.5 bg-black/60 text-white border-0">
                  {editCoverType === 'auto' ? '自动抽帧' : editCoverType === 'ai' ? 'AI生成' : '自定义'}
                </Badge>
              </div>
            </div>
            <div className="flex items-start gap-1.5 mt-3 text-[11px] text-muted-foreground">
              <ShieldCheck className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
              <span>封面文字请避开顶部 8% 和底部 105px 安全区</span>
            </div>
          </div>

          {/* 封面选项 */}
          <div className="flex-1 space-y-4">
            <Tabs value={editCoverType} onValueChange={(v) => setEditCoverType(v as 'auto' | 'ai' | 'custom')}>
              <TabsList className="grid grid-cols-3 w-full max-w-md">
                <TabsTrigger value="auto" onClick={handleUseAutoCover}>
                  自动抽帧
                </TabsTrigger>
                <TabsTrigger value="ai">AI 生成</TabsTrigger>
                <TabsTrigger value="custom">手动上传</TabsTrigger>
              </TabsList>

              <TabsContent value="auto" className="mt-4 space-y-3">
                <p className="text-xs text-muted-foreground">
                  自动截取视频第一帧作为封面，无需额外设置
                </p>
                <div className="flex items-center gap-2 text-xs">
                  <Badge variant="outline" className="text-[11px]">来源</Badge>
                  <span className="text-muted-foreground">
                    {orderedShots.length > 0 ? '第一帧视频画面' : '产品主图（兜底）'}
                  </span>
                </div>
              </TabsContent>

              <TabsContent value="ai" className="mt-4 space-y-3">
                <div className="flex items-center gap-3">
                  <Button
                    onClick={() => generateCoverMutation.mutate()}
                    disabled={generateCoverMutation.isPending || !finalVideoId}
                    className="gap-1.5"
                  >
                    {generateCoverMutation.isPending ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        生成中...
                      </>
                    ) : (
                      <>
                        <Wand2 className="w-4 h-4" />
                        AI 生成封面
                      </>
                    )}
                  </Button>
                  {!finalVideoId && (
                    <span className="text-xs text-muted-foreground">
                      提交成片后可使用 AI 生成封面
                    </span>
                  )}
                </div>
                {editCoverAiText && editCoverType === 'ai' && (
                  <div className="p-3 rounded-lg bg-muted/50 border border-border">
                    <label className="text-[11px] text-muted-foreground mb-1.5 block">封面文案（可编辑）</label>
                    <textarea
                      value={editCoverAiText}
                      onChange={(e) => setEditCoverAiText(e.target.value)}
                      rows={2}
                      className="w-full bg-background border border-border rounded-md px-3 py-2 text-sm text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 resize-y"
                      placeholder="AI 生成的封面标题文案"
                    />
                  </div>
                )}
                <p className="text-xs text-muted-foreground">
                  AI 将根据脚本内容生成一张吸引眼球的封面图 + 推荐标题文案
                </p>
              </TabsContent>

              <TabsContent value="custom" className="mt-4 space-y-3">
                <div className="flex items-end gap-2">
                  <div className="flex-1">
                    <label className="text-xs font-medium text-foreground mb-1.5 block">
                      封面图片 URL
                    </label>
                    <Input
                      value={customCoverUrlInput || editCoverCustomUrl}
                      onChange={(e) => setCustomCoverUrlInput(e.target.value)}
                      placeholder="https://.../cover.jpg"
                      className="w-full"
                    />
                  </div>
                  <Button
                    onClick={handleUploadCustomCover}
                    disabled={uploadCoverMutation.isPending}
                    className="gap-1.5 flex-shrink-0"
                  >
                    {uploadCoverMutation.isPending ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Upload className="w-4 h-4" />
                    )}
                    使用
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  输入一张图片的 URL 作为自定义封面，建议尺寸 720×1280（9:16）
                </p>
              </TabsContent>
            </Tabs>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Step7Editing;
