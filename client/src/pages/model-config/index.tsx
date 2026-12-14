/**
 * ⚠️ LEGACY（2026-12-14 下线，不再挂菜单、路由 /model-config 已重定向到 /model-bindings）
 *
 * 下线原因：「模型配置」与「模型绑定」职责重叠。
 * 现行分工：
 *   - API授权（/api）：接哪家服务商、填 Key、连通性测试、余额查询
 *   - 模型绑定（/model-bindings）：每个调用点用哪个模型（app.model_binding，49 条）
 * 本页独有能力核查结论：连通性测试、余额查询在 API授权页已有，无独有能力需要迁移。
 * 文件保留仅为回查旧实现，请勿再挂回菜单。
 */
import React, { useState, useMemo, useCallback } from 'react';
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import { logger } from '@lark-apaas/client-toolkit/logger';
import { getApiErrorMessage } from '@client/src/lib/api-error';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@client/src/components/ui/card';
import { Button } from '@client/src/components/ui/button';
import { Badge } from '@client/src/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@client/src/components/ui/select';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@client/src/components/ui/tooltip';
import { ModelSelect } from '@client/src/components/model-select';
import { Switch } from '@client/src/components/ui/switch';
import {
  getApiConfigs,
  getModels,
  testConnection,
} from '@client/src/api/api-configs';
import {
  getTaskBindings,
  updateTaskBinding,
} from '@client/src/api/task-bindings';
import {
  AI_TASK_CAPABILITY_MAP,
  AI_TASK_TYPE_FALLBACK_MAP,
  AI_TASK_TYPE_LABELS,
  DEPRECATED_TASK_TYPES,
  MODEL_CAPABILITY_LABELS,
  NAV_MODEL_CONFIG_GROUPS,
  type AiTaskType,
  type ApiConfig,
  type CustomModel,
  type FallbackProviderBinding,
  type NavModelConfigTaskItem,
  type TaskBinding,
} from '@shared/api.interface';
import { toast } from 'sonner';
import {
  Plus,
  Trash2,
  ArrowRight,
  ChevronUp,
  ChevronDown,
  Check,
  Loader2,
  Zap,
} from 'lucide-react';

// ========== helpers ==========

interface TaskRowMeta {
  taskType: AiTaskType;
  displayName: string;
  modelTypeLabel: string;
  /** 三级路径：一级模块 → 页面/入口 → 具体AI环节 */
  breadcrumb: string;
  /** taskType code 下方的简短说明 */
  description: string;
  fallbackTo?: AiTaskType;
  /** 是否只读（未使用绑定区用） */
  readOnly?: boolean;
  /** 只读时的状态标签：共享兜底 / 已废弃 */
  readOnlyTag?: string;
}

function buildRowFromNav(
  navGroupLabel: string,
  item: NavModelConfigTaskItem,
): TaskRowMeta {
  const tt = item.taskType;
  const capability = AI_TASK_CAPABILITY_MAP[tt];
  return {
    taskType: tt,
    displayName: item.actionLabel,
    modelTypeLabel: MODEL_CAPABILITY_LABELS[capability] ?? capability,
    breadcrumb: `${navGroupLabel} → ${item.entryAction} → ${item.actionLabel}`,
    description: AI_TASK_TYPE_LABELS[tt] ?? tt,
    fallbackTo: AI_TASK_TYPE_FALLBACK_MAP[tt],
  };
}

function filterModelsByCapability(
  models: CustomModel[],
  capability: string,
): CustomModel[] {
  const filtered = models.filter((m: CustomModel) => {
    if (capability === 'video_generation') {
      return m.capability === 'video_generation' || m.capability === 'video_editing';
    }
    return m.capability === capability;
  });
  return filtered.filter(
    (m: CustomModel, index: number, arr: CustomModel[]) =>
      arr.findIndex((x: CustomModel) => x.modelId === m.modelId) === index,
  );
}

type BindingStatus = 'available' | 'invalid' | 'unconfigured' | 'fallback';

function getBindingStatus(
  binding: TaskBinding | undefined,
  primaryProviderEnabled: boolean,
  modelValid: boolean,
): BindingStatus {
  if (!binding?.primaryProviderId) return 'unconfigured';
  if (binding.resolvedFromFallback) return 'fallback';
  if (!primaryProviderEnabled || !modelValid) return 'invalid';
  return 'available';
}

function StatusBadge({ status }: { status: BindingStatus }) {
  if (status === 'available') {
    return (
      <div className="flex items-center gap-1.5">
        <span className="relative flex h-2 w-2">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
          <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
        </span>
        <span className="text-xs font-medium text-emerald-600">可用</span>
      </div>
    );
  }
  if (status === 'fallback') {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <div className="flex items-center gap-1.5 cursor-help">
            <span className="h-2 w-2 rounded-full bg-amber-500" />
            <span className="text-xs font-medium text-amber-600">兜底</span>
          </div>
        </TooltipTrigger>
        <TooltipContent side="top" className="max-w-xs text-xs">
          细粒度绑定未配置，当前使用共享兜底绑定。配置本项后生效。
        </TooltipContent>
      </Tooltip>
    );
  }
  if (status === 'invalid') {
    return (
      <div className="flex items-center gap-1.5">
        <span className="h-2 w-2 rounded-full bg-red-500" />
        <span className="text-xs font-medium text-red-500">失效</span>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-1.5">
      <span className="h-2 w-2 rounded-full bg-muted-foreground/40" />
      <span className="text-xs font-medium text-muted-foreground">未配置</span>
    </div>
  );
}

