import React, { useState, useEffect } from 'react';
import {
  Play,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  XCircle,
  Loader2,
  History,
  Info,
  Sparkles,
  AlertCircle,
  CheckCheck,
  Trash2,
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { logger } from '@lark-apaas/client-toolkit/logger';
import { getApiErrorMessage } from '@client/src/lib/api-error';
import { showConfirm } from '@lark-apaas/client-toolkit';
import PageHeader from '@client/src/components/ui/PageHeader';
import SectionTitle from '@client/src/components/ui/SectionTitle';
import { Button } from '@client/src/components/ui/button';
import { Input } from '@client/src/components/ui/input';
import { Badge } from '@client/src/components/ui/badge';
import { Progress } from '@client/src/components/ui/progress';
import {
  runConsistencyCheck,
  getLatestConsistencyCheck,
  getConsistencyCheckById,
  listConsistencyChecks,
  deleteConsistencyCheck,
} from '@client/src/api/consistency-check';
import { ScriptSelect } from '@client/src/components/script-select';
import { usePolling } from '@client/src/hooks/usePolling';
import type {
  ConsistencyCheckResult,
  ConsistencyCheckShotResult,
  ConsistencyCheckItem,
  ConsistencyCheckStatus,
  ConsistencyCheckListItem,
} from '@shared/api.interface';

const STATUS_LABELS: Record<ConsistencyCheckStatus, string> = {
  pending: '等待中',
  running: '校验中',
  succeeded: '已完成',
  failed: '失败',
};

const STATUS_VARIANT: Record<
  ConsistencyCheckStatus,
  'default' | 'success' | 'warning' | 'destructive' | 'muted' | 'info' | 'secondary' | 'outline'
> = {
  pending: 'muted',
  running: 'info',
  succeeded: 'success',
  failed: 'destructive',
};

const CATEGORY_LABELS: Record<ConsistencyCheckItem['category'], string> = {
  character: '人物',
  product: '产品',
  alignment: '对版',
  quality: '画质',
};

function getScoreColor(score: number): string {
  if (score >= 80) return 'text-tag-green-fg';
  if (score >= 60) return 'text-tag-yellow-fg';
  return 'text-tag-red-fg';
}

function getProgressColor(score: number): string {
  if (score >= 80) return 'bg-tag-green-fg';
  if (score >= 60) return 'bg-tag-yellow-fg';
  return 'bg-tag-red-fg';
}

// 圆环进度条（纯 SVG 绘制，不引入额外库）
function ScoreRing({ score, size = 160, stroke = 14 }: { score: number; size?: number; stroke?: number }) {
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (score / 100) * circumference;
  const colorClass = getScoreColor(score);
  const strokeColor =
    score >= 80 ? '#10B981' : score >= 60 ? '#F59E0B' : '#EF4444';

  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke="currentColor"
          className="text-border"
          strokeWidth={stroke}
          fill="none"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={strokeColor}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{ transition: 'stroke-dashoffset 0.8s ease-out' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className={`text-4xl font-bold ${colorClass}`}>{score}</span>
        <span className="text-xs text-muted-foreground mt-1">综合评分</span>
      </div>
    </div>
  );
}

interface DimensionScoreCardProps {
  label: string;
  score: number;
  icon: React.ReactNode;
}

function DimensionScoreCard({ label, score, icon }: DimensionScoreCardProps) {
  const colorClass = getScoreColor(score);
  const barColor = getProgressColor(score);

  return (
    <div className="bg-card border border-border rounded-2xl p-5 shadow-sm">
      <div className="flex items-center gap-2 mb-3">
        <div className="text-muted-foreground">{icon}</div>
        <span className="text-sm font-medium text-foreground">{label}</span>
      </div>
      <div className="flex items-baseline gap-1 mb-2">
        <span className={`text-3xl font-bold ${colorClass}`}>{score}</span>
        <span className="text-xs text-muted-foreground">/ 100</span>
      </div>
      <div className="w-full h-2 rounded-full bg-border overflow-hidden">
        <div
          className={`h-full rounded-full ${barColor} transition-all duration-700`}
          style={{ width: `${score}%` }}
        />
      </div>
    </div>
  );
}

interface ShotRowProps {
  shot: ConsistencyCheckShotResult;
}

function ShotRow({ shot }: ShotRowProps) {
  const [open, setOpen] = useState(false);
  const status =
    shot.needsRegeneration || shot.issues.some((i) => i.severity === 'error')
      ? 'fail'
      : shot.issues.length > 0
        ? 'warning'
        : 'pass';

  const statusLabel = status === 'pass' ? '通过' : status === 'warning' ? '有告警' : '需重生成';
  const statusVariant: 'success' | 'warning' | 'destructive' =
    status === 'pass' ? 'success' : status === 'warning' ? 'warning' : 'destructive';

  return (
    <div className="border border-border rounded-2xl bg-card overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="w-full flex items-center gap-4 px-5 py-4 text-left hover:bg-muted/40 transition-colors"
        aria-expanded={open}
      >
        <div className="w-9 h-9 rounded-full bg-secondary flex items-center justify-center text-sm font-bold text-foreground">
          {shot.shotNo}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-medium text-foreground">分镜 {shot.shotNo}</span>
            <Badge variant={statusVariant}>{statusLabel}</Badge>
          </div>
          <div className="flex items-center gap-4 mt-1 text-xs text-muted-foreground">
            <span>总分 <b className="text-foreground">{shot.overallScore}</b></span>
            <span>人物 <b className="text-foreground">{shot.characterScore}</b></span>
            <span>产品 <b className="text-foreground">{shot.productScore}</b></span>
            <span>场景 <b className="text-foreground">{shot.sceneScore}</b></span>
          </div>
        </div>
        {open ? (
          <ChevronUp className="w-5 h-5 text-muted-foreground flex-shrink-0" />
        ) : (
          <ChevronDown className="w-5 h-5 text-muted-foreground flex-shrink-0" />
        )}
      </button>

      {open && (
        <div className="border-t border-border px-5 py-4 space-y-4 bg-muted/20">
          {/* Issues */}
          {shot.issues.length > 0 && (
            <div>
              <h4 className="text-sm font-semibold text-foreground mb-2 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-tag-yellow-fg" />
                问题与建议（{shot.issues.length}）
              </h4>
              <div className="space-y-2">
                {shot.issues.map((issue, idx) => (
                  <div
                    key={idx}
                    className="bg-card border border-border rounded-xl p-3 text-sm"
                  >
                    <div className="flex items-center gap-2 mb-1">
                      <Badge variant={issue.severity === 'error' ? 'destructive' : 'warning'}>
                        {issue.severity === 'error' ? '错误' : '警告'}
                      </Badge>
                      <span className="text-foreground font-medium">{issue.description}</span>
                    </div>
                    {issue.suggestion && (
                      <p className="text-xs text-muted-foreground pl-1">
                        <span className="text-tag-green-fg font-medium">建议：</span>
                        {issue.suggestion}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Items */}
          <div>
            <h4 className="text-sm font-semibold text-foreground mb-2 flex items-center gap-2">
              <CheckCheck className="w-4 h-4 text-tag-blue-fg" />
              细项评分（{shot.items.length}）
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {shot.items.map((item, idx) => {
                const itemVariant: 'success' | 'warning' | 'destructive' =
                  item.status === 'pass'
                    ? 'success'
                    : item.status === 'warning'
                      ? 'warning'
                      : 'destructive';
                return (
                  <div
                    key={idx}
                    className="bg-card border border-border rounded-xl p-3 text-sm"
                  >
                    <div className="flex items-center justify-between mb-1">
                      <div className="flex items-center gap-2 min-w-0">
                        <Badge variant="secondary" className="text-[10px]">
                          {CATEGORY_LABELS[item.category]}
                        </Badge>
                        <span className="font-medium text-foreground truncate">
                          {item.name}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <span className={`text-sm font-bold ${getScoreColor(item.score)}`}>
                          {item.score}
                        </span>
                        <Badge variant={itemVariant} className="text-[10px]">
                          {item.status === 'pass' ? '通过' : item.status === 'warning' ? '告警' : '未通过'}
                        </Badge>
                      </div>
                    </div>
                    {item.description && (
                      <p className="text-xs text-muted-foreground line-clamp-2">
                        {item.description}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const ConsistencyPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [scriptId, setScriptId] = useState('');
  const [characterId, setCharacterId] = useState('');
  const [activeResultId, setActiveResultId] = useState<string | null>(null);
  const [showIntro, setShowIntro] = useState(false);

  // 拉取最近校验记录列表
  const {
    data: listData,
    isLoading: listLoading,
    refetch: refetchList,
  } = useQuery({
    queryKey: ['consistencyCheckList'],
    queryFn: () => listConsistencyChecks({ page: 1, pageSize: 10 }),
    retry: false,
  });

  const recentList: ConsistencyCheckListItem[] = listData?.items ?? [];

  // 拉取当前选中的校验结果详情
  const {
    data: result,
    refetch: refetchResult,
    isLoading: resultLoading,
    error: resultError,
  } = useQuery({
    queryKey: ['consistencyCheck', activeResultId],
    queryFn: () => getConsistencyCheckById(activeResultId!),
    enabled: !!activeResultId,
    retry: false,
  });

  // 轮询：当结果处于运行中时刷新（带退避和上限）
  const isRunning = result?.status === 'pending' || result?.status === 'running';
  usePolling({
    fn: () => refetchResult(),
    interval: 3000,
    enabled: !!activeResultId && isRunning,
    maxRetries: 30,
    backoff: true,
    onError: (err: unknown) => {
      logger.error('一致性检查结果轮询失败', err);
    },
  });

  // 开始校验 mutation
  const runMutation = useMutation({
    mutationFn: () => {
      if (!scriptId.trim()) {
        return Promise.reject(new Error('请输入脚本 ID'));
      }
      const req: { scriptId: string; characterId?: string } = {
        scriptId: scriptId.trim(),
      };
      if (characterId.trim()) {
        req.characterId = characterId.trim();
      }
      return runConsistencyCheck(req);
    },
    retry: false,
    onSuccess: (data) => {
      toast.success('已提交一致性检查');
      setActiveResultId(data.id);
      queryClient.setQueryData(['consistencyCheck', data.id], data);
      // 刷新列表
      queryClient.invalidateQueries({ queryKey: ['consistencyCheckList'] });
    },
    onError: (err: unknown) => {
      toast.error(getApiErrorMessage(err, '校验提交失败，请稍后重试'));
      logger.error('一致性检查提交失败', err);
    },
  });

  // 加载最近一条（页面加载时先尝试用最近一条做示例，此处不自动拉取，用户输入后才触发）

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!scriptId.trim()) {
      toast.warning('请输入脚本 ID');
      return;
    }
    runMutation.mutate();
  };

  const handleSelectHistory = (item: ConsistencyCheckListItem) => {
    setActiveResultId(item.id);
    setScriptId(item.scriptId);
    if (item.characterId) setCharacterId(item.characterId);
  };

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteConsistencyCheck(id),
    retry: false,
    onSuccess: (_, id) => {
      toast.success('删除成功');
      if (activeResultId === id) {
        setActiveResultId(null);
      }
      void queryClient.invalidateQueries({
        queryKey: ['consistencyCheckList'],
      });
    },
    onError: (err: unknown) => {
      logger.error('删除一致性检查记录失败', err);
      toast.error(getApiErrorMessage(err, '删除失败'));
    },
  });

  const handleDeleteHistory = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (await showConfirm('仅删除该一致性检查记录，关联的脚本、产品、人物记录保留，此操作不可撤销。')) {
      deleteMutation.mutate(id);
    }
  };

  return (
    <div className="min-h-screen pb-12">
      <PageHeader
        title="一致性检查"
        description="对脚本进行一致性检查，覆盖人物、产品、脚本对版、画面质量四大维度，自动定位不一致分镜"
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* 主内容区 */}
        <div className="lg:col-span-2 space-y-6">
          {/* 操作卡片 */}
          <div className="bg-card border border-border rounded-2xl p-6 shadow-sm">
            <h2 className="text-xl font-semibold text-foreground mb-1">开始一致性检查</h2>
            <p className="text-sm text-muted-foreground mb-5">
              选择一个脚本进行一致性检查，校验人物、产品、脚本对版、画面质量四大维度的一致性
            </p>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="md:col-span-2">
                  <label className="text-xs font-medium text-muted-foreground mb-1.5 block">
                    脚本 <span className="text-tag-red-fg">*</span>
                  </label>
                  <ScriptSelect
                    value={scriptId}
                    onChange={(id) => setScriptId(id)}
                    valueKey="id"
                    placeholder="搜索并选择脚本"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1.5 block">
                    人物 ID（可选）
                  </label>
                  <Input
                    placeholder="人物形象 ID"
                    value={characterId}
                    onChange={(e) => setCharacterId(e.target.value)}
                  />
                </div>
              </div>
              <div className="flex items-center gap-3">
                <Button
                  type="submit"
                  disabled={runMutation.isPending || !!isRunning}
                  className="gap-2"
                >
                  {runMutation.isPending || isRunning ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Play className="w-4 h-4" />
                  )}
                  {runMutation.isPending ? '提交中...' : isRunning ? '校验中...' : '开始一致性检查'}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setShowIntro(!showIntro)}
                  className="gap-2 text-muted-foreground"
                >
                  <Info className="w-4 h-4" />
                  了解更多
                </Button>
              </div>
            </form>

            {/* 了解更多折叠区 — 保留原设计说明内容 */}
            {showIntro && (
              <div className="mt-5 pt-5 border-t border-border space-y-4 text-sm text-muted-foreground">
                <p>
                  <b className="text-foreground">四大核心机制：</b>
                  人物一致性、产品一致性、脚本对版一致性、画面质量一致性，确保每条视频跨镜头品质统一。
                </p>
                <p>
                  <b className="text-foreground">两次关键校验：</b>
                  分镜图生成后做图像一致性检查，分镜视频生成后做视频一致性检查，发现不一致自动写入错误记忆库。
                </p>
                <p>
                  <b className="text-foreground">四大校验维度：</b>
                  产品一致性、人物一致性、脚本对版一致性、画面质量一致性。
                </p>
                <p>
                  每次校验发现的一致性错误都会被结构化记录到错误记忆库，后续生成同类产品视频时主动规避。
                </p>
              </div>
            )}
          </div>

          {/* 空态 */}
          {!result && !resultLoading && !resultError && activeResultId === null && (
            <div className="bg-card border border-border rounded-2xl p-12 shadow-sm text-center">
              <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-secondary flex items-center justify-center">
                <Sparkles className="w-7 h-7 text-muted-foreground" />
              </div>
              <h3 className="text-base font-semibold text-foreground mb-2">还没有校验结果</h3>
              <p className="text-sm text-muted-foreground max-w-md mx-auto">
                输入脚本 ID 并点击「开始一致性检查」，系统将自动校验人物、产品、对版和画面质量四大维度
              </p>
            </div>
          )}

          {/* 加载态 */}
          {resultLoading && !result && (
            <div className="bg-card border border-border rounded-2xl p-12 shadow-sm text-center">
              <Loader2 className="w-8 h-8 animate-spin mx-auto text-primary mb-3" />
              <p className="text-sm text-muted-foreground">加载校验结果中...</p>
            </div>
          )}

          {/* 错误态 */}
          {resultError && (
            <div className="bg-card border border-tag-red-fg/30 rounded-2xl p-8 shadow-sm">
              <div className="flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-tag-red-fg flex-shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-base font-semibold text-tag-red-fg mb-1">加载失败</h3>
                  <p className="text-sm text-muted-foreground">
                    无法获取校验结果，请稍后重试或重新提交校验
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* 校验结果 */}
          {result && (
            <>
              {/* 结果总览卡片 */}
              <div className="bg-card border border-border rounded-2xl p-6 shadow-sm">
                <div className="flex items-start justify-between gap-4 mb-6 flex-wrap">
                  <div>
                    <h2 className="text-xl font-semibold text-foreground mb-2">校验结果</h2>
                    <div className="flex items-center gap-3 flex-wrap text-xs text-muted-foreground">
                      <Badge variant={STATUS_VARIANT[result.status]}>
                        {STATUS_LABELS[result.status]}
                      </Badge>
                      <span>模型：{result.model || '-'}</span>
                      <span>脚本：{result.scriptId}</span>
                      {result.productCode && <span>产品：{result.productCode}</span>}
                      <span>{new Date(result.createdAt).toLocaleString('zh-CN')}</span>
                    </div>
                  </div>
                  {isRunning && (
                    <Badge variant="info" className="gap-1.5">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      校验进行中
                    </Badge>
                  )}
                </div>

                {/* 总分 + 四维度 */}
                <div className="flex flex-col md:flex-row items-center gap-8">
                  <div className="flex-shrink-0">
                    <ScoreRing score={result.overallScore} />
                  </div>
                  <div className="flex-1 w-full grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <DimensionScoreCard
                      label="人物一致性"
                      score={result.characterConsistencyScore}
                      icon={<span className="text-lg">👤</span>}
                    />
                    <DimensionScoreCard
                      label="产品一致性"
                      score={result.productConsistencyScore}
                      icon={<span className="text-lg">📦</span>}
                    />
                    <DimensionScoreCard
                      label="脚本对版"
                      score={result.scriptAlignmentScore}
                      icon={<span className="text-lg">📜</span>}
                    />
                    <DimensionScoreCard
                      label="画面质量"
                      score={result.imageQualityScore}
                      icon={<span className="text-lg">🖼️</span>}
                    />
                  </div>
                </div>

                {/* 全局问题 */}
                {result.overallIssues && result.overallIssues.length > 0 && (
                  <div className="mt-6 pt-6 border-t border-border">
                    <h3 className="text-sm font-semibold text-foreground mb-3 flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-tag-yellow-fg" />
                      全局问题（{result.overallIssues.length}）
                    </h3>
                    <div className="space-y-2">
                      {result.overallIssues.map((issue, idx) => (
                        <div
                          key={idx}
                          className="bg-muted/30 border border-border rounded-xl p-3 text-sm"
                        >
                          <div className="flex items-center gap-2 mb-1">
                            <Badge
                              variant={issue.severity === 'error' ? 'destructive' : 'warning'}
                            >
                              {issue.severity === 'error' ? '错误' : '警告'}
                            </Badge>
                            <span className="text-foreground font-medium">
                              {issue.description}
                            </span>
                          </div>
                          {issue.suggestion && (
                            <p className="text-xs text-muted-foreground">
                              <span className="text-tag-green-fg font-medium">建议：</span>
                              {issue.suggestion}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* 失败错误信息 */}
                {result.status === 'failed' && result.errorMessage && (
                  <div className="mt-6 pt-6 border-t border-border">
                    <h3 className="text-sm font-semibold text-tag-red-fg mb-2 flex items-center gap-2">
                      <XCircle className="w-4 h-4" />
                      错误信息
                    </h3>
                    <p className="text-sm text-muted-foreground bg-tag-red-fg/5 border border-tag-red-fg/20 rounded-xl p-3">
                      {result.errorMessage}
                    </p>
                  </div>
                )}
              </div>

              {/* 分镜校验详情 */}
              <div>
                <SectionTitle>分镜校验详情</SectionTitle>
                {result.shotResults && result.shotResults.length > 0 ? (
                  <div className="space-y-3">
                    {result.shotResults.map((shot) => (
                      <ShotRow key={shot.shotIndex} shot={shot} />
                    ))}
                  </div>
                ) : (
                  <div className="bg-card border border-border rounded-2xl p-8 text-center text-sm text-muted-foreground">
                    暂无分镜级校验数据
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* 右侧：最近记录 */}
        <div className="lg:col-span-1">
          <div className="bg-card border border-border rounded-2xl p-5 shadow-sm sticky top-4">
            <h3 className="text-base font-semibold text-foreground mb-3 flex items-center gap-2">
              <History className="w-4 h-4" />
              最近校验记录
            </h3>
            <p className="text-xs text-muted-foreground mb-4">
              最近 10 条一致性检查记录
            </p>

            {listLoading && (
              <div className="text-center py-6 text-xs text-muted-foreground">
                加载中...
              </div>
            )}

            {!listLoading && recentList.length === 0 && (
              <div className="text-center py-6 text-xs text-muted-foreground">
                暂无校验记录
              </div>
            )}

            {recentList.length > 0 && (
              <div className="space-y-2">
                {recentList.map((item) => {
                  const isActive = item.id === activeResultId;
                  return (
                    <div
                      key={item.id}
                      className={`w-full text-left rounded-xl p-3 border transition-all cursor-pointer group ${ 
                        isActive
                          ? 'border-primary bg-primary/5'
                          : 'border-border hover:border-foreground/30 hover:bg-muted/40'
                      }`}
                      onClick={() => handleSelectHistory(item)}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="text-xs font-mono text-foreground truncate max-w-[120px]">
                          {item.scriptId}
                        </span>
                        <div className="flex items-center gap-1">
                          <Badge variant={STATUS_VARIANT[item.status]} className="text-[10px]">
                            {STATUS_LABELS[item.status]}
                          </Badge>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 opacity-0 group-hover:opacity-100 transition-opacity"
                            aria-label="删除检查记录"
                            onClick={(e) => handleDeleteHistory(item.id, e)}
                          >
                            <Trash2 className="w-3.5 h-3.5 text-muted-foreground hover:text-destructive" />
                          </Button>
                        </div>
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <span className={`font-bold ${getScoreColor(item.overallScore)}`}>
                          {item.overallScore} 分
                        </span>
                        <span className="text-muted-foreground">
                          {new Date(item.createdAt).toLocaleTimeString('zh-CN', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default ConsistencyPage;
