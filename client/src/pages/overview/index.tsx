import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Film,
  Package,
  RefreshCw,
  Timer,
  Users,
  Video,
  Wallet,
  Wrench,
} from 'lucide-react';
import { toast } from 'sonner';
import { getApiErrorMessage } from '@client/src/lib/api-error';
import { Button } from '@client/src/components/ui/button';
import PageHeader from '@client/src/components/ui/PageHeader';
import { VideoTaskStatusBadge } from '@client/src/components/ui/StatusBadge';
import { getOverviewSummary } from '@client/src/api/overview';
import { getCostOverview } from '@client/src/api/cost-stats';
import type { CostOverviewResponse, OverviewSummaryResponse } from '@shared/api.interface';

const cardClass = 'bg-card border border-border rounded-lg';
const numClass = 'font-mono tabular-nums tracking-tight';

/** 手写迷你柱状图：不引图表库，避免打包体积与类型风险 */
const TrendStrip = ({
  points,
}: {
  points: Array<{ date: string; total: number; succeeded: number; failed: number }>;
}) => {
  const max = Math.max(...points.map((p) => p.total), 1);
  return (
    <div className="flex items-end gap-2 h-24">
      {points.map((p) => {
        const h = Math.round((p.total / max) * 100);
        const okH = p.total > 0 ? Math.round((p.succeeded / p.total) * 100) : 0;
        return (
          <div key={p.date} className="flex-1 flex flex-col items-center gap-1.5 min-w-0">
            <div className="w-full flex flex-col justify-end" style={{ height: '80px' }}>
              <div
                className="w-full rounded-t-[3px] bg-muted relative overflow-hidden"
                style={{ height: `${Math.max(h, 4)}%` }}
                title={`${p.date} 共 ${p.total} 条，成功 ${p.succeeded} 条`}
              >
                <div
                  className="absolute bottom-0 left-0 right-0 bg-primary/70"
                  style={{ height: `${okH}%` }}
                />
              </div>
            </div>
            <span className="text-[10px] text-muted-foreground truncate w-full text-center">
              {dayjs(p.date).format('MM/DD')}
            </span>
          </div>
        );
      })}
    </div>
  );
};

