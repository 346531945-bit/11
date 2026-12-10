import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@client/src/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@client/src/components/ui/dialog';
import { Input } from '@client/src/components/ui/input';
import { Label } from '@client/src/components/ui/label';
import { Button } from '@client/src/components/ui/button';
import { Badge } from '@client/src/components/ui/badge';
import { Progress } from '@client/src/components/ui/progress';
import { Skeleton } from '@client/src/components/ui/skeleton';
import { toast } from 'sonner';
import {
  Wallet,
  Settings as SettingsIcon,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  ChevronDown,
  ChevronUp,
  Calendar as CalendarIcon,
  RefreshCw,
  Coins,
  BarChart3,
  Users,
  TrendingUp,
  ChevronLeft,
  ChevronRight,
  CalendarClock,
  Settings2,
} from 'lucide-react';
import {
  Tabs,
  TabsList,
  TabsTrigger,
} from '@client/src/components/ui/tabs';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@client/src/components/ui/popover';
import { Calendar } from '@client/src/components/ui/calendar';
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  ChartLegend,
  ChartLegendContent,
  type ChartConfig,
} from '@client/src/components/ui/chart';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  PieChart,
  Pie,
  BarChart,
  Bar,
  Cell,
} from 'recharts';
import {
  getCostOverview,
  getCostTrend,
  getProviderCostDetail,
  getVideoTaskCostList,
  getBudgetStatus,
  upsertBudget,
  getBudget,
  getRefBreakdown,
  getProductBreakdown,
} from '@client/src/api/cost-stats';
import {
  COST_RANGE_LABELS,
  COST_RECORD_TYPE_LABELS,
  VIDEO_TASK_STATUS_LABELS,
  PROVIDER_NAME_MAP,
  BUDGET_STATUS_LABELS,
} from '@shared/api.interface';
import type {
  CostRange,
  CostRecordType,
  VideoTaskCostItem,
  VideoTaskStatus,
  CostOverviewResponse,
  CostTrendResponse,
  ProviderCostDetailResponse,
  BudgetStatus,
  BudgetStatusResponse,
  CostBudget,
  RefCostBreakdownResponse,
  ProductCostBreakdownResponse,
} from '@shared/api.interface';
import { format, startOfMonth, startOfWeek, startOfDay } from 'date-fns';
import { zhCN } from 'date-fns/locale';
import { formatDateTime } from '@client/src/utils/format-datetime';

// ========== 工具函数 ==========

function formatCurrency(value: number): string {
  if (!Number.isFinite(value)) return '¥0.00';
  if (value > 0 && value < 0.01) return '< ¥0.01';
  return `¥${value.toFixed(2)}`;
}

function getProviderName(provider: string): string {
  return PROVIDER_NAME_MAP[provider] ?? provider;
}

const statusBadgeClass: Record<string, string> = {
  queued: 'bg-gray-500/20 text-gray-400 border-gray-500/30',
  processing: 'bg-yellow-500/20 text-yellow-400 border-yellow-500/30',
  succeeded: 'bg-green-500/20 text-green-400 border-green-500/30',
  failed: 'bg-red-500/20 text-red-400 border-red-500/30',
  canceled: 'bg-gray-500/20 text-gray-400 border-gray-500/30',
  review: 'bg-yellow-500/20 text-yellow-400 border-yellow-500/30',
};

function StatusBadge({ status }: { status: string }) {
  const label =
    VIDEO_TASK_STATUS_LABELS[status as VideoTaskStatus] ?? status;
  return (
    <Badge
      variant="outline"
      className={`border ${statusBadgeClass[status] ?? 'border-border text-muted-foreground'}`}
    >
      {label}
    </Badge>
  );
}

// ========== 统计卡片 ==========

interface StatCardProps {
  label: string;
  value: string;
  icon: React.ReactNode;
  loading?: boolean;
}

