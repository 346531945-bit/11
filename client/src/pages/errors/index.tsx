import React, { useMemo, useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import PageHeader from '@client/src/components/ui/PageHeader';
import Tag from '@client/src/components/ui/Tag';
import ConfirmDialog from '@client/src/components/ui/ConfirmDialog';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@client/src/components/ui/dialog';
import { Switch } from '@client/src/components/ui/switch';
import { Input } from '@client/src/components/ui/input';
import { Textarea } from '@client/src/components/ui/textarea';
import {
  getErrors,
  getErrorStats,
  createError,
  updateError,
  deleteError,
  resolveError,
  getUnresolvedErrors,
  getErrorProviderOptions,
  type ErrorStats,
  type ErrorProviderOption,
} from '@client/src/api/errors';
import {
  ERROR_TYPE_LABELS,
  type ErrorRecord,
  type ErrorType,
} from '@shared/api.interface';
import { toast } from 'sonner';
import { logger } from '@lark-apaas/client-toolkit/logger';
import { getApiErrorMessage } from '@client/src/lib/api-error';
import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  Clock,
  Pencil,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Zap,
} from 'lucide-react';

const TYPE_COLORS: Record<string, 'red' | 'pink' | 'yellow' | 'blue' | 'gray' | 'green'> = {
  product_structure: 'red',
  character_deformity: 'pink',
  scene_mismatch: 'yellow',
  action_unreasonable: 'blue',
  ai_call_failure: 'red',
  content_safety: 'pink',
  timeout: 'yellow',
  model_unavailable: 'yellow',
  quality_issue: 'blue',
};

const STATUS_FILTER_OPTIONS = [
  { value: '', label: '全部状态' },
  { value: 'active', label: '自动规避中' },
  { value: 'recovered', label: '已恢复' },
];

const TIME_FILTER_OPTIONS = [
  { value: '', label: '全部时间' },
  { value: '1', label: '近24小时' },
  { value: '7', label: '近7天' },
  { value: '30', label: '近30天' },
];

