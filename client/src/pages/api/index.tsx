import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { QueryErrorState } from '@client/src/components/QueryErrorState';
import {
  Alert,
  AlertDescription,
} from '@client/src/components/ui/alert';
import { useSearchParams } from 'react-router-dom';
import { logger } from '@lark-apaas/client-toolkit/logger';
import { getApiErrorMessage } from '@client/src/lib/api-error';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@client/src/components/ui/card';
import { Input } from '@client/src/components/ui/input';
import { Button } from '@client/src/components/ui/button';
import { Label } from '@client/src/components/ui/label';
import {
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
} from '@client/src/components/ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@client/src/components/ui/select';
import { Switch } from '@client/src/components/ui/switch';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@client/src/components/ui/dialog';
import { Badge } from '@client/src/components/ui/badge';
import PageHeader from '@client/src/components/ui/PageHeader';
import Tag from '@client/src/components/ui/Tag';
import ConfirmDialog from '@client/src/components/ui/ConfirmDialog';
import CostStatsTab from './CostStatsTab';
import {
  getApiConfigs,
  createApiConfig,
  updateApiConfig,
  deleteApiConfig,
  checkDeleteReferences,
  testConnection,
  getModels,
  refreshModels,
  testTTS,
  fetchBalance,
  getVideoTaskStatus,
  updateModelDisplayName,
  type BalanceResponse,
} from '@client/src/api/api-configs';
import {
  API_CONFIG_STATUS_LABELS,
  MODEL_CAPABILITIES,
  MODEL_CAPABILITY_LABELS,
  isDisplayNameCapability,
  AUTH_TYPES,
  AUTH_TYPE_LABELS,
  MODEL_SOURCES,
  MODEL_SOURCE_LABELS,
  BILLING_UNIT_LABELS,
  type ApiConfig,
  type ApiConfigStatus,
  type TestConnectionResponse,
  type CustomModel,
  type ModelCapability,
  type AuthType,
  type ModelSource,
  type ModelSyncResult,
} from '@shared/api.interface';
import { toast } from 'sonner';
import {
  Plus,
  Trash2,
  Edit3,
  Zap,
  RefreshCw,
  Cpu,
  Wallet,
  Film,
  Info,
  ChevronDown,
  ChevronUp,
  AlertCircle,
} from 'lucide-react';

// ========== 状态映射 ==========
const STATUS_TAG_COLORS: Record<string, 'green' | 'blue' | 'yellow' | 'gray'> = {
  primary: 'green',
  connected: 'blue',
  disconnected: 'yellow',
  unconfigured: 'gray',
};

const getStatusLabel = (status: string): string =>
  API_CONFIG_STATUS_LABELS[status as ApiConfigStatus] ?? status;

const getStatusColor = (
  status: string,
): 'green' | 'blue' | 'yellow' | 'gray' =>
  STATUS_TAG_COLORS[status] ?? 'gray';

const maskApiKey = (key: string): string => {
  if (!key || key.trim() === '') return '';
  if (key.length <= 5) return key.charAt(0) + '...' + key.charAt(key.length - 1);
  return key.slice(0, 3) + '...' + key.slice(-2);
};

// ========== 推荐模型辅助函数 ==========
const getRecommendedModels = (
  invalidModelId: string,
  availableModels: CustomModel[],
): CustomModel[] => {
  if (!invalidModelId || availableModels.length === 0) return [];

  // 按 modelId 去重，保持原顺序
  const uniqueModels = availableModels.filter(
    (m: CustomModel, index: number, arr: CustomModel[]) =>
      arr.findIndex((x: CustomModel) => x.modelId === m.modelId) === index,
  );

  // 用前 5 个字符作为前缀做相似度匹配
  const prefixLen = Math.min(5, invalidModelId.length);
  const prefix = invalidModelId.slice(0, prefixLen).toLowerCase();

  const samePrefix = uniqueModels.filter((m: CustomModel) =>
    m.modelId.toLowerCase().startsWith(prefix),
  );

  if (samePrefix.length > 0) {
    return samePrefix.slice(0, 2);
  }

  // 没有相似前缀时，取列表前 2 个
  return uniqueModels.slice(0, 2);
};

// ========== 服务商表单类型 ==========
interface ProviderFormData {
  platform: string;
  capabilityTypes: ModelCapability[];
  baseUrl: string;
  apiKey: string;
  authType: AuthType;
  authHeaderName: string;
  chatEndpoint: string;
  imageEndpoint: string;
  visionEndpoint: string;
  videoEndpoint: string;
  modelsEndpoint: string;
  modelSource: ModelSource;
  customModels: CustomModel[];
  priority: number;
  isEnabled: boolean;
  remark: string;
}

const defaultEndpoints = {
  chatEndpoint: '/chat/completions',
  imageEndpoint: '/images/generations',
  visionEndpoint: '/chat/completions',
  videoEndpoint: '/generations',
  modelsEndpoint: '/models',
};

const emptyForm: ProviderFormData = {
  platform: '',
  capabilityTypes: ['text'],
  baseUrl: '',
  apiKey: '',
  authType: 'bearer',
  authHeaderName: '',
  ...defaultEndpoints,
  modelSource: 'auto',
  customModels: [],
  priority: 10,
  isEnabled: true,
  remark: '',
};

// ========== Tab 1: 服务商配置卡片 ==========
interface ProviderCardItemProps {
  config: ApiConfig;
  onEdit: (config: ApiConfig) => void;
  onDelete: (id: string) => void;
  onToggle: (config: ApiConfig, enabled: boolean) => void;
  onTest: (config: ApiConfig) => void;
  testing: boolean;
  testResult: TestConnectionResponse | null;
  onRefreshModels: (configId: string) => Promise<ModelSyncResult>;
  refreshing: boolean;
  models: CustomModel[];
  lastSyncedAt?: string;
  onTestTTS: (config: ApiConfig) => void;
  onUpdateModelDisplayName: (configId: string, modelId: string, displayName: string | null) => void;
}

