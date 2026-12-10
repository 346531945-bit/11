import React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Sparkles,
  Coins,
  FileText,
  Package2,
  User,
  Film,
  AlertTriangle,
} from 'lucide-react';
import type { Product, Script, Character, GenerateCharacterResponse, ConsistencyCheckResult, VideoModelOption } from '@shared/api.interface';
import { Button } from '@client/src/components/ui/button';
import { Checkbox } from '@client/src/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@client/src/components/ui/select';
import { getVideoModelDurationTiers } from '@client/src/api/video-tasks';
import {
  DURATION_OPTIONS,
  RESOLUTION_OPTIONS,
  ASPECT_RATIO_OPTIONS,
} from '../flow-types';

interface Step7FinalVideoProps {
  taskModel: string;
  setTaskModel: (val: string, providerId?: string) => void;
  taskDuration: string;
  setTaskDuration: (val: string) => void;
  taskResolution: string;
  setTaskResolution: (val: string) => void;
  taskAspectRatio: string;
  setTaskAspectRatio: (val: string) => void;
  modelOptions: VideoModelOption[];
  estimateData: { estimatedPoints: number } | undefined;
  estimateLoading: boolean;
  selectedProduct: Product | null;
  selectedScript: Script | null;
  selectedCharacter: Character | null;
  autoGenerateCharacter: boolean;
  generatedCharacter: GenerateCharacterResponse | null;
  consistencyResult: ConsistencyCheckResult | null;
  confirmSubmitRisk: boolean;
  setConfirmSubmitRisk: (val: boolean) => void;
  onSubmitTask: () => void;
  onSubmitFinalVideo: () => void;
  submittingTask: boolean;
  submittingFinalVideo: boolean;
}

