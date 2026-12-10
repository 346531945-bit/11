import React from 'react';
import {
  ShieldCheck,
  Loader2,
  AlertCircle,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Users,
  ShoppingBag,
  AlignLeft,
  Image as ImageIconCheck,
  Film,
  Play,
  RotateCw,
} from 'lucide-react';
import type {
  ConsistencyCheckResult,
  ConsistencyCheckShotResult,
} from '@shared/api.interface';
import { Badge } from '@client/src/components/ui/badge';
import { Button } from '@client/src/components/ui/button';
import { Checkbox } from '@client/src/components/ui/checkbox';
import { Progress } from '@client/src/components/ui/progress';
import { Tabs, TabsList, TabsTrigger } from '@client/src/components/ui/tabs';

interface Step5ConsistencyProps {
  result: ConsistencyCheckResult | null;
  loading: boolean;
  error: string | null;
  confirmedWarnings: Set<string>;
  skipped: boolean;
  currentLevel: 'image' | 'video';
  onToggleWarning: (warning: string) => void;
  onSkip: () => void;
  onSwitchLevel: (level: 'image' | 'video') => void;
  onRecheck: (level: 'image' | 'video') => void;
  onRegenerateProblemShots: (level: 'image' | 'video') => void;
}

const getScoreColor = (score: number): string => {
  if (score >= 80) return 'text-green-400';
  if (score >= 60) return 'text-yellow-400';
  return 'text-red-400';
};

const getScoreBg = (score: number): string => {
  if (score >= 80) return 'from-green-500/20 to-green-500/5 border-green-500/30';
  if (score >= 60) return 'from-yellow-500/20 to-yellow-500/5 border-yellow-500/30';
  return 'from-red-500/20 to-red-500/5 border-red-500/30';
};

const DIMENSION_LABELS: Record<'image' | 'video', Array<{ key: string; label: string; icon: React.ComponentType<{ className?: string }>; color: string }>> = {
  image: [
    { key: 'character', label: '人物一致性', icon: Users, color: 'text-purple-400' },
    { key: 'product', label: '产品版型一致性', icon: ShoppingBag, color: 'text-blue-400' },
    { key: 'script', label: '脚本对版', icon: AlignLeft, color: 'text-green-400' },
    { key: 'quality', label: '图片质量', icon: ImageIconCheck, color: 'text-orange-400' },
  ],
  video: [
    { key: 'character', label: '人物一致性', icon: Users, color: 'text-purple-400' },
    { key: 'product', label: '产品一致性', icon: ShoppingBag, color: 'text-blue-400' },
    { key: 'script', label: '脚本对版', icon: AlignLeft, color: 'text-green-400' },
    { key: 'stability', label: '画面稳定性', icon: Film, color: 'text-orange-400' },
  ],
};

const LEVEL_SUBTITLE: Record<'image' | 'video', string> = {
  image: '检查分镜图片与脚本、产品、人物的一致性',
  video: '检查分镜视频与脚本、分镜图的一致性',
};

