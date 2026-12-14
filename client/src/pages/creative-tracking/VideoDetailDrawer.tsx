import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { logger } from '@lark-apaas/client-toolkit/logger';
import { getApiErrorMessage } from '@client/src/lib/api-error';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@client/src/components/ui/sheet';
import {
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
} from '@client/src/components/ui/tabs';
import { Badge } from '@client/src/components/ui/badge';
import { Button } from '@client/src/components/ui/button';
import { Skeleton } from '@client/src/components/ui/skeleton';
import { AlertCircle, FileText, ExternalLink, Play, Loader2, RefreshCw } from 'lucide-react';
import {
  creativeTracking,
} from '@client/src/api';
import {
  CREATOR_PLATFORM_LABELS,
  CREATIVE_CONTENT_TYPE_LABELS,
  CREATIVE_ANALYSIS_STATUS_LABELS,
  CREATIVE_SCRIPT_STATUS_LABELS,
} from '@shared/api.interface';
import type { CreativeVideo, CreativeAnalysisStatus, CreativeScriptStatus } from '@shared/api.interface';
import { UniversalLink } from '@lark-apaas/client-toolkit/components/UniversalLink';

interface VideoDetailDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  videoId: string | null;
}

const analysisVariant = (
  status: CreativeAnalysisStatus,
): 'success' | 'destructive' | 'info' | 'muted' | 'warning' => {
  switch (status) {
    case 'succeeded':
      return 'success';
    case 'failed':
      return 'destructive';
    case 'analyzing':
      return 'info';
    case 'pending':
      return 'muted';
    case 'skipped':
      return 'warning';
  }
};

const scriptVariant = (
  status: CreativeScriptStatus,
): 'success' | 'destructive' | 'info' | 'muted' => {
  switch (status) {
    case 'succeeded':
      return 'success';
    case 'failed':
      return 'destructive';
    case 'generating':
      return 'info';
    case 'none':
      return 'muted';
  }
};