function formatDate(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const diffMs = now.getTime() - d.getTime();
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
  if (diffHours < 1) {
    const diffMins = Math.floor(diffMs / (1000 * 60));
    return `${Math.max(1, diffMins)} 分钟前`;
  }
  if (diffHours < 24) return `${diffHours} 小时前`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays} 天前`;
  return d.toLocaleDateString('zh-CN');
}

function isInAvoidance(item: ErrorRecord): boolean {
  if (item.resolved) return false;
  const sixHoursAgo = new Date(Date.now() - 6 * 60 * 60 * 1000);
  return new Date(item.createdAt) >= sixHoursAgo;
}

function getAvoidanceStatus(item: ErrorRecord): { label: string; color: 'green' | 'yellow' | 'gray' } {
  if (item.resolved) return { label: '已恢复', color: 'green' };
  if (isInAvoidance(item)) return { label: '自动规避中', color: 'yellow' };
  return { label: '已过期', color: 'gray' };
}

interface StatCardProps {
  icon: React.ReactNode;
  label: string;
  value: number | string;
  hint?: string;
}

const StatCard: React.FC<StatCardProps> = ({ icon, label, value, hint }) => (
  <div className="bg-card border border-border rounded-2xl p-5 shadow-sm">
    <div className="flex items-start gap-3">
      <div className="w-10 h-10 rounded-lg bg-muted flex items-center justify-center text-foreground flex-shrink-0">
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-xs text-muted-foreground mb-1">{label}</p>
        <p className="text-2xl font-semibold text-foreground tracking-tight">{value}</p>
        {hint && <p className="text-xs text-muted-foreground mt-1">{hint}</p>}
      </div>
    </div>
  </div>
);

const ErrorMemoryPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [keyword, setKeyword] = useState('');
  const [debouncedKeyword, setDebouncedKeyword] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [providerFilter, setProviderFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [timeFilter, setTimeFilter] = useState('');
  const [onlyUnresolved, setOnlyUnresolved] = useState(false);

  // 关键词防抖 300ms
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedKeyword(keyword);
    }, 300);
    return () => clearTimeout(timer);
  }, [keyword]);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [resolveId, setResolveId] = useState<string | null>(null);
  const [resolveNote, setResolveNote] = useState('');

  // 新增/编辑错误记录
  const [editOpen, setEditOpen] = useState(false);
  const [editingError, setEditingError] = useState<ErrorRecord | null>(null);
  const [editForm, setEditForm] = useState({
    code: '',
    type: 'ai_call_failure',
    description: '',
    relatedProduct: '',
    occurrenceCount: 1,
    scope: 'model',
  });

  const resolvedParam = useMemo(() => {
    if (statusFilter === 'active') return false;
    if (statusFilter === 'recovered') return true;
    return undefined;
  }, [statusFilter]);

  const daysParam = useMemo(() => {
    if (!timeFilter) return undefined;
    return Number(timeFilter);
  }, [timeFilter]);

  const queryParams = useMemo(
    () => ({
      type: typeFilter || undefined,
      providerName: providerFilter || undefined,
      resolved: resolvedParam,
      days: daysParam,
    }),
    [typeFilter, providerFilter, resolvedParam, daysParam],
  );

  const {
    data: errorsData,
    isLoading: loading,
    isError: listError,
  } = useQuery({
    queryKey: ['errors', queryParams, onlyUnresolved],
    queryFn: () =>
      onlyUnresolved
        ? getUnresolvedErrors({
            type: queryParams.type,
            providerName: queryParams.providerName,
            days: queryParams.days,
          }).then((items) => ({ items, total: items.length }))
        : getErrors(queryParams),
  });

  const allErrors = errorsData?.items ?? [];

  // 客户端关键词过滤（后端暂不支持 keyword 参数）
  const errors = useMemo(() => {
    const kw = debouncedKeyword.trim().toLowerCase();
    if (!kw) return allErrors;
    return allErrors.filter((item: ErrorRecord) =>
      (item.description ?? '').toLowerCase().includes(kw) ||
      (item.providerName ?? '').toLowerCase().includes(kw) ||
      (item.modelName ?? '').toLowerCase().includes(kw) ||
      (item.stage ?? '').toLowerCase().includes(kw),
    );
  }, [allErrors, debouncedKeyword]);

  const { data: stats, isLoading: statsLoading } = useQuery({
    queryKey: ['error-stats'],
    queryFn: () => getErrorStats(),
  });

  const { data: providerOptions = [] } = useQuery<ErrorProviderOption[]>({
    queryKey: ['error-providers'],
    queryFn: () => getErrorProviderOptions(),
  });

  const providerFilterOptions = useMemo(() => {
    const opts = [{ value: '', label: '全部服务商' }];
    for (const p of providerOptions) {
      opts.push({ value: p.providerName, label: p.providerName });
    }
    return opts;
  }, [providerOptions]);

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteError(id),
    retry: false,
    onSuccess: () => {
      toast.success('已删除错误记录');
      void queryClient.invalidateQueries({ queryKey: ['errors'] });
      void queryClient.invalidateQueries({ queryKey: ['error-stats'] });
      setDeleteId(null);
    },
    onError: (err: unknown) => {
      logger.error('删除错误记录失败', err);
      toast.error(getApiErrorMessage(err, '删除失败'));
    },
  });

  const resolveMutation = useMutation({
    mutationFn: ({ id, note }: { id: string; note: string }) =>
      resolveError(id, note || undefined),
    retry: false,
    onSuccess: () => {
      toast.success('已标记为已解决');
      void queryClient.invalidateQueries({ queryKey: ['errors'] });
      void queryClient.invalidateQueries({ queryKey: ['error-stats'] });
      setResolveId(null);
      setResolveNote('');
    },
    onError: (err: unknown) => {
      logger.error('标记错误记录失败', err);
      toast.error(getApiErrorMessage(err, '标记失败，请重试'));
    },
  });

  const getTypeLabel = (type: string): string => {
    return ERROR_TYPE_LABELS[type as ErrorType] ?? type;
  };

  const getTypeColor = (type: string): 'red' | 'pink' | 'yellow' | 'blue' | 'gray' | 'green' => {
    return TYPE_COLORS[type] ?? 'gray';
  };

  const handleDeleteClick = (id: string) => {
    setDeleteId(id);
  };

  const handleDeleteConfirm = () => {
    if (!deleteId) return;
    deleteMutation.mutate(deleteId);
  };

  // 新增/编辑错误记录
  const createErrorMutation = useMutation({
    mutationFn: () =>
      createError({
        code: editForm.code,
        type: editForm.type,
        description: editForm.description,
        relatedProduct: editForm.relatedProduct,
        occurrenceCount: editForm.occurrenceCount,
        scope: editForm.scope,
      }),
    retry: false,
    onSuccess: () => {
      toast.success('错误记录已创建');
      void queryClient.invalidateQueries({ queryKey: ['errors'] });
      void queryClient.invalidateQueries({ queryKey: ['error-stats'] });
      setEditOpen(false);
      setEditingError(null);
    },
    onError: (err: unknown) => {
      logger.error('创建错误记录失败', err);
      toast.error(getApiErrorMessage(err, '创建失败'));
    },
  });

  const updateErrorMutation = useMutation({
    mutationFn: (id: string) =>
      updateError(id, {
        code: editForm.code,
        type: editForm.type,
        description: editForm.description,
        relatedProduct: editForm.relatedProduct,
        occurrenceCount: editForm.occurrenceCount,
        scope: editForm.scope,
      }),
    retry: false,
    onSuccess: () => {
      toast.success('错误记录已更新');
      void queryClient.invalidateQueries({ queryKey: ['errors'] });
      void queryClient.invalidateQueries({ queryKey: ['error-stats'] });
      setEditOpen(false);
      setEditingError(null);
    },
    onError: (err: unknown) => {
      logger.error('更新错误记录失败', err);
      toast.error(getApiErrorMessage(err, '更新失败'));
    },
  });

  const handleAddError = () => {
    setEditingError(null);
    setEditForm({
      code: '',
      type: 'ai_call_failure',
      description: '',
      relatedProduct: '',
      occurrenceCount: 1,
      scope: 'model',
    });
    setEditOpen(true);
  };

  const handleEditError = (item: ErrorRecord) => {
    setEditingError(item);
    setEditForm({
      code: item.code || '',
      type: item.type || 'ai_call_failure',
      description: item.description || '',
      relatedProduct: item.relatedProduct || '',
      occurrenceCount: item.occurrenceCount ?? 1,
      scope: item.scope || 'model',
    });
    setEditOpen(true);
  };

  const handleEditSubmit = () => {
    if (!editForm.code || !editForm.type || !editForm.description) {
      toast.error('请填写错误编码、类型和原因');
      return;
    }
    if (editingError) {
      updateErrorMutation.mutate(editingError.id);
    } else {
      createErrorMutation.mutate();
    }
  };

  const handleResolveClick = (id: string) => {
    setResolveId(id);
    setResolveNote('');
  };

  const handleResolveConfirm = () => {
    if (!resolveId) return;
    resolveMutation.mutate({ id: resolveId, note: resolveNote });
  };

  const errorTypeOptions = useMemo(() => {
    return Object.entries(ERROR_TYPE_LABELS).map(([value, label]) => ({ value, label }));
  }, []);

  return (
    <div className="p-6 md:p-8">
      <PageHeader
        title="错误记忆库"
        description="系统自动记录的 AI 调用失败与生成质量问题，下次生成时会自动规避对应模型和提示词模式，无需手动处理"
      />

      <div className="mb-6 p-4 bg-muted/60 border border-border rounded-xl">
        <div className="flex items-start gap-3">
          <ShieldAlert className="w-5 h-5 text-foreground mt-0.5 flex-shrink-0" />
          <div className="text-sm text-muted-foreground leading-relaxed">
            <p className="text-foreground font-medium mb-1">错误记忆是系统的自动规避机制</p>
            <ul className="space-y-1 list-disc list-inside">
              <li>AI 调用失败时自动记录，包括模型、服务商、错误类型和原因</li>
              <li>后续调用同一任务类型时，自动跳过近 6 小时内失败过的模型</li>
              <li>同时将失败原因作为负面约束注入提示词，降低再次踩坑概率</li>
              <li>所有候选模型都被跳过时，自动取消跳过重新尝试，保证可用性</li>
              <li>记录超过 7 天可手动清理，系统不自动删除历史数据</li>
            </ul>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        <StatCard
          icon={<BarChart3 className="w-5 h-5" />}
          label="总错误记录"
          value={statsLoading ? '—' : stats?.totalErrors ?? 0}
        />
        <StatCard
          icon={<Clock className="w-5 h-5" />}
          label="本周新增"
          value={statsLoading ? '—' : stats?.newThisWeek ?? 0}
          hint="近 7 天内产生"
        />
        <StatCard
          icon={<AlertCircle className="w-5 h-5" />}
          label="当前规避中模型"
          value={statsLoading ? '—' : stats?.modelsInAvoidance ?? 0}
          hint="近 6 小时内有失败记录"
        />
        <StatCard
          icon={<Zap className="w-5 h-5" />}
          label="累计失败次数"
          value={statsLoading ? '—' : stats?.totalOccurrences ?? 0}
          hint="所有记录发生次数总和"
        />
      </div>

      <div className="flex flex-wrap gap-3 mb-5 items-center">
        <div className="relative flex-1 min-w-[200px] md:max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
          <Input
            placeholder="搜索错误原因 / 服务商 / 模型 / 环节"
            value={keyword}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
              setKeyword(e.target.value)
            }
            className="pl-9"
          />
        </div>

        <select
          value={typeFilter}
          onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setTypeFilter(e.target.value)}
          className="bg-background border border-border rounded-md px-3 py-2 text-sm text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
        >
          <option value="">全部类型</option>
          {errorTypeOptions.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        <select
          value={providerFilter}
          onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setProviderFilter(e.target.value)}
          className="bg-background border border-border rounded-md px-3 py-2 text-sm text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
        >
          {providerFilterOptions.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setStatusFilter(e.target.value)}
          className="bg-background border border-border rounded-md px-3 py-2 text-sm text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
        >
          {STATUS_FILTER_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        <select
          value={timeFilter}
          onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setTimeFilter(e.target.value)}
          className="bg-background border border-border rounded-md px-3 py-2 text-sm text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
        >
          {TIME_FILTER_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-2 pl-3 ml-3 border-l border-border">
          <Switch
            id="only-unresolved"
            checked={onlyUnresolved}
            onCheckedChange={setOnlyUnresolved}
          />
          <label htmlFor="only-unresolved" className="text-sm text-foreground cursor-pointer select-none">
            只看未解决
          </label>
        </div>

        <div className="ml-auto text-sm text-muted-foreground">
          共 {errors.length} 条记录
        </div>

        <button
          onClick={handleAddError}
          className="px-4 py-2 text-sm rounded-md bg-primary text-primary-foreground hover:opacity-90 transition-colors flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" />
          新增错误
        </button>
      </div>

      <div className="bg-card border border-border rounded-2xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-muted-foreground">
              <tr>
                <th className="text-left px-5 py-3 font-medium whitespace-nowrap">错误类型</th>
                <th className="text-left px-5 py-3 font-medium whitespace-nowrap">服务商 / 模型</th>
                <th className="text-left px-5 py-3 font-medium whitespace-nowrap">任务环节</th>
                <th className="text-left px-5 py-3 font-medium">错误原因</th>
                <th className="text-left px-5 py-3 font-medium whitespace-nowrap">规避状态</th>
                <th className="text-left px-5 py-3 font-medium whitespace-nowrap">发生次数</th>
                <th className="text-left px-5 py-3 font-medium whitespace-nowrap">发生时间</th>
                <th className="text-right px-5 py-3 font-medium whitespace-nowrap">操作</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} className="text-center px-5 py-12 text-muted-foreground">
                    加载中...
                  </td>
                </tr>
              ) : listError ? (
                <tr>
                  <td colSpan={8} className="text-center px-5 py-12 text-muted-foreground">
                    加载错误记录失败
                  </td>
                </tr>
              ) : errors.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-16">
                    <div className="flex flex-col items-center justify-center gap-3 text-center">
                      <div className="w-16 h-16 rounded-full bg-muted flex items-center justify-center">
                        <ShieldCheck className="w-7 h-7 text-muted-foreground/60" />
                      </div>
                      <div>
                        <p className="text-base font-medium text-foreground mb-1">
                          暂无错误记录
                        </p>
                        <p className="text-sm text-muted-foreground">
                          所有 AI 调用都很顺利，还没有需要规避的错误
                        </p>
                      </div>
                    </div>
                  </td>
                </tr>
              ) : (
                errors.map((item: ErrorRecord) => {
                  const status = getAvoidanceStatus(item);
                  return (
                    <tr
                      key={item.id}
                      className="border-t border-border hover:bg-muted/30 transition-colors"
                    >
                      <td className="px-5 py-4">
                        <Tag color={getTypeColor(item.type)}>
                          {getTypeLabel(item.type)}
                        </Tag>
                      </td>
                      <td className="px-5 py-4">
                        <div className="text-foreground font-medium">{item.providerName || '—'}</div>
                        <div className="text-xs text-muted-foreground mt-0.5 font-mono">
                          {item.modelName || '—'}
                        </div>
                      </td>
                      <td className="px-5 py-4 text-foreground">
                        {item.stage || '—'}
                      </td>
                      <td className="px-5 py-4">
                        <div className="max-w-md text-foreground line-clamp-2" title={item.description}>
                          {item.description}
                        </div>
                      </td>
                      <td className="px-5 py-4">
                        <Tag color={status.color}>{status.label}</Tag>
                      </td>
                      <td className="px-5 py-4">
                        <span className="text-foreground font-semibold">
                          {item.occurrenceCount}
                        </span>
                        <span className="text-muted-foreground ml-1">次</span>
                      </td>
                      <td className="px-5 py-4 text-muted-foreground whitespace-nowrap">
                        {formatDate(item.createdAt)}
                      </td>
                      <td className="px-5 py-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          {!item.resolved && (
                            <button
                              onClick={() => handleResolveClick(item.id)}
                              className="p-1.5 rounded-md bg-secondary text-foreground hover:bg-accent transition-colors"
                              aria-label="标记已解决"
                              title="标记此错误为已解决"
                            >
                              <CheckCircle2 className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            onClick={() => handleEditError(item)}
                            className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
                            aria-label="编辑错误记录"
                            title="编辑此错误记录"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleDeleteClick(item.id)}
                            className="p-1.5 rounded-md text-muted-foreground hover:text-red-500 hover:bg-red-500/10 transition-colors"
                            aria-label="删除错误记录"
                            title="删除此错误记录"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <ConfirmDialog
        open={deleteId !== null}
        title="确认删除"
        message="删除后不再参与自动规避，确定要删除这条错误记录吗？"
        onConfirm={handleDeleteConfirm}
        onCancel={() => setDeleteId(null)}
        loading={deleteMutation.isPending}
      />

      <Dialog open={resolveId !== null} onOpenChange={(open) => !open && setResolveId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>标记为已解决</DialogTitle>
            <DialogDescription>
              标记后该记录不再参与自动规避，可补充解决备注以便后续追溯。
            </DialogDescription>
          </DialogHeader>
          <div className="py-2">
            <label className="text-sm text-muted-foreground mb-1.5 block">
              解决备注（可选）
            </label>
            <Textarea
              value={resolveNote}
              onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
                setResolveNote(e.target.value)
              }
              placeholder="例如：已升级模型版本 / 优化了提示词策略"
              rows={3}
              className="resize-none"
            />
          </div>
          <DialogFooter>
            <button
              onClick={() => {
                setResolveId(null);
                setResolveNote('');
              }}
              disabled={resolveMutation.isPending}
              className="px-4 py-2 text-sm rounded-md bg-secondary text-foreground hover:bg-accent transition-colors disabled:opacity-50"
            >
              取消
            </button>
            <button
              onClick={handleResolveConfirm}
              disabled={resolveMutation.isPending}
              className="px-4 py-2 text-sm rounded-md bg-primary text-primary-foreground hover:opacity-90 transition-colors disabled:opacity-50"
            >
              {resolveMutation.isPending ? '处理中...' : '确认标记'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={editOpen} onOpenChange={(open) => !open && setEditOpen(false)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingError ? '编辑错误记录' : '新增错误记录'}</DialogTitle>
            <DialogDescription>
              手动录入一条错误记录，录入后将参与自动规避机制。
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <label className="text-sm text-muted-foreground mb-1.5 block">错误编码</label>
              <Input
                value={editForm.code}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setEditForm((p) => ({ ...p, code: e.target.value }))
                }
                placeholder="如 model_rate_limit_exceeded"
              />
            </div>
            <div>
              <label className="text-sm text-muted-foreground mb-1.5 block">错误类型</label>
              <select
                value={editForm.type}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                  setEditForm((p) => ({ ...p, type: e.target.value }))
                }
                className="w-full bg-background border border-border rounded-md px-3 py-2 text-sm text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              >
                {errorTypeOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-sm text-muted-foreground mb-1.5 block">错误原因 / 描述</label>
              <Textarea
                value={editForm.description}
                onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
                  setEditForm((p) => ({ ...p, description: e.target.value }))
                }
                placeholder="详细描述错误原因和触发条件"
                rows={3}
                className="resize-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-sm text-muted-foreground mb-1.5 block">关联产品</label>
                <Input
                  value={editForm.relatedProduct}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                    setEditForm((p) => ({ ...p, relatedProduct: e.target.value }))
                  }
                  placeholder="可选"
                />
              </div>
              <div>
                <label className="text-sm text-muted-foreground mb-1.5 block">发生次数</label>
                <Input
                  type="number"
                  value={editForm.occurrenceCount}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                    setEditForm((p) => ({ ...p, occurrenceCount: Number(e.target.value) || 1 }))
                  }
                  min={1}
                />
              </div>
            </div>
          </div>
          <DialogFooter>
            <button
              onClick={() => {
                setEditOpen(false);
                setEditingError(null);
              }}
              className="px-4 py-2 text-sm rounded-md bg-secondary text-foreground hover:bg-accent transition-colors"
            >
              取消
            </button>
            <button
              onClick={handleEditSubmit}
              disabled={createErrorMutation.isPending || updateErrorMutation.isPending}
              className="px-4 py-2 text-sm rounded-md bg-primary text-primary-foreground hover:opacity-90 transition-colors disabled:opacity-50"
            >
              {createErrorMutation.isPending || updateErrorMutation.isPending
                ? '保存中...'
                : editingError
                  ? '保存修改'
                  : '创建'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default ErrorMemoryPage;