const Step5Consistency: React.FC<Step5ConsistencyProps> = ({
  result,
  loading,
  error,
  confirmedWarnings,
  skipped,
  currentLevel,
  onToggleWarning,
  onSkip,
  onSwitchLevel,
  onRecheck,
  onRegenerateProblemShots,
}) => {
  const status = result?.status || 'pending';

  const getStatusLabel = (): string => {
    if (loading) return '检查中';
    if (status === 'failed') return '检查失败';
    if (status !== 'succeeded') return '等待检查';
    if (result?.canSubmit) return '通过';
    return '有警告';
  };

  const getStatusBadgeClass = (): string => {
    if (loading || status === 'running') return 'bg-blue-500/20 text-blue-400 border-blue-500/30';
    if (status === 'failed') return 'bg-red-500/20 text-red-400 border-red-500/30';
    if (status !== 'succeeded') return 'bg-gray-500/20 text-gray-400 border-gray-500/30';
    if (result?.canSubmit) return 'bg-green-500/20 text-green-400 border-green-500/30';
    return 'bg-yellow-500/20 text-yellow-400 border-yellow-500/30';
  };

  const warningItems = result?.warningsToConfirm || [];
  const allWarningsConfirmed = warningItems.length > 0 && warningItems.every((w) => confirmedWarnings.has(w));

  const dimensionCards = result
    ? DIMENSION_LABELS[currentLevel].map((dim) => {
        let score: number = 0;
        if (dim.key === 'character') score = result.characterConsistencyScore;
        else if (dim.key === 'product') score = result.productConsistencyScore;
        else if (dim.key === 'script') score = result.scriptAlignmentScore;
        else if (dim.key === 'quality') score = result.imageQualityScore;
        else if (dim.key === 'stability') score = result.videoConsistencyScore ?? result.imageQualityScore;
        return { label: dim.label, score, icon: dim.icon, color: dim.color };
      })
    : [];

  return (
    <div className="space-y-5">
      {/* 顶部：总分大卡片 */}
      <div className={`bg-gradient-to-br rounded-lg p-6 border ${result ? getScoreBg(result.overallScore) : 'from-muted to-muted/50 border-border'}`}>
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-5">
            <div className="relative w-20 h-20 flex items-center justify-center">
              <svg className="w-20 h-20 -rotate-90" viewBox="0 0 36 36">
                <path
                  d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3"
                  className="text-muted/30"
                />
                <path
                  d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeDasharray={`${result ? result.overallScore : 0}, 100`}
                  className={result ? getScoreColor(result.overallScore) : 'text-muted'}
                />
              </svg>
              <div className="absolute inset-0 flex items-center justify-center">
                <span className={`text-xl font-bold ${result ? getScoreColor(result.overallScore) : 'text-muted-foreground'}`}>
                  {loading ? '...' : result ? Math.round(result.overallScore) : '—'}
                </span>
              </div>
            </div>
            <div>
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-2 mb-0.5">
                  <ShieldCheck className="w-5 h-5 text-primary" />
                  <h3 className="text-lg font-semibold text-foreground">一致性检查</h3>
                </div>
                <p className="text-sm text-muted-foreground">
                  {loading
                    ? currentLevel === 'image'
                      ? '正在进行 AI 分镜图一致性检查，请稍候...'
                      : '正在进行 AI 视频一致性检查，请稍候...'
                    : result
                      ? `共检查 ${result.shotResults.length} 个分镜 · ${LEVEL_SUBTITLE[currentLevel]}`
                      : LEVEL_SUBTITLE[currentLevel]}
                </p>
              </div>
            </div>
          </div>
          <div className="flex flex-col items-end gap-3">
            <Tabs value={currentLevel} onValueChange={(v) => onSwitchLevel(v as 'image' | 'video')}>
              <TabsList>
                <TabsTrigger value="image">分镜图一致性</TabsTrigger>
                <TabsTrigger value="video">视频一致性</TabsTrigger>
              </TabsList>
            </Tabs>
            <div className="flex items-center gap-3">
              <Badge variant="outline" className={`border ${getStatusBadgeClass()}`}>
                {loading && <Loader2 className="w-3 h-3 mr-1 animate-spin" />}
                {getStatusLabel()}
              </Badge>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => onRecheck(currentLevel)}
                disabled={loading}
                className="gap-1.5"
              >
                <RotateCw className="w-3.5 h-3.5" />
                重新检查
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* 加载状态 */}
      {loading && (
        <div className="flex flex-col items-center justify-center py-16 text-muted-foreground gap-3">
          <Loader2 className="w-10 h-10 text-primary animate-spin" />
          <p className="text-sm">
            {currentLevel === 'image' ? 'AI 正在检查分镜图一致性...' : 'AI 正在检查视频一致性...'}
          </p>
          <p className="text-xs">预计 15-30 秒</p>
        </div>
      )}

      {/* 错误状态 */}
      {!loading && error && (
        <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-4 text-center">
          <AlertCircle className="w-8 h-8 text-red-400 mx-auto mb-2" />
          <p className="text-sm text-red-400 mb-2">检查失败</p>
          <p className="text-xs text-muted-foreground mb-3">{error}</p>
          <div className="flex items-center justify-center gap-3">
            <Button size="sm" variant="secondary" onClick={() => onRecheck(currentLevel)} className="gap-1.5">
              <RefreshCw className="w-3.5 h-3.5" />
              重试
            </Button>
            <Button size="sm" variant="outline" onClick={onSkip} disabled={loading} className="gap-1.5">
              跳过自查，继续生成
            </Button>
          </div>
          <p className="text-xs text-yellow-500/80 mt-3 flex items-center justify-center gap-1">
            <AlertTriangle className="w-3 h-3" />
            跳过可能影响视频一致性质量
          </p>
        </div>
      )}

      {/* 检查结果 */}
      {!loading && !error && result && status === 'succeeded' && (
        <>
          {/* 四个维度 */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {dimensionCards.map((dim) => {
              const IconCmp = dim.icon;
              return (
                <div
                  key={dim.label}
                  className="bg-card border border-border rounded-lg p-4"
                >
                  <div className="flex items-center gap-2 mb-2">
                    <IconCmp className={`w-4 h-4 ${dim.color}`} />
                    <span className="text-xs font-medium text-foreground">{dim.label}</span>
                  </div>
                  <div className={`text-2xl font-bold mb-2 ${getScoreColor(dim.score)}`}>
                    {Math.round(dim.score)}
                  </div>
                  <Progress value={dim.score} className="h-1.5" />
                </div>
              );
            })}
          </div>

          {/* 总体问题 */}
          {result.overallIssues && result.overallIssues.length > 0 && (
            <div className="bg-card border border-border rounded-lg p-4">
              <h4 className="text-sm font-semibold text-foreground mb-3 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-yellow-400" />
                总体问题
              </h4>
              <div className="space-y-2">
                {result.overallIssues.map((issue, i: number) => (
                  <div
                    key={i}
                    className={`rounded-md p-3 border ${
                      issue.severity === 'error'
                        ? 'bg-red-500/5 border-red-500/30'
                        : 'bg-yellow-500/5 border-yellow-500/30'
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      {issue.severity === 'error' ? (
                        <AlertCircle className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-yellow-400 flex-shrink-0 mt-0.5" />
                      )}
                      <div className="flex-1 min-w-0">
                        <p className={`text-sm font-medium ${issue.severity === 'error' ? 'text-red-400' : 'text-yellow-400'}`}>
                          {issue.description}
                        </p>
                        {issue.suggestion && (
                          <p className="text-xs text-muted-foreground mt-1">
                            建议：{issue.suggestion}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 逐镜问题清单 */}
          {result.shotResults && result.shotResults.length > 0 && (
            <div className="bg-card border border-border rounded-lg p-4">
              <div className="flex items-center justify-between mb-3">
                <h4 className="text-sm font-semibold text-foreground flex items-center gap-2">
                  <Film className="w-4 h-4 text-primary" />
                  逐镜问题清单
                </h4>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => onRegenerateProblemShots(currentLevel)}
                  disabled={!result.shotResults.some((s) => s.issues.some((i) => i.severity === 'error' && i.source === currentLevel))}
                  className="gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  {currentLevel === 'image' ? '重生成问题分镜图' : '重生成问题分镜视频'}
                </Button>
              </div>
              <div className="space-y-3 max-h-96 overflow-y-auto">
                {result.shotResults
                  .filter((s) => s.issues.length > 0)
                  .map((shot: ConsistencyCheckShotResult) => (
                    <div
                      key={shot.shotIndex}
                      className={`border rounded-md p-3 ${
                        shot.overallScore < 60
                          ? 'border-red-500/60 bg-red-500/5'
                          : 'border-border'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-semibold text-foreground">{shot.shotNo}</span>
                          <Badge
                            variant="outline"
                            className={`text-[10px] border ${
                              shot.overallScore >= 80
                                ? 'border-green-500/30 bg-green-500/10 text-green-400'
                                : shot.overallScore >= 60
                                  ? 'border-yellow-500/30 bg-yellow-500/10 text-yellow-400'
                                  : 'border-red-500/30 bg-red-500/10 text-red-400'
                            }`}
                          >
                            {Math.round(shot.overallScore)} 分
                          </Badge>
                          {shot.needsRegeneration && (
                            <Badge
                              variant="outline"
                              className="text-[10px] border-red-500/50 bg-red-500/10 text-red-400 border"
                            >
                              ⚠ 建议重生成
                            </Badge>
                          )}
                          {(shot.characterScore !== undefined ||
                            shot.productScore !== undefined ||
                            shot.sceneScore !== undefined) && (
                            <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                              {shot.characterScore !== undefined && (
                                <span title="人物得分">
                                  人 <span className={getScoreColor(shot.characterScore)}>{Math.round(shot.characterScore)}</span>
                                </span>
                              )}
                              {shot.productScore !== undefined && (
                                <span title="产品得分">
                                  品 <span className={getScoreColor(shot.productScore)}>{Math.round(shot.productScore)}</span>
                                </span>
                              )}
                              {shot.sceneScore !== undefined && (
                                <span title="场景得分">
                                  景 <span className={getScoreColor(shot.sceneScore)}>{Math.round(shot.sceneScore)}</span>
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                        <span className="text-xs text-muted-foreground">
                          {shot.issues.length} 个问题
                        </span>
                      </div>
                      <div className="space-y-2">
                        {shot.issues.map((issue, j: number) => (
                          <div
                            key={j}
                            className={`text-xs rounded px-2 py-1.5 flex items-start gap-1.5 ${
                              issue.severity === 'error'
                                ? 'bg-red-500/10 text-red-400'
                                : 'bg-yellow-500/10 text-yellow-400'
                            }`}
                          >
                            {issue.severity === 'error' ? (
                              <AlertCircle className="w-3 h-3 flex-shrink-0 mt-0.5" />
                            ) : (
                              <AlertTriangle className="w-3 h-3 flex-shrink-0 mt-0.5" />
                            )}
                            <div>
                              <p className="font-medium">{issue.description}</p>
                              {issue.suggestion && (
                                <p className="opacity-70 mt-0.5">建议：{issue.suggestion}</p>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                {result.shotResults.every((s) => s.issues.length === 0) && (
                  <div className="text-center py-8 text-muted-foreground">
                    <CheckCircle2 className="w-8 h-8 text-green-400 mx-auto mb-2" />
                    <p className="text-sm">所有分镜均无问题</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 警告确认区 */}
          {warningItems.length > 0 && (
            <div className={`rounded-lg p-4 border ${
              result.canSubmit
                ? 'bg-yellow-500/5 border-yellow-500/30'
                : 'bg-red-500/5 border-red-500/30'
            }`}>
              <h4 className="text-sm font-semibold text-foreground mb-3 flex items-center gap-2">
                {result.canSubmit ? (
                  <AlertTriangle className="w-4 h-4 text-yellow-400" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-red-400" />
                )}
                {result.canSubmit ? '需确认的警告' : '严重问题（需确认后才能提交）'}
              </h4>
              <div className="space-y-2">
                {warningItems.map((warning: string, i: number) => (
                  <label
                    key={i}
                    className="flex items-start gap-2 cursor-pointer p-2 rounded-md hover:bg-muted/30"
                  >
                    <Checkbox
                      checked={confirmedWarnings.has(warning)}
                      onCheckedChange={() => onToggleWarning(warning)}
                      className="mt-0.5"
                    />
                    <span className="text-sm text-foreground">{warning}</span>
                  </label>
                ))}
              </div>
              {!result.canSubmit && !allWarningsConfirmed && (
                <p className="text-xs text-red-400 mt-3 flex items-center gap-1.5">
                  <AlertCircle className="w-3 h-3" />
                  请勾选确认所有严重问题后才能进入下一步
                </p>
              )}
            </div>
          )}

          {/* 底部操作 */}
          <div className="flex justify-between items-center pt-2">
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                onClick={() => onRecheck(currentLevel)}
                disabled={loading}
                className="gap-1.5"
              >
                <RotateCw className="w-4 h-4" />
                重新检查
              </Button>
              {!result.canSubmit && warningItems.length === 0 && (
                <>
            <Button variant="outline" onClick={onSkip} disabled={skipped || loading} className="gap-1.5">
                    {skipped ? '已跳过' : '跳过自查，继续生成'}
                  </Button>
                </>
              )}
            </div>
            <div className="flex items-center gap-3">
              {!result.canSubmit && warningItems.length > 0 && allWarningsConfirmed && (
                <Badge variant="outline" className="border-yellow-500/30 bg-yellow-500/10 text-yellow-400">
                  已确认风险，可进入下一步
                </Badge>
              )}
              {result.canSubmit && (
                <Badge variant="outline" className="border-green-500/30 bg-green-500/10 text-green-400">
                  检查通过
                </Badge>
              )}
            </div>
          </div>
        </>
      )}

      {/* 检查失败状态（status === 'failed'） */}
      {!loading && !error && result && status === 'failed' && (
        <div className="flex flex-col items-center justify-center py-16 text-muted-foreground gap-3">
          <div className="w-16 h-16 rounded-full bg-red-500/10 flex items-center justify-center">
            <AlertCircle className="w-8 h-8 text-red-400" />
          </div>
          <p className="text-base font-medium text-foreground">一致性检查失败</p>
          <p className="text-sm text-center max-w-md">
            {result.errorMessage || 'AI 一致性检查未能完成，可能是模型服务暂时不可用。'}
          </p>
          <div className="flex items-center gap-3 mt-2">
            <Button variant="secondary" onClick={() => onRecheck(currentLevel)} className="gap-1.5">
              <RotateCw className="w-4 h-4" />
              重新检查
            </Button>
            <Button variant="outline" onClick={onSkip} disabled={skipped || loading} className="gap-1.5">
              {skipped ? '已跳过' : '跳过自查，继续生成'}
            </Button>
          </div>
          <p className="text-xs text-yellow-500/80 flex items-center gap-1">
            <AlertTriangle className="w-3 h-3" />
            跳过可能影响视频一致性质量
          </p>
        </div>
      )}

      {/* 未开始状态 */}
      {!loading && !error && !result && (
        <div className="flex flex-col items-center justify-center py-16 text-muted-foreground gap-3">
          <div className="w-16 h-16 rounded-full bg-muted flex items-center justify-center">
            <ShieldCheck className="w-8 h-8" />
          </div>
          <p className="text-base font-medium text-foreground">准备开始一致性检查</p>
          <p className="text-sm text-center max-w-md">
            {currentLevel === 'image'
              ? 'AI 将检查所有分镜的人物一致性、产品版型一致性、脚本对版和图片质量'
              : 'AI 将检查所有分镜视频的人物一致性、产品一致性、脚本对版和画面稳定性'}
          </p>
          <Button onClick={() => onRecheck(currentLevel)} disabled={loading} className="gap-2 mt-2">
            {loading ? (
              <><Loader2 className="w-4 h-4 animate-spin" /> 检查中...</>
            ) : (
              <><Play className="w-4 h-4" /> 开始检查</>
            )}
          </Button>
        </div>
      )}
    </div>
  );
};

export default Step5Consistency;