// ========== BindingRow ==========

interface BindingRowProps {
  row: TaskRowMeta;
  binding: TaskBinding | undefined;
  eligibleConfigs: ApiConfig[];
  configsMap: Record<string, ApiConfig>;
  modelsByProvider: Record<string, CustomModel[]>;
  modelsLoading: Record<string, boolean>;
  onLoadModels: (providerId: string) => void;
  saving: boolean;
  saveStatus: 'idle' | 'saving' | 'saved' | 'error';
  onSave: (
    taskType: AiTaskType,
    data: {
      primaryProviderId: string;
      primaryModel: string;
      fallbackProviders: FallbackProviderBinding[];
      isEnabled: boolean;
    },
  ) => void;
  testing: boolean;
  testResult: null | {
    success: boolean;
    message: string;
    latencyMs?: number;
  };
  onTest: (taskType: AiTaskType, model: string) => void;
}

const BindingRow: React.FC<BindingRowProps> = ({
  row,
  binding,
  eligibleConfigs,
  configsMap,
  modelsByProvider,
  modelsLoading,
  onLoadModels,
  saving,
  saveStatus,
  onSave,
  testing,
  testResult,
  onTest,
}) => {
  const taskType = row.taskType;
  const capability = AI_TASK_CAPABILITY_MAP[taskType];
  const readOnly = row.readOnly ?? false;

  const [primaryProviderId, setPrimaryProviderId] = useState<string>(
    binding?.primaryProviderId ?? '',
  );
  const [primaryModel, setPrimaryModel] = useState<string>(
    binding?.primaryModel ?? '',
  );
  const [fallbacks, setFallbacks] = useState<FallbackProviderBinding[]>(
    binding?.fallbackProviders ?? [],
  );
  const [isEnabled, setIsEnabled] = useState<boolean>(
    binding?.isEnabled ?? true,
  );
  const [fallbackExpanded, setFallbackExpanded] = useState<boolean>(false);

  const [bindingLoadedFor, setBindingLoadedFor] = useState<string>('');
  React.useEffect(() => {
    if (binding && binding.id !== bindingLoadedFor) {
      setPrimaryProviderId(binding.primaryProviderId);
      setPrimaryModel(binding.primaryModel);
      setFallbacks(binding.fallbackProviders ?? []);
      setIsEnabled(binding.isEnabled);
      setBindingLoadedFor(binding.id);
      if ((binding.fallbackProviders ?? []).length > 0) {
        setFallbackExpanded(true);
      }
    }
  }, [binding, bindingLoadedFor]);

  React.useEffect(() => {
    if (primaryProviderId && !modelsByProvider[primaryProviderId]) {
      onLoadModels(primaryProviderId);
    }
  }, [primaryProviderId, modelsByProvider, onLoadModels]);

  const primaryModels = modelsByProvider[primaryProviderId] ?? [];
  const eligiblePrimaryModels = filterModelsByCapability(primaryModels, capability);
  const primaryLoading = modelsLoading[primaryProviderId] ?? false;

  const primaryProvider = primaryProviderId ? configsMap[primaryProviderId] : undefined;
  const primaryProviderEnabled = primaryProvider?.isEnabled ?? false;
  const modelValid =
    !!primaryModel &&
    eligiblePrimaryModels.some((m) => m.modelId === primaryModel);
  const status = getBindingStatus(binding, primaryProviderEnabled, modelValid);

  const addFallback = () => {
    const firstProvider = eligibleConfigs[0];
    if (!firstProvider) {
      toast.error('没有可用的服务商配置');
      return;
    }
    if (fallbacks.length >= 3) {
      toast.error('备选链路最多 3 条');
      return;
    }
    if (!modelsByProvider[firstProvider.id]) {
      onLoadModels(firstProvider.id);
    }
    setFallbacks((prev) => [
      ...prev,
      {
        providerId: firstProvider.id,
        model: '',
        priority: prev.length + 1,
      },
    ]);
    setFallbackExpanded(true);
  };

  const updateFallback = (
    idx: number,
    field: keyof FallbackProviderBinding,
    value: string | number,
  ) => {
    setFallbacks((prev) => {
      const next = [...prev];
      next[idx] = { ...next[idx], [field]: value };
      return next;
    });
  };

  const removeFallback = (idx: number) => {
    setFallbacks((prev) =>
      prev
        .filter((_, i) => i !== idx)
        .map((f, i) => ({ ...f, priority: i + 1 })),
    );
  };

  const moveFallback = (idx: number, direction: -1 | 1) => {
    const newIdx = idx + direction;
    if (newIdx < 0 || newIdx >= fallbacks.length) return;
    setFallbacks((prev) => {
      const next = [...prev];
      [next[idx], next[newIdx]] = [next[newIdx], next[idx]];
      return next.map((f, i) => ({ ...f, priority: i + 1 }));
    });
  };

  const handleProviderChangeForFallback = (idx: number, providerId: string) => {
    if (!modelsByProvider[providerId]) {
      onLoadModels(providerId);
    }
    updateFallback(idx, 'providerId', providerId);
    updateFallback(idx, 'model', '');
  };

  const handleSave = () => {
    if (!primaryProviderId) {
      toast.error('请选择主服务商');
      return;
    }
    if (!primaryModel) {
      toast.error('请选择主模型');
      return;
    }
    for (const fb of fallbacks) {
      if (!fb.providerId || !fb.model) {
        toast.error('备选服务商模型不完整');
        return;
      }
    }
    onSave(taskType, {
      primaryProviderId,
      primaryModel,
      fallbackProviders: fallbacks,
      isEnabled,
    });
  };

  const saveStatusLabel = () => {
    if (saveStatus === 'saving') return '保存中...';
    if (saveStatus === 'saved') return '已保存';
    if (saveStatus === 'error') return '保存失败';
    return null;
  };

  const saveStatusColor = () => {
    if (saveStatus === 'saving') return 'text-muted-foreground';
    if (saveStatus === 'saved') return 'text-emerald-600';
    if (saveStatus === 'error') return 'text-red-500';
    return '';
  };

  const primaryProviderName = primaryProvider?.platform ?? '—';

  return (
    <div className="py-4 border-b border-border last:border-b-0">
      <div className="flex items-start gap-4 flex-wrap lg:flex-nowrap">
        {/* 左侧：三级路径 + taskType + 能力标签 */}
        <div className="w-full lg:w-72 flex-shrink-0">
          <div className="text-sm font-semibold text-foreground leading-snug">
            {row.breadcrumb}
          </div>
          <div className="flex items-center gap-2 mt-1.5 flex-wrap">
            <span className="text-[11px] text-muted-foreground font-mono opacity-70">
              {taskType}
            </span>
            <Badge variant="outline" className="h-5 px-1.5 text-[10px] font-normal border-dashed">
              {row.modelTypeLabel}
            </Badge>
            {row.readOnlyTag && (
              <Badge variant="muted" className="h-5 px-1.5 text-[10px] font-normal">
                {row.readOnlyTag}
              </Badge>
            )}
          </div>
          <div className="text-[11px] text-muted-foreground mt-1 leading-relaxed">
            {row.description}
          </div>
        </div>

        {/* 中间：主服务商 + 模型 + 备选 */}
        <div className={`flex-1 min-w-0 space-y-2 ${readOnly ? 'opacity-60 pointer-events-none' : ''}`}>
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground w-10 flex-shrink-0">主用</span>
            <Select
              value={primaryProviderId}
              onValueChange={(val: string) => {
                setPrimaryProviderId(val);
                setPrimaryModel('');
              }}
              disabled={readOnly}
            >
              <SelectTrigger className="w-36 flex-shrink-0 h-8 text-xs">
                <SelectValue placeholder="选择服务商" />
              </SelectTrigger>
              <SelectContent>
                {eligibleConfigs.length === 0 ? (
                  <SelectItem value="_none" disabled>
                    暂无可用服务商
                  </SelectItem>
                ) : (
                  eligibleConfigs.map((c: ApiConfig) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.platform}
                    </SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>
            <ArrowRight className="h-3 w-3 text-muted-foreground flex-shrink-0" />
            <div className="flex-1 min-w-0 max-w-[280px]">
              <ModelSelect
                models={eligiblePrimaryModels}
                value={primaryModel}
                onChange={setPrimaryModel}
                placeholder={
                  primaryLoading
                    ? '加载中...'
                    : primaryProviderId
                      ? '选择模型（可搜索）'
                      : '请先选择服务商'
                }
                disabled={readOnly || !primaryProviderId || primaryLoading}
              />
            </div>
          </div>

          {fallbackExpanded ? (
            <div className="space-y-2 pt-1">
              {fallbacks.map((fb, idx) => {
                const fbModels = modelsByProvider[fb.providerId] ?? [];
                const eligibleFbModels = filterModelsByCapability(fbModels, capability);
                const fbLoading = modelsLoading[fb.providerId] ?? false;
                return (
                  <div key={idx} className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground w-10 flex-shrink-0">
                      备选{idx + 1}
                    </span>
                    <div className="flex flex-col gap-0.5 flex-shrink-0">
                      <button
                        type="button"
                        onClick={() => moveFallback(idx, -1)}
                        disabled={idx === 0 || readOnly}
                        className="text-muted-foreground hover:text-foreground disabled:opacity-30 h-4"
                        aria-label="上移"
                      >
                        <ChevronUp className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveFallback(idx, 1)}
                        disabled={idx === fallbacks.length - 1 || readOnly}
                        className="text-muted-foreground hover:text-foreground disabled:opacity-30 h-4"
                        aria-label="下移"
                      >
                        <ChevronDown className="h-3 w-3" />
                      </button>
                    </div>
                    <Select
                      value={fb.providerId}
                      onValueChange={(val: string) =>
                        handleProviderChangeForFallback(idx, val)
                      }
                      disabled={readOnly}
                    >
                      <SelectTrigger className="w-36 flex-shrink-0 h-8 text-xs">
                        <SelectValue placeholder="服务商" />
                      </SelectTrigger>
                      <SelectContent>
                        {eligibleConfigs.map((c: ApiConfig) => (
                          <SelectItem key={c.id} value={c.id}>
                            {c.platform}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <ArrowRight className="h-3 w-3 text-muted-foreground flex-shrink-0" />
                    <div className="flex-1 min-w-0 max-w-[280px]">
                      <ModelSelect
                        models={eligibleFbModels}
                        value={fb.model}
                        onChange={(val: string) => updateFallback(idx, 'model', val)}
                        placeholder={fbLoading ? '加载中...' : fb.providerId ? '选择模型' : '先选服务商'}
                        disabled={readOnly || !fb.providerId || fbLoading}
                      />
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => removeFallback(idx)}
                      className="text-muted-foreground hover:text-red-500 h-8 w-8 flex-shrink-0"
                      aria-label="删除备选"
                      disabled={readOnly}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                );
              })}
              <div className="pl-12 flex items-center gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={addFallback}
                  className="text-xs text-muted-foreground h-7 px-2"
                  disabled={readOnly || fallbacks.length >= 3}
                >
                  <Plus className="h-3 w-3 mr-1" />
                  添加备选
                </Button>
                {fallbacks.length > 0 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setFallbackExpanded(false)}
                    className="text-xs text-muted-foreground h-7 px-2"
                    disabled={readOnly}
                  >
                    收起
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <div className="pl-12">
              {fallbacks.length > 0 ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setFallbackExpanded(true)}
                  className="text-xs text-muted-foreground h-7 px-2"
                  disabled={readOnly}
                >
                  <Plus className="h-3 w-3 mr-1" />
                  备选链路 ({fallbacks.length})
                </Button>
              ) : (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={addFallback}
                  className="text-xs text-muted-foreground h-7 px-2"
                  disabled={readOnly}
                >
                  <Plus className="h-3 w-3 mr-1" />
                  添加备选
                </Button>
              )}
            </div>
          )}
        </div>

        {/* 右侧：状态 + 开关 + 保存 + 测试 */}
        <div className={`flex items-center gap-3 flex-shrink-0 w-full lg:w-auto justify-end lg:justify-start ${readOnly ? 'opacity-60 pointer-events-none' : ''}`}>
          <StatusBadge status={status} />

          <div className="flex items-center gap-2">
            <Switch
              checked={isEnabled}
              onCheckedChange={setIsEnabled}
              disabled={readOnly}
            />
            <span className="text-xs text-muted-foreground">
              {isEnabled ? '启用' : '停用'}
            </span>
          </div>

          <Button
            size="sm"
            onClick={handleSave}
            disabled={saving || readOnly}
            className="h-8"
          >
            {saving ? (
              <>
                <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                保存中
              </>
            ) : (
              '保存'
            )}
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => onTest(taskType, primaryModel)}
            disabled={testing || !isEnabled || !primaryProviderId || readOnly}
            className="h-8"
          >
            <Zap className="h-3.5 w-3.5 mr-1.5" />
            {testing ? '测试中' : '测试'}
          </Button>
        </div>
      </div>

      {/* 底部状态行 */}
      <div className="pl-72 mt-2 flex items-center gap-3 text-xs flex-wrap">
        {!readOnly && saveStatus !== 'idle' && saveStatusLabel() && (
          <span className={saveStatusColor()}>
            {saveStatus === 'saved' && <Check className="h-3 w-3 inline mr-1" />}
            {saveStatusLabel()}
          </span>
        )}
        {testResult && (
          <span
            className={
              testResult.success ? 'text-emerald-600' : 'text-red-500'
            }
          >
            {testResult.success ? '✓ 连通正常' : `✗ ${testResult.message}`}
            {testResult.latencyMs !== undefined && (
              <span className="text-muted-foreground ml-1 font-mono">
                ({testResult.latencyMs}ms)
              </span>
            )}
          </span>
        )}
        {status === 'invalid' && primaryProvider && !primaryProvider.isEnabled && (
          <span className="text-red-500">
            主服务商「{primaryProviderName}」已禁用
          </span>
        )}
        {status === 'invalid' && primaryProvider?.isEnabled && !modelValid && primaryModel && (
          <span className="text-red-500">
            主模型「{primaryModel}」不存在或能力不匹配
          </span>
        )}
        {status === 'fallback' && row.fallbackTo && (
          <span className="text-amber-600">
            回退至共享绑定「{AI_TASK_TYPE_LABELS[row.fallbackTo]}」
          </span>
        )}
      </div>
    </div>
  );
};