const StatCard: React.FC<StatCardProps> = ({ label, value, icon, loading }) => {
  return (
    <Card className="rounded-2xl border border-border bg-card shadow-sm">
      <CardContent className="p-6">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-sm text-muted-foreground">{label}</p>
            {loading ? (
              <Skeleton className="h-8 w-28 mt-2" />
            ) : (
              <p className="text-2xl md:text-3xl font-semibold tracking-tight mt-2 text-foreground">
                {value}
              </p>
            )}
          </div>
          <div className="w-10 h-10 rounded-xl bg-muted/50 flex items-center justify-center text-muted-foreground">
            {icon}
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

// ========== 日期选择器 ==========

interface DatePickerProps {
  value: string;
  onChange: (date: string) => void;
  placeholder?: string;
}

const DatePicker: React.FC<DatePickerProps> = ({
  value,
  onChange,
  placeholder = '选择日期',
}) => {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState<Date>(
    value ? new Date(value) : new Date(),
  );

  const selected = value ? new Date(value) : undefined;

  const handleSelect = (date: Date | undefined) => {
    if (date) {
      onChange(format(date, 'yyyy-MM-dd'));
      setOpen(false);
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          className="w-full justify-start text-left font-normal text-sm"
        >
          <CalendarIcon className="w-4 h-4 mr-2 text-muted-foreground" />
          {value || (
            <span className="text-muted-foreground">{placeholder}</span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          selected={selected}
          onSelect={handleSelect}
          month={month}
          onMonthChange={setMonth}
          locale={zhCN}
          initialFocus
        />
      </PopoverContent>
    </Popover>
  );
};

// ========== 主组件 ==========

type ProviderCostItem = ProviderCostDetailResponse['items'][number];
type ModelBreakdownItem = ProviderCostItem['modelBreakdown'][number];
type TaskTypeBreakdownItem = CostOverviewResponse['taskTypeBreakdown'][number];

const CostStatsTab: React.FC = () => {
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  // 当前月份（预算用）
  const currentMonth = format(new Date(), 'yyyy-MM');

  // 预算状态
  const {
    data: budgetStatus,
    isLoading: budgetStatusLoading,
  } = useQuery({
    queryKey: ['budget-status', currentMonth],
    queryFn: () => getBudgetStatus(currentMonth),
    staleTime: 60_000,
  });

  // 预算详情（用于设置弹窗初始值）
  const { data: currentBudget } = useQuery({
    queryKey: ['budget', currentMonth],
    queryFn: () => getBudget(currentMonth),
    staleTime: 60_000,
  });

  // 设置预算弹窗
  const [budgetDialogOpen, setBudgetDialogOpen] = useState(false);
  const [budgetAmountInput, setBudgetAmountInput] = useState('');
  const [warningThresholdInput, setWarningThresholdInput] = useState('80');

  const openBudgetDialog = () => {
    setBudgetAmountInput(
      currentBudget?.budgetAmount?.toString() ?? '',
    );
    setWarningThresholdInput(
      currentBudget?.warningThreshold?.toString() ?? '80',
    );
    setBudgetDialogOpen(true);
  };

  const upsertBudgetMutation = useMutation({
    mutationFn: (data: {
      month: string;
      budgetAmount: number;
      warningThreshold: number;
    }) => upsertBudget(data),
    retry: false,
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ['budget-status', currentMonth],
      });
      queryClient.invalidateQueries({
        queryKey: ['budget', currentMonth],
      });
      toast.success('预算设置成功');
      setBudgetDialogOpen(false);
    },
    onError: (err: unknown) => {
      const msg =
        err instanceof Error ? err.message : '预算设置失败';
      toast.error(msg);
    },
  });

  const handleSaveBudget = () => {
    const amount = Number(budgetAmountInput);
    const threshold = Number(warningThresholdInput);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error('请输入有效的预算金额');
      return;
    }
    if (!Number.isFinite(threshold) || threshold < 0 || threshold > 100) {
      toast.error('预警阈值应在 0-100 之间');
      return;
    }
    upsertBudgetMutation.mutate({
      month: currentMonth,
      budgetAmount: amount,
      warningThreshold: threshold,
    });
  };

  // 预算状态颜色映射
  const budgetStatusColor: Record<BudgetStatus, string> = {
    normal: 'text-emerald-600',
    warning: 'text-amber-600',
    exceeded: 'text-red-600',
  };

  const budgetProgressColor: Record<BudgetStatus, string> = {
    normal: '[&>[data-slot=progress-indicator]]:bg-emerald-500',
    warning: '[&>[data-slot=progress-indicator]]:bg-amber-500',
    exceeded: '[&>[data-slot=progress-indicator]]:bg-red-500',
  };

  const budgetStatusIcon: Record<BudgetStatus, React.ReactNode> = {
    normal: <CheckCircle2 className="w-4 h-4 text-emerald-500" />,
    warning: <AlertTriangle className="w-4 h-4 text-amber-500" />,
    exceeded: <XCircle className="w-4 h-4 text-red-500" />,
  };

  const budgetStatusBadgeVariant: Record<BudgetStatus, 'success' | 'warning' | 'destructive'> = {
    normal: 'success',
    warning: 'warning',
    exceeded: 'destructive',
  };
  // 时间范围
  const [range, setRange] = useState<CostRange>('month');
  const [recordType, setRecordType] = useState<CostRecordType>('all');
  const [startDate, setStartDate] = useState<string>(
    format(startOfMonth(new Date()), 'yyyy-MM-dd'),
  );
  const [endDate, setEndDate] = useState<string>(
    format(new Date(), 'yyyy-MM-dd'),
  );

  // 视频任务分页
  const [page, setPage] = useState<number>(1);
  const pageSize = 10;

  // 服务商展开
  const [expandedProviders, setExpandedProviders] = useState<Set<string>>(
    new Set(),
  );

  const toggleProvider = (provider: string) => {
    setExpandedProviders((prev) => {
      const next = new Set(prev);
      if (next.has(provider)) {
        next.delete(provider);
      } else {
        next.add(provider);
      }
      return next;
    });
  };

  // 计算查询参数
  const queryParams = useMemo(() => {
    let s = startDate;
    let e = endDate;
    const now = new Date();
    if (range === 'today') {
      s = format(startOfDay(now), 'yyyy-MM-dd');
      e = format(now, 'yyyy-MM-dd');
    } else if (range === 'week') {
      s = format(startOfWeek(now, { weekStartsOn: 1 }), 'yyyy-MM-dd');
      e = format(now, 'yyyy-MM-dd');
    } else if (range === 'month') {
      s = format(startOfMonth(now), 'yyyy-MM-dd');
      e = format(now, 'yyyy-MM-dd');
    }
    return { range, startDate: s, endDate: e, recordType };
  }, [range, startDate, endDate, recordType]);

  const granularity: 'day' | 'hour' = range === 'today' ? 'hour' : 'day';

  // 概览
  const { data: overview, isLoading: overviewLoading } = useQuery({
    queryKey: ['cost-overview', queryParams],
    queryFn: () => getCostOverview(queryParams),
    staleTime: 60_000,
  });

  // 趋势
  const { data: trend, isLoading: trendLoading } = useQuery({
    queryKey: ['cost-trend', { ...queryParams, granularity }],
    queryFn: () => getCostTrend({ ...queryParams, granularity }),
    staleTime: 60_000,
  });

  // 服务商费用明细
  const { data: providerDetail, isLoading: providerLoading } = useQuery({
    queryKey: ['cost-by-provider', queryParams],
    queryFn: () => getProviderCostDetail(queryParams),
    staleTime: 60_000,
  });

  // 按关联任务聚合 Top 20
  const { data: refBreakdown, isLoading: refBreakdownLoading } = useQuery({
    queryKey: ['cost-ref-breakdown', queryParams],
    queryFn: () => getRefBreakdown(queryParams),
    staleTime: 60_000,
  });

  // 按产品聚合
  const { data: productBreakdown, isLoading: productBreakdownLoading } = useQuery({
    queryKey: ['cost-product-breakdown', queryParams],
    queryFn: () => getProductBreakdown(queryParams),
    staleTime: 60_000,
  });

  // 视频任务费用
  const { data: videoTasks, isLoading: videoLoading } = useQuery({
    queryKey: ['cost-video-tasks', { ...queryParams, page, pageSize }],
    queryFn: () => getVideoTaskCostList({ ...queryParams, page, pageSize }),
    staleTime: 60_000,
  });

  const videoItems: VideoTaskCostItem[] = videoTasks?.items ?? [];
  const videoTotal = videoTasks?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(videoTotal / pageSize));

  // 派生数据
  const providerCount = overview?.providerBreakdown?.length ?? 0;
  const avgCostPerCall =
    overview && overview.totalCalls > 0
      ? overview.totalCost / overview.totalCalls
      : 0;

  // 饼图数据
  const PIE_COLORS = ['#111827', '#4B5563', '#6B7280', '#9CA3AF', '#D1D5DB', '#E5E7EB'];

  const pieData = useMemo(() => {
    if (!overview?.providerBreakdown) return [];
    return overview.providerBreakdown.map((p, i: number) => ({
      name: p.providerName || p.provider,
      value: p.cost ?? 0,
      fill: PIE_COLORS[i % PIE_COLORS.length],
    }));
  }, [overview]);

  const pieChartConfig: ChartConfig = useMemo(() => {
    const config: ChartConfig = {};
    pieData.forEach((item, i) => {
      config[item.name] = {
        label: item.name,
        color: PIE_COLORS[i % PIE_COLORS.length],
      };
    });
    return config;
  }, [pieData]);

  const lineChartConfig: ChartConfig = {
    cost: { label: '费用', theme: { light: '#111827', dark: '#fff' } },
  };

  const barChartConfig: ChartConfig = {
    cost: { label: '费用', theme: { light: '#111827', dark: '#fff' } },
  };

  // 柱状图数据（按任务类型）
  const barData: TaskTypeBreakdownItem[] =
    overview?.taskTypeBreakdown ?? [];

  const handleRangeChange = (val: string) => {
    const newRange = val as CostRange;
    setRange(newRange);
    setPage(1);
    if (newRange !== 'custom') {
      const now = new Date();
      setEndDate(format(now, 'yyyy-MM-dd'));
      if (newRange === 'today') {
        setStartDate(format(startOfDay(now), 'yyyy-MM-dd'));
      } else if (newRange === 'week') {
        setStartDate(
          format(startOfWeek(now, { weekStartsOn: 1 }), 'yyyy-MM-dd'),
        );
      } else if (newRange === 'month') {
        setStartDate(format(startOfMonth(now), 'yyyy-MM-dd'));
      }
    }
  };

  const handleRecordTypeChange = (val: string) => {
    setRecordType(val as CostRecordType);
    setPage(1);
  };

  const handleStartDateChange = (date: string) => {
    setStartDate(date);
    setPage(1);
  };

  const handleEndDateChange = (date: string) => {
    setEndDate(date);
    setPage(1);
  };

  const handlePrevPage = () => {
    if (page > 1) setPage(page - 1);
  };

  const handleNextPage = () => {
    if (page < totalPages) setPage(page + 1);
  };

  return (
    <div className="space-y-6">
      {/* 时间范围筛选 */}
      <Card className="rounded-2xl border border-border bg-card shadow-sm">
        <CardContent className="p-4 md:p-5">
          <div className="flex flex-col md:flex-row md:items-center gap-4 md:gap-6">
            <div className="text-sm font-medium text-foreground flex items-center gap-2">
              <RefreshCw className="w-4 h-4 text-muted-foreground" />
              时间范围
            </div>
            <Tabs
              value={range}
              onValueChange={handleRangeChange}
              className="flex-1"
            >
              <TabsList>
                {(['today', 'week', 'month', 'custom'] as const).map((r) => (
                  <TabsTrigger key={r} value={r}>
                    {COST_RANGE_LABELS[r]}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
            {range === 'custom' && (
              <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
                <div className="w-full sm:w-40">
                  <DatePicker
                    value={startDate}
                    onChange={handleStartDateChange}
                    placeholder="开始日期"
                  />
                </div>
                <span className="hidden sm:inline text-muted-foreground text-sm">
                  至
                </span>
                <div className="w-full sm:w-40">
                  <DatePicker
                    value={endDate}
                    onChange={handleEndDateChange}
                    placeholder="结束日期"
                  />
                </div>
              </div>
            )}
          </div>
          <div className="flex flex-col md:flex-row md:items-center gap-4 md:gap-6 pt-4 border-t border-border/60">
            <div className="text-sm font-medium text-foreground flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-muted-foreground" />
              记录类型
            </div>
            <Tabs
              value={recordType}
              onValueChange={handleRecordTypeChange}
              className="flex-1"
            >
              <TabsList>
                {(['all', 'estimated', 'actual'] as const).map((t) => (
                  <TabsTrigger key={t} value={t}>
                    {COST_RECORD_TYPE_LABELS[t]}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
            <div className="text-xs text-muted-foreground">
              预估 = cost_logs 预估记录；实扣 = cost_logs 实扣 + 视频任务成功扣费
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 月度预算卡片 */}
      <Card className="rounded-2xl border border-border bg-card shadow-sm">
        <CardContent className="p-6">
          <div className="flex items-start justify-between gap-4 mb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-muted/50 flex items-center justify-center text-muted-foreground">
                <Wallet className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-medium text-foreground">
                  本月预算
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {currentMonth}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {budgetStatusLoading ? (
                <Skeleton className="h-5 w-16 rounded-full" />
              ) : budgetStatus ? (
                <Badge
                  variant={
                    budgetStatusBadgeVariant[budgetStatus.status]
                  }
                >
                  <span className="flex items-center gap-1">
                    {budgetStatusIcon[budgetStatus.status]}
                    {BUDGET_STATUS_LABELS[budgetStatus.status]}
                  </span>
                </Badge>
              ) : null}
              <Button
                variant="outline"
                size="sm"
                onClick={openBudgetDialog}
              >
                <SettingsIcon className="w-4 h-4 mr-1.5" />
                设置预算
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => navigate('/settings')}
                className="text-muted-foreground"
              >
                <Settings2 className="w-4 h-4 mr-1.5" />
                计费设置
              </Button>
            </div>
          </div>

          {budgetStatusLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-6 w-48" />
              <Skeleton className="h-2 w-full rounded-full" />
              <div className="flex justify-between">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-4 w-24" />
              </div>
            </div>
          ) : budgetStatus ? (
            <>
              <div
                className={`text-2xl md:text-3xl font-semibold tracking-tight mb-3 ${budgetStatusColor[budgetStatus.status]}`}
              >
                {formatCurrency(budgetStatus.spentAmount)}
                <span className="text-sm font-normal text-muted-foreground ml-2">
                  / {formatCurrency(budgetStatus.budgetAmount)}
                </span>
              </div>
              <Progress
                value={Math.min(budgetStatus.usedPercent, 100)}
                className={`h-2 bg-secondary ${budgetProgressColor[budgetStatus.status]}`}
              />
              <div className="flex items-center justify-between mt-3 text-xs text-muted-foreground">
                <div>
                  已用{' '}
                  <span className="font-medium text-foreground">
                    {budgetStatus.usedPercent.toFixed(1)}%
                  </span>
                </div>
                <div>
                  剩余{' '}
                  <span className="font-medium text-foreground">
                    {formatCurrency(budgetStatus.remainingAmount)}
                  </span>
                </div>
              </div>
              {budgetStatus.status === 'exceeded' && (
                <div className="mt-4 p-3 rounded-lg bg-red-50 border border-red-100 text-sm text-red-700 flex items-start gap-2">
                  <XCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                  <span>
                    本月已超支{' '}
                    <span className="font-semibold">
                      {formatCurrency(
                        budgetStatus.spentAmount -
                          budgetStatus.budgetAmount,
                      )}
                    </span>
                    ，请注意控制成本。
                  </span>
                </div>
              )}
              {budgetStatus.status === 'warning' && (
                <div className="mt-4 p-3 rounded-lg bg-amber-50 border border-amber-100 text-sm text-amber-700 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                  <span>
                    已达预警阈值（
                    {budgetStatus.warningThreshold}%），剩余预算
                    {formatCurrency(budgetStatus.remainingAmount)}，请合理规划支出。
                  </span>
                </div>
              )}
            </>
          ) : (
            <div className="text-center py-6">
              <p className="text-sm text-muted-foreground mb-3">
                尚未设置本月预算
              </p>
              <Button variant="outline" onClick={openBudgetDialog}>
                <SettingsIcon className="w-4 h-4 mr-1.5" />
                设置月度预算
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* 统计卡片行 */}
      <div
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4"
        data-ai-section-type="card-stat"
      >
        <StatCard
          label="今日费用"
          value={formatCurrency(overview?.todayCost ?? 0)}
          icon={<CalendarClock className="w-5 h-5" />}
          loading={overviewLoading}
        />
        <StatCard
          label="总费用"
          value={formatCurrency(overview?.totalCost ?? 0)}
          icon={<Coins className="w-5 h-5" />}
          loading={overviewLoading}
        />
        <StatCard
          label="总调用次数"
          value={
            (overview?.totalCalls ?? 0).toLocaleString() + ' 次'
          }
          icon={<BarChart3 className="w-5 h-5" />}
          loading={overviewLoading}
        />
        <StatCard
          label="服务商数量"
          value={providerCount + ' 个'}
          icon={<Users className="w-5 h-5" />}
          loading={overviewLoading}
        />
        <StatCard
          label="平均单次费用"
          value={formatCurrency(avgCostPerCall)}
          icon={<TrendingUp className="w-5 h-5" />}
          loading={overviewLoading}
        />
      </div>

      {/* 图表区 - 趋势图 */}
      <Card className="rounded-2xl border border-border bg-card shadow-sm">
        <CardHeader className="pb-2">
          <CardTitle className="text-xl font-semibold tracking-tight">
            费用趋势
          </CardTitle>
        </CardHeader>
        <CardContent>
          {trendLoading ? (
            <Skeleton className="w-full h-64 rounded-lg" />
          ) : (
            <ChartContainer config={lineChartConfig} className="w-full h-64">
              <LineChart
                data={trend?.items ?? []}
                margin={{ top: 10, right: 10, left: 0, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="date"
                  tickLine={false}
                  axisLine={false}
                  tickMargin={8}
                  tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }}
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  tickMargin={8}
                  tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }}
                  width={50}
                />
                <ChartTooltip
                  cursor={{ stroke: 'var(--border)' }}
                  content={<ChartTooltipContent indicator="line" />}
                />
                <Line
                  type="monotone"
                  dataKey="cost"
                  stroke="var(--color-cost)"
                  strokeWidth={2}
                  dot={{ r: 3, fill: 'var(--color-cost)' }}
                  activeDot={{ r: 5 }}
                  name="费用"
                />
              </LineChart>
            </ChartContainer>
          )}
        </CardContent>
      </Card>

      {/* 图表区 - 饼图 + 柱状图 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="rounded-2xl border border-border bg-card shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-xl font-semibold tracking-tight">
              服务商费用占比
            </CardTitle>
          </CardHeader>
          <CardContent>
            {overviewLoading ? (
              <Skeleton className="w-full h-64 rounded-lg" />
            ) : pieData.length === 0 ? (
              <div className="h-64 flex items-center justify-center text-sm text-muted-foreground">
                暂无数据
              </div>
            ) : (
              <ChartContainer config={pieChartConfig} className="w-full h-64">
                <PieChart>
                  <ChartTooltip content={<ChartTooltipContent hideLabel />} />
                  <ChartLegend content={<ChartLegendContent nameKey="name" />} />
                  <Pie
                    data={pieData}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={50}
                    outerRadius={80}
                    strokeWidth={2}
                    stroke="var(--background)"
                    label={({ percent }) =>
                      `${(percent * 100).toFixed(0)}%`
                    }
                    labelLine={false}
                  >
                    {pieData.map((_, index: number) => (
                      <Cell
                        key={`cell-${index}`}
                        fill={PIE_COLORS[index % PIE_COLORS.length]}
                      />
                    ))}
                  </Pie>
                </PieChart>
              </ChartContainer>
            )}
          </CardContent>
        </Card>

        <Card className="rounded-2xl border border-border bg-card shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-xl font-semibold tracking-tight">
              按任务类型费用
            </CardTitle>
          </CardHeader>
          <CardContent>
            {overviewLoading ? (
              <Skeleton className="w-full h-64 rounded-lg" />
            ) : barData.length === 0 ? (
              <div className="h-64 flex items-center justify-center text-sm text-muted-foreground">
                暂无数据
              </div>
            ) : (
              <ChartContainer config={barChartConfig} className="w-full h-64">
                <BarChart
                  data={barData}
                  margin={{ top: 10, right: 10, left: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="taskTypeName"
                    tickLine={false}
                    axisLine={false}
                    tickMargin={8}
                    tick={{
                      fill: 'var(--muted-foreground)',
                      fontSize: 11,
                    }}
                    interval={0}
                    angle={-15}
                    textAnchor="end"
                    height={60}
                  />
                  <YAxis
                    tickLine={false}
                    axisLine={false}
                    tickMargin={8}
                    tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }}
                    width={50}
                  />
                  <ChartTooltip
                    cursor={{ fill: 'var(--muted)' }}
                    content={<ChartTooltipContent indicator="dashed" />}
                  />
                  <Bar
                    dataKey="cost"
                    fill="var(--color-cost)"
                    radius={[4, 4, 0, 0]}
                    name="费用"
                  />
                </BarChart>
              </ChartContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* 任务费用排行 + 产品费用排行 */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card className="rounded-2xl border border-border bg-card shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-xl font-semibold tracking-tight">
              任务费用排行 Top 20
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {refBreakdownLoading ? (
              <div className="p-6 space-y-3">
                <Skeleton className="w-full h-8 rounded-md" />
                <Skeleton className="w-full h-8 rounded-md" />
                <Skeleton className="w-full h-8 rounded-md" />
                <Skeleton className="w-full h-8 rounded-md" />
                <Skeleton className="w-full h-8 rounded-md" />
              </div>
            ) : !refBreakdown?.items || refBreakdown.items.length === 0 ? (
              <div className="p-10 text-center text-sm text-muted-foreground">
                暂无任务费用数据
              </div>
            ) : (
              <div className="overflow-x-auto max-h-96 overflow-y-auto">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-card">
                    <tr className="border-b border-border bg-muted/30 text-left text-xs text-muted-foreground">
                      <th className="p-3 font-medium w-12">排名</th>
                      <th className="p-3 font-medium">任务类型</th>
                      <th className="p-3 font-medium">任务名称/编号</th>
                      <th className="p-3 font-medium text-right">费用</th>
                      <th className="p-3 font-medium text-right">调用</th>
                      <th className="p-3 font-medium text-right w-20">占比</th>
                    </tr>
                  </thead>
                  <tbody>
                    {refBreakdown.items.map((item, index: number) => (
                      <tr
                        key={`${item.refType}-${item.refId}`}
                        className="border-b border-border hover:bg-muted/20 transition-colors"
                      >
                        <td className="p-3 text-muted-foreground font-mono text-xs">
                          {index + 1}
                        </td>
                        <td className="p-3 text-xs text-muted-foreground">
                          {item.refType}
                        </td>
                        <td className="p-3 font-medium truncate max-w-40" title={item.refName}>
                          {item.refName}
                        </td>
                        <td className="p-3 text-right font-mono">
                          {formatCurrency(item.cost)}
                        </td>
                        <td className="p-3 text-right text-xs text-muted-foreground">
                          {item.calls.toLocaleString()}
                        </td>
                        <td className="p-3 text-right font-mono text-xs">
                          {item.percentage.toFixed(1)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="rounded-2xl border border-border bg-card shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-xl font-semibold tracking-tight">
              产品费用排行
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {productBreakdownLoading ? (
              <div className="p-6 space-y-3">
                <Skeleton className="w-full h-8 rounded-md" />
                <Skeleton className="w-full h-8 rounded-md" />
                <Skeleton className="w-full h-8 rounded-md" />
                <Skeleton className="w-full h-8 rounded-md" />
                <Skeleton className="w-full h-8 rounded-md" />
              </div>
            ) : !productBreakdown?.items || productBreakdown.items.length === 0 ? (
              <div className="p-10 text-center text-sm text-muted-foreground">
                暂无产品费用数据
              </div>
            ) : (
              <div className="overflow-x-auto max-h-96 overflow-y-auto">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-card">
                    <tr className="border-b border-border bg-muted/30 text-left text-xs text-muted-foreground">
                      <th className="p-3 font-medium">产品编码</th>
                      <th className="p-3 font-medium">产品名称</th>
                      <th className="p-3 font-medium">分类</th>
                      <th className="p-3 font-medium text-right">费用</th>
                      <th className="p-3 font-medium text-right">调用</th>
                      <th className="p-3 font-medium text-right w-20">占比</th>
                    </tr>
                  </thead>
                  <tbody>
                    {productBreakdown.items.map((item) => (
                      <tr
                        key={item.productCode}
                        className="border-b border-border hover:bg-muted/20 transition-colors"
                      >
                        <td className="p-3 font-mono text-xs text-muted-foreground">
                          {item.productCode}
                        </td>
                        <td className="p-3 font-medium text-foreground">
                          {item.productName}
                        </td>
                        <td className="p-3 text-xs text-muted-foreground">
                          {item.category || '—'}
                        </td>
                        <td className="p-3 text-right font-mono">
                          {formatCurrency(item.cost)}
                        </td>
                        <td className="p-3 text-right text-xs text-muted-foreground">
                          {item.calls.toLocaleString()}
                        </td>
                        <td className="p-3 text-right font-mono text-xs">
                          {item.percentage.toFixed(1)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* 服务商费用明细表格 */}
      <Card className="rounded-2xl border border-border bg-card shadow-sm">
        <CardHeader className="pb-2">
          <CardTitle className="text-xl font-semibold tracking-tight">
            服务商费用明细
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {providerLoading ? (
            <div className="p-6 space-y-3">
              <Skeleton className="w-full h-10 rounded-md" />
              <Skeleton className="w-full h-10 rounded-md" />
              <Skeleton className="w-full h-10 rounded-md" />
            </div>
          ) : !providerDetail?.items || providerDetail.items.length === 0 ? (
            <div className="p-10 text-center text-sm text-muted-foreground">
              暂无费用数据
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/30 text-left text-xs text-muted-foreground">
                    <th className="w-10 p-3"></th>
                    <th className="p-3 font-medium">服务商</th>
                    <th className="p-3 font-medium">总费用</th>
                    <th className="p-3 font-medium">调用次数</th>
                    <th className="p-3 font-medium">平均单价</th>
                  </tr>
                </thead>
                <tbody>
                  {providerDetail.items.map((p: ProviderCostItem) => {
                    const expanded = expandedProviders.has(p.provider);
                    const avgPrice =
                      p.totalCalls > 0 ? p.totalCost / p.totalCalls : 0;
                    return (
                      <React.Fragment key={p.provider}>
                        <tr className="border-b border-border hover:bg-muted/20 transition-colors">
                          <td className="p-3">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7"
                              onClick={() => toggleProvider(p.provider)}
                              aria-label={
                                expanded ? '收起模型明细' : '展开模型明细'
                              }
                            >
                              {expanded ? (
                                <ChevronUp className="w-4 h-4" />
                              ) : (
                                <ChevronDown className="w-4 h-4" />
                              )}
                            </Button>
                          </td>
                          <td className="p-3 font-medium">
                            {p.providerName || p.provider}
                          </td>
                          <td className="p-3 font-mono">
                            {formatCurrency(p.totalCost ?? 0)}
                          </td>
                          <td className="p-3">
                            {(p.totalCalls ?? 0).toLocaleString()} 次
                          </td>
                          <td className="p-3 font-mono">
                            {formatCurrency(avgPrice)}
                          </td>
                        </tr>
                        {expanded && (
                          <tr>
                            <td
                              colSpan={5}
                              className="bg-muted/30 border-b border-border"
                            >
                              <div className="p-4 pl-12">
                                <div className="text-xs text-muted-foreground mb-2">
                                  模型明细
                                </div>
                                <div className="space-y-2">
                                  {p.modelBreakdown?.length ? (
                                    p.modelBreakdown.map(
                                      (m: ModelBreakdownItem) => (
                                        <div
                                          key={m.model}
                                          className="flex items-center justify-between text-sm py-2 px-3 rounded-md bg-card border border-border"
                                        >
                                          <div className="flex-1 min-w-0">
                                            <span className="font-mono text-xs">
                                              {m.model}
                                            </span>
                                          </div>
                                          <div className="flex items-center gap-6 text-xs">
                                            <div className="text-right">
                                              <div className="text-muted-foreground">
                                                费用
                                              </div>
                                              <div className="font-mono text-foreground">
                                                {formatCurrency(m.cost ?? 0)}
                                              </div>
                                            </div>
                                            <div className="text-right">
                                              <div className="text-muted-foreground">
                                                调用次数
                                              </div>
                                              <div className="text-foreground">
                                                {(m.calls ?? 0).toLocaleString()} 次
                                              </div>
                                            </div>
                                            <div className="text-right w-28">
                                              <div className="text-muted-foreground">
                                                单价
                                              </div>
                                              <div className="font-mono text-foreground">
                                                {m.unitPrice
                                                  ? `${m.unitPrice}/次`
                                                  : '未配置单价'}
                                              </div>
                                            </div>
                                          </div>
                                        </div>
                                      ),
                                    )
                                  ) : (
                                    <div className="text-xs text-muted-foreground">
                                      暂无模型明细
                                    </div>
                                  )}
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* 视频任务费用明细 */}
      <Card className="rounded-2xl border border-border bg-card shadow-sm">
        <CardHeader className="pb-2">
          <CardTitle className="text-xl font-semibold tracking-tight">
            视频任务费用明细
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {videoLoading ? (
            <div className="p-6 space-y-3">
              <Skeleton className="w-full h-10 rounded-md" />
              <Skeleton className="w-full h-10 rounded-md" />
              <Skeleton className="w-full h-10 rounded-md" />
            </div>
          ) : videoItems.length === 0 ? (
            <div className="p-10 text-center text-sm text-muted-foreground">
              暂无视频任务费用数据
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border bg-muted/30 text-left text-xs text-muted-foreground">
                      <th className="p-3 font-medium">任务编号</th>
                      <th className="p-3 font-medium">服务商</th>
                      <th className="p-3 font-medium">模型</th>
                      <th className="p-3 font-medium">状态</th>
                      <th className="p-3 font-medium">时长</th>
                      <th className="p-3 font-medium">分辨率</th>
                      <th className="p-3 font-medium">消耗积分</th>
                      <th className="p-3 font-medium">费用</th>
                      <th className="p-3 font-medium">创建时间</th>
                    </tr>
                  </thead>
                  <tbody>
                    {videoItems.map((task: VideoTaskCostItem) => (
                      <tr
                        key={task.id}
                        className="border-b border-border hover:bg-muted/20 transition-colors"
                      >
                        <td className="p-3 font-mono text-xs">
                          {task.taskNo}
                        </td>
                        <td className="p-3">{getProviderName(task.provider)}</td>
                        <td className="p-3 text-xs">{task.model || '—'}</td>
                        <td className="p-3">
                          <StatusBadge status={task.status} />
                        </td>
                        <td className="p-3">{task.duration || '—'}</td>
                        <td className="p-3">{task.resolution || '—'}</td>
                        <td className="p-3 font-mono">
                          {task.pointsCharged?.toLocaleString() ?? 0}
                        </td>
                        <td className="p-3 font-mono">
                          {formatCurrency(task.cost ?? 0)}
                        </td>
                        <td className="p-3 text-xs text-muted-foreground">
                          {formatDateTime(task.createdAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {/* 分页 */}
              <div className="p-4 flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-border">
                <div className="text-sm text-muted-foreground">
                  共 {videoTotal} 条，第 {page} / {totalPages} 页
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handlePrevPage}
                    disabled={page <= 1 || videoLoading}
                  >
                    <ChevronLeft className="w-4 h-4" />
                    上一页
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleNextPage}
                    disabled={page >= totalPages || videoLoading}
                  >
                    下一页
                    <ChevronRight className="w-4 h-4" />
                  </Button>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* 预算设置弹窗 */}
      <Dialog open={budgetDialogOpen} onOpenChange={setBudgetDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>设置月度预算</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="budget-amount">月度预算金额（元）</Label>
              <Input
                id="budget-amount"
                type="number"
                min="0"
                step="0.01"
                placeholder="请输入预算金额"
                value={budgetAmountInput}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setBudgetAmountInput(e.target.value)
                }
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="warning-threshold">
                预警阈值（%）
              </Label>
              <Input
                id="warning-threshold"
                type="number"
                min="0"
                max="100"
                step="1"
                placeholder="80"
                value={warningThresholdInput}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setWarningThresholdInput(e.target.value)
                }
              />
              <p className="text-xs text-muted-foreground">
                当费用达到预算的该百分比时，触发预警提醒
              </p>
            </div>
            <div className="text-xs text-muted-foreground bg-muted/50 p-3 rounded-md">
              <p className="font-medium text-foreground mb-1">预算说明</p>
              <ul className="space-y-0.5 list-disc list-inside">
                <li>预算按自然月统计，每月 1 日重置</li>
                <li>超支后不会阻止任务提交，仅做提醒</li>
                <li>当前月份：{currentMonth}</li>
              </ul>
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setBudgetDialogOpen(false)}
              disabled={upsertBudgetMutation.isPending}
            >
              取消
            </Button>
            <Button
              onClick={handleSaveBudget}
              disabled={upsertBudgetMutation.isPending}
            >
              {upsertBudgetMutation.isPending ? '保存中...' : '保存'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default CostStatsTab;
