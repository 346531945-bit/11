import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { QueryErrorState } from '@client/src/components/QueryErrorState';
import {
  Alert,
  AlertDescription,
} from '@client/src/components/ui/alert';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@client/src/components/ui/card';
import { Badge } from '@client/src/components/ui/badge';
import { Button } from '@client/src/components/ui/button';
import { Skeleton } from '@client/src/components/ui/skeleton';
import PageHeader from '@client/src/components/ui/PageHeader';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@client/src/components/ui/dialog';
import { Input } from '@client/src/components/ui/input';
import { Textarea } from '@client/src/components/ui/textarea';
import { toast } from 'sonner';
import { logger } from '@lark-apaas/client-toolkit/logger';
import { getApiErrorMessage } from '@client/src/lib/api-error';
import {
  getSkills,
  createSkill,
  updateSkill,
  deleteSkill,
  getSkillTaskBindings,
  getModelCatalog,
} from '@client/src/api/skills';
import type {
  TaskBinding,
  AiTaskType,
  Skill,
  SkillStatus,
  ModelRegistryItem,
  BillingUnit,
} from '@shared/api.interface';
import { SKILL_STATUS_LABELS, BILLING_UNIT_LABELS } from '@shared/api.interface';
import {
  Film,
  Cpu,
  FileText,
  Video,
  Image as ImageIcon,
  Sparkles,
  Mic,
  Headphones,
  CheckCircle2,
  Database,
  ScanEye,
  Settings,
  Layers,
  Wand2,
  Zap,
  Pencil,
  Trash2,
  Plus,
  ChevronLeft,
  ChevronRight,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';

// ===== 静态模块（底部说明卡片） =====

interface StaticModule {
  id: string;
  name: string;
  description: string;
  icon: React.ReactNode;
  iconBg: string;
  iconColor: string;
  stage: string;
  techStack: string[];
}

const STATIC_MODULES: StaticModule[] = [
  {
    id: 'ffmpeg',
    name: 'FFmpeg 媒体处理',
    description:
      '底层媒体工具箱，负责视频转码、拼接、压缩、音轨提取、封面帧、ffprobe 格式校验',
    icon: <Cpu className="h-5 w-5" />,
    iconBg: 'bg-amber-50',
    iconColor: 'text-amber-600',
    stage: '媒体预处理 / 后处理',
    techStack: ['FFmpeg', 'libx264', 'loudnorm'],
  },
  {
    id: 'error-memory',
    name: '错误记忆库',
    description:
      '自动记录所有 AI 调用失败原因和解决方案，下一次同类问题自动规避或优先重试',
    icon: <Database className="h-5 w-5" />,
    iconBg: 'bg-orange-50',
    iconColor: 'text-orange-600',
    stage: '全局 · 智能容错',
    techStack: ['错误分类', '失败模式匹配', '自动规避策略'],
  },
  {
    id: 'multi-fallback',
    name: '多服务商智能回退',
    description: '主服务商失败时自动按优先级切换到备选服务商，保障任务成功率',
    icon: <Layers className="h-5 w-5" />,
    iconBg: 'bg-slate-50',
    iconColor: 'text-slate-600',
    stage: '全局 · 高可用',
    techStack: ['主备链路', '失败自动降级', '优先级队列'],
  },
];

// ===== stage → taskType 映射（用于从 skills.stage 匹配到 task_bindings.taskType） =====

const STAGE_TO_TASK_TYPE: Record<string, AiTaskType> = {
  脚本生成: 'script_generation',
  生成脚本: 'script_generation',
  产品提炼: 'product_extract',
  产品信息提炼: 'product_extract',
  选产品: 'product_extract',
  图片生成: 'image_generation',
  分镜图: 'image_generation',
  人物定妆: 'image_generation',
  视频理解: 'video_understanding',
  脚本库扩充: 'video_understanding',
  视频生成: 'video_generation',
  分镜视频: 'video_generation',
  视频剪辑: 'video_editing',
  视频渲染: 'video_editing',
  剪辑合成: 'video_editing',
  Remotion: 'video_editing',
  语音转写: 'audio_transcription',
  脚本生产: 'audio_transcription',
  ASR: 'audio_transcription',
  语音合成: 'speech_synthesis',
  TTS: 'speech_synthesis',
  一致性检查: 'consistency_check',
  自动校验: 'consistency_check',
};

function resolveTaskTypeFromStage(stage: string): AiTaskType | null {
  // 精确匹配
  if (stage in STAGE_TO_TASK_TYPE) {
    return STAGE_TO_TASK_TYPE[stage] as AiTaskType;
  }
  // 模糊匹配：检查 stage 是否包含关键字
  for (const [key, value] of Object.entries(STAGE_TO_TASK_TYPE)) {
    if (stage.includes(key)) {
      return value as AiTaskType;
    }
  }
  return null;
}

function getSkillTaskType(skill: Skill): AiTaskType | null {
  if (skill.skillType) return skill.skillType;
  return resolveTaskTypeFromStage(skill.stage);
}

// ===== 图标映射 =====

const TASK_TYPE_ICONS: Partial<Record<AiTaskType, React.ReactNode>> = {
  script_generation: <FileText className="h-5 w-5" />,
  product_extract: <ScanEye className="h-5 w-5" />,
  image_generation: <ImageIcon className="h-5 w-5" />,
  video_understanding: <Sparkles className="h-5 w-5" />,
  video_generation: <Video className="h-5 w-5" />,
  quick_video_generation: <Zap className="h-5 w-5" />,
  hook_test_video_generation: <Video className="h-5 w-5" />,
  video_editing: <Film className="h-5 w-5" />,
  audio_transcription: <Headphones className="h-5 w-5" />,
  speech_synthesis: <Mic className="h-5 w-5" />,
  consistency_check: <CheckCircle2 className="h-5 w-5" />,
};

const TASK_TYPE_ICON_BG: Partial<Record<AiTaskType, string>> = {
  script_generation: 'bg-emerald-50',
  product_extract: 'bg-cyan-50',
  image_generation: 'bg-sky-50',
  video_understanding: 'bg-violet-50',
  video_generation: 'bg-rose-50',
  quick_video_generation: 'bg-orange-50',
  hook_test_video_generation: 'bg-rose-50',
  video_editing: 'bg-purple-50',
  audio_transcription: 'bg-teal-50',
  speech_synthesis: 'bg-indigo-50',
  consistency_check: 'bg-green-50',
};

const TASK_TYPE_ICON_COLOR: Partial<Record<AiTaskType, string>> = {
  script_generation: 'text-emerald-600',
  product_extract: 'text-cyan-600',
  image_generation: 'text-sky-600',
  video_understanding: 'text-violet-600',
  video_generation: 'text-rose-600',
  quick_video_generation: 'text-orange-600',
  hook_test_video_generation: 'text-rose-600',
  video_editing: 'text-purple-600',
  audio_transcription: 'text-teal-600',
  speech_synthesis: 'text-indigo-600',
  consistency_check: 'text-green-600',
};

const CURRENCY_SYMBOLS: Record<string, string> = {
  POINTS: '积分',
  CNY: '¥',
  USD: '$',
};

const getCurrencySymbol = (currency?: string | null): string => {
  if (!currency) return '¥';
  return CURRENCY_SYMBOLS[currency] ?? '¥';
};

const formatPrice = (
  inputPrice: number | null | undefined,
  outputPrice: number | null | undefined,
  currency?: string | null,
  billingUnit?: BillingUnit,
): string => {
  const symbol = getCurrencySymbol(currency);
  const unitLabel = billingUnit
    ? BILLING_UNIT_LABELS[billingUnit] ?? ''
    : '';
  const hasInput = inputPrice != null && !Number.isNaN(inputPrice);
  const hasOutput = outputPrice != null && !Number.isNaN(outputPrice);
  if (!hasInput && !hasOutput) return '未配置单价';
  if (hasInput && hasOutput && inputPrice !== outputPrice) {
    return `输入 ${symbol}${inputPrice} / 输出 ${symbol}${outputPrice}${unitLabel ? ` / ${unitLabel}` : ''}`;
  }
  const price = hasInput ? inputPrice : outputPrice;
  return `${symbol}${price}${unitLabel ? ` / ${unitLabel}` : ''}`;
};

function getSkillIcon(
  skill: Skill,
  taskType: AiTaskType | null,
): React.ReactNode {
  if (taskType && taskType in TASK_TYPE_ICONS) {
    return TASK_TYPE_ICONS[taskType];
  }
  return <Wand2 className="h-5 w-5" />;
}

function getSkillIconBg(taskType: AiTaskType | null): string {
  if (taskType && taskType in TASK_TYPE_ICON_BG) {
    return TASK_TYPE_ICON_BG[taskType];
  }
  return 'bg-slate-50';
}

function getSkillIconColor(taskType: AiTaskType | null): string {
  if (taskType && taskType in TASK_TYPE_ICON_COLOR) {
    return TASK_TYPE_ICON_COLOR[taskType];
  }
  return 'text-slate-600';
}

// ===== 技能卡片 =====

interface SkillCardProps {
  skill: Skill;
  binding: TaskBinding | undefined;
  taskType: AiTaskType | null;
  primaryModelInfo?: ModelRegistryItem | null;
  onEdit?: (skill: Skill) => void;
  onDelete?: (skill: Skill) => void;
}

const SkillCard: React.FC<SkillCardProps> = ({ skill, binding, taskType, primaryModelInfo, onEdit, onDelete }) => {
  const isConfigured = Boolean(binding?.isEnabled && binding?.primaryModel);
  const primaryModel = binding?.primaryModel || '未配置';
  const primaryModelDisplay = isConfigured
    ? (primaryModelInfo?.displayName || binding!.primaryModel)
    : primaryModel;
  const providerName = binding?.primaryProviderName ?? '—';
  const fallbackList = binding?.fallbackProviders ?? [];
  const fallbackCount = fallbackList.length;

  const displayName = skill.name || skill.stage || '未命名技能';

  const hasPrice = primaryModelInfo &&
    (primaryModelInfo.inputPrice != null || primaryModelInfo.outputPrice != null);
  const priceText = primaryModelInfo
    ? formatPrice(
        primaryModelInfo.inputPrice,
        primaryModelInfo.outputPrice,
        primaryModelInfo.currency,
        primaryModelInfo.billingUnit,
      )
    : '未配置单价';

  return (
    <Card
      className="flex flex-col h-full hover:shadow-md transition-all hover:-translate-y-0.5 rounded-2xl"
      data-ai-section-type="card-list"
    >
      <CardHeader className="pb-3">
        <div className="flex items-start gap-3">
          <div
            className={`flex-shrink-0 w-10 h-10 rounded-xl ${getSkillIconBg(
              taskType,
            )} ${getSkillIconColor(taskType)} flex items-center justify-center`}
          >
            {getSkillIcon(skill, taskType)}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1 flex-wrap">
              <Badge
                variant={isConfigured ? 'success' : 'muted'}
                className="text-[10px] font-normal gap-1.5 px-2"
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    isConfigured ? 'bg-emerald-500' : 'bg-gray-400'
                  }`}
                />
                {isConfigured ? '已配置' : '未配置'}
              </Badge>
              <Badge
                variant="outline"
                className="text-[10px] font-normal px-2"
              >
                {SKILL_STATUS_LABELS[(skill.status as SkillStatus) ?? 'pending'] ?? skill.status}
              </Badge>
            </div>
            <CardTitle className="text-sm font-medium mt-1">
              {displayName}
            </CardTitle>
          </div>
        </div>
        <CardDescription className="text-xs mt-3 leading-relaxed">
          {skill.description || '暂无描述'}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex-1 space-y-3">
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground flex-shrink-0">主模型：</span>
          <span className="text-xs text-foreground truncate" title={primaryModel}>
            {primaryModelDisplay}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground flex-shrink-0">服务商：</span>
          <span className="text-xs text-foreground truncate">
            {providerName}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground flex-shrink-0">单价：</span>
          <span className={`text-xs truncate ${hasPrice ? 'text-foreground font-medium' : 'text-muted-foreground'}`}>
            {priceText}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground flex-shrink-0">备选：</span>
          <span className="text-xs text-foreground">{fallbackCount} 个备选</span>
        </div>
        <div className="pt-2 border-t border-border mt-auto">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-muted text-muted-foreground font-mono text-[10px]">
              主模型
            </span>
            <span className="text-xs text-foreground truncate max-w-[120px]" title={primaryModel}>
              {primaryModelDisplay}
            </span>
          </div>
          {fallbackList.length > 0 && (
            <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
              <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-muted text-muted-foreground font-mono text-[10px]">
                备选链
              </span>
              {fallbackList.slice(0, 2).map((fb, idx) => (
                <span
                  key={`${fb.providerId}-${idx}`}
                  className="w-1.5 h-1.5 rounded-full bg-muted-foreground/50"
                />
              ))}
              {fallbackList.length > 2 && (
                <span className="text-[10px] text-muted-foreground font-mono">
                  ...+{fallbackList.length - 2}
                </span>
              )}
            </div>
          )}
        </div>
      </CardContent>
      <div className="px-6 py-3 border-t border-border flex items-center justify-end gap-1">
        {onEdit && (
          <button
            onClick={() => onEdit(skill)}
            className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
            aria-label="编辑技能"
            title="编辑技能"
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>
        )}
        {onDelete && (
          <button
            onClick={() => onDelete(skill)}
            className="p-1.5 rounded-md text-muted-foreground hover:text-red-500 hover:bg-red-500/10 transition-colors"
            aria-label="删除技能"
            title="删除技能"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </Card>
  );
};

// ===== 静态系统组件卡片 =====

interface StaticModuleCardProps {
  module: StaticModule;
}

const StaticModuleCard: React.FC<StaticModuleCardProps> = ({ module }) => {
  return (
    <Card
      className="flex flex-col h-full rounded-2xl"
      data-ai-section-type="card-list"
    >
      <CardHeader className="pb-3">
        <div className="flex items-start gap-3">
          <div
            className={`flex-shrink-0 w-10 h-10 rounded-xl ${module.iconBg} ${module.iconColor} flex items-center justify-center`}
          >
            {module.icon}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <Badge
                variant="outline"
                className="text-[10px] font-normal gap-1.5 px-2"
              >
                系统组件
              </Badge>
            </div>
            <CardTitle className="text-sm font-medium mt-1">
              {module.name}
            </CardTitle>
          </div>
        </div>
        <CardDescription className="text-xs mt-3 leading-relaxed">
          {module.description}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex-1 space-y-3">
        <div className="flex items-start gap-2">
          <span className="text-xs text-muted-foreground flex-shrink-0">
            所处环节：
          </span>
          <span className="text-xs text-foreground font-medium">
            {module.stage}
          </span>
        </div>
        <div className="flex flex-wrap gap-1 mt-1">
          {module.techStack.map((tech: string) => (
            <span
              key={tech}
              className="inline-flex items-center px-1.5 py-0.5 rounded bg-muted text-muted-foreground font-mono text-[10px]"
            >
              {tech}
            </span>
          ))}
        </div>
      </CardContent>
    </Card>
  );
};

// ===== 骨架屏 =====

const StatsSkeleton: React.FC = () => (
  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-8">
    {Array.from({ length: 4 }).map((_, i: number) => (
      <Card key={i}>
        <CardContent className="py-4 px-5">
          <Skeleton className="h-3 w-16 mb-2" />
          <Skeleton className="h-6 w-12" />
        </CardContent>
      </Card>
    ))}
  </div>
);

const CardSkeleton: React.FC = () => (
  <Card className="rounded-2xl h-full">
    <CardHeader className="pb-3">
      <div className="flex items-start gap-3">
        <Skeleton className="w-10 h-10 rounded-xl flex-shrink-0" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-4 w-14" />
          <Skeleton className="h-4 w-24" />
        </div>
      </div>
      <Skeleton className="h-3 w-full mt-3" />
      <Skeleton className="h-3 w-3/4" />
    </CardHeader>
    <CardContent className="space-y-2">
      <Skeleton className="h-3 w-full" />
      <Skeleton className="h-3 w-2/3" />
      <Skeleton className="h-3 w-1/2" />
    </CardContent>
  </Card>
);

const GroupSkeleton: React.FC = () => (
  <div className="space-y-4">
    <div className="flex items-end gap-3 mb-4">
      <div>
        <Skeleton className="h-5 w-28" />
        <Skeleton className="h-4 w-48 mt-1.5" />
      </div>
      <div className="flex-1 h-px bg-border" />
      <Skeleton className="h-4 w-16" />
    </div>
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
      {Array.from({ length: 4 }).map((_, i: number) => (
        <CardSkeleton key={i} />
      ))}
    </div>
  </div>
);

// ===== 主页面 =====

interface SkillGroup {
  stage: string;
  skills: Skill[];
}

const SkillLibraryPage: React.FC = () => {
  const navigate = useNavigate();
  const [page, setPage] = useState<number>(1);
  const [pageSize] = useState<number>(20);

  const {
    data: skillsResponse,
    isLoading: skillsLoading,
    error: skillsError,
    refetch: refetchSkills,
  } = useQuery({
    queryKey: ['skills', page, pageSize],
    queryFn: () => getSkills({ page, pageSize }),
    placeholderData: keepPreviousData,
  });

  const {
    data: bindings,
    isLoading: bindingsLoading,
    error: bindingsError,
    refetch: refetchBindings,
  } = useQuery({
    queryKey: ['skill-task-bindings'],
    queryFn: getSkillTaskBindings,
    placeholderData: keepPreviousData,
  });

  const {
    data: modelCatalog,
    isLoading: catalogLoading,
  } = useQuery({
    queryKey: ['model-catalog'],
    queryFn: getModelCatalog,
  });

  const isLoading = skillsLoading || bindingsLoading || catalogLoading;
  const error = skillsError || bindingsError;

  const skills: Skill[] = skillsResponse?.items ?? [];
  const total = skillsResponse?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const hasStaleData = !!error && skills.length > 0;

  const handleRetry = (): void => {
    void refetchSkills();
    void refetchBindings();
  };

  // 按 stage 分组
  const groups = React.useMemo<SkillGroup[]>(() => {
    const map = new Map<string, Skill[]>();
    for (const skill of skills) {
      const key = skill.stage || '其他';
      if (!map.has(key)) {
        map.set(key, []);
      }
      map.get(key)!.push(skill);
    }
    // 按 seqNo 排序每组内的技能，整体按第一个技能的 seqNo 排序组
    const result: SkillGroup[] = [];
    for (const [stage, groupSkills] of map.entries()) {
      const sorted = [...groupSkills].sort(
        (a: Skill, b: Skill) => a.seqNo - b.seqNo,
      );
      result.push({ stage, skills: sorted });
    }
    result.sort((a: SkillGroup, b: SkillGroup) => {
      const aMin = Math.min(...a.skills.map((s: Skill) => s.seqNo));
      const bMin = Math.min(...b.skills.map((s: Skill) => s.seqNo));
      return aMin - bMin;
    });
    return result;
  }, [skills]);

  // 按 taskType 建立 binding 索引
  const bindingMap = React.useMemo(() => {
    if (!bindings) return new Map<AiTaskType, TaskBinding>();
    const map = new Map<AiTaskType, TaskBinding>();
    for (const b of bindings) {
      map.set(b.taskType, b);
    }
    return map;
  }, [bindings]);

  // 按 modelId 建立模型信息索引（取第一条匹配）
  const modelInfoMap = React.useMemo(() => {
    const map = new Map<string, ModelRegistryItem>();
    if (!modelCatalog) return map;
    for (const group of modelCatalog) {
      for (const m of group.models) {
        if (!map.has(m.modelId)) {
          map.set(m.modelId, m);
        }
      }
    }
    return map;
  }, [modelCatalog]);

  // 统计数据
  const stats = React.useMemo(() => {
    if (!bindings) return null;
    const enabledCount = bindings.filter(
      (b: TaskBinding) => b.isEnabled,
    ).length;
    const uniqueProviders = new Set(
      bindings
        .map((b: TaskBinding) => b.primaryProviderName)
        .filter(Boolean),
    );
    return {
      groupCount: groups.length,
      taskCount: bindings.length,
      enabledCount,
      providerCount: uniqueProviders.size,
    };
  }, [bindings, groups]);

  const queryClient = useQueryClient();

  // 新增/编辑技能
  const [editOpen, setEditOpen] = useState(false);
  const [editingSkill, setEditingSkill] = useState<Skill | null>(null);
  const [editForm, setEditForm] = useState({
    seqNo: 100,
    name: '',
    stage: '',
    description: '',
    selectedModel: '',
    modelOptions: '',
    status: 'pending' as SkillStatus,
  });
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const createSkillMutation = useMutation({
    mutationFn: () =>
      createSkill({
        seqNo: editForm.seqNo,
        name: editForm.name,
        stage: editForm.stage,
        description: editForm.description,
        selectedModel: editForm.selectedModel,
        modelOptions: editForm.modelOptions
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        status: editForm.status,
      }),
    retry: false,
    onSuccess: () => {
      toast.success('技能已创建');
      void queryClient.invalidateQueries({ queryKey: ['skills'] });
      setEditOpen(false);
      setEditingSkill(null);
    },
    onError: (err: unknown) => {
      logger.error('创建技能失败', err);
      toast.error(getApiErrorMessage(err, '创建失败'));
    },
  });

  const updateSkillMutation = useMutation({
    mutationFn: (id: string) =>
      updateSkill(id, {
        seqNo: editForm.seqNo,
        name: editForm.name,
        stage: editForm.stage,
        description: editForm.description,
        selectedModel: editForm.selectedModel,
        modelOptions: editForm.modelOptions
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        status: editForm.status,
      }),
    retry: false,
    onSuccess: () => {
      toast.success('技能已更新');
      void queryClient.invalidateQueries({ queryKey: ['skills'] });
      setEditOpen(false);
      setEditingSkill(null);
    },
    onError: (err: unknown) => {
      logger.error('更新技能失败', err);
      toast.error(getApiErrorMessage(err, '更新失败'));
    },
  });

  const deleteSkillMutation = useMutation({
    mutationFn: (id: string) => deleteSkill(id),
    retry: false,
    onSuccess: () => {
      toast.success('技能已删除');
      void queryClient.invalidateQueries({ queryKey: ['skills'] });
      setDeleteId(null);
    },
    onError: (err: unknown) => {
      logger.error('删除技能失败', err);
      toast.error(getApiErrorMessage(err, '删除失败'));
    },
  });

  const handleAddSkill = () => {
    setEditingSkill(null);
    setEditForm({
      seqNo: 100,
      name: '',
      stage: '',
      description: '',
      selectedModel: '',
      modelOptions: '',
      status: 'pending',
    });
    setEditOpen(true);
  };

  const handleEditSkill = (skill: Skill) => {
    setEditingSkill(skill);
    setEditForm({
      seqNo: skill.seqNo ?? 100,
      name: skill.name || '',
      stage: skill.stage || '',
      description: skill.description || '',
      selectedModel: skill.selectedModel || '',
      modelOptions: (skill.modelOptions || []).join('\n'),
      status: (skill.status as SkillStatus) || 'pending',
    });
    setEditOpen(true);
  };

  const handleDeleteSkill = (skill: Skill) => {
    setDeleteId(skill.id);
  };

  const handleDeleteConfirm = () => {
    if (!deleteId) return;
    deleteSkillMutation.mutate(deleteId);
  };

  const handleEditSubmit = () => {
    if (!editForm.name || !editForm.stage) {
      toast.error('请填写技能名称和所属阶段');
      return;
    }
    if (editingSkill) {
      updateSkillMutation.mutate(editingSkill.id);
    } else {
      createSkillMutation.mutate();
    }
  };

  const handleGoConfig = () => {
    navigate('/model-config');
  };

  if (error && skills.length === 0) {
    return (
      <div className="p-6 md:p-8">
        <PageHeader
          title="技能库"
          description="系统的核心 AI 能力与技术组件一览"
        />
        <QueryErrorState
          error={error}
          onRetry={handleRetry}
          title="加载失败"
        />
      </div>
    );
  }

  return (
    <div className="p-6 md:p-8">
      <PageHeader
        title="技能库"
        description="系统的核心 AI 能力与技术组件一览，了解每个引擎负责什么、在哪个环节发挥作用"
        action={
          <Button onClick={handleAddSkill}>
            <Plus className="w-4 h-4 mr-1.5" />
            新增技能
          </Button>
        }
      />

      {/* 错误状态：有旧数据时顶部提示 + 保留列表展示 */}
      {hasStaleData && (
        <Alert variant="destructive" className="mb-6">
          <AlertCircle className="size-4" />
          <AlertDescription className="flex items-center justify-between gap-4">
            <span>数据加载失败，当前显示的可能是过期数据</span>
            <Button
              size="sm"
              variant="outline"
              onClick={handleRetry}
              className="shrink-0 border-destructive text-destructive hover:bg-destructive/10"
            >
              <RefreshCw className="mr-1.5 size-3.5" />
              点击重试
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* 概览统计 */}
      {isLoading || !stats ? (
        <StatsSkeleton />
      ) : (
        <div
          className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-8"
          data-ai-section-type="card-stat"
        >
          <Card className="rounded-2xl">
            <CardContent className="py-4 px-5">
              <div className="text-xs text-muted-foreground mb-1">
                技能分组
              </div>
              <div className="text-2xl font-semibold text-foreground">
                {stats.groupCount}
              </div>
            </CardContent>
          </Card>
          <Card className="rounded-2xl">
            <CardContent className="py-4 px-5">
              <div className="text-xs text-muted-foreground mb-1">
                模型任务
              </div>
              <div className="text-2xl font-semibold text-foreground">
                {stats.taskCount}
              </div>
            </CardContent>
          </Card>
          <Card className="rounded-2xl">
            <CardContent className="py-4 px-5">
              <div className="text-xs text-muted-foreground mb-1">可用中</div>
              <div className="text-2xl font-semibold text-emerald-600">
                {stats.enabledCount}
              </div>
            </CardContent>
          </Card>
          <Card className="rounded-2xl">
            <CardContent className="py-4 px-5">
              <div className="text-xs text-muted-foreground mb-1">服务商</div>
              <div className="text-2xl font-semibold text-foreground">
                {stats.providerCount}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* 技能分组展示 */}
      <div className="space-y-10">
        {isLoading || !bindings ? (
          <GroupSkeleton />
        ) : groups.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 gap-3 text-center">
            <div className="w-16 h-16 rounded-full bg-muted flex items-center justify-center">
              <Wand2 className="w-7 h-7 text-muted-foreground/60" />
            </div>
            <div>
              <p className="text-base font-medium text-foreground mb-1">
                暂无技能
              </p>
              <p className="text-sm text-muted-foreground">
                创建第一个技能，开启 AI 视频生产线
              </p>
            </div>
            <Button onClick={handleAddSkill} className="mt-2 gap-1.5">
              <Plus className="w-4 h-4" />
              新增技能
            </Button>
          </div>
        ) : (
          groups.map((group: SkillGroup) => {
            const firstSkill = group.skills[0];
            const taskType = firstSkill ? getSkillTaskType(firstSkill) : null;
            const groupBinding = taskType
              ? bindingMap.get(taskType)
              : undefined;
            const configuredCount = group.skills.filter((s: Skill) => {
              const tt = getSkillTaskType(s);
              const b = tt ? bindingMap.get(tt) : undefined;
              return Boolean(b?.isEnabled && b?.primaryModel);
            }).length;

            return (
              <section key={group.stage}>
                <div className="flex items-end gap-3 mb-4">
                  <div>
                    <h2 className="text-lg font-semibold text-foreground">
                      {firstSkill?.name || group.stage}
                    </h2>
                    <p className="text-sm text-muted-foreground mt-0.5">
                      {group.stage} · {group.skills.length} 个技能 ·{' '}
                      {configuredCount}/{group.skills.length} 已配置
                    </p>
                  </div>
                  <div className="flex-1 h-px bg-border" />
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={handleGoConfig}
                    className="flex-shrink-0"
                  >
                    <Settings className="h-3.5 w-3.5" />
                    去配置
                  </Button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                  {group.skills.map((skill: Skill) => {
                    const tt = getSkillTaskType(skill);
                    const b = tt ? bindingMap.get(tt) : undefined;
                    const modelInfo = b?.primaryModel
                      ? modelInfoMap.get(b.primaryModel) ?? null
                      : null;
                    return (
                      <SkillCard
                        key={skill.id}
                        skill={skill}
                        binding={b}
                        taskType={tt}
                        primaryModelInfo={modelInfo}
                        onEdit={handleEditSkill}
                        onDelete={handleDeleteSkill}
                      />
                    );
                  })}
                </div>
              </section>
            );
          })
        )}

        {/* 静态系统组件 */}
        <section>
          <div className="flex items-end gap-3 mb-4">
            <div>
              <h2 className="text-lg font-semibold text-foreground">
                基础组件
              </h2>
              <p className="text-sm text-muted-foreground mt-0.5">
                支撑 AI 能力运行的底层工具与全局机制
              </p>
            </div>
            <div className="flex-1 h-px bg-border" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {STATIC_MODULES.map((mod: StaticModule) => (
              <StaticModuleCard key={mod.id} module={mod} />
            ))}
          </div>
        </section>

        {/* 分页 */}
        {total > 0 && (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-4 border-t border-border">
            <div className="text-sm text-muted-foreground">
              共 {total} 条，第 {page} / {totalPages} 页
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1 || skillsLoading}
              >
                <ChevronLeft className="w-4 h-4" />
                上一页
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages || skillsLoading}
              >
                下一页
                <ChevronRight className="w-4 h-4" />
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* 新增/编辑技能对话框 */}
      <Dialog open={editOpen} onOpenChange={(open) => !open && setEditOpen(false)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingSkill ? '编辑技能' : '新增技能'}</DialogTitle>
            <DialogDescription>
              {editingSkill ? '修改技能信息。' : '创建一个新的技能，添加到技能库中。'}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2 max-h-[70vh] overflow-y-auto">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-sm text-muted-foreground mb-1.5 block">排序号</label>
                <Input
                  type="number"
                  value={editForm.seqNo}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                    setEditForm((p) => ({ ...p, seqNo: Number(e.target.value) || 0 }))
                  }
                />
              </div>
              <div>
                <label className="text-sm text-muted-foreground mb-1.5 block">状态</label>
                <select
                  value={editForm.status}
                  onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                    setEditForm((p) => ({ ...p, status: e.target.value as SkillStatus }))
                  }
                  className="w-full bg-background border border-border rounded-md px-3 py-2 text-sm text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                >
                  <option value="connected">已接入</option>
                  <option value="pending">待接入</option>
                  <option value="builtin">规则内置</option>
                </select>
              </div>
            </div>
            <div>
              <label className="text-sm text-muted-foreground mb-1.5 block">技能名称</label>
              <Input
                value={editForm.name}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setEditForm((p) => ({ ...p, name: e.target.value }))
                }
                placeholder="如：脚本生成"
              />
            </div>
            <div>
              <label className="text-sm text-muted-foreground mb-1.5 block">所属阶段</label>
              <Input
                value={editForm.stage}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setEditForm((p) => ({ ...p, stage: e.target.value }))
                }
                placeholder="如：脚本生成 / 分镜图生成 / 分镜视频生成"
              />
            </div>
            <div>
              <label className="text-sm text-muted-foreground mb-1.5 block">技能描述</label>
              <Textarea
                value={editForm.description}
                onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
                  setEditForm((p) => ({ ...p, description: e.target.value }))
                }
                placeholder="简要描述这个技能的作用和用途"
                rows={3}
                className="resize-none"
              />
            </div>
            <div>
              <label className="text-sm text-muted-foreground mb-1.5 block">选中模型</label>
              <Input
                value={editForm.selectedModel}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setEditForm((p) => ({ ...p, selectedModel: e.target.value }))
                }
                placeholder="模型 ID，如 gpt-4o"
              />
            </div>
            <div>
              <label className="text-sm text-muted-foreground mb-1.5 block">
                可选模型列表（每行一个）
              </label>
              <Textarea
                value={editForm.modelOptions}
                onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
                  setEditForm((p) => ({ ...p, modelOptions: e.target.value }))
                }
                placeholder="每行一个模型 ID"
                rows={5}
                className="resize-none font-mono text-xs"
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="secondary"
              onClick={() => {
                setEditOpen(false);
                setEditingSkill(null);
              }}
            >
              取消
            </Button>
            <Button
              onClick={handleEditSubmit}
              disabled={createSkillMutation.isPending || updateSkillMutation.isPending}
            >
              {createSkillMutation.isPending || updateSkillMutation.isPending
                ? '保存中...'
                : editingSkill
                  ? '保存修改'
                  : '创建'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 删除确认 */}
      <Dialog open={deleteId !== null} onOpenChange={(open) => !open && setDeleteId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>确认删除</DialogTitle>
            <DialogDescription>
              删除后无法恢复，确定要删除这个技能吗？
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setDeleteId(null)}>
              取消
            </Button>
            <Button
              variant="destructive"
              onClick={handleDeleteConfirm}
              disabled={deleteSkillMutation.isPending}
            >
              {deleteSkillMutation.isPending ? '删除中...' : '确认删除'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default SkillLibraryPage;