const ProviderCardItem: React.FC<ProviderCardItemProps> = ({
  config,
  onEdit,
  onDelete,
  onToggle,
  onTest,
  testing,
  testResult,
  onRefreshModels,
  refreshing,
  models,
  lastSyncedAt,
  onTestTTS,
  onUpdateModelDisplayName,
}) => {
  const uniqueModelIds = useMemo(
    () => new Set(models.map((m) => m.modelId)).size,
    [models],
  );
  const capabilityCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of models) {
      map.set(m.capability, (map.get(m.capability) ?? 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [models]);
  const hasTTS = config.capabilityTypes?.includes('tts');
  const hasVideoGen = config.capabilityTypes?.includes('video_generation');

  // ===== 模型别名管理 =====
  const [displayNameSectionOpen, setDisplayNameSectionOpen] = useState(false);
  const [savingDisplayName, setSavingDisplayName] = useState<string | null>(null);

  const displayNameModels = useMemo(
    () => models.filter((m: CustomModel) =>
      isDisplayNameCapability(m.capability) ||
      (m.capabilityTypes ?? []).some((c: string) => isDisplayNameCapability(c)),
    ),
    [models],
  );

  const [draftDisplayNames, setDraftDisplayNames] = useState<Record<string, string>>({});

  const handleDisplayNameChange = useCallback((modelId: string, value: string) => {
    setDraftDisplayNames((prev) => ({ ...prev, [modelId]: value }));
  }, []);

  const getDisplayNameInputValue = (m: CustomModel): string => {
    if (draftDisplayNames[m.modelId] !== undefined) return draftDisplayNames[m.modelId];
    return m.displayName && m.displayName !== m.modelId ? m.displayName : '';
  };

  const handleDisplayNameBlur = useCallback(async (
    modelId: string,
    currentDisplayName: string | undefined,
  ) => {
    const rawValue = draftDisplayNames[modelId] ??
      (currentDisplayName && currentDisplayName !== modelId ? currentDisplayName : '');
    const trimmed = rawValue.trim();
    const newDisplayName = trimmed === '' || trimmed === modelId ? null : trimmed;
    const oldDisplayName = currentDisplayName && currentDisplayName !== modelId
      ? currentDisplayName
      : null;

    if (newDisplayName === oldDisplayName) {
      // 未改动，清理草稿
      setDraftDisplayNames((prev) => {
        const next = { ...prev };
        delete next[modelId];
        return next;
      });
      return;
    }

    setSavingDisplayName(modelId);
    try {
      const result = await updateModelDisplayName(config.id, modelId, newDisplayName);
      onUpdateModelDisplayName(config.id, modelId, result.displayName);
      setDraftDisplayNames((prev) => {
        const next = { ...prev };
        delete next[modelId];
        return next;
      });
      toast.success(
        result.displayName
          ? `已保存别名：${result.displayName}`
          : '已清除自定义别名',
      );
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : '保存别名失败';
      toast.error(msg);
    } finally {
      setSavingDisplayName(null);
    }
  }, [config.id, draftDisplayNames, onUpdateModelDisplayName]);

  const statusTag = config.isEnabled
    ? ('connected' as const)
    : ('disconnected' as const);

  // ===== 余额查询 =====
  const queryClient = useQueryClient();
  const [balanceLoading, setBalanceLoading] = useState(false);
  const [balanceResult, setBalanceResult] = useState<BalanceResponse | null>(null);

  const handleFetchBalance = useCallback(async () => {
    setBalanceLoading(true);
    try {
      const result: BalanceResponse = await fetchBalance(config.id);
      setBalanceResult(result);
      if (result.success) {
        if (result.source === 'live') {
          toast.success(result.message, {
            description: result.details
              ? Object.entries(result.details)
                  .map(([k, v]) => `${k}=${v}`)
                  .join('　')
              : undefined,
          });
          void queryClient.invalidateQueries({ queryKey: ['api-configs'] });
        } else if (result.source === 'disabled') {
          toast.info(result.message);
        }
      } else {
        toast.error(result.message || '查询余额失败');
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : '查询余额失败';
      toast.error(msg);
      setBalanceResult({ success: false, message: msg });
    } finally {
      setBalanceLoading(false);
    }
  }, [config.id, queryClient]);

  // ===== 视频任务状态查询 =====
  const [videoStatusDialogOpen, setVideoStatusDialogOpen] = useState(false);
  const [videoTaskId, setVideoTaskId] = useState('');
  const [videoStatusLoading, setVideoStatusLoading] = useState(false);
  const [videoStatusResult, setVideoStatusResult] = useState<Record<string, unknown> | null>(null);

  const handleQueryVideoStatus = useCallback(async () => {
    if (!videoTaskId.trim()) {
      toast.error('请输入任务 ID');
      return;
    }
    setVideoStatusLoading(true);
    setVideoStatusResult(null);
    try {
      const result: Record<string, unknown> = await getVideoTaskStatus(
        config.id,
        videoTaskId.trim(),
      );
      setVideoStatusResult(result);
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : '查询视频任务状态失败';
      toast.error(msg);
    } finally {
      setVideoStatusLoading(false);
    }
  }, [config.id, videoTaskId]);

  return (
    <Card data-ai-section-type="card-list">
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <CardTitle className="text-base">{config.platform}</CardTitle>
              {config.isEnabled ? (
                <Tag color="green">启用</Tag>
              ) : (
                <Tag color="gray">禁用</Tag>
              )}
              <Tag color="yellow">优先级 {config.priority}</Tag>
              {testing ? (
                <Tag color="yellow">检测中...</Tag>
              ) : testResult ? (
                testResult.success ? (
                  <Tag color="green">在线</Tag>
                ) : (
                  <Tag color="red">离线</Tag>
                )
              ) : null}
            </div>
            {config.purpose ? (
              <CardDescription className="mt-1.5">{config.purpose}</CardDescription>
            ) : null}
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5 mt-2">
          {config.capabilityTypes?.length > 0 ? (
            config.capabilityTypes.map((cap: ModelCapability) => (
              <Badge key={cap} variant="secondary" className="text-xs">
                {MODEL_CAPABILITY_LABELS[cap] ?? cap}
              </Badge>
            ))
          ) : (
            <span className="text-xs text-muted-foreground">未配置能力</span>
          )}
        </div>
        <div className="flex items-center justify-between mt-2 text-xs text-muted-foreground">
          <div className="flex items-center gap-1 group relative cursor-help">
            <span>
              模型：{uniqueModelIds} 个
              {capabilityCounts.length > 1 && (
                <span className="text-muted-foreground/70">
                  （{capabilityCounts.length} 类能力）
                </span>
              )}
            </span>
            <Info className="h-3 w-3 text-muted-foreground/50" />
            <div className="absolute bottom-full left-0 mb-2 hidden group-hover:block z-50 min-w-[180px] rounded-lg border border-border bg-popover p-3 text-xs shadow-lg">
              <p className="font-medium text-foreground mb-1.5">能力分布</p>
              {capabilityCounts.length > 0 ? (
                <div className="space-y-1">
                  {capabilityCounts.map(([cap, count]) => (
                    <div key={cap} className="flex items-center justify-between gap-4">
                      <span className="text-muted-foreground">
                        {MODEL_CAPABILITY_LABELS[cap as ModelCapability] ?? cap}
                      </span>
                      <span className="font-mono text-foreground">{count}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-muted-foreground">暂无数据</p>
              )}
              <div className="mt-2 pt-2 border-t border-border text-muted-foreground/70">
                <p>卡片顶部数字 = active 状态的唯一模型数</p>
                <p className="mt-0.5">同一模型支持多种能力时，分别计入对应能力类型</p>
              </div>
            </div>
          </div>
          {lastSyncedAt && <span>上次同步：{lastSyncedAt}</span>}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <span className="text-muted-foreground">Base URL</span>
            <p className="text-foreground font-mono truncate mt-0.5">
              {config.baseUrl || '-'}
            </p>
          </div>
          <div>
            <span className="text-muted-foreground">API Key</span>
            <p className="text-foreground font-mono mt-0.5">
              {config.maskedKey || maskApiKey(config.apiKey) || '未配置'}
            </p>
          </div>
          <div>
            <span className="text-muted-foreground">鉴权方式</span>
            <p className="text-foreground mt-0.5">
              {AUTH_TYPE_LABELS[config.authType as AuthType] ??
                config.authType}
            </p>
          </div>
          <div>
            <span className="text-muted-foreground">模型来源</span>
            <p className="text-foreground mt-0.5">
              {MODEL_SOURCE_LABELS[config.modelSource as ModelSource] ??
                config.modelSource}
            </p>
          </div>
        </div>

        {testResult && (
          <div
            className={`rounded-md px-3 py-2 text-xs ${
              testResult.success
                ? 'bg-green-500/10 border border-green-500/20 text-green-400'
                : 'bg-red-500/10 border border-red-500/20 text-red-400'
            }`}
          >
                {testResult.success ? (
                  <div className="space-y-0.5">
                    <p className="font-medium">连接成功</p>
                    {testResult.balance !== undefined && testResult.balance !== null && testResult.balance !== '' ? (
                      <p className="text-muted-foreground">
                        余额：{testResult.balance}
                      </p>
                    ) : (
                      <p className="text-muted-foreground">
                        余额：<span className="text-muted-foreground/70">未提供</span>
                      </p>
                    )}
                {testResult.balanceDetails && Object.keys(testResult.balanceDetails).length > 0 && (
                  <div className="flex flex-wrap gap-x-4 gap-y-0.5 pt-0.5">
                    {Object.entries(testResult.balanceDetails).map(([k, v]) => (
                      <span key={k} className="text-muted-foreground">
                        {k}：{String(v)}
                      </span>
                    ))}
                  </div>
                )}
                {testResult.activeModelCount !== undefined && (
                  <p className="text-muted-foreground">
                    可用模型：{testResult.activeModelCount} 个
                    <span className="text-muted-foreground/70 ml-1">
                      （active 唯一模型数）
                    </span>
                  </p>
                )}
                {testResult.modelCount !== undefined && (
                  <p className="text-muted-foreground">
                    服务商模型总数：{testResult.modelCount} 个
                    <span className="text-muted-foreground/70 ml-1">
                      （/models 接口返回）
                    </span>
                  </p>
                )}
                {testResult.capabilityBreakdown &&
                  testResult.capabilityBreakdown.length > 0 && (
                    <div className="pt-1">
                      <p className="text-muted-foreground/70 mb-1">能力分布（active 已注册）：</p>
                      <div className="flex flex-wrap gap-1.5">
                        {testResult.capabilityBreakdown.map((item) => (
                          <span
                            key={item.capability}
                            className="inline-flex items-center px-2 py-0.5 rounded-full bg-secondary text-xs text-muted-foreground"
                          >
                            {item.label}：{item.count}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
              </div>
            ) : (
              <p>{testResult.message || '连接失败'}</p>
            )}
          </div>
        )}

        <div className="flex items-center gap-2 pt-2 flex-wrap">
            <Button
            variant="outline"
            size="sm"
            onClick={() => onTest(config)}
            disabled={testing}
            className="flex-1 min-w-[100px]"
          >
            <Zap className="h-3.5 w-3.5" />
            {testing ? '测试中...' : '测试连接'}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleFetchBalance}
            disabled={balanceLoading}
            className="flex-1 min-w-[100px]"
          >
            <Wallet className="h-3.5 w-3.5" />
            {balanceLoading ? '查询中...' : '查余额'}
          </Button>
          {balanceResult && (
            <span title={balanceResult.message}>
            <Tag
              color={
                balanceResult.source === 'live'
                  ? 'green'
                  : balanceResult.source === 'disabled'
                    ? 'gray'
                    : balanceResult.success
                      ? 'green'
                      : 'yellow'
              }
            >
              {balanceResult.source === 'live'
                ? `实时余额：${balanceResult.balance ?? '未设额度'}`
                : balanceResult.source === 'disabled'
                  ? '已停用'
                  : balanceResult.source === 'none'
                    ? '无查询接口'
                    : balanceResult.success
                      ? `库内快照：${balanceResult.balance ?? '-'}`
                      : `快照：${balanceResult.balance ?? '无'}${balanceResult.lastOkAt ? `（${balanceResult.lastOkAt.slice(0, 16).replace('T', ' ')}）` : ''}`}
            </Tag>
            </span>
          )}
          {hasTTS && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => onTestTTS(config)}
              className="flex-1 min-w-[100px]"
            >
              <Cpu className="h-3.5 w-3.5" />
              测试 TTS
            </Button>
          )}
          {hasVideoGen && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setVideoStatusDialogOpen(true)}
              className="flex-1 min-w-[100px]"
            >
              <Film className="h-3.5 w-3.5" />
              视频任务状态
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => onRefreshModels(config.id)}
            disabled={refreshing || config.modelSource === 'custom'}
            className="flex-1 min-w-[100px]"
            title={
              config.modelSource === 'custom'
                ? '手动配置模型，无需同步'
                : '从服务商拉取最新模型列表'
            }
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
            />
            {refreshing ? '同步中...' : '刷新模型'}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => onEdit(config)}
            className="flex-1 min-w-[100px]"
          >
            <Edit3 className="h-3.5 w-3.5" />
            编辑
          </Button>
          <div className="flex items-center gap-2 px-2">
            <Switch
              checked={config.isEnabled}
              onCheckedChange={(checked: boolean) => onToggle(config, checked)}
            />
            <span className="text-xs text-muted-foreground">
              {config.isEnabled ? '启用' : '禁用'}
            </span>
          </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => onDelete(config.id)}
              className="text-red-500 hover:text-red-600 border-red-500/30"
            >
              <Trash2 className="h-3.5 w-3.5" />
              删除
            </Button>
        </div>

        {/* 模型别名管理折叠区 */}
        {displayNameModels.length > 0 && (
          <div className="pt-3 border-t border-border">
            <button
              type="button"
              onClick={() => setDisplayNameSectionOpen((prev) => !prev)}
              className="flex items-center justify-between w-full text-left"
            >
              <span className="text-sm font-medium text-foreground">
                模型别名管理
              </span>
              <span className="flex items-center gap-1 text-xs text-muted-foreground">
                {displayNameModels.length} 个可命名模型
                {displayNameSectionOpen ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </span>
            </button>
            {displayNameSectionOpen && (
              <div className="mt-3 space-y-2 max-h-72 overflow-y-auto pr-1">
                {displayNameModels.map((m: CustomModel) => (
                    <div
                      key={`${m.modelId}-${m.capability}`}
                      className="flex items-center gap-3 rounded-md bg-muted/50 p-2.5"
                    >
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-foreground truncate">
                          {m.displayName || m.modelId}
                        </p>
                        <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                          <span className="text-[11px] font-mono text-muted-foreground truncate">
                            {m.modelId}
                          </span>
                          <Badge variant="secondary" className="text-[10px] h-4 px-1.5">
                            {MODEL_CAPABILITY_LABELS[m.capability] ?? m.capability}
                          </Badge>
                        </div>
                      </div>
                      <div className="w-32 flex-shrink-0">
                        <Input
                          value={getDisplayNameInputValue(m)}
                          disabled={savingDisplayName === m.modelId}
                          placeholder="自定义显示名"
                          onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                            handleDisplayNameChange(m.modelId, e.target.value);
                          }}
                          onBlur={() => {
                            void handleDisplayNameBlur(
                              m.modelId,
                              m.displayName,
                            );
                          }}
                          className="h-7 text-xs"
                        />
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </div>
        )}
      </CardContent>

      {/* 视频任务状态查询弹窗 */}
      <Dialog open={videoStatusDialogOpen} onOpenChange={setVideoStatusDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>视频任务状态查询</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="video-task-id">任务 ID</Label>
              <Input
                id="video-task-id"
                placeholder="请输入视频任务 ID"
                value={videoTaskId}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setVideoTaskId(e.target.value)
                }
                onKeyDown={(e: React.KeyboardEvent<HTMLInputElement>) => {
                  if (e.key === 'Enter') {
                    void handleQueryVideoStatus();
                  }
                }}
              />
            </div>
            <Button
              onClick={() => void handleQueryVideoStatus()}
              disabled={videoStatusLoading}
              className="w-full"
            >
              {videoStatusLoading ? '查询中...' : '查询'}
            </Button>
            {videoStatusResult && (
              <div className="rounded-md bg-muted p-3 max-h-80 overflow-auto">
                <pre className="text-xs font-mono text-foreground whitespace-pre-wrap break-all">
                  {JSON.stringify(videoStatusResult, null, 2)}
                </pre>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setVideoStatusDialogOpen(false)}
            >
              关闭
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
};

// ========== 新增/编辑弹窗 ==========
interface ProviderDialogProps {
  open: boolean;
  editingConfig: ApiConfig | null;
  onClose: () => void;
  onSubmit: (data: ProviderFormData) => Promise<void>;
  submitting: boolean;
}

const ProviderDialog: React.FC<ProviderDialogProps> = ({
  open,
  editingConfig,
  onClose,
  onSubmit,
  submitting,
}) => {
  const [form, setForm] = useState<ProviderFormData>(emptyForm);
  const [keyVisible, setKeyVisible] = useState(false);

  React.useEffect(() => {
    if (open) {
      if (editingConfig) {
        setForm({
          platform: editingConfig.platform,
          capabilityTypes: editingConfig.capabilityTypes ?? ['text'],
          baseUrl: editingConfig.baseUrl,
          apiKey: '',
          authType: editingConfig.authType ?? 'bearer',
          authHeaderName: editingConfig.authHeaderName ?? '',
          chatEndpoint: editingConfig.chatEndpoint ?? '/chat/completions',
          imageEndpoint: editingConfig.imageEndpoint ?? '/images/generations',
          visionEndpoint: editingConfig.visionEndpoint ?? '/chat/completions',
          videoEndpoint: editingConfig.videoEndpoint ?? '/generations',
          modelsEndpoint: editingConfig.modelsEndpoint ?? '/models',
          modelSource: editingConfig.modelSource ?? 'auto',
          customModels: (editingConfig.customModels ?? []).map((m) => ({
            ...m,
            capabilityTypes: m.capabilityTypes && m.capabilityTypes.length > 0
              ? m.capabilityTypes
              : [m.capability],
          })),
          priority: editingConfig.priority ?? 10,
          isEnabled: editingConfig.isEnabled,
          remark: editingConfig.remark ?? '',
        });
      } else {
        setForm({ ...emptyForm });
      }
      setKeyVisible(false);
    }
  }, [open, editingConfig]);

  const toggleCapability = (cap: ModelCapability) => {
    setForm((prev) => ({
      ...prev,
      capabilityTypes: prev.capabilityTypes.includes(cap)
        ? prev.capabilityTypes.filter((c) => c !== cap)
        : [...prev.capabilityTypes, cap],
    }));
  };

  const addCustomModel = () => {
    setForm((prev) => ({
      ...prev,
      customModels: [
        ...prev.customModels,
        { modelId: '', displayName: '', capability: 'text' as ModelCapability, capabilityTypes: ['text' as ModelCapability], currency: 'CNY' as const, inputPrice: null, outputPrice: null },
      ],
    }));
  };

  const updateCustomModel = (
    idx: number,
    field: keyof CustomModel,
    value: string | number | null | ModelCapability[],
  ) => {
    setForm((prev) => {
      const next = [...prev.customModels];
      next[idx] = { ...next[idx], [field]: value };
      // 同步 capability 兼容字段（取数组第一项）
      if (field === 'capabilityTypes' && Array.isArray(value) && value.length > 0) {
        next[idx].capability = value[0];
      }
      if (field === 'capability' && typeof value === 'string') {
        const caps = next[idx].capabilityTypes ?? [];
        if (caps.length === 0) {
          next[idx].capabilityTypes = [value as ModelCapability];
        } else {
          // 替换第一项，保持向后兼容语义
          next[idx].capabilityTypes = [value as ModelCapability, ...caps.slice(1)];
        }
      }
      return { ...prev, customModels: next };
    });
  };

  const addCapabilityToModel = (idx: number, cap: ModelCapability) => {
    setForm((prev) => {
      const next = [...prev.customModels];
      const caps = next[idx].capabilityTypes ?? [];
      if (caps.includes(cap)) return prev;
      next[idx] = {
        ...next[idx],
        capabilityTypes: [...caps, cap],
      };
      return { ...prev, customModels: next };
    });
  };

  const removeCapabilityFromModel = (idx: number, cap: ModelCapability) => {
    setForm((prev) => {
      const next = [...prev.customModels];
      const caps = next[idx].capabilityTypes?.filter((c) => c !== cap) ?? [];
      if (caps.length === 0) return prev; // 至少保留一个
      next[idx] = {
        ...next[idx],
        capabilityTypes: caps,
        capability: caps[0],
      };
      return { ...prev, customModels: next };
    });
  };

  const removeCustomModel = (idx: number) => {
    setForm((prev) => ({
      ...prev,
      customModels: prev.customModels.filter((_, i) => i !== idx),
    }));
  };

  const handleSubmit = async () => {
    if (!form.platform.trim()) {
      toast.error('请填写服务商名称');
      return;
    }
    if (!form.baseUrl.trim()) {
      toast.error('请填写 Base URL');
      return;
    }
    if (!editingConfig && !form.apiKey.trim()) {
      toast.error('请输入 API Key');
      return;
    }
    if (form.capabilityTypes.length === 0) {
      toast.error('请至少选择一种能力类型');
      return;
    }
    await onSubmit(form);
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle>
            {editingConfig ? '编辑服务商配置' : '新增服务商配置'}
          </DialogTitle>
        </DialogHeader>
        <div className="flex-1 overflow-y-auto space-y-4 pr-1">
          {/* 基本信息 */}
          <div className="space-y-3">
            <div>
              <Label>
                服务商名称 <span className="text-red-500">*</span>
              </Label>
              <Input
                value={form.platform}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setForm({ ...form, platform: e.target.value })
                }
                placeholder="如 智颖AI、智增增、OpenAI"
                className="mt-1.5"
              />
            </div>

            <div>
              <Label>
                能力类型 <span className="text-red-500">*</span>（多选）
              </Label>
              <div className="flex flex-wrap gap-2 mt-2">
                {MODEL_CAPABILITIES.map((cap) => (
                  <button
                    key={cap}
                    type="button"
                    onClick={() => toggleCapability(cap)}
                    className={`px-2.5 py-1 text-xs rounded-md border transition-colors ${
                      form.capabilityTypes.includes(cap)
                        ? 'bg-primary/10 border-primary/40 text-primary'
                        : 'border-border text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {MODEL_CAPABILITY_LABELS[cap]}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <Label>
                Base URL <span className="text-red-500">*</span>
              </Label>
              <Input
                value={form.baseUrl}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setForm({ ...form, baseUrl: e.target.value })
                }
                placeholder="https://api.example.com/v1"
                className="mt-1.5 font-mono"
              />
            </div>

            <div>
              <Label>
                API Key{' '}
                {!editingConfig && <span className="text-red-500">*</span>}
              </Label>
              <div className="relative mt-1.5">
                <Input
                  type={keyVisible ? 'text' : 'password'}
                  value={form.apiKey}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                    setForm({ ...form, apiKey: e.target.value })
                  }
                  placeholder={
                    editingConfig
                      ? editingConfig.maskedKey || '留空表示不修改'
                      : '请输入 API Key'
                  }
                  className="pr-16 font-mono"
                />
                <button
                  type="button"
                  onClick={() => setKeyVisible(!keyVisible)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground hover:text-foreground px-2 py-1"
                >
                  {keyVisible ? '隐藏' : '显示'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label>鉴权方式</Label>
                <Select
                  value={form.authType}
                  onValueChange={(val: string) =>
                    setForm({ ...form, authType: val as AuthType })
                  }
                >
                  <SelectTrigger className="mt-1.5 w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {AUTH_TYPES.map((t) => (
                      <SelectItem key={t} value={t}>
                        {AUTH_TYPE_LABELS[t]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {form.authType === 'custom_header' && (
                <div>
                  <Label>自定义 Header 名称</Label>
                  <Input
                    value={form.authHeaderName}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                      setForm({ ...form, authHeaderName: e.target.value })
                    }
                    placeholder="X-API-Key"
                    className="mt-1.5"
                  />
                </div>
              )}
            </div>
          </div>

          {/* 端点配置 */}
          <div className="space-y-3 pt-2 border-t border-border">
            <p className="text-sm font-medium">端点路径配置</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">chat 端点</Label>
                <Input
                  value={form.chatEndpoint}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                    setForm({ ...form, chatEndpoint: e.target.value })
                  }
                  placeholder="/chat/completions"
                  className="mt-1 font-mono text-xs"
                />
              </div>
              <div>
                <Label className="text-xs">图片生成端点</Label>
                <Input
                  value={form.imageEndpoint}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                    setForm({ ...form, imageEndpoint: e.target.value })
                  }
                  placeholder="/images/generations"
                  className="mt-1 font-mono text-xs"
                />
              </div>
              <div>
                <Label className="text-xs">视觉理解端点</Label>
                <Input
                  value={form.visionEndpoint}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                    setForm({ ...form, visionEndpoint: e.target.value })
                  }
                  placeholder="/chat/completions"
                  className="mt-1 font-mono text-xs"
                />
              </div>
              <div>
                <Label className="text-xs">视频生成端点</Label>
                <Input
                  value={form.videoEndpoint}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                    setForm({ ...form, videoEndpoint: e.target.value })
                  }
                  placeholder="/generations"
                  className="mt-1 font-mono text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <Label className="text-xs">模型列表端点</Label>
                <Input
                  value={form.modelsEndpoint}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                    setForm({ ...form, modelsEndpoint: e.target.value })
                  }
                  placeholder="/models"
                  className="mt-1 font-mono text-xs"
                />
              </div>
            </div>
          </div>

          {/* 模型来源 */}
          <div className="space-y-3 pt-2 border-t border-border">
            <div>
              <Label>模型来源</Label>
              <Select
                value={form.modelSource}
                onValueChange={(val: string) =>
                  setForm({ ...form, modelSource: val as ModelSource })
                }
              >
                <SelectTrigger className="mt-1.5 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MODEL_SOURCES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {MODEL_SOURCE_LABELS[s]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {form.modelSource === 'custom' && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-xs">手动填写模型清单</Label>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={addCustomModel}
                    type="button"
                  >
                    <Plus className="h-3 w-3" />
                    添加模型
                  </Button>
                </div>
                {form.customModels.length === 0 && (
                  <p className="text-xs text-muted-foreground py-2">
                    暂无模型，点击上方按钮添加
                  </p>
                )}
                <div className="space-y-3">
                  {form.customModels.map((m, idx) => (
                    <div
                      key={idx}
                      className="p-3 rounded-lg border border-border space-y-2 bg-muted/20"
                    >
                       <div className="flex items-center gap-2">
                        <Input
                          value={m.modelId}
                          onChange={(
                            e: React.ChangeEvent<HTMLInputElement>,
                          ) =>
                            updateCustomModel(idx, 'modelId', e.target.value)
                          }
                          placeholder="模型 ID"
                          className="flex-1 font-mono text-xs"
                        />
                        <div className="flex-1">
                          <div className="flex flex-wrap gap-1.5 items-center">
                            {(m.capabilityTypes ?? [m.capability]).map((cap: ModelCapability) => (
                              <Badge
                                key={cap}
                                variant="secondary"
                                className="text-xs gap-1 group"
                              >
                                {MODEL_CAPABILITY_LABELS[cap] ?? cap}
                                <button
                                  type="button"
                                  onClick={() => removeCapabilityFromModel(idx, cap)}
                                  className="ml-0.5 text-muted-foreground hover:text-foreground opacity-60 hover:opacity-100"
                                  aria-label={`移除能力 ${cap}`}
                                >
                                  ×
                                </button>
                              </Badge>
                            ))}
                            <Select
                              onValueChange={(val: string) => {
                                addCapabilityToModel(idx, val as ModelCapability);
                              }}
                              value=""
                            >
                              <SelectTrigger className="w-auto h-6 px-2 text-xs border-dashed">
                                <span className="text-muted-foreground">+ 添加能力</span>
                              </SelectTrigger>
                              <SelectContent>
                                {MODEL_CAPABILITIES.map((cap) => (
                                  <SelectItem key={cap} value={cap}>
                                    {MODEL_CAPABILITY_LABELS[cap]}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                        <Button
                          variant="outline"
                          size="icon"
                          type="button"
                          onClick={() => removeCustomModel(idx)}
                          className="text-red-500 flex-shrink-0"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                      {(m.capabilityTypes ?? [m.capability]).some((cap: string) => isDisplayNameCapability(cap)) && (
                        <div className="space-y-1">
                          <Label className="text-[11px] text-muted-foreground">自定义显示名</Label>
                          <Input
                            value={m.displayName ?? ''}
                            onChange={(
                              e: React.ChangeEvent<HTMLInputElement>,
                            ) =>
                              updateCustomModel(idx, 'displayName', e.target.value)
                            }
                            placeholder="在视频任务、技能库等位置展示的名称，如 智颖视频专线"
                            className="text-xs"
                          />
                        </div>
                      )}
                      <div className="flex items-center gap-2">
                        <div className="flex-1">
                          <Label className="text-[11px] text-muted-foreground">币种</Label>
                          <Select
                            value={m.currency ?? 'CNY'}
                            onValueChange={(val: string) =>
                              updateCustomModel(idx, 'currency', val)
                            }
                          >
                            <SelectTrigger className="mt-1 w-full h-8 text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="POINTS">积分</SelectItem>
                              <SelectItem value="CNY">人民币 (¥)</SelectItem>
                              <SelectItem value="USD">美元 ($)</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="flex-1">
                          <Label className="text-[11px] text-muted-foreground">输入单价</Label>
                          <Input
                            type="number"
                            step="0.0001"
                            value={m.inputPrice ?? ''}
                            onChange={(
                              e: React.ChangeEvent<HTMLInputElement>,
                            ) => {
                              const val = e.target.value;
                              updateCustomModel(
                                idx,
                                'inputPrice',
                                val === '' ? null : Number(val),
                              );
                            }}
                            placeholder="0.00"
                            className="mt-1 h-8 text-xs"
                          />
                        </div>
                        <div className="flex-1">
                          <Label className="text-[11px] text-muted-foreground">
                            输出单价 <span className="text-muted-foreground/70">(留空同输入)</span>
                          </Label>
                          <Input
                            type="number"
                            step="0.0001"
                            value={m.outputPrice ?? ''}
                            onChange={(
                              e: React.ChangeEvent<HTMLInputElement>,
                            ) => {
                              const val = e.target.value;
                              updateCustomModel(
                                idx,
                                'outputPrice',
                                val === '' ? null : Number(val),
                              );
                            }}
                            placeholder="同输入"
                            className="mt-1 h-8 text-xs"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* 其他 */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-border">
            <div>
              <Label>优先级（数字越小越优先）</Label>
              <Input
                type="number"
                value={form.priority}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setForm({ ...form, priority: Number(e.target.value) })
                }
                className="mt-1.5"
              />
            </div>
            <div className="flex items-center gap-2 pt-5">
              <Switch
                checked={form.isEnabled}
                onCheckedChange={(checked: boolean) =>
                  setForm({ ...form, isEnabled: checked })
                }
              />
              <Label className="m-0">启用状态</Label>
            </div>
          </div>

          <div>
            <Label>备注</Label>
            <Input
              value={form.remark}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                setForm({ ...form, remark: e.target.value })
              }
              placeholder="可选备注信息"
              className="mt-1.5"
            />
          </div>
        </div>
        <DialogFooter className="pt-4">
          <Button variant="outline" onClick={onClose} disabled={submitting}>
            取消
          </Button>
          <Button onClick={handleSubmit} disabled={submitting}>
            {submitting ? '保存中...' : editingConfig ? '保存修改' : '新增'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

// ========== 主页面 ==========
const ApiAuthPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState<string>(
    searchParams.get('tab') === 'cost' ? 'cost' : 'providers',
  );

  useEffect(() => {
    const tab = searchParams.get('tab');
    if (tab === 'providers' || tab === 'cost') {
      setActiveTab(tab);
    } else if (tab) {
      // 未知 tab 值（如已移除的 bindings），降级到 providers
      setActiveTab('providers');
      setSearchParams((prev) => {
        prev.set('tab', 'providers');
        return prev;
      }, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const handleTabChange = (value: string) => {
    setActiveTab(value);
    setSearchParams((prev) => {
      prev.set('tab', value);
      return prev;
    }, { replace: true });
  };

  // 服务商配置
  const {
    data: configsData,
    isLoading: configsLoading,
    isError: configsError,
    error: configsErrorDetail,
    refetch: refetchConfigs,
  } = useQuery({
    queryKey: ['api-configs'],
    queryFn: () => getApiConfigs(),
    placeholderData: keepPreviousData,
  });
  const configs = configsData?.items ?? [];
  const hasStaleConfigs = configsError && configs.length > 0;

  // 各服务商模型缓存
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

  // 新增/编辑弹窗
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingConfig, setEditingConfig] = useState<ApiConfig | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // 测试连接状态
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<
    Record<string, TestConnectionResponse>
  >({});

  // 删除确认
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteCheck, setDeleteCheck] = useState<{
    primaryBindings: number;
    fallbackBindings: number;
    total: number;
    bindingTypes: string[];
  } | null>(null);

  // 模型刷新状态
  const [refreshingId, setRefreshingId] = useState<string | null>(null);
  const [syncResults, setSyncResults] = useState<
    Record<string, ModelSyncResult>
  >({});

  // TTS 测试弹窗
  const [ttsDialogOpen, setTtsDialogOpen] = useState(false);
  const [ttsConfig, setTtsConfig] = useState<ApiConfig | null>(null);
  const [ttsText, setTtsText] = useState('你好，这是一段测试语音。');
  const [ttsTesting, setTtsTesting] = useState(false);
  const [ttsResult, setTtsResult] = useState<{
    success: boolean;
    message?: string;
    audioUrl?: string;
  } | null>(null);

  // ========== 事件处理 ==========
  const handleAdd = () => {
    setEditingConfig(null);
    setDialogOpen(true);
  };

  const handleEdit = (config: ApiConfig) => {
    setEditingConfig(config);
    setDialogOpen(true);
  };

  const handleSubmitForm = async (data: ProviderFormData) => {
    try {
      setSubmitting(true);
      if (editingConfig) {
        const patch: Record<string, unknown> = {
          platform: data.platform,
          capabilityTypes: data.capabilityTypes,
          baseUrl: data.baseUrl,
          authType: data.authType,
          authHeaderName: data.authHeaderName,
          chatEndpoint: data.chatEndpoint,
          imageEndpoint: data.imageEndpoint,
          visionEndpoint: data.visionEndpoint,
          videoEndpoint: data.videoEndpoint,
          modelsEndpoint: data.modelsEndpoint,
          modelSource: data.modelSource,
          customModels: data.customModels.map((m) => ({
            modelId: m.modelId,
            displayName: m.displayName,
            capability: m.capability,
            capabilityTypes: m.capabilityTypes ?? [m.capability],
            vendor: m.vendor,
            billingUnit: m.billingUnit,
            currency: m.currency,
            inputPrice: m.inputPrice,
            outputPrice: m.outputPrice,
          })),
          priority: data.priority,
          isEnabled: data.isEnabled,
          remark: data.remark,
        };
        if (data.apiKey.trim()) {
          // 防止掩码值覆盖真实值：如果输入含 *** 或与该配置的掩码相同，则跳过更新
          const looksMasked = /\*+/.test(data.apiKey.trim()) ||
            (editingConfig.maskedKey && data.apiKey.trim() === editingConfig.maskedKey);
          if (!looksMasked) {
            patch.apiKey = data.apiKey;
          }
        }
        await updateApiConfig(editingConfig.id, patch);
        toast.success('配置已更新');
      } else {
        await createApiConfig({
          platform: data.platform,
          purpose: data.remark || data.platform,
          apiKey: data.apiKey,
          baseUrl: data.baseUrl,
          capabilityTypes: data.capabilityTypes,
          authType: data.authType,
          authHeaderName: data.authHeaderName,
          chatEndpoint: data.chatEndpoint,
          imageEndpoint: data.imageEndpoint,
          visionEndpoint: data.visionEndpoint,
          videoEndpoint: data.videoEndpoint,
          modelsEndpoint: data.modelsEndpoint,
          modelSource: data.modelSource,
          customModels: data.customModels.map((m) => ({
            modelId: m.modelId,
            displayName: m.displayName,
            capability: m.capability,
            capabilityTypes: m.capabilityTypes ?? [m.capability],
            vendor: m.vendor,
            billingUnit: m.billingUnit,
            currency: m.currency,
            inputPrice: m.inputPrice,
            outputPrice: m.outputPrice,
          })),
          priority: data.priority,
          isEnabled: data.isEnabled,
          remark: data.remark,
        });
        toast.success('配置已添加');
      }
      setDialogOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['api-configs'] });
    } catch (err) {
      logger.error('保存服务商配置失败', err);
      toast.error(getApiErrorMessage(err, editingConfig ? '更新失败' : '新增失败'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteClick = async (id: string) => {
    try {
      const check = await checkDeleteReferences(id);
      setDeleteCheck(check);
    } catch {
      setDeleteCheck(null);
    }
    setDeleteId(id);
  };

  const handleDeleteConfirm = async () => {
    if (!deleteId) return;
    try {
      setDeleteLoading(true);
      await deleteApiConfig(deleteId);
      setDeleteId(null);
      setDeleteCheck(null);
      toast.success('已删除');
      await queryClient.invalidateQueries({ queryKey: ['api-configs'] });
    } catch (err) {
      logger.error('删除配置失败', err);
      toast.error(getApiErrorMessage(err, '删除失败'));
    } finally {
      setDeleteLoading(false);
    }
  };

  const handleToggle = async (config: ApiConfig, enabled: boolean) => {
    try {
      await updateApiConfig(config.id, { isEnabled: enabled });
      toast.success(enabled ? '已启用' : '已禁用');
      await queryClient.invalidateQueries({ queryKey: ['api-configs'] });
    } catch (err) {
      logger.error('切换状态失败', err);
      toast.error(getApiErrorMessage(err, '操作失败'));
    }
  };

  const handleTest = async (config: ApiConfig) => {
    setTestingId(config.id);
    try {
      const result = await testConnection(config.id);
      setTestResults((prev) => ({ ...prev, [config.id]: result }));
      if (result.success) {
        toast.success('连接成功');
        queryClient.invalidateQueries({ queryKey: ['api-configs', 'models', config.id] });
      } else {
        toast.error(result.message || '连接失败');
      }
      await queryClient.invalidateQueries({ queryKey: ['api-configs'] });
    } catch (err) {
      logger.error('测试连接失败', err);
      setTestResults((prev) => ({
        ...prev,
        [config.id]: {
          success: false,
          message: '测试连接请求失败，请检查网络或配置',
        },
      }));
      toast.error('测试连接失败');
    } finally {
      setTestingId(null);
    }
  };

  const handleOpenTtsTest = (config: ApiConfig) => {
    setTtsConfig(config);
    setTtsText('你好，这是一段测试语音。');
    setTtsResult(null);
    setTtsDialogOpen(true);
  };

  const handleTtsTest = async () => {
    if (!ttsConfig || !ttsText.trim()) return;
    setTtsTesting(true);
    setTtsResult(null);
    try {
      const result = await testTTS(ttsConfig.id, ttsText.trim());
      setTtsResult(result);
      if (result.success) {
        toast.success('TTS 测试成功');
      } else {
        toast.error(result.message || 'TTS 测试失败');
      }
    } catch (err) {
      logger.error('TTS 测试失败', err);
      const errMsg =
        (err as { response?: { data?: { error?: { message?: string } } } })
          .response?.data?.error?.message || 'TTS 测试请求失败';
      setTtsResult({ success: false, message: errMsg });
      toast.error(errMsg);
    } finally {
      setTtsTesting(false);
    }
  };

  const handleUpdateModelDisplayName = useCallback((
    configId: string,
    modelId: string,
    displayName: string | null,
  ) => {
    setModelsMap((prev) => {
      const currentModels = prev[configId];
      if (!currentModels) return prev;
      const updatedModels = currentModels.map((m: CustomModel) => {
        if (m.modelId !== modelId) return m;
        return {
          ...m,
          displayName: displayName ?? m.modelId,
        };
      });
      return { ...prev, [configId]: updatedModels };
    });
  }, []);

  const handleRefreshModels = async (configId: string): Promise<ModelSyncResult> => {
    setRefreshingId(configId);
    try {
      const result = await refreshModels(configId);
      setSyncResults((prev) => ({ ...prev, [configId]: result }));

      // 记录刷新前该服务商的模型列表
      const beforeModelIds = new Set(
        (modelsMap[configId] ?? []).map((m: CustomModel) => m.modelId),
      );

      // 刷新该服务商的模型缓存
      setModelsMap((prev) => ({ ...prev, [configId]: [] }));
      const models = await getModels(configId);
      setModelsMap((prev) => ({ ...prev, [configId]: models }));

      toast.success(
        `同步了 ${result.total} 个模型，新增 ${result.added} 个，下线 ${result.removed} 个`,
      );

      return result;
    } catch (err) {
      logger.error('刷新模型失败', err);
      const errorMessage =
        (err as { response?: { data?: { error?: { message?: string } } } })
          .response?.data?.error?.message || '刷新模型失败';
      toast.error(errorMessage);
      throw err;
    } finally {
      setRefreshingId(null);
    }
  };

  // 服务商列表加载后，预加载所有服务商的模型（用于展示数量，禁用服务商也要显示其模型条数）
  useEffect(() => {
    if (configs.length > 0) {
      configs.forEach((c: ApiConfig) => {
        if (!modelsMap[c.id]) {
          void loadProviderModels(c.id);
        }
      });
    }
  }, [configs, modelsMap, loadProviderModels]);


  return (
    <div className="p-6">
      <PageHeader
        title="API授权"
        description="服务商唯一入口：新增/编辑/删除、API Key、模型清单、连通性测试、启停与余额"
        action={
          activeTab === 'providers' && (
            <Button onClick={handleAdd}>
              <Plus className="h-4 w-4" />
              新增服务商
            </Button>
          )
        }
      />

      <Tabs value={activeTab} onValueChange={handleTabChange} className="w-full">
        <TabsList>
          <TabsTrigger value="providers">服务商配置</TabsTrigger>
          <TabsTrigger value="cost">费用情况</TabsTrigger>
        </TabsList>

        <TabsContent value="providers" className="mt-6">
          {/* 有旧数据时顶部提示 */}
          {hasStaleConfigs && (
            <Alert variant="destructive" className="mb-4">
              <AlertCircle className="size-4" />
              <AlertDescription className="flex items-center justify-between gap-4">
                <span>数据加载失败，当前显示的可能是过期数据</span>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => refetchConfigs()}
                  className="shrink-0 border-destructive text-destructive hover:bg-destructive/10"
                >
                  <RefreshCw className="mr-1.5 size-3.5" />
                  点击重试
                </Button>
              </AlertDescription>
            </Alert>
          )}

          {/* 无旧数据时展示完整错误态 */}
          {configsError && configs.length === 0 && (
            <QueryErrorState
              error={configsErrorDetail}
              onRetry={() => refetchConfigs()}
              title="加载失败"
            />
          )}

          {(!configsError || configs.length > 0) && (
            <>
          {configsLoading && configs.length === 0 ? (
            <div className="text-center py-10 text-muted-foreground text-sm">
              加载中...
            </div>
          ) : configs.length === 0 ? (
            <Card>
              <CardContent className="text-center py-10 text-muted-foreground text-sm">
                暂无服务商配置，点击右上角「新增服务商」开始配置
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {configs.map((config: ApiConfig) => (
                <ProviderCardItem
                  key={config.id}
                  config={config}
                  onEdit={handleEdit}
                  onDelete={handleDeleteClick}
                  onToggle={handleToggle}
                  onTest={handleTest}
                  testing={testingId === config.id}
                  testResult={testResults[config.id] ?? null}
                  onRefreshModels={handleRefreshModels}
                  refreshing={refreshingId === config.id}
                  models={modelsMap[config.id] ?? []}
                  lastSyncedAt={syncResults[config.id]?.syncedAt}
                  onTestTTS={handleOpenTtsTest}
                  onUpdateModelDisplayName={handleUpdateModelDisplayName}
                />
              ))}
            </div>
          )}
            </>
          )}
        </TabsContent>

        <TabsContent value="cost" className="mt-6">
          <CostStatsTab />
        </TabsContent>
      </Tabs>

      <ProviderDialog
        open={dialogOpen}
        editingConfig={editingConfig}
        onClose={() => setDialogOpen(false)}
        onSubmit={handleSubmitForm}
        submitting={submitting}
      />

      <ConfirmDialog
        open={deleteId !== null}
        title="确认删除"
        message={
          deleteCheck && deleteCheck.total > 0 ? (
            <div className="space-y-2">
              <p>
                该服务商正在被 <span className="font-semibold text-foreground">{deleteCheck.total}</span> 个 AI 任务作为生成渠道使用，删除后对应任务可能失败。
              </p>
              <ul className="list-disc pl-5 text-xs text-muted-foreground space-y-0.5">
                {deleteCheck.primaryBindings > 0 && (
                  <li>主渠道：{deleteCheck.primaryBindings} 个任务</li>
                )}
                {deleteCheck.fallbackBindings > 0 && (
                  <li>备选渠道：{deleteCheck.fallbackBindings} 个任务</li>
                )}
              </ul>
              <p className="text-xs text-muted-foreground">
                删除后无法恢复，确定要删除吗？
              </p>
            </div>
          ) : (
            '删除后无法恢复，确定要删除这条服务商配置吗？'
          )
        }
        onConfirm={handleDeleteConfirm}
        onCancel={() => {
          setDeleteId(null);
          setDeleteCheck(null);
        }}
        loading={deleteLoading}
      />

      <Dialog open={ttsDialogOpen} onOpenChange={setTtsDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>测试 TTS 语音合成</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <Label>测试文本</Label>
              <Input
                value={ttsText}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setTtsText(e.target.value)
                }
                className="mt-1.5"
              />
            </div>
            {ttsResult?.audioUrl && (
              <div className="pt-2">
                <Label className="block mb-1.5">试听</Label>
                <audio controls src={ttsResult.audioUrl} className="w-full" />
              </div>
            )}
            {ttsResult && !ttsResult.audioUrl && (
              <div
                className={`text-sm px-3 py-2 rounded-md ${
                  ttsResult.success
                    ? 'bg-green-500/10 text-green-400'
                    : 'bg-red-500/10 text-red-400'
                }`}
              >
                {ttsResult.message ||
                  (ttsResult.success ? '测试成功' : '测试失败')}
              </div>
            )}
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setTtsDialogOpen(false)}
              disabled={ttsTesting}
            >
              关闭
            </Button>
            <Button onClick={handleTtsTest} disabled={ttsTesting || !ttsText.trim()}>
              {ttsTesting ? '测试中...' : '开始测试'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default ApiAuthPage;