// ========== CollapsibleSection：可折叠的卡片区块 ==========

interface CollapsibleSectionProps {
  title: string;
  subtitle?: string;
  count?: number;
  defaultExpanded?: boolean;
  children: React.ReactNode;
  level?: 'outer' | 'inner';
}

const CollapsibleSection: React.FC<CollapsibleSectionProps> = ({
  title,
  subtitle,
  count,
  defaultExpanded = true,
  children,
  level = 'outer',
}) => {
  const [expanded, setExpanded] = useState(defaultExpanded);

  return (
    <Card
      className={`rounded-2xl border shadow-sm ${
        level === 'inner' ? 'border-border/60 shadow-none' : ''
      }`}
    >
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className={`w-full text-left transition-colors rounded-t-2xl ${
          level === 'outer' ? 'px-6 py-4 hover:bg-muted/30' : 'px-5 py-3 hover:bg-muted/30'
        }`}
        aria-expanded={expanded}
      >
        <div className="flex items-center gap-3">
          <div className="flex-1 min-w-0">
            <div
              className={`font-semibold tracking-tight text-foreground ${
                level === 'outer' ? 'text-xl' : 'text-base'
              }`}
            >
              {title}
            </div>
            {subtitle && (
              <div className="text-xs text-muted-foreground mt-0.5">{subtitle}</div>
            )}
          </div>
          {count !== undefined && (
            <Badge variant="outline" className="text-xs font-normal shrink-0">
              {count} 个调用点
            </Badge>
          )}
          <ChevronUp
            className={`h-5 w-5 text-muted-foreground transition-transform flex-shrink-0 ${
              expanded ? '' : 'rotate-180'
            }`}
          />
        </div>
      </button>
      {expanded && (
        <CardContent className={`${level === 'outer' ? 'px-6 pt-0' : 'px-5 pt-0'}`}>
          {children}
        </CardContent>
      )}
    </Card>
  );
};

