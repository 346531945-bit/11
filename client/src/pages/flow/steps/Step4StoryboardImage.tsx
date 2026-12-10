import React from 'react';
import {
  Sparkles,
  Play,
  CheckCircle2,
  AlertCircle,
  Loader2,
  RefreshCw,
  Film,
  ImageIcon,
} from 'lucide-react';
import type { ScriptShot } from '@shared/api.interface';
import { Badge } from '@client/src/components/ui/badge';
import { Button } from '@client/src/components/ui/button';
import { Switch } from '@client/src/components/ui/switch';
import Image from '@client/src/components/ui/image';
import { translateShotType } from '@client/src/utils/shot-type-translate';
import {
  SHOT_GEN_STATUS_LABELS,
  shotGenBadgeClass,
} from '../flow-types';
import type { ShotGenState, ShotGenStatus } from '../flow-types';

interface Step4StoryboardImageProps {
  shots: ScriptShot[];
  shotGenStates: Map<number, ShotGenState>;
  autoGenerateStep4: boolean;
  setAutoGenerateStep4: (val: boolean) => void;
  storyboardAutoStarted: boolean;
  onGenerateAllShots: () => void;
  onRetryShot: (shotIndex: number) => void;
  onRegenerateFailed: () => void;
}

const Step4StoryboardImage: React.FC<Step4StoryboardImageProps> = ({
  shots,
  shotGenStates,
  autoGenerateStep4,
  setAutoGenerateStep4,
  storyboardAutoStarted,
  onGenerateAllShots,
  onRetryShot,
  onRegenerateFailed,
}) => {
  const successCount = Array.from(shotGenStates.values()).filter(
    (s: ShotGenState) => s.status === 'succeeded',
  ).length;
  const errorCount = Array.from(shotGenStates.values()).filter(
    (s: ShotGenState) => s.status === 'failed',
  ).length;
  const generatingCount = Array.from(shotGenStates.values()).filter(
    (s: ShotGenState) => s.status === 'generating',
  ).length;
  const pendingCount = shots.length - successCount - errorCount - generatingCount;
  const allDone = shots.length > 0 && successCount + errorCount === shots.length;

  return (
    <div className="space-y-6">
      {/* ===== 自动生成开关 ===== */}
      <div className="flex items-center justify-between px-4 py-3 bg-muted/50 border border-border rounded-lg">
        <div className="flex items-center gap-3">
          <Sparkles className="w-4 h-4 text-primary" />
          <div>
            <span className="text-sm font-medium text-foreground">
              自动生成分镜图
            </span>
            <p className="text-xs text-muted-foreground">
              进入第 4 步时自动开始生成，关闭后需手动点击开始
            </p>
          </div>
        </div>
        <Switch
          checked={autoGenerateStep4}
          onCheckedChange={setAutoGenerateStep4}
        />
      </div>

      {/* 待生成提示（关闭自动生成时显示） */}
      {!autoGenerateStep4 && !storyboardAutoStarted && shots.length > 0 && (
        <div className="flex flex-col items-center justify-center py-8 gap-4 bg-muted/30 border border-dashed border-border rounded-lg">
          <div className="w-14 h-14 rounded-full bg-muted flex items-center justify-center">
            <Play className="w-6 h-6 text-muted-foreground" />
          </div>
          <div className="text-center">
            <p className="text-base font-medium text-foreground mb-1">
              待生成
            </p>
            <p className="text-sm text-muted-foreground">
              共 {shots.length} 个分镜，点击下方按钮开始生成分镜图
            </p>
          </div>
          <Button
            size="lg"
            onClick={onGenerateAllShots}
            className="gap-2 min-w-[200px]"
          >
            <Play className="w-4 h-4" />
            开始生成
          </Button>
        </div>
      )}

      {/* ===== 分镜图部分 ===== */}
      <div>
        {/* 顶部状态栏 */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
          <div className="flex flex-wrap items-center gap-3">
            <Badge variant="outline" className="border-blue-500/30 bg-blue-500/10 text-blue-400">
              共 {shots.length} 镜
            </Badge>
            {successCount > 0 && (
              <Badge variant="outline" className="border-green-500/30 bg-green-500/10 text-green-400 gap-1">
                <CheckCircle2 className="w-3 h-3" />
                成功 {successCount}
              </Badge>
            )}
            {errorCount > 0 && (
              <Badge variant="outline" className="border-red-500/30 bg-red-500/10 text-red-400 gap-1">
                <AlertCircle className="w-3 h-3" />
                失败 {errorCount}
              </Badge>
            )}
            {generatingCount > 0 && (
              <Badge variant="outline" className="border-blue-500/30 bg-blue-500/10 text-blue-400 gap-1">
                <Loader2 className="w-3 h-3 animate-spin" />
                生成中 {generatingCount}
              </Badge>
            )}
            {pendingCount > 0 && !allDone && (
              <Badge variant="outline" className="border-gray-500/30 bg-gray-500/10 text-gray-400">
                等待中 {pendingCount}
              </Badge>
            )}
          </div>
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-2">
              {errorCount > 0 ? (
                <Button
                  size="sm"
                  onClick={onRegenerateFailed}
                  className="gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  重新生成失败项
                </Button>
              ) : null}
              <Button
                size="sm"
                variant={errorCount > 0 ? 'secondary' : 'default'}
                onClick={onGenerateAllShots}
                disabled={shots.length === 0 || (successCount + errorCount === shots.length && errorCount === 0)}
                className="gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {successCount === 0 && generatingCount === 0 && pendingCount > 0
                  ? '一键生成全部'
                  : pendingCount > 0
                    ? '生成未开始分镜'
                    : generatingCount > 0
                      ? '生成中...'
                      : '全部已完成'}
              </Button>
            </div>
          </div>
        </div>

        {allDone && (
          <div className={`rounded-lg px-4 py-2.5 mb-3 text-sm flex items-center gap-2 ${
            errorCount === 0
              ? 'bg-green-500/10 border border-green-500/30 text-green-400'
              : 'bg-yellow-500/10 border border-yellow-500/30 text-yellow-400'
          }`}>
            {errorCount === 0 ? (
              <><CheckCircle2 className="w-4 h-4" /> 全部 {successCount} 张分镜图已生成完成</>
            ) : (
              <><AlertCircle className="w-4 h-4" /> 生成完成：成功 {successCount} 张，失败 {errorCount} 张</>
            )}
          </div>
        )}
      </div>

      {shots.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-muted-foreground gap-2">
          <div className="w-16 h-16 rounded-full bg-muted flex items-center justify-center mb-2">
            <Film className="w-8 h-8" />
          </div>
          <p className="text-base font-medium text-foreground">暂无分镜数据</p>
          <p className="text-sm">请先在第三步选择脚本</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
          {shots.map((shot: ScriptShot, index: number) => {
            const state = shotGenStates.get(index);
            const status: ShotGenStatus = state?.status || 'pending';

            return (
              <div
                key={index}
                className="bg-card border border-border rounded-lg overflow-hidden flex flex-col"
              >
                {/* 图片区域 */}
                <div className="aspect-video bg-muted relative overflow-hidden">
                  {status === 'succeeded' && state?.imageUrl ? (
                    <Image
                      src={state.imageUrl}
                      alt={`${shot.shotNo} 分镜图`}
                      className="w-full h-full object-cover"
                    />
                  ) : status === 'generating' ? (
                    <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-muted to-secondary">
                      <Loader2 className="w-8 h-8 text-primary animate-spin" />
                      <span className="text-xs text-muted-foreground">生成中...</span>
                    </div>
                  ) : status === 'failed' ? (
                    <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-red-500/5 to-muted px-2">
                      <AlertCircle className="w-8 h-8 text-red-400" />
                      <span className="text-xs text-red-400 text-center line-clamp-2">
                        {state?.error || '生成失败'}
                      </span>
                    </div>
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-muted to-secondary">
                      <ImageIcon className="w-8 h-8 text-muted-foreground/50" />
                      <span className="text-xs text-muted-foreground">待生成</span>
                    </div>
                  )}
                  {/* 状态角标 */}
                  <div className="absolute top-2 left-2">
                    <Badge
                      variant="outline"
                      className={`text-[10px] px-1.5 py-0.5 border ${shotGenBadgeClass[status]}`}
                    >
                      {SHOT_GEN_STATUS_LABELS[status]}
                    </Badge>
                  </div>
                </div>

                {/* 信息区域 */}
                <div className="p-2 flex flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-foreground">
                      {shot.shotNo}
                    </span>
                    <span className="text-[10px] px-1.5 py-0.5 bg-muted text-muted-foreground rounded">
                      {translateShotType(shot.shotType) || '—'}
                    </span>
                  </div>
                  <div className="flex flex-col gap-0.5 min-h-[2.8em]">
                    <p className="text-xs text-foreground line-clamp-2">
                      {shot.dialogueOriginal || shot.subtitle || shot.description?.slice(0, 30) || '—'}
                    </p>
                    {shot.dialogueChinese && (
                      <p className="text-[11px] text-muted-foreground line-clamp-1">
                        {shot.dialogueChinese}
                      </p>
                    )}
                  </div>
                  {status === 'succeeded' && (
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1 text-xs text-green-400">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>已生成</span>
                      </div>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="w-5 h-5 text-green-400 hover:text-green-300 hover:bg-green-500/10"
                        onClick={() => onRetryShot(index)}
                        aria-label="重新生成分镜图"
                      >
                        <RefreshCw className="w-3 h-3" />
                      </Button>
                    </div>
                  )}
                  {status === 'failed' && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => onRetryShot(index)}
                      className="w-full h-7 text-xs gap-1"
                    >
                      <RefreshCw className="w-3 h-3" />
                      重试分镜
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default Step4StoryboardImage;
