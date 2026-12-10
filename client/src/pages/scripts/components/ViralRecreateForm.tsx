import React from 'react';
import { Upload, Sparkles, Plus, X, ChevronRight } from 'lucide-react';
import { toast } from 'sonner';
import SectionTitle from '@client/src/components/ui/SectionTitle';
import Tag from '@client/src/components/ui/Tag';
import Image from '@client/src/components/ui/image';
import {
  VIRAL_REC_STAGE_LABELS,
  VIRAL_REC_STAGES,
  MARKETS,
  MARKET_LABELS,
} from '@shared/api.interface';
import type {
  Product,
  VideoAnalysisStructure,
  MatchedProduct,
  ViralRecreationTask,
  ViralRecStage,
  BatchGenerateScriptItem,
  GenerateScriptResponse,
  ScriptShot,
  MasterStructure,
  Localization,
} from '@shared/api.interface';
import { inputClass, labelClass, selectClass } from '../scripts-types';
import { ShotEditorRow } from './AIGenerateForm';

export interface ViralRecreateFormProps {
  // 视频上传相关
  videoUrlInput: string;
  onVideoUrlChange: (val: string) => void;
  videoFile: File | null;
  videoPreviewUrl: string;
  videoUploading: boolean;
  videoUploadProgress: number;
  videoDuration: number;
  viralTaskError: string;
  viralTask: ViralRecreationTask | null;
  fileInputRef: React.RefObject<HTMLInputElement>;
  onVideoFileChange: (e: React.ChangeEvent<HTMLInputElement>) => void;

  // 分析结果
  videoAnalysisResult: VideoAnalysisStructure | null;
  matchedProducts: MatchedProduct[];
  recommendedSelectedIds: string[];
  onToggleRecommendedProduct: (productId: string) => void;
  onAddAllRecommended: () => void;
  onRemoveAllRecommended: () => void;

  // 生成后：批量脚本列表
  batchGeneratedItems: BatchGenerateScriptItem[];
  expandedBatchProductIds: Set<string>;
  batchSaving: boolean;
  batchSaveProgress: number;
  categories: Array<{ id: string; name: string }>;
  categoriesLoading: boolean;
  onToggleBatchItemExpand: (productId: string) => void;
  onUpdateBatchItemScript: <K extends keyof GenerateScriptResponse>(
    productId: string,
    key: K,
    value: GenerateScriptResponse[K],
  ) => void;
  onUpdateBatchItemMasterStructure: <K extends keyof MasterStructure>(
    productId: string,
    key: K,
    value: MasterStructure[K],
  ) => void;
  onUpdateBatchItemLocalization: <K extends keyof Localization>(
    productId: string,
    key: K,
    value: Localization[K],
  ) => void;
  onUpdateBatchItemShot: (
    productId: string,
    index: number,
    key: keyof ScriptShot,
    value: string,
  ) => void;
  onAddBatchItemShot: (productId: string) => void;
  onRemoveBatchItemShot: (productId: string, index: number) => void;
  onSaveSingleBatchItem: (productId: string) => void;
  onBatchSaveAll: () => void;
}