// ========== 子分组渲染：每个二级页面对应一个内层折叠区 ==========

interface SubPageSectionProps {
  navGroupLabel: string;
  navPageLabel: string;
  items: NavModelConfigTaskItem[];
  bindings: TaskBinding[];
  configs: ApiConfig[];
  configsMap: Record<string, ApiConfig>;
  modelsByProvider: Record<string, CustomModel[]>;
  modelsLoading: Record<string, boolean>;
  onLoadModels: (providerId: string) => void;
  savingTask: AiTaskType | null;
  saveStatuses: Record<string, 'idle' | 'saving' | 'saved' | 'error'>;
  onSave: (
    taskType: AiTaskType,
    data: {
      primaryProviderId: string;
      primaryModel: string;
      fallbackProviders: FallbackProviderBinding[];
      isEnabled: boolean;
    },
  ) => void;
  testingTask: AiTaskType | null;
  testResults: Record<string, { success: boolean; message: string; latencyMs?: number } | null>;
  onTest: (taskType: AiTaskType, model: string) => void;
}

const SubPageSection: React.FC<SubPageSectionProps> = ({
  navGroupLabel,
  navPageLabel,
  items,
  bindings,
  configs,
  configsMap,
  modelsByProvider,
  modelsLoading,
  onLoadModels,
  savingTask,
  saveStatuses,
  onSave,
  testingTask,
  testResults,
  onTest,
}) => {
  const bindingByTaskType = useMemo(() => {
    const map = new Map<string, TaskBinding>();
    for (const b of bindings) {
      map.set(b.taskType, b);
    }
    return map;
  }, [bindings]);

  const rows = useMemo(
    () => items.map((item) => buildRowFromNav(navGroupLabel, item)),
    [navGroupLabel, items],
  );

  return (
    <div className="border border-border/60 rounded-xl overflow-hidden">
      <div className="px-5 py-3 bg-muted/30 flex items-center gap-3">
        <div className="text-sm font-medium text-foreground">{navPageLabel}</div>
        <Badge variant="outline" className="text-[11px] font-normal h-5">
          {items.length} 个
        </Badge>
      </div>
      <div className="px-5">
        {rows.map((row) => {
          const binding = bindingByTaskType.get(row.taskType);
          const capability = AI_TASK_CAPABILITY_MAP[row.taskType];
          const eligibleConfigs = configs.filter(
            (c: ApiConfig) =>
              (c.capabilityTypes ?? []).some((cap) => {
                if (capability === 'video_generation') {
                  return cap === 'video_generation' || cap === 'video_editing';
                }
                return cap === capability;
              }),
          );
          return (
            <BindingRow
              key={row.taskType}
              row={row}
              binding={binding}
              eligibleConfigs={eligibleConfigs}
              configsMap={configsMap}
              modelsByProvider={modelsByProvider}
              modelsLoading={modelsLoading}
              onLoadModels={onLoadModels}
              saving={savingTask === row.taskType}
              saveStatus={saveStatuses[row.taskType] ?? 'idle'}
              onSave={onSave}
              testing={testingTask === row.taskType}
              testResult={testResults[row.taskType] ?? null}
              onTest={onTest}
            />
          );
        })}
      </div>
    </div>
  );
};