const OverviewPage = () => {
  const navigate = useNavigate();
  const [data, setData] = useState<OverviewSummaryResponse | null>(null);
  const [cost, setCost] = useState<CostOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    try {
      const [summary, costRes] = await Promise.all([
        getOverviewSummary(7),
        getCostOverview({ range: 'today' }).catch(() => null),
      ]);
      setData(summary);
      setCost(costRes);
    } catch (err) {
      toast.error(getApiErrorMessage(err, '总览数据加载失败'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const stats = data?.stats;
  const trends = data?.trends;
  const recentTasks = useMemo(() => data?.recentTasks ?? [], [data]);
  const providers = useMemo(() => data?.providers ?? [], [data]);

  const failedTasks = useMemo(
    () => recentTasks.filter((t) => ['failed', 'canceled'].includes(t.status)).length,
    [recentTasks],
  );
  const disabledProviders = useMemo(
    () => providers.filter((p) => !p.isEnabled).length,
    [providers],
  );

  const kpis = [
    { label: '成片', value: stats?.finalVideoCount ?? 0, unit: '条', sub: '已合成可发布的成片', icon: Film },
    { label: '视频任务', value: stats?.videoTaskCount ?? 0, unit: '个', sub: '含排队与已完成', icon: Video },
    {
      label: '今日花费',
      value: cost ? `¥${cost.todayCost.toFixed(2)}` : '—',
      unit: '',
      sub: cost ? `累计 ¥${cost.totalCost.toFixed(2)} · ${cost.totalCalls} 次调用` : '计费接口未返回',
      icon: Wallet,
    },
    {
      label: '近 7 天成功率',
      value: trends ? trends.summary.successRate.toFixed(1) : '—',
      unit: '%',
      sub: trends ? `平均耗时 ${trends.summary.avgDurationMin.toFixed(1)} 分钟` : '按任务完成情况统计',
      icon: Timer,
    },
  ];

  const todoRows = [
    { key: 'error', title: '未解决错误', count: stats?.errorCount ?? 0, desc: '错误记忆库里仍待处理', path: '/errors', tone: 'bad' as const },
    { key: 'task', title: '失败或取消的任务', count: failedTasks, desc: '最近任务里失败与已取消的条数', path: '/task-management', tone: 'warn' as const },
    { key: 'provider', title: '未启用的服务商', count: disabledProviders, desc: '配置存在但未启用，出片走不到这一路', path: '/api', tone: 'mute' as const },
  ];

  const toneMap = {
    bad: 'bg-destructive/10 text-destructive',
    warn: 'bg-amber-500/10 text-amber-600',
    mute: 'bg-muted text-muted-foreground',
  };

  const resourceRows = [
    { label: '产品', value: stats?.productCount ?? 0, path: '/products' },
    { label: '脚本', value: stats?.scriptCount ?? 0, path: '/scripts' },
    { label: '人物', value: stats?.characterCount ?? 0, path: '/characters' },
    { label: '技能', value: stats?.skillCount ?? 0, path: '/skills' },
    { label: 'API 授权', value: stats?.apiConfigCount ?? 0, path: '/api' },
  ];

  return (
    <div className="p-6 max-w-[1400px] mx-auto">
      <PageHeader
        title="工作台"
        description={`${dayjs().format('YYYY 年 M 月 D 日')} · 全部数字取自汇总接口，不现场扫全库`}
        action={
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => void load(true)} disabled={refreshing}>
              <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${refreshing ? 'animate-spin' : ''}`} />
              刷新
            </Button>
            <Button size="sm" onClick={() => navigate('/flow')}>
              发起出片
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 mb-4">
        {kpis.map((k) => {
          const Icon = k.icon;
          return (
            <div key={k.label} className={`${cardClass} p-4`}>
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Icon className="w-3.5 h-3.5" />
                <span>{k.label}</span>
              </div>
              {loading ? (
                <div className="h-8 w-20 bg-muted rounded animate-pulse mt-2" />
              ) : (
                <div className={`mt-1.5 text-[26px] leading-none font-semibold ${numClass}`}>
                  {k.value}
                  {k.unit && <span className="text-xs font-normal text-muted-foreground ml-1">{k.unit}</span>}
                </div>
              )}
              <div className="mt-1.5 text-[11.5px] text-muted-foreground truncate">{k.sub}</div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-4">
        <div className={cardClass}>
          <div className="flex items-center px-4 h-12 border-b border-border">
            <span className="text-[13px] font-semibold">需要你处理</span>
            <span className="ml-auto text-[11.5px] text-muted-foreground">
              共 {todoRows.reduce((a, b) => a + b.count, 0)} 项
            </span>
          </div>
          <div className="divide-y divide-border">
            {todoRows.map((r) => (
              <div
                key={r.key}
                className="flex items-center gap-3 px-4 py-3 hover:bg-muted/40 cursor-pointer transition-colors"
                onClick={() => navigate(r.path)}
              >
                <span className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${toneMap[r.tone]}`}>
                  {r.title}
                </span>
                <span className={`text-lg font-semibold ${numClass}`}>{r.count}</span>
                <span className="text-[11.5px] text-muted-foreground truncate flex-1">{r.desc}</span>
                <ArrowRight className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
              </div>
            ))}
          </div>
        </div>

        <div className={cardClass}>
          <div className="flex items-center px-4 h-12 border-b border-border">
            <span className="text-[13px] font-semibold">花费按任务类型</span>
            <span className="ml-auto text-[11.5px] text-muted-foreground">
              {cost ? `${cost.providerBreakdown.length} 个服务商` : '计费接口未返回'}
            </span>
          </div>
          <div className="p-2">
            {!cost || cost.taskTypeBreakdown.length === 0 ? (
              <div className="py-10 text-center text-[12px] text-muted-foreground">
                还没有产生花费。跑一次出片后，这里会按任务类型拆开。
              </div>
            ) : (
              <table className="w-full text-[12.5px]">
                <tbody>
                  {cost.taskTypeBreakdown.slice(0, 6).map((t) => {
                    const pct = cost.totalCost > 0 ? Math.round((t.cost / cost.totalCost) * 100) : 0;
                    return (
                      <tr key={t.taskType} className="border-b border-border/60 last:border-0">
                        <td className="py-2 px-2">
                          <span className="block">{t.taskTypeName || t.taskType}</span>
                          <span className="block text-[11px] text-muted-foreground">{t.calls} 次调用</span>
                        </td>
                        <td className={`py-2 px-2 text-right ${numClass}`}>¥{t.cost.toFixed(2)}</td>
                        <td className="py-2 px-2 w-[38%]">
                          <div className="flex items-center gap-2">
                            <div className="h-1.5 flex-1 rounded-sm bg-muted overflow-hidden">
                              <div className="h-full rounded-sm bg-primary" style={{ width: `${pct}%` }} />
                            </div>
                            <span className={`text-[11px] text-muted-foreground w-8 text-right ${numClass}`}>
                              {pct}%
                            </span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>

      <div className={`${cardClass} mb-4`}>
        <div className="flex items-center px-4 h-12 border-b border-border">
          <span className="text-[13px] font-semibold">最近的出片任务</span>
          <span className="ml-auto text-[11.5px] text-muted-foreground">按创建时间倒序，最多 5 条</span>
        </div>
        {recentTasks.length === 0 ? (
          <div className="py-14 text-center">
            <div className="w-10 h-10 rounded-lg border border-dashed border-border mx-auto mb-3 flex items-center justify-center">
              <Video className="w-4 h-4 text-muted-foreground" />
            </div>
            <div className="text-[13px] font-medium mb-1">还没有视频任务</div>
            <div className="text-[12px] text-muted-foreground mb-3">
              产品建好、脚本写完后，从这里发起第一条
            </div>
            <Button size="sm" variant="outline" onClick={() => navigate('/flow')}>
              开始制作
            </Button>
          </div>
        ) : (
          <table className="w-full text-[12.5px]">
            <thead>
              <tr className="text-[11px] text-muted-foreground bg-muted/40">
                <th className="text-left font-medium px-4 py-2">任务号</th>
                <th className="text-left font-medium px-4 py-2">产品</th>
                <th className="text-left font-medium px-4 py-2">状态</th>
                <th className="text-left font-medium px-4 py-2">创建时间</th>
                <th className="text-right font-medium px-4 py-2"></th>
              </tr>
            </thead>
            <tbody>
              {recentTasks.map((t) => (
                <tr key={t.id} className="border-t border-border/60 hover:bg-muted/30">
                  <td className={`px-4 py-2.5 ${numClass}`}>{t.taskNo}</td>
                  <td className="px-4 py-2.5 max-w-[320px] truncate">{t.productName || '—'}</td>
                  <td className="px-4 py-2.5">
                    <VideoTaskStatusBadge status={t.status} />
                  </td>
                  <td className="px-4 py-2.5 text-muted-foreground">
                    {dayjs(t.createdAt).format('MM-DD HH:mm')}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <button
                      className="text-primary hover:underline inline-flex items-center gap-0.5"
                      onClick={() => navigate('/task-management')}
                    >
                      详情
                      <ArrowUpRight className="w-3 h-3" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className={`${cardClass} p-4`}>
          <div className="flex items-center mb-3">
            <span className="text-[13px] font-semibold">近 7 天产出</span>
            <span className="ml-auto text-[11.5px] text-muted-foreground">深色为成功，浅色为总数</span>
          </div>
          {trends && trends.points.length > 0 ? (
            <TrendStrip points={trends.points} />
          ) : (
            <div className="h-24 flex items-center justify-center text-[12px] text-muted-foreground">
              这段时间还没有任务
            </div>
          )}
        </div>

        <div className={cardClass}>
          <div className="flex items-center px-4 h-12 border-b border-border">
            <span className="text-[13px] font-semibold">资源概况</span>
            <span className="ml-auto text-[11.5px] text-muted-foreground">点击进入对应模块</span>
          </div>
          <div className="divide-y divide-border">
            {resourceRows.map((r) => (
              <div
                key={r.label}
                className="flex items-center gap-2 px-4 py-2.5 hover:bg-muted/40 cursor-pointer"
                onClick={() => navigate(r.path)}
              >
                <span className="text-[12.5px]">{r.label}</span>
                <span className={`ml-auto text-[13px] font-semibold ${numClass}`}>{r.value}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {!loading && (stats?.productCount ?? 0) === 0 && (
        <div className="mt-4 border-l-2 border-primary bg-primary/5 px-4 py-3 text-[12px] rounded-r-md flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-500 mt-0.5 shrink-0" />
          <span>
            库里还没有产品。先去
            <button className="text-primary hover:underline mx-1" onClick={() => navigate('/products')}>
              产品库
            </button>
            录第一款，补全品名、类目、人群、痛点与五档卖点，才能进套图与出片队列。
          </span>
        </div>
      )}
    </div>
  );
};

export default OverviewPage;