const VideoDetailDrawer: React.FC<VideoDetailDrawerProps> = ({
  open,
  onOpenChange,
  videoId,
}) => {
  const queryClient = useQueryClient();

  const { data: video, isLoading, isError } = useQuery({
    queryKey: ['creativeTrackingVideo', videoId],
    queryFn: () => creativeTracking.getVideo(videoId!),
    enabled: !!videoId && open,
  });

  const analyzeMutation = useMutation({
    mutationFn: (id: string) => creativeTracking.analyzeVideo(id),
    onSuccess: () => {
      toast.success('已开始分析');
      void queryClient.invalidateQueries({
        queryKey: ['creativeTrackingVideo', videoId],
      });
      void queryClient.invalidateQueries({
        queryKey: ['creativeTrackingVideos'],
      });
    },
    onError: (error: unknown) => {
      toast.error(getApiErrorMessage(error, '启动分析失败'));
      logger.error('启动视频分析失败', error);
    },
    retry: false,
  });

  if (!videoId) return null;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="sm:max-w-[600px] w-full p-0">
        <div className="flex flex-col h-full">
          <SheetHeader className="p-6 border-b border-border">
            <SheetTitle className="text-lg pr-8 break-words">
              {isLoading ? (
                <Skeleton className="h-6 w-3/4" />
              ) : (
                video?.title || '视频详情'
              )}
            </SheetTitle>
          </SheetHeader>

          {isLoading ? (
            <div className="flex-1 p-6 space-y-4">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-40 w-full" />
              <Skeleton className="h-40 w-full" />
            </div>
          ) : isError || !video ? (
            <div className="flex-1 p-6 flex flex-col items-center justify-center text-center">
              <AlertCircle className="w-10 h-10 text-destructive mb-3" />
              <p className="text-sm text-destructive mb-4">
                加载视频详情失败
              </p>
            </div>
          ) : (
            <VideoDetailContent video={video} onAnalyze={() => analyzeMutation.mutate(video.id)} />
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
};

interface VideoDetailContentProps {
  video: CreativeVideo;
  onAnalyze: () => void;
}

const VideoDetailContent: React.FC<VideoDetailContentProps> = ({
  video,
  onAnalyze,
}) => {
  const structure = video.analysisStructure;
  const hasStructure = structure && Object.keys(structure).length > 0;
  const hasAsr = !video.isVisualOnly && video.asrText && video.asrText.trim().length > 0;

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <Tabs defaultValue="overview" className="flex-1 flex flex-col min-h-0">
        <div className="px-6 border-b border-border">
          <TabsList className="mt-2">
            <TabsTrigger value="overview">概览</TabsTrigger>
            <TabsTrigger value="asr">转写稿</TabsTrigger>
            <TabsTrigger value="structure">拆解结构</TabsTrigger>
            <TabsTrigger value="products">匹配产品</TabsTrigger>
            <TabsTrigger value="scripts">关联脚本</TabsTrigger>
          </TabsList>
        </div>

        <div className="flex-1 overflow-y-auto">
          <TabsContent value="overview" className="p-6 space-y-4 mt-0">
            <div className="grid grid-cols-2 gap-4 text-sm">
              <DetailItem label="平台" value={CREATOR_PLATFORM_LABELS[video.platform]} />
              <DetailItem label="博主" value={video.creatorName || '-'} />
              <DetailItem
                label="类型"
                value={CREATIVE_CONTENT_TYPE_LABELS[video.contentType]}
              />
              <DetailItem
                label="是否纯视觉"
                value={video.isVisualOnly ? '是' : '否'}
              />
              <DetailItem
                label="分析状态"
                value={
                  <Badge variant={analysisVariant(video.analysisStatus)}>
                    {CREATIVE_ANALYSIS_STATUS_LABELS[video.analysisStatus]}
                  </Badge>
                }
              />
              <DetailItem
                label="脚本状态"
                value={
                  <Badge variant={scriptVariant(video.scriptStatus)}>
                    {CREATIVE_SCRIPT_STATUS_LABELS[video.scriptStatus]}
                  </Badge>
                }
              />
              <DetailItem
                label="批次日期"
                value={video.batchDate || '-'}
              />
              <DetailItem
                label="重试次数"
                value={String(video.retryCount || 0)}
              />
            </div>

            {video.videoUrl && (
              <div>
                <UniversalLink
                  to={video.videoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline"
                >
                  <ExternalLink className="w-4 h-4" />
                  查看原视频
                </UniversalLink>
              </div>
            )}

            <div>
              <div className="text-xs text-muted-foreground mb-1.5">
                创意摘要
              </div>
              <div className="text-sm text-foreground bg-muted/40 rounded-md p-3 leading-relaxed">
                {video.creativeSummary || '暂无摘要'}
              </div>
            </div>

            {video.errorMessage && (
              <div className="border border-destructive/30 bg-destructive/5 rounded-md p-3">
                <div className="text-xs text-destructive font-medium mb-1 flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5" />
                  错误信息
                </div>
                <div className="text-sm text-destructive break-words">
                  {video.errorMessage}
                </div>
              </div>
            )}

            {(video.analysisStatus === 'pending' ||
              video.analysisStatus === 'failed') && (
              <Button onClick={onAnalyze} className="mt-2">
                <Play className="w-4 h-4 mr-2" />
                {video.analysisStatus === 'failed' ? '重新分析' : '开始分析'}
              </Button>
            )}
          </TabsContent>

          <TabsContent value="asr" className="p-6 mt-0">
            {!hasAsr ? (
              <div className="text-center py-12 text-sm text-muted-foreground">
                本视频无音轨，为纯视觉分析
              </div>
            ) : (
              <pre className="text-sm font-mono leading-relaxed whitespace-pre-wrap bg-muted/30 rounded-md p-4 text-foreground">
                {video.asrText}
              </pre>
            )}
          </TabsContent>

          <TabsContent value="structure" className="p-6 space-y-5 mt-0">
            {!hasStructure ? (
              <div className="text-center py-12 text-sm text-muted-foreground">
                分析尚未完成，暂无拆解结构
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-4 text-sm">
                  <DetailItem label="钩子类型" value={structure.hookType || '-'} />
                  <DetailItem label="整体结构" value={structure.overallStructure || '-'} />
                  <DetailItem label="节奏" value={structure.pacing || '-'} />
                  <DetailItem label="镜头语言" value={structure.lensLanguage || '-'} />
                  <DetailItem label="分镜数" value={structure.shotCount || '-'} />
                  <DetailItem label="转场风格" value={structure.transitionStyle || '-'} />
                  <DetailItem label="BGM 风格" value={structure.bgmStyle || '-'} />
                  <DetailItem label="目标市场" value={structure.targetMarket || '-'} />
                </div>

                <div>
                  <div className="text-xs text-muted-foreground mb-1.5">
                    创意亮点 / 卖点
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {structure.sellingPoints && structure.sellingPoints.length > 0 ? (
                      structure.sellingPoints.map((p, i) => (
                        <Badge key={i} variant="secondary">
                          {p}
                        </Badge>
                      ))
                    ) : (
                      <span className="text-sm text-muted-foreground">-</span>
                    )}
                  </div>
                </div>

                <div>
                  <div className="text-xs text-muted-foreground mb-1.5">
                    关键时间点
                  </div>
                  <div className="text-sm text-foreground">
                    {structure.keyMoments && structure.keyMoments.length > 0
                      ? structure.keyMoments.join(' / ')
                      : '-'}
                  </div>
                </div>

                {structure.shots && structure.shots.length > 0 && (
                  <div>
                    <div className="text-xs text-muted-foreground mb-2">
                      分镜列表（{structure.shots.length} 镜）
                    </div>
                    <div className="border border-border rounded-md overflow-hidden">
                      <table className="w-full text-xs">
                        <thead className="bg-muted/50 text-muted-foreground">
                          <tr>
                            <th className="text-left font-medium px-2 py-2 w-12">
                              镜号
                            </th>
                            <th className="text-left font-medium px-2 py-2">
                              画面描述
                            </th>
                            <th className="text-left font-medium px-2 py-2">
                              台词
                            </th>
                            <th className="text-left font-medium px-2 py-2">
                              字幕
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {structure.shots.map((shot, i) => (
                            <tr key={i}>
                              <td className="px-2 py-2 font-mono text-muted-foreground">
                                {shot.shotNo}
                              </td>
                              <td className="px-2 py-2 max-w-[180px] line-clamp-2">
                                {shot.description}
                              </td>
                              <td className="px-2 py-2 max-w-[160px] line-clamp-2">
                                {shot.dialogueOriginal || '-'}
                              </td>
                              <td className="px-2 py-2 max-w-[160px] line-clamp-2">
                                {shot.subtitle || '-'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </>
            )}
          </TabsContent>

          <TabsContent value="products" className="p-6 mt-0">
            {!video.matchedProducts || video.matchedProducts.length === 0 ? (
              <div className="text-center py-12 text-sm text-muted-foreground">
                暂无匹配产品
              </div>
            ) : (
              <div className="space-y-3">
                {video.matchedProducts.map((p, i) => (
                  <div
                    key={i}
                    className="border border-border rounded-md p-3 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="font-medium text-sm">{p.productName}</div>
                      <Badge variant="info">{p.matchScore} 分</Badge>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground">
                      <div>货号：{p.productCode}</div>
                      <div>品类：{p.category || '-'}</div>
                    </div>
                    {p.matchReasons?.overall && (
                      <div className="text-xs text-muted-foreground pt-1 border-t border-border">
                        匹配原因：{p.matchReasons.overall}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </TabsContent>

          <TabsContent value="scripts" className="p-6 mt-0">
            {video.generatedScriptIds && video.generatedScriptIds.length > 0 ? (
              <div className="space-y-2">
                {video.generatedScriptIds.map((id) => (
                  <Link
                    key={id}
                    to={`/scripts-v2/${id}`}
                    className="block border border-border rounded-md p-3 hover:border-primary/40 hover:bg-muted/30 transition-colors"
                  >
                    <div className="flex items-center justify-between">
                      <div className="text-sm font-medium">
                        脚本 #{id.slice(0, 8)}
                      </div>
                      <ExternalLink className="w-4 h-4 text-muted-foreground" />
                    </div>
                  </Link>
                ))}
              </div>
            ) : video.scriptStatus === 'generating' ? (
              <div className="text-center py-12 space-y-3">
                <Loader2 className="w-10 h-10 text-primary mx-auto animate-spin" />
                <p className="text-sm font-medium">脚本生成中...</p>
                <p className="text-xs text-muted-foreground">AI 正在基于视频结构为匹配产品创作中文脚本</p>
              </div>
            ) : video.scriptStatus === 'failed' ? (
              <div className="text-center py-12 space-y-3">
                <AlertCircle className="w-10 h-10 text-destructive mx-auto" />
                <p className="text-sm font-medium">脚本生成失败</p>
                <p className="text-xs text-muted-foreground max-w-md mx-auto">
                  {video.errorMessage || '未知错误'}
                </p>
                <Button onClick={onAnalyze} variant="outline" size="sm">
                  <RefreshCw className="w-4 h-4 mr-2" />
                  重新分析
                </Button>
              </div>
            ) : video.analysisStatus === 'succeeded' && video.scriptStatus === 'none' ? (
              <div className="text-center py-12 space-y-3">
                <AlertCircle className="w-10 h-10 text-amber-500 mx-auto" />
                <p className="text-sm font-medium">未匹配到合适产品</p>
                <p className="text-xs text-muted-foreground max-w-md mx-auto">
                  视频分析已完成，但当前产品库中未找到与该视频类目、卖点、目标市场匹配度达标的产品（最低 40 分），因此未自动生成脚本。请先在产品库中添加相关产品后重试。
                </p>
                <Button onClick={onAnalyze} variant="outline" size="sm">
                  <RefreshCw className="w-4 h-4 mr-2" />
                  重新分析
                </Button>
              </div>
            ) : (
              <div className="text-center py-12">
                <FileText className="w-10 h-10 text-muted-foreground mx-auto mb-3 opacity-50" />
                <p className="text-sm text-muted-foreground mb-4">
                  脚本尚未生成
                </p>
                <Button onClick={onAnalyze} variant="secondary">
                  <Play className="w-4 h-4 mr-2" />
                  触发分析（含脚本生成）
                </Button>
                <p className="text-xs text-muted-foreground mt-3">
                  脚本生成会在分析成功且匹配到产品后自动触发
                </p>
              </div>
            )}
          </TabsContent>
        </div>
      </Tabs>
    </div>
  );
};

const DetailItem: React.FC<{ label: string; value: React.ReactNode }> = ({
  label,
  value,
}) => (
  <div>
    <div className="text-xs text-muted-foreground mb-1">{label}</div>
    <div className="text-sm text-foreground">{value}</div>
  </div>
);

export default VideoDetailDrawer;