// ========== 顶层分组：单页组直接渲染，多页组带子分组 ==========

interface NavGroupSectionProps {
  navGroupLabel: string;
  pages: Array<{
    navPagePath: string;
    navPageLabel: string;
    taskTypes: NavModelConfigTaskItem[];
  }>;
  bindings: TaskBinding[];
  configs: ApiConfig[];
  configsMap: Record<string, ApiConfig>;
  modelsByProvider: Record<string, CustomModel[]>;
  modelsLoading: Record<string, boolean>;
  onLoadModels: (providerId: string) => void;
  savingTask: AiTaskType | null;
  saveStatuses: Record<string, 'idle' | 'saving' | 'saved' | 'error'>;
  onSave: (
    taskType: AiTaskType,
    data: {
      primaryProviderId: string;
      primaryModel: string;
      fallbackProviders: FallbackProviderBinding[];
      isEnabled: boolean;
    },
  ) => void;
  testingTask: AiTaskType | null;
  testResults: Record<string, { success: boolean; message: string; latencyMs?: number } | null>;
  onTest: (taskType: AiTaskType, model: string) => void;
}

const NavGroupSection: React.FC<NavGroupSectionProps> = ({
  navGroupLabel,
  pages,
  bindings,
  configs,
  configsMap,
  modelsByProvider,
  modelsLoading,
  onLoadModels,
  savingTask,
  saveStatuses,
  onSave,
  testingTask,
  testResults,
  onTest,
}) => {
  const totalCount = pages.reduce((acc, p) => acc + p.taskTypes.length, 0);
  const isMultiPage = pages.length > 1;

  const bindingByTaskType = useMemo(() => {
    const map = new Map<string, TaskBinding>();
    for (const b of bindings) {
      map.set(b.taskType, b);
    }
    return map;
  }, [bindings]);

  const singlePageRows = useMemo(
    () =>
      !isMultiPage
        ? pages[0].taskTypes.map((item) =>
            buildRowFromNav(navGroupLabel, item),
          )
        : [],
    [navGroupLabel, pages, isMultiPage],
  );

  if (!isMultiPage) {
    const page = pages[0];

    return (
      <CollapsibleSection title={navGroupLabel} count={totalCount}>
        {singlePageRows.map((row) => {
          const binding = bindingByTaskType.get(row.taskType);
          const capability = AI_TASK_CAPABILITY_MAP[row.taskType];
          const eligibleConfigs = configs.filter(
            (c: ApiConfig) =>
              (c.capabilityTypes ?? []).some((cap) => {
                if (capability === 'video_generation') {
                  return cap === 'video_generation' || cap === 'video_editing';
                }
                return cap === capability;
              }),
          );
          return (
            <BindingRow
              key={row.taskType}
              row={row}
              binding={binding}
              eligibleConfigs={eligibleConfigs}
              configsMap={configsMap}
              modelsByProvider={modelsByProvider}
              modelsLoading={modelsLoading}
              onLoadModels={onLoadModels}
              saving={savingTask === row.taskType}
              saveStatus={saveStatuses[row.taskType] ?? 'idle'}
              onSave={onSave}
              testing={testingTask === row.taskType}
              testResult={testResults[row.taskType] ?? null}
              onTest={onTest}
            />
          );
        })}
      </CollapsibleSection>
    );
  }

  // 多页组：外层折叠 + 内层每个页面一个子分组
  return (
    <CollapsibleSection
      title={navGroupLabel}
      subtitle={`${pages.length} 个页面 · ${totalCount} 个调用点`}
      count={totalCount}
    >
      <div className="space-y-4 py-2">
        {pages.map((page) => (
          <SubPageSection
            key={page.navPagePath}
            navGroupLabel={navGroupLabel}
            navPageLabel={page.navPageLabel}
            items={page.taskTypes}
            bindings={bindings}
            configs={configs}
            configsMap={configsMap}
            modelsByProvider={modelsByProvider}
            modelsLoading={modelsLoading}
            onLoadModels={onLoadModels}
            savingTask={savingTask}
            saveStatuses={saveStatuses}
            onSave={onSave}
            testingTask={testingTask}
            testResults={testResults}
            onTest={onTest}
          />
        ))}
      </div>
    </CollapsibleSection>
  );
};