const ViralRecreateForm: React.FC<ViralRecreateFormProps> = ({
  videoUrlInput,
  onVideoUrlChange,
  videoFile,
  videoPreviewUrl,
  videoUploading,
  videoUploadProgress,
  videoDuration,
  viralTaskError,
  viralTask,
  fileInputRef,
  onVideoFileChange,
  videoAnalysisResult,
  matchedProducts,
  recommendedSelectedIds,
  onToggleRecommendedProduct,
  onAddAllRecommended,
  onRemoveAllRecommended,
  batchGeneratedItems,
  expandedBatchProductIds,
  batchSaving,
  batchSaveProgress,
  categories,
  categoriesLoading,
  onToggleBatchItemExpand,
  onUpdateBatchItemScript,
  onUpdateBatchItemMasterStructure,
  onUpdateBatchItemLocalization,
  onUpdateBatchItemShot,
  onAddBatchItemShot,
  onRemoveBatchItemShot,
  onSaveSingleBatchItem,
  onBatchSaveAll,
}) => {
  const isAnalyzing = viralTask?.status === 'running' || viralTask?.status === 'pending';
  const hasResult = viralTask?.status === 'succeeded';
  const showProducts = hasResult || matchedProducts.length > 0;
  const showScripts = batchGeneratedItems.length > 0;

  return (
    <>
      {/* 参考视频 */}
      <div>
        <SectionTitle>
          <span className="inline-flex items-center gap-2">
            参考视频
          </span>
        </SectionTitle>
        <p className="text-xs text-muted-foreground mb-3">
          上传视频或粘贴链接，系统将自动完成分析、匹配产品并生成脚本
        </p>
        <div className="space-y-3">
          {/* 本地视频上传 */}
          <div>
            <label className={labelClass}>本地视频</label>
            <input
              ref={fileInputRef}
              type="file"
              accept="video/*"
              onChange={onVideoFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className={`w-full flex items-center justify-center gap-2 px-4 py-3 border-2 border-dashed border-border rounded-md text-sm text-muted-foreground hover:border-primary hover:text-primary transition-colors`}
            >
              <Upload className="w-4 h-4" />
              {videoFile
                ? `已选择：${videoFile.name}`
                : '点击选择本地视频文件'}
            </button>
            {videoFile && (
              <div className="mt-2 text-xs text-muted-foreground flex flex-wrap gap-x-4 gap-y-1">
                <span>大小：{(videoFile.size / 1024 / 1024).toFixed(1)} MB</span>
                {videoDuration > 0 && <span>时长：{videoDuration.toFixed(1)} 秒</span>}
                {videoDuration > 60 && (
                  <span className="text-yellow-600">超过 60 秒，处理时间可能较长</span>
                )}
              </div>
            )}
            {videoUploading && (
              <div className="mt-3 space-y-1">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>上传中...</span>
                  <span>{videoUploadProgress}%</span>
                </div>
                <div className="w-full h-1.5 bg-border rounded-full overflow-hidden">
                  <div
                    className="h-full bg-primary transition-all duration-300 rounded-full"
                    style={{ width: `${videoUploadProgress}%` }}
                  />
                </div>
              </div>
            )}
            {videoPreviewUrl && (
              <div className="mt-3">
                <video
                  src={videoPreviewUrl}
                  controls
                  className="w-full max-h-48 rounded-md border border-border bg-black"
                />
              </div>
            )}
          </div>

          {/* 视频链接输入 */}
          <div>
            <label className={labelClass}>视频链接</label>
            <input
              type="text"
              value={videoUrlInput}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                onVideoUrlChange(e.target.value)
              }
              className={inputClass}
              placeholder="粘贴视频 URL，如 https://..."
            />
          </div>

          {/* 错误提示 */}
          {viralTaskError && (
            <div className="text-sm text-red-400 bg-red-500/10 border border-red-500/30 rounded-md px-3 py-2">
              {viralTaskError}
            </div>
          )}

          {/* 分析进度卡片 */}
          {viralTask && viralTask.id && (viralTask.status === 'running' || viralTask.status === 'pending') && (
            <div className={`mt-4 p-4 border rounded-md space-y-3 ${
              'bg-primary/5 border-primary/20'
            }`}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                  <div className="w-4 h-4 rounded-full border-2 border-primary border-t-transparent animate-spin" />
                  {viralTask.status === 'pending'
                    ? '任务准备中，稍候片刻...'
                    : '正在分析爆款视频，稍候片刻...'}
                </div>
                <span className="text-xs text-muted-foreground">
                  {viralTask.stageProgress}%
                </span>
              </div>
              <div className="w-full h-1.5 bg-muted rounded-full overflow-hidden">
                <div
                  className="h-full bg-primary rounded-full transition-all duration-500"
                  style={{ width: `${viralTask.stageProgress}%` }}
                />
              </div>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-2 pt-1">
                {VIRAL_REC_STAGES.map((stage: ViralRecStage, idx: number) => {
                  const currentIdx = VIRAL_REC_STAGES.indexOf(viralTask.currentStage);
                  const isDone = currentIdx > idx || viralTask.stageProgress >= 100;
                  const isCurrent = currentIdx === idx;
                  const label = VIRAL_REC_STAGE_LABELS[stage];
                  return (
                    <div
                      key={stage}
                      className={`flex items-center gap-1.5 text-xs px-2 py-1 rounded ${
                        isDone
                          ? 'text-green-600 bg-green-500/10'
                          : isCurrent
                          ? 'text-primary bg-primary/10 font-medium'
                          : 'text-muted-foreground bg-muted/50'
                      }`}
                    >
                      {isDone ? (
                        <span className="text-xs">✓</span>
                      ) : isCurrent ? (
                        <div className="w-2 h-2 rounded-full bg-primary animate-pulse" />
                      ) : (
                        <span className="w-3 text-center text-muted-foreground/60">
                          {idx + 1}
                        </span>
                      )}
                      <span className="truncate">{label}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 失败提示 */}
          {viralTask && viralTask.status === 'failed' && (
            <div className="mt-4 p-4 border rounded-md bg-red-500/5 border-red-500/20">
              <div className="flex items-center gap-2 text-sm font-medium text-red-500">
                <span>✕</span>
                分析失败
              </div>
              {viralTask.errorMessage && (
                <p className="text-xs text-muted-foreground mt-2">{viralTask.errorMessage}</p>
              )}
            </div>
          )}

          {/* 分析结果展示 */}
          {hasResult && videoAnalysisResult && (
            <div className="mt-4 p-4 bg-green-500/10 border border-green-500/30 rounded-md space-y-3">
              <div className="flex items-center gap-2 text-sm font-medium text-green-600">
                <Sparkles className="w-4 h-4" />
                爆款视频分析完成
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="text-muted-foreground">钩子类型：</span>
                  <span className="text-foreground">{videoAnalysisResult.hookType}</span>
                </div>
                <div>
                  <span className="text-muted-foreground">镜头数量：</span>
                  <span className="text-foreground">{videoAnalysisResult.shotCount} 个镜头</span>
                </div>
                <div>
                  <span className="text-muted-foreground">整体节奏：</span>
                  <span className="text-foreground">{videoAnalysisResult.pacing}</span>
                </div>
                <div>
                  <span className="text-muted-foreground">转场风格：</span>
                  <span className="text-foreground">{videoAnalysisResult.transitionStyle}</span>
                </div>
                <div className="md:col-span-2">
                  <span className="text-muted-foreground">镜头语言：</span>
                  <span className="text-foreground">{videoAnalysisResult.lensLanguage}</span>
                </div>
                <div className="md:col-span-2">
                  <span className="text-muted-foreground">口播风格：</span>
                  <span className="text-foreground">{videoAnalysisResult.dialogueStyle}</span>
                </div>
                <div className="md:col-span-2">
                  <span className="text-muted-foreground">整体结构：</span>
                  <p className="text-foreground mt-1 leading-relaxed">{videoAnalysisResult.overallStructure}</p>
                </div>
                {videoAnalysisResult.sellingPoints && videoAnalysisResult.sellingPoints.length > 0 && (
                  <div className="md:col-span-2">
                    <span className="text-muted-foreground">卖点顺序：</span>
                    <ol className="list-decimal list-inside text-foreground mt-1 space-y-0.5">
                      {videoAnalysisResult.sellingPoints.map((sp: string, i: number) => (
                        <li key={i}>{sp}</li>
                      ))}
                    </ol>
                  </div>
                )}
                {videoAnalysisResult.keyMoments && videoAnalysisResult.keyMoments.length > 0 && (
                  <div className="md:col-span-2">
                    <span className="text-muted-foreground">关键记忆点：</span>
                    <ul className="list-disc list-inside text-foreground mt-1 space-y-0.5">
                      {videoAnalysisResult.keyMoments.map((m: string, i: number) => (
                        <li key={i}>{m}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {(videoAnalysisResult.narrationOriginal || videoAnalysisResult.narrationChinese || videoAnalysisResult.asrResult) && (
                  <div className="md:col-span-2 pt-2 border-t border-border/50">
                    <div className="text-sm font-medium text-foreground mb-2 flex items-center gap-2">
                      <svg className="w-4 h-4 text-green-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <polygon points="23 7 16 12 23 17 23 7" />
                        <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
                      </svg>
                      口播转写稿
                      {videoAnalysisResult.asrResult?.language && (
                        <span className="text-xs text-muted-foreground font-normal">
                          检测语言：{videoAnalysisResult.asrResult.language}
                        </span>
                      )}
                    </div>
                    {videoAnalysisResult.narrationOriginal && (
                      <div className="mb-2">
                        <span className="text-xs text-muted-foreground">原文：</span>
                        <p className="text-xs text-foreground mt-1 leading-relaxed whitespace-pre-wrap bg-background/50 p-2 rounded border border-border/50">
                          {videoAnalysisResult.narrationOriginal}
                        </p>
                      </div>
                    )}
                    {videoAnalysisResult.narrationChinese && (
                      <div>
                        <span className="text-xs text-muted-foreground">中文对照：</span>
                        <p className="text-xs text-foreground mt-1 leading-relaxed whitespace-pre-wrap bg-background/50 p-2 rounded border border-border/50">
                          {videoAnalysisResult.narrationChinese}
                        </p>
                      </div>
                    )}
                    {videoAnalysisResult.asrResult?.segments && videoAnalysisResult.asrResult.segments.length > 1 && (
                      <div className="mt-2">
                        <span className="text-xs text-muted-foreground">分时段口播：</span>
                        <div className="mt-1 space-y-1 max-h-40 overflow-y-auto bg-background/50 p-2 rounded border border-border/50">
                          {videoAnalysisResult.asrResult.segments.map((seg, idx) => (
                            <div key={idx} className="text-xs flex gap-2">
                              <span className="text-muted-foreground font-mono shrink-0">
                                [{seg.start.toFixed(1)}s]
                              </span>
                              <span className="text-foreground">{seg.text}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 匹配产品（分析中 loading / 完成后展示） */}
      {(isAnalyzing || showProducts) && (
        <div>
          <SectionTitle>
            <span className="inline-flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-gradient-to-br from-pink-500 to-purple-500 text-white text-xs inline-flex items-center justify-center">
                <Sparkles className="w-3 h-3" />
              </span>
              匹配产品（自动推荐 Top3）
              {showProducts && (
                <span className="text-xs text-muted-foreground font-normal">
                  {matchedProducts.length > 0
                    ? `共匹配 ${matchedProducts.length} 个，默认选中前 3 个`
                    : '暂无匹配'}
                </span>
              )}
              {isAnalyzing && (
                <span className="text-xs text-muted-foreground font-normal">
                  匹配中...
                </span>
              )}
            </span>
            {matchedProducts.length > 0 && (
              <span className="flex items-center gap-2">
                {recommendedSelectedIds.length === matchedProducts.length ? (
                  <button
                    type="button"
                    onClick={onRemoveAllRecommended}
                    className="text-xs text-muted-foreground hover:text-foreground transition-colors"
                  >
                    移除全部
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onAddAllRecommended}
                    className="text-xs text-primary hover:text-primary/80 transition-colors"
                  >
                    全部添加
                  </button>
                )}
              </span>
            )}
          </SectionTitle>

          {isAnalyzing ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {[0, 1, 2].map((i: number) => (
                <div key={i} className="flex gap-3 p-3 border border-border rounded-lg bg-card animate-pulse">
                  <div className="w-20 h-20 flex-shrink-0 rounded-md bg-muted" />
                  <div className="flex-1 space-y-2">
                    <div className="h-4 bg-muted rounded w-3/4" />
                    <div className="h-3 bg-muted rounded w-1/2" />
                    <div className="h-5 bg-muted rounded w-12 mt-2" />
                  </div>
                </div>
              ))}
            </div>
          ) : matchedProducts.length === 0 ? (
            <div className="p-6 text-center border border-dashed border-border rounded-lg">
              <p className="text-sm text-muted-foreground mb-3">
                未找到匹配的产品，可尝试手动选择
              </p>
              <button
                type="button"
                onClick={() => {
                  const el = document.getElementById('manual-product-select-section');
                  el?.scrollIntoView({ behavior: 'smooth' });
                }}
                className="inline-flex items-center gap-1.5 text-sm text-primary hover:text-primary/80 transition-colors"
              >
                手动选择产品
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {matchedProducts.map((p: MatchedProduct) => {
                  const checked = recommendedSelectedIds.includes(p.productId);
                  const score = Math.round(p.matchScore);
                  const scoreColor =
                    score >= 70
                      ? 'text-green-600 bg-green-50 border-green-200'
                      : score >= 50
                        ? 'text-yellow-600 bg-yellow-50 border-yellow-200'
                        : 'text-gray-500 bg-gray-50 border-gray-200';
                  return (
                    <div
                      key={p.productId}
                      className={`relative group flex gap-3 p-3 border rounded-lg cursor-pointer transition-all ${
                        checked
                          ? 'border-primary bg-primary/5 shadow-sm'
                          : 'border-border bg-card hover:border-primary/40 hover:shadow-sm'
                      }`}
                      onClick={() => onToggleRecommendedProduct(p.productId)}
                    >
                      <div className="absolute top-2 left-2 z-10">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => onToggleRecommendedProduct(p.productId)}
                          onClick={(e) => e.stopPropagation()}
                          className="w-4 h-4 accent-primary"
                          aria-label={`选择 ${p.productName}`}
                        />
                      </div>

                      <div className="w-20 h-20 flex-shrink-0 rounded-md overflow-hidden bg-muted relative">
                        {p.thumbnail ? (
                          <Image
                            src={p.thumbnail}
                            alt={p.productName}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-muted-foreground text-xs">
                            暂无图
                          </div>
                        )}
                      </div>

                      <div className="flex-1 min-w-0 flex flex-col justify-between">
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-foreground truncate">
                                {p.productName}
                              </p>
                              <p className="text-xs text-muted-foreground font-mono">
                                {p.productCode}
                              </p>
                            </div>
                            <div
                              className={`flex-shrink-0 w-10 h-10 rounded-full border-2 flex items-center justify-center text-xs font-bold ${scoreColor}`}
                            >
                              {score}
                            </div>
                          </div>
                          <div className="flex flex-wrap gap-1 mt-1.5">
                            <Tag color="blue">
                              {p.category}
                            </Tag>
                          </div>
                        </div>
                      </div>

                      {p.matchReasons?.overall && (
                        <div className="absolute left-0 right-0 bottom-full mb-2 p-3 bg-popover border border-border rounded-md shadow-lg opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-20 text-xs text-foreground">
                          <p className="font-medium mb-1">匹配理由</p>
                          <p className="text-muted-foreground leading-relaxed">
                            {p.matchReasons.overall}
                          </p>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center justify-between mt-3 pt-3 border-t border-border">
                <span className="text-xs text-muted-foreground">
                  已选 <span className="text-foreground font-medium">{recommendedSelectedIds.length}</span> 个 · 勾选的产品脚本将被保存
                </span>
              </div>
            </>
          )}
        </div>
      )}

      {/* 生成的脚本（分析中 loading / 完成后展示） */}
      {(isAnalyzing || showScripts || hasResult) && (
        <div className="pt-2 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
            <div className="flex items-center gap-2">
              {showScripts ? (
                <>
                  <span className="w-5 h-5 rounded-full bg-green-500/20 text-green-400 text-xs inline-flex items-center justify-center">
                    ✓
                  </span>
                  <span className="text-sm font-medium text-foreground">
                    已生成 {batchGeneratedItems.length} 条脚本，可编辑后保存
                  </span>
                </>
              ) : isAnalyzing ? (
                <>
                  <div className="w-4 h-4 rounded-full border-2 border-primary border-t-transparent animate-spin" />
                  <span className="text-sm font-medium text-foreground">
                    正在生成适配脚本...
                  </span>
                </>
              ) : (
                <>
                  <span className="w-5 h-5 rounded-full bg-muted text-muted-foreground text-xs inline-flex items-center justify-center">
                    –
                  </span>
                  <span className="text-sm font-medium text-foreground">
                    暂未生成适配脚本
                  </span>
                </>
              )}
            </div>
            {showScripts && (
              <button
                type="button"
                onClick={onBatchSaveAll}
                disabled={batchSaving || recommendedSelectedIds.length === 0}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm rounded-md bg-primary text-primary-foreground hover:opacity-90 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed w-full md:w-auto"
              >
                {batchSaving ? (
                  <>
                    <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
                    保存中... {batchSaveProgress}%
                  </>
                ) : (
                  `保存选中的 ${recommendedSelectedIds.length} 条到脚本库`
                )}
              </button>
            )}
          </div>

          {isAnalyzing && !showScripts && (
            <div className="space-y-3">
              {[0, 1, 2].map((i: number) => (
                <div key={i} className="border border-border rounded-lg overflow-hidden bg-card animate-pulse">
                  <div className="flex items-center justify-between px-4 py-3 bg-muted/40 border-b border-border">
                    <div className="flex items-center gap-2">
                      <div className="h-3 bg-muted rounded w-16" />
                      <div className="h-4 bg-muted rounded w-32" />
                    </div>
                    <div className="h-6 bg-muted rounded w-16" />
                  </div>
                </div>
              ))}
            </div>
          )}

          {hasResult && !showScripts && (
            <div className="p-6 text-center border border-dashed border-border rounded-lg">
              <p className="text-sm text-muted-foreground">
                暂未生成适配脚本
              </p>
            </div>
          )}

          <div className="space-y-4">
            {batchGeneratedItems.map((item: BatchGenerateScriptItem) => {
              const { script } = item;
              const isExpanded = expandedBatchProductIds.has(item.productId);
              return (
                <div
                  key={item.productId}
                  className="border border-border rounded-lg overflow-hidden bg-card"
                >
                  <div
                    className="flex items-center justify-between px-4 py-3 bg-muted/40 border-b border-border cursor-pointer"
                    onClick={() => onToggleBatchItemExpand(item.productId)}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {isExpanded ? (
                        <svg className="w-4 h-4 text-muted-foreground flex-shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <polyline points="6 9 12 15 18 9" />
                        </svg>
                      ) : (
                        <ChevronRight className="w-4 h-4 text-muted-foreground flex-shrink-0" />
                      )}
                      <span className="font-mono text-xs text-muted-foreground">
                        {item.productCode}
                      </span>
                      <span className="text-sm font-medium text-foreground truncate">
                        {item.productName}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void onSaveSingleBatchItem(item.productId);
                      }}
                      disabled={batchSaving}
                      className="flex-shrink-0 px-3 py-1.5 text-xs rounded-md bg-secondary text-foreground hover:bg-accent transition-colors disabled:opacity-50"
                    >
                      单独保存
                    </button>
                  </div>

                  {isExpanded && (
                    <div className="p-4 space-y-6">
                      {/* 基础信息 */}
                      <div>
                        <SectionTitle>基础信息</SectionTitle>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div>
                            <label className={labelClass}>适配类目</label>
                            <select
                              value={script.category}
                              onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                                onUpdateBatchItemScript(item.productId, 'category', e.target.value)
                              }
                              className={inputClass}
                            >
                              {categoriesLoading
                                ? <option value="">加载中...</option>
                                : <option value="">请选择类目</option>}
                              {categories.map((cat) => (
                                <option key={cat.id} value={cat.name}>{cat.name}</option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className={labelClass}>市场</label>
                            <select
                              value={script.market}
                              onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                                onUpdateBatchItemScript(item.productId, 'market', e.target.value)
                              }
                              className={inputClass}
                            >
                              {MARKETS.map((m) => (
                                <option key={m} value={m}>
                                  {MARKET_LABELS[m]}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className={labelClass}>时长</label>
                            <input
                              type="text"
                              value={script.duration}
                              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                                onUpdateBatchItemScript(item.productId, 'duration', e.target.value)
                              }
                              className={inputClass}
                            />
                          </div>
                          <div>
                            <label className={labelClass}>钩子类型</label>
                            <input
                              type="text"
                              value={script.hookType}
                              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                                onUpdateBatchItemScript(item.productId, 'hookType', e.target.value)
                              }
                              className={inputClass}
                            />
                          </div>
                        </div>
                      </div>

                      {/* 母版结构 */}
                      <div>
                        <SectionTitle>母版结构</SectionTitle>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div>
                            <label className={labelClass}>钩子类型</label>
                            <input
                              type="text"
                              value={script.masterStructure.hookType}
                              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                                onUpdateBatchItemMasterStructure(item.productId, 'hookType', e.target.value)
                              }
                              className={inputClass}
                            />
                          </div>
                          <div>
                            <label className={labelClass}>整体结构</label>
                            <input
                              type="text"
                              value={script.masterStructure.overallStructure}
                              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                                onUpdateBatchItemMasterStructure(item.productId, 'overallStructure', e.target.value)
                              }
                              className={inputClass}
                            />
                          </div>
                          <div>
                            <label className={labelClass}>分镜数/时长</label>
                            <input
                              type="text"
                              value={script.masterStructure.shotCount}
                              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                                onUpdateBatchItemMasterStructure(item.productId, 'shotCount', e.target.value)
                              }
                              className={inputClass}
                            />
                          </div>
                          <div>
                            <label className={labelClass}>镜头语言</label>
                            <input
                              type="text"
                              value={script.masterStructure.lensLanguage}
                              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                                onUpdateBatchItemMasterStructure(item.productId, 'lensLanguage', e.target.value)
                              }
                              className={inputClass}
                            />
                          </div>
                          <div>
                            <label className={labelClass}>转场方式</label>
                            <input
                              type="text"
                              value={script.masterStructure.transitionStyle}
                              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                                onUpdateBatchItemMasterStructure(item.productId, 'transitionStyle', e.target.value)
                              }
                              className={inputClass}
                            />
                          </div>
                          <div>
                            <label className={labelClass}>BGM 风格</label>
                            <input
                              type="text"
                              value={script.masterStructure.bgmStyle}
                              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                                onUpdateBatchItemMasterStructure(item.productId, 'bgmStyle', e.target.value)
                              }
                              className={inputClass}
                            />
                          </div>
                        </div>
                      </div>

                      {/* 一、国家语言模块 */}
                      <div>
                        <SectionTitle>一、国家语言模块（默认中文）</SectionTitle>
                        <p className="text-xs text-muted-foreground mb-3">
                          复刻生成中文脚本，旁白/字幕/国籍默认中文，可按需调整。
                        </p>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
                          <div>
                            <label className={labelClass}>旁白语言</label>
                            <input
                              type="text"
                              value={script.localization.narrationLanguage}
                              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                                onUpdateBatchItemLocalization(item.productId, 'narrationLanguage', e.target.value)
                              }
                              className={inputClass}
                            />
                          </div>
                          <div>
                            <label className={labelClass}>字幕语言</label>
                            <input
                              type="text"
                              value={script.localization.subtitleLanguage}
                              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                                onUpdateBatchItemLocalization(item.productId, 'subtitleLanguage', e.target.value)
                              }
                              className={inputClass}
                            />
                          </div>
                          <div className="md:col-span-2">
                            <label className={labelClass}>人物国籍</label>
                            <input
                              type="text"
                              value={script.localization.nationality}
                              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                                onUpdateBatchItemLocalization(item.productId, 'nationality', e.target.value)
                              }
                              className={inputClass}
                            />
                          </div>
                        </div>

                        <SectionTitle>二、人物形象模块</SectionTitle>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div className="md:col-span-2">
                            <label className={labelClass}>人物形象设定</label>
                            <input
                              type="text"
                              value={script.localization.characterSetting}
                              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                                onUpdateBatchItemLocalization(item.productId, 'characterSetting', e.target.value)
                              }
                              className={inputClass}
                            />
                          </div>
                          <div>
                            <label className={labelClass}>场景风格</label>
                            <input
                              type="text"
                              value={script.localization.sceneStyle}
                              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                                onUpdateBatchItemLocalization(item.productId, 'sceneStyle', e.target.value)
                              }
                              className={inputClass}
                            />
                          </div>
                          <div>
                            <label className={labelClass}>配音音色</label>
                            <input
                              type="text"
                              value={script.localization.voiceTimbre}
                              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                                onUpdateBatchItemLocalization(item.productId, 'voiceTimbre', e.target.value)
                              }
                              className={inputClass}
                            />
                          </div>
                          <div>
                            <label className={labelClass}>字幕样式</label>
                            <input
                              type="text"
                              value={script.localization.subtitleStyle}
                              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                                onUpdateBatchItemLocalization(item.productId, 'subtitleStyle', e.target.value)
                              }
                              className={inputClass}
                            />
                          </div>
                          <div>
                            <label className={labelClass}>语速</label>
                            <input
                              type="text"
                              value={script.localization.speechRate}
                              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                                onUpdateBatchItemLocalization(item.productId, 'speechRate', e.target.value)
                              }
                              className={inputClass}
                            />
                          </div>
                        </div>
                      </div>

                      {/* 三、内容模块 */}
                      <div>
                        <SectionTitle>三、内容模块</SectionTitle>
                      </div>

                      {/* Before-After */}
                      <div>
                        <SectionTitle>Before-After 约束</SectionTitle>
                        <textarea
                          value={script.beforeAfter}
                          onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
                            onUpdateBatchItemScript(item.productId, 'beforeAfter', e.target.value)
                          }
                          rows={3}
                          className={`${inputClass} resize-none`}
                        />
                      </div>

                      {/* 分镜表 */}
                      <div>
                        <div className="flex items-center justify-between mb-3">
                          <SectionTitle className="mb-0">分镜表</SectionTitle>
                          <button
                            onClick={() => onAddBatchItemShot(item.productId)}
                            type="button"
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs rounded-md bg-secondary text-foreground hover:bg-accent transition-colors"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            添加分镜
                          </button>
                        </div>
                        <div className="space-y-3">
                          {script.shots?.map((shot: ScriptShot, idx: number) => (
                            <ShotEditorRow
                              key={idx}
                              index={idx}
                              shot={shot}
                              onRemove={() => onRemoveBatchItemShot(item.productId, idx)}
                              onUpdateField={(key: keyof ScriptShot, value: string) =>
                                onUpdateBatchItemShot(item.productId, idx, key, value)
                              }
                            />
                          ))}
                          {(script.shots?.length ?? 0) === 0 && (
                            <div className="text-center py-6 text-sm text-muted-foreground border border-dashed border-border rounded-md">
                              暂无分镜，点击上方「添加分镜」按钮新增
                            </div>
                          )}
                        </div>
                      </div>

                      {/* 口播全文 */}
                      <div>
                        <SectionTitle>口播全文</SectionTitle>
                        <textarea
                          value={script.fullNarration}
                          onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
                            onUpdateBatchItemScript(item.productId, 'fullNarration', e.target.value)
                          }
                          rows={5}
                          className={`${inputClass} resize-none`}
                        />
                      </div>

                      {/* 负面提示词 */}
                      <div>
                        <SectionTitle>负面提示词</SectionTitle>
                        <textarea
                          value={(script.negativePrompts || []).join('\n')}
                          onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => {
                            const arr = e.target.value.split('\n').filter(Boolean);
                            // string[] 赋值给 GenerateScriptResponse['negativePrompts'] 本应兼容，
                            // 但 TS 泛型 K 索引取值收窄时推导出 never，用断言绕开
                            onUpdateBatchItemScript(item.productId, 'negativePrompts', arr as unknown as never);
                          }}
                          rows={3}
                          className={`${inputClass} resize-none`}
                          placeholder="每行一个提示词"
                        />
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
};

export default ViralRecreateForm;