const Step7FinalVideo: React.FC<Step7FinalVideoProps> = ({
  taskModel,
  setTaskModel,
  taskDuration,
  setTaskDuration,
  taskResolution,
  setTaskResolution,
  taskAspectRatio,
  setTaskAspectRatio,
  modelOptions,
  estimateData,
  estimateLoading,
  selectedProduct,
  selectedScript,
  selectedCharacter,
  autoGenerateCharacter,
  generatedCharacter,
  consistencyResult,
  confirmSubmitRisk,
  setConfirmSubmitRisk,
  onSubmitTask,
  onSubmitFinalVideo,
  submittingTask,
  submittingFinalVideo,
}) => {
  const characterDisplay = autoGenerateCharacter
    ? generatedCharacter?.characterName
      ? `${generatedCharacter.characterName}（AI 生成）`
      : 'AI 自动生成'
    : selectedCharacter?.name || '—';

  const canSubmitRisk = consistencyResult && !consistencyResult.canSubmit && !confirmSubmitRisk;
  const taskDisabled =
    submittingTask ||
    submittingFinalVideo ||
    !selectedProduct ||
    canSubmitRisk;
  const finalDisabled =
    submittingTask ||
    submittingFinalVideo ||
    !selectedScript ||
    canSubmitRisk;

  // 根据所选模型动态获取时长档位
  const selectedModelDisplayName: string | undefined = modelOptions.find(
    (m: VideoModelOption) => m.model === taskModel,
  )?.displayName;

  const { data: durationTiersData } = useQuery({
    queryKey: ['video-model-duration-tiers', taskModel, selectedModelDisplayName],
    queryFn: () => getVideoModelDurationTiers(taskModel, selectedModelDisplayName),
    enabled: !!taskModel,
    staleTime: 300_000,
  });

  // 过滤后的时长选项：只显示模型支持的档位（从 DURATION_OPTIONS 中过滤）
  const filteredDurationOptions = (() => {
    const tiers = durationTiersData?.tiers;
    if (!tiers || tiers.length === 0) return [...DURATION_OPTIONS];
    const supportedSet = new Set(tiers.map((t: number) => `${t}s`));
    return DURATION_OPTIONS.filter((d: string) => supportedSet.has(d));
  })();

  // 模型切换时：若当前时长不在支持列表，自动调整到最接近且不超过的档位
  React.useEffect(() => {
    if (!taskModel || !durationTiersData?.tiers || durationTiersData.tiers.length === 0) return;
    const currentNum = parseInt(taskDuration, 10);
    if (Number.isNaN(currentNum)) return;
    const supported = durationTiersData.tiers;
    // 当前值（去掉 s 后的数字）是否在支持列表中
    const currentInList = supported.includes(currentNum);
    if (!currentInList) {
      // 找最接近的 DURATION_OPTIONS 档位（降序找第一个 <= supported max 的）
      const maxSupported = Math.max(...supported);
      const allOpts = [...DURATION_OPTIONS].sort(
        (a: string, b: string) => parseInt(b, 10) - parseInt(a, 10),
      );
      const best = allOpts.find((d: string) => parseInt(d, 10) <= maxSupported);
      if (best) {
        setTaskDuration(best);
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [taskModel, durationTiersData?.tiers]);

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      {/* 视频参数配置 */}
      <div className="bg-card border border-border rounded-lg p-5">
        <div className="flex items-center gap-2 mb-4">
          <Sparkles className="w-4 h-4 text-primary" />
          <h3 className="text-base font-semibold text-foreground">视频参数配置</h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">模型选择</label>
            <Select value={taskModel} onValueChange={(val) => {
              const opt = modelOptions.find((m) => m.model === val);
              setTaskModel(val, opt?.providerId);
            }}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="选择模型">
                  {(modelOptions.find((m) => m.model === taskModel)?.displayName || taskModel) as string}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {modelOptions.map((m: VideoModelOption) => (
                  <SelectItem key={m.model} value={m.model}>
                    <div className="flex flex-col gap-0.5 py-0.5">
                      <span className="text-sm font-medium">
                        {m.displayName || m.model}
                      </span>
                      <div className="flex items-center gap-1.5 text-xs text-muted-foreground font-mono">
                        <span>{m.model}</span>
                        {m.providerName && (
                          <>
                            <span className="text-border">·</span>
                            <span>{m.providerName}</span>
                          </>
                        )}
                        {m.isPrimary && (
                          <span className="text-primary">主</span>
                        )}
                      </div>
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">时长</label>
            <Select value={taskDuration} onValueChange={setTaskDuration}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="选择时长" />
              </SelectTrigger>
              <SelectContent>
                {filteredDurationOptions.map((d: string) => (
                  <SelectItem key={d} value={d}>
                    {d}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">分辨率</label>
            <Select value={taskResolution} onValueChange={setTaskResolution}>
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
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">比例</label>
            <Select value={taskAspectRatio} onValueChange={setTaskAspectRatio}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="选择比例" />
              </SelectTrigger>
              <SelectContent>
                {ASPECT_RATIO_OPTIONS.map((a: string) => (
                  <SelectItem key={a} value={a}>
                    {a}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="mt-4 pt-4 border-t border-border flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Coins className="w-4 h-4" />
            <span>预计积分</span>
          </div>
          <div className="text-lg font-bold text-primary">
            {estimateLoading || !estimateData
              ? '计算中...'
              : `${estimateData.estimatedPoints.toLocaleString()} 积分`}
          </div>
        </div>
      </div>

      {/* 任务信息 */}
      <div className="bg-card border border-border rounded-lg p-5">
        <div className="flex items-center gap-2 mb-4">
          <FileText className="w-4 h-4 text-primary" />
          <h3 className="text-base font-semibold text-foreground">任务信息</h3>
        </div>
        <div className="space-y-3">
          <div className="flex items-center gap-3 text-sm">
            <Package2 className="w-4 h-4 text-muted-foreground flex-shrink-0" />
            <span className="text-muted-foreground w-20 flex-shrink-0">关联产品</span>
            <span className="text-foreground font-medium truncate">
              {selectedProduct ? `${selectedProduct.name}（${selectedProduct.code}）` : '—'}
            </span>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <FileText className="w-4 h-4 text-muted-foreground flex-shrink-0" />
            <span className="text-muted-foreground w-20 flex-shrink-0">关联脚本</span>
            <span className="text-foreground font-medium truncate">
              {selectedScript ? `${selectedScript.code}（${selectedScript.source}）` : '—'}
            </span>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <User className="w-4 h-4 text-muted-foreground flex-shrink-0" />
            <span className="text-muted-foreground w-20 flex-shrink-0">关联人物</span>
            <span className="text-foreground font-medium truncate">{characterDisplay}</span>
          </div>
        </div>
      </div>

      {/* 提交前预检警告 */}
      {consistencyResult && !consistencyResult.canSubmit && (
        <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-4">
          <div className="flex items-start gap-3 mb-3">
            <AlertTriangle className="w-5 h-5 text-red-400 flex-shrink-0 mt-0.5" />
            <div>
              <h4 className="text-sm font-semibold text-red-400 mb-1">存在严重问题</h4>
              <p className="text-xs text-muted-foreground">
                一致性检查发现视频存在严重质量问题，可能影响最终成片效果。建议先回到上一步修复问题后再提交。
              </p>
              {consistencyResult.overallIssues && consistencyResult.overallIssues.length > 0 && (
                <ul className="mt-2 space-y-1">
                  {consistencyResult.overallIssues.slice(0, 3).map((issue, i: number) => (
                    <li key={i} className="text-xs text-red-400/80 flex items-start gap-1.5">
                      <span className="text-red-400">•</span>
                      <span>{issue.description}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
          <label className="flex items-start gap-2 cursor-pointer p-2 rounded-md hover:bg-red-500/5">
            <Checkbox
              checked={confirmSubmitRisk}
              onCheckedChange={(checked) => setConfirmSubmitRisk(checked === true)}
              className="mt-0.5"
            />
            <span className="text-sm text-foreground">
              我已知晓上述风险，确认继续提交任务
            </span>
          </label>
        </div>
      )}

      {/* 操作按钮区 */}
      <div className="space-y-4 pt-2">
        <div className="text-center">
          <p className="text-xs text-muted-foreground mb-3">
            选择生成方式：单镜头分镜视频，或直接合成完整成片
          </p>
        </div>
        <div className="flex flex-col sm:flex-row justify-center gap-3">
          <Button
            size="lg"
            variant="secondary"
            onClick={onSubmitTask}
            disabled={taskDisabled}
            className="min-w-[200px]"
          >
            {submittingTask ? (
              <>
                <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
                提交中...
              </>
            ) : (
              '生成单镜头视频'
            )}
          </Button>
          <Button
            size="lg"
            onClick={onSubmitFinalVideo}
            disabled={finalDisabled}
            className="min-w-[200px] gap-2"
          >
            <Film className="w-4 h-4" />
            {submittingFinalVideo ? (
              <>
                <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
                合成中...
              </>
            ) : (
              '一键合成成片'
            )}
          </Button>
        </div>
      </div>
    </div>
  );
};

export default Step7FinalVideo;