// ========== 未使用绑定（底部折叠区） ==========

interface UnusedBindingsSectionProps {
  bindings: TaskBinding[];
  navTaskTypes: Set<AiTaskType>;
  configs: ApiConfig[];
  configsMap: Record<string, ApiConfig>;
  modelsByProvider: Record<string, CustomModel[]>;
  modelsLoading: Record<string, boolean>;
  onLoadModels: (providerId: string) => void;
  savingTask: AiTaskType | null;
  saveStatuses: Record<string, 'idle' | 'saving' | 'saved' | 'error'>;
  onSave: (
    taskType: AiTaskType,
    data: {
      primaryProviderId: string;
      primaryModel: string;
      fallbackProviders: FallbackProviderBinding[];
      isEnabled: boolean;
    },
  ) => void;
  testingTask: AiTaskType | null;
  testResults: Record<string, { success: boolean; message: string; latencyMs?: number } | null>;
  onTest: (taskType: AiTaskType, model: string) => void;
}

const UnusedBindingsSection: React.FC<UnusedBindingsSectionProps> = ({
  bindings,
  navTaskTypes,
  configs,
  configsMap,
  modelsByProvider,
  modelsLoading,
  onLoadModels,
  savingTask,
  saveStatuses,
  onSave,
  testingTask,
  testResults,
  onTest,
}) => {
  // B 类：在 AI_TASK_TYPE_FALLBACK_MAP 中作为 fallback 目标（value）存在
  const fallbackTargets = useMemo(() => {
    const set = new Set<AiTaskType>();
    for (const target of Object.values(AI_TASK_TYPE_FALLBACK_MAP)) {
      if (target) set.add(target);
    }
    return set;
  }, []);

  const deprecatedSet = useMemo(
    () => new Set(DEPRECATED_TASK_TYPES),
    [],
  );

  const unusedBindings = useMemo(() => {
    return bindings
      .filter((b: TaskBinding) => !navTaskTypes.has(b.taskType))
      .sort((a: TaskBinding, b: TaskBinding) => {
        // 先 B 类（共享兜底），再 C 类（已废弃），最后其他
        const aCat = fallbackTargets.has(a.taskType)
          ? 0
          : deprecatedSet.has(a.taskType)
            ? 2
            : 1;
        const bCat = fallbackTargets.has(b.taskType)
          ? 0
          : deprecatedSet.has(b.taskType)
            ? 2
            : 1;
        if (aCat !== bCat) return aCat - bCat;
        return a.taskType.localeCompare(b.taskType);
      });
  }, [bindings, navTaskTypes, fallbackTargets, deprecatedSet]);

  const unusedRows: TaskRowMeta[] = useMemo(() => {
    return unusedBindings.map((b: TaskBinding) => {
      const capability = AI_TASK_CAPABILITY_MAP[b.taskType];
      const isFallback = fallbackTargets.has(b.taskType);
      const isDeprecated = deprecatedSet.has(b.taskType);
      const tag = isDeprecated ? '已废弃' : isFallback ? '共享兜底' : '未分类';
      return {
        taskType: b.taskType,
        displayName: AI_TASK_TYPE_LABELS[b.taskType] ?? b.taskType,
        modelTypeLabel: MODEL_CAPABILITY_LABELS[capability] ?? capability,
        breadcrumb: `系统设置 → 模型配置 → ${AI_TASK_TYPE_LABELS[b.taskType] ?? b.taskType}`,
        description: AI_TASK_TYPE_LABELS[b.taskType] ?? b.taskType,
        fallbackTo: AI_TASK_TYPE_FALLBACK_MAP[b.taskType],
        readOnly: true,
        readOnlyTag: tag,
      };
    });
  }, [unusedBindings, fallbackTargets, deprecatedSet]);

  if (unusedRows.length === 0) return null;

  return (
    <CollapsibleSection
      title={`未使用绑定（${unusedRows.length} 条）`}
      subtitle="共享兜底与已废弃的绑定，不参与业务调用，只读展示"
      defaultExpanded={false}
    >
      {unusedRows.map((row) => {
        const binding = unusedBindings.find((b) => b.taskType === row.taskType);
        const capability = AI_TASK_CAPABILITY_MAP[row.taskType];
        const eligibleConfigs = configs.filter(
          (c: ApiConfig) =>
            (c.capabilityTypes ?? []).some((cap) => {
              if (capability === 'video_generation') {
                return cap === 'video_generation' || cap === 'video_editing';
              }
              return cap === capability;
            }),
        );
        return (
          <BindingRow
            key={row.taskType}
            row={row}
            binding={binding}
            eligibleConfigs={eligibleConfigs}
            configsMap={configsMap}
            modelsByProvider={modelsByProvider}
            modelsLoading={modelsLoading}
            onLoadModels={onLoadModels}
            saving={savingTask === row.taskType}
            saveStatus={saveStatuses[row.taskType] ?? 'idle'}
            onSave={onSave}
            testing={testingTask === row.taskType}
            testResult={testResults[row.taskType] ?? null}
            onTest={onTest}
          />
        );
      })}
    </CollapsibleSection>
  );
};

// ========== 主页面 ==========

const ModelConfigPage: React.FC = () => {
  const queryClient = useQueryClient();

  const { data: configsData, isLoading: configsLoading } = useQuery({
    queryKey: ['api-configs'],
    queryFn: () => getApiConfigs(),
  });
  const configs = configsData?.items ?? [];

  const configsMap = useMemo(() => {
    const map: Record<string, ApiConfig> = {};
    for (const c of configs) {
      map[c.id] = c;
    }
    return map;
  }, [configs]);

  const { data: taskBindings, isLoading: bindingsLoading } = useQuery({
    queryKey: ['task-bindings'],
    queryFn: () => getTaskBindings(),
  });

  const [modelsMap, setModelsMap] = useState<Record<string, CustomModel[]>>({});
  const [loadingModels, setLoadingModels] = useState<Record<string, boolean>>({});

  const loadProviderModels = useCallback(
    async (providerId: string) => {
      if (modelsMap[providerId] || loadingModels[providerId]) return;
      setLoadingModels((prev) => ({ ...prev, [providerId]: true }));
      try {
        const models = await getModels(providerId);
        setModelsMap((prev) => ({ ...prev, [providerId]: models }));
      } catch (err) {
        logger.error('加载模型列表失败', err);
        toast.error('加载模型列表失败');
      } finally {
        setLoadingModels((prev) => ({ ...prev, [providerId]: false }));
      }
    },
    [modelsMap, loadingModels],
  );

  const [savingTask, setSavingTask] = useState<AiTaskType | null>(null);
  const [saveStatuses, setSaveStatuses] = useState<
    Record<string, 'idle' | 'saving' | 'saved' | 'error'>
  >({});

  const saveMutation = useMutation({
    mutationFn: ({
      taskType,
      data,
    }: {
      taskType: AiTaskType;
      data: {
        primaryProviderId: string;
        primaryModel: string;
        fallbackProviders: FallbackProviderBinding[];
        isEnabled: boolean;
      };
    }) => updateTaskBinding(taskType, data),
    onMutate: ({ taskType }) => {
      setSavingTask(taskType);
      setSaveStatuses((prev) => ({ ...prev, [taskType]: 'saving' }));
    },
    onSuccess: (_, { taskType }) => {
      setSaveStatuses((prev) => ({ ...prev, [taskType]: 'saved' }));
      queryClient.invalidateQueries({ queryKey: ['task-bindings'] });
      toast.success('配置已保存');
      setTimeout(() => {
        setSaveStatuses((prev) => ({ ...prev, [taskType]: 'idle' }));
      }, 3000);
    },
    onError: (err, { taskType }) => {
      logger.error('保存模型配置失败', err);
      setSaveStatuses((prev) => ({ ...prev, [taskType]: 'error' }));
      toast.error(getApiErrorMessage(err, '保存失败'));
    },
    onSettled: () => {
      setSavingTask(null);
    },
    retry: false,
  });

  const handleSave = (
    taskType: AiTaskType,
    data: {
      primaryProviderId: string;
      primaryModel: string;
      fallbackProviders: FallbackProviderBinding[];
      isEnabled: boolean;
    },
  ) => {
    saveMutation.mutate({ taskType, data });
  };

  const [testingTask, setTestingTask] = useState<AiTaskType | null>(null);
  const [testResults, setTestResults] = useState<
    Record<string, { success: boolean; message: string; latencyMs?: number } | null>
  >({});

  const handleTest = async (taskType: AiTaskType, model: string) => {
    const binding = taskBindings?.find(
      (b: TaskBinding) => b.taskType === taskType,
    );
    if (!binding) {
      toast.warning('请先保存配置再测试');
      return;
    }
    if (!binding.primaryProviderId) {
      toast.warning('请先选择主服务商');
      return;
    }
    const capability = AI_TASK_CAPABILITY_MAP[taskType];
    setTestingTask(taskType);
    setTestResults((prev) => ({ ...prev, [taskType]: null }));
    const startTime = Date.now();
    try {
      const result = await testConnection(binding.primaryProviderId, {
        capability,
        model: model || undefined,
      });
      const latencyMs = Date.now() - startTime;
      setTestResults((prev) => ({
        ...prev,
        [taskType]: {
          success: result.success,
          message: result.success ? '连通正常' : result.message,
          latencyMs,
        },
      }));
      if (result.success) {
        toast.success('连通正常');
      } else {
        toast.error(result.message || '连接失败');
      }
    } catch (err) {
      const latencyMs = Date.now() - startTime;
      const msg =
        getApiErrorMessage(err as Error) || '连接测试失败';
      setTestResults((prev) => ({
        ...prev,
        [taskType]: { success: false, message: msg, latencyMs },
      }));
      toast.error(msg);
    } finally {
      setTestingTask(null);
    }
  };

  const loading = configsLoading || bindingsLoading;

  // 按一级分组聚合 NAV_MODEL_CONFIG_GROUPS
  const groupedByNav = useMemo(() => {
    const map = new Map<string, Array<{
      navPagePath: string;
      navPageLabel: string;
      taskTypes: NavModelConfigTaskItem[];
    }>>();
    for (const g of NAV_MODEL_CONFIG_GROUPS) {
      const existing = map.get(g.navGroupLabel);
      if (existing) {
        existing.push({
          navPagePath: g.navPagePath,
          navPageLabel: g.navPageLabel,
          taskTypes: g.taskTypes,
        });
      } else {
        map.set(g.navGroupLabel, [
          {
            navPagePath: g.navPagePath,
            navPageLabel: g.navPageLabel,
            taskTypes: g.taskTypes,
          },
        ]);
      }
    }
    return map;
  }, []);

  const navTaskTypes = useMemo(() => {
    const set = new Set<AiTaskType>();
    for (const g of NAV_MODEL_CONFIG_GROUPS) {
      for (const item of g.taskTypes) {
        set.add(item.taskType);
      }
    }
    return set;
  }, []);

  const totalCallPoints = navTaskTypes.size;
  const navGroupCount = groupedByNav.size;

  return (
    <div className="p-6 md:p-8 bg-background min-h-screen">
      <div className="mb-6">
        <h1 className="text-3xl md:text-4xl font-semibold tracking-tight leading-tight text-foreground">
          模型配置
        </h1>
        <p className="text-sm text-muted-foreground mt-2">
          系统中每一处 AI 调用都可独立配置主模型与备选链路，共 {navGroupCount} 个业务模块 · {totalCallPoints} 个调用点
        </p>
        <p className="text-xs text-muted-foreground/70 mt-1">
          未配置的细粒度调用点会自动回退到「未使用绑定」中的共享兜底绑定
        </p>
      </div>

      {loading ? (
        <div className="space-y-6">
          {NAV_MODEL_CONFIG_GROUPS.slice(0, 5).map((g) => (
            <Card key={g.navPagePath} className="rounded-2xl border">
              <CardHeader className="px-6 pb-4">
                <div className="flex items-center gap-3">
                  <div>
                    <div className="h-6 w-32 bg-muted rounded animate-pulse" />
                    <div className="h-4 w-48 bg-muted rounded animate-pulse mt-1" />
                  </div>
                </div>
              </CardHeader>
              <CardContent className="px-6 pt-0">
                {Array.from({ length: Math.min(g.taskTypes.length, 2) }).map((_, i) => (
                  <div key={i} className="py-4 border-b border-border last:border-b-0">
                    <div className="h-4 w-64 bg-muted rounded animate-pulse" />
                    <div className="h-3 w-56 bg-muted rounded animate-pulse mt-2" />
                    <div className="h-8 mt-3 bg-muted rounded animate-pulse" />
                  </div>
                ))}
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <div className="space-y-6">
          {Array.from(groupedByNav.entries()).map(([navGroupLabel, pages]) => (
            <NavGroupSection
              key={navGroupLabel}
              navGroupLabel={navGroupLabel}
              pages={pages}
              bindings={taskBindings ?? []}
              configs={configs}
              configsMap={configsMap}
              modelsByProvider={modelsMap}
              modelsLoading={loadingModels}
              onLoadModels={loadProviderModels}
              savingTask={savingTask}
              saveStatuses={saveStatuses}
              onSave={handleSave}
              testingTask={testingTask}
              testResults={testResults}
              onTest={handleTest}
            />
          ))}

          <UnusedBindingsSection
            bindings={taskBindings ?? []}
            navTaskTypes={navTaskTypes}
            configs={configs}
            configsMap={configsMap}
            modelsByProvider={modelsMap}
            modelsLoading={loadingModels}
            onLoadModels={loadProviderModels}
            savingTask={savingTask}
            saveStatuses={saveStatuses}
            onSave={handleSave}
            testingTask={testingTask}
            testResults={testResults}
            onTest={handleTest}
          />
        </div>
      )}
    </div>
  );
};

export default ModelConfigPage;
