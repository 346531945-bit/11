import React from 'react';
import SectionTitle from '@client/src/components/ui/SectionTitle';
import Tag from '@client/src/components/ui/Tag';
import { UniversalLink } from '@lark-apaas/client-toolkit/components/UniversalLink';
import { toast } from 'sonner';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { logger } from '@lark-apaas/client-toolkit/logger';
import { getApiErrorMessage } from '@client/src/lib/api-error';
import PublishCopySection from '@client/src/components/ui/PublishCopySection';
import { generatePublishCopy } from '@client/src/api/scripts';
import {
  SCRIPT_SOURCE_LABELS,
  SCRIPT_QUALITY_LABELS,
  MARKETS,
  MARKET_LABELS,
} from '@shared/api.interface';
import type { Script, ScriptShot } from '@shared/api.interface';
import {
  sourceColor,
  qualityColor,
  statusColor,
  SCRIPT_STATUS_LABELS,
  isEmpty,
} from '../scripts-types';

function dash(value: string | undefined | null): string {
  if (value === undefined || value === null || value === '') return '—';
  return value;
}

function formatStickerConfig(
  stickerConfig: Script['stickerConfig'],
): string {
  if (!stickerConfig || Object.keys(stickerConfig).length === 0) return '—';
  const parts: string[] = [];
  if (stickerConfig.priceSticker?.text) {
    parts.push(`价格贴纸：${stickerConfig.priceSticker.text}（${stickerConfig.priceSticker.position || '未知位置'}）`);
  }
  if (stickerConfig.badges && stickerConfig.badges.length > 0) {
    parts.push(`徽章 ×${stickerConfig.badges.length}`);
  }
  if (stickerConfig.bubbles && stickerConfig.bubbles.length > 0) {
    parts.push(`气泡 ×${stickerConfig.bubbles.length}`);
  }
  return parts.length > 0 ? parts.join(' / ') : JSON.stringify(stickerConfig);
}

function formatHighlights(highlights: string[] | undefined): string {
  if (!highlights || highlights.length === 0) return '—';
  return highlights.join('、');
}

function getMarketLabel(market: string): string {
  if (!market) return '—';
  return (MARKET_LABELS as Record<string, string>)[market] || market;
}

export interface ScriptDetailProps {
  script: Script;
  onPublishCopyGenerated?: () => void;
}

const ScriptDetail: React.FC<ScriptDetailProps> = ({ script, onPublishCopyGenerated }) => {
  const queryClient = useQueryClient();

  const loc = script.localization;
  const ms = script.masterStructure;

  const generateMutation = useMutation({
    mutationFn: () =>
      generatePublishCopy({
        scriptIds: [script.id],
        market: script.market,
      }),
    retry: false,
    onSuccess: () => {
      toast.success('发布素材生成成功');
      void queryClient.invalidateQueries({ queryKey: ['scripts'] });
      onPublishCopyGenerated?.();
    },
    onError: (err: unknown) => {
      logger.error('生成发布素材失败', err);
      toast.error(getApiErrorMessage(err, '生成发布素材失败'));
    },
  });
  return (
    <div className="px-4 py-5 bg-muted/20 border-t border-border">
      <div className="space-y-6">
        {/* 基础信息 Header */}
        <div className="space-y-3">
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-3 flex-wrap">
              <span className="font-mono text-sm text-muted-foreground">
                {script.code}
              </span>
              <h3 className="text-xl font-semibold text-foreground">
                {isEmpty(script.title) ? (
                  <span className="text-muted-foreground italic">-- 待补充 --</span>
                ) : (
                  script.title
                )}
              </h3>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <Tag color={statusColor(script.status)}>
                {SCRIPT_STATUS_LABELS[script.status] || script.status || '草稿'}
              </Tag>
              <Tag color={qualityColor(script.quality)}>
                {SCRIPT_QUALITY_LABELS[
                  script.quality as keyof typeof SCRIPT_QUALITY_LABELS
                ] || script.quality}
              </Tag>
            </div>
          </div>
          <div className="text-xs text-muted-foreground flex flex-wrap gap-x-3 gap-y-1">
            <span>{script.relatedProductCode || '-- 待补充 --'}</span>
            <span>·</span>
            {MARKETS.includes(script.market as (typeof MARKETS)[number]) ? (
              <span>{MARKET_LABELS[script.market as keyof typeof MARKET_LABELS]}</span>
            ) : (
              <span>{script.market || '-- 待补充 --'}</span>
            )}
            <span>·</span>
            <span>{script.hookType || '-- 待补充 --'}</span>
            <span>·</span>
            <span>
              来源：{SCRIPT_SOURCE_LABELS[
                script.source as keyof typeof SCRIPT_SOURCE_LABELS
              ] || script.source}
            </span>
          </div>
        </div>

        {/* 三段式：三个独立卡片 */}
        <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6">
          {/* 段一：国家与语言 */}
          <div className="rounded-2xl border bg-card p-6 shadow-sm">
            <div className="mb-4">
              <h3 className="text-xl font-semibold text-foreground tracking-tight">
                段一 · 国家与语言
              </h3>
              <p className="text-xs text-muted-foreground mt-1">
                市场适配与语言本地化参数
              </p>
            </div>
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <div className="text-xs text-muted-foreground font-medium mb-1">市场/国家</div>
                <div className="text-foreground">{getMarketLabel(script.market)}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground font-medium mb-1">国籍</div>
                <div className="text-foreground">{dash(loc?.nationality)}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground font-medium mb-1">对白语言</div>
                <div className="text-foreground">{dash(loc?.narrationLanguage)}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground font-medium mb-1">字幕语言</div>
                <div className="text-foreground">{dash(loc?.subtitleLanguage)}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground font-medium mb-1">字幕样式</div>
                <div className="text-foreground">{dash(loc?.subtitleStyle)}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground font-medium mb-1">字幕动画</div>
                <div className="text-foreground">{dash(loc?.subtitleAnimation)}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground font-medium mb-1">语速</div>
                <div className="text-foreground">{dash(loc?.speechRate)}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground font-medium mb-1">高亮词</div>
                <div className="text-foreground break-words">{formatHighlights(loc?.highlights)}</div>
              </div>
            </div>
          </div>

          {/* 段二：人物形象 */}
          <div className="rounded-2xl border bg-card p-6 shadow-sm">
            <div className="mb-4">
              <h3 className="text-xl font-semibold text-foreground tracking-tight">
                段二 · 人物形象
              </h3>
              <p className="text-xs text-muted-foreground mt-1">
                人物形象与场景呈现设定
              </p>
            </div>
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div className="col-span-2">
                <div className="text-xs text-muted-foreground font-medium mb-1">关联人物</div>
                <div className="text-foreground">
                  {script.characterName ? (
                    <span>
                      {script.characterName}
                      {script.characterId && (
                        <span className="font-mono text-xs text-muted-foreground ml-2">
                          CHR-{script.characterId.slice(0, 8)}
                        </span>
                      )}
                    </span>
                  ) : (
                    '—'
                  )}
                </div>
              </div>
              <div className="col-span-2">
                <div className="text-xs text-muted-foreground font-medium mb-1">人物设定</div>
                <div className="text-foreground whitespace-pre-wrap break-words leading-relaxed">
                  {dash(loc?.characterSetting)}
                </div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground font-medium mb-1">场景风格</div>
                <div className="text-foreground break-words">{dash(loc?.sceneStyle)}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground font-medium mb-1">音色</div>
                <div className="text-foreground break-words">{dash(loc?.voiceTimbre)}</div>
              </div>
            </div>
          </div>

          {/* 段三：分镜与其他参数 */}
          <div className="rounded-2xl border bg-card p-6 shadow-sm">
            <div className="mb-4">
              <h3 className="text-xl font-semibold text-foreground tracking-tight">
                段三 · 分镜与参数
              </h3>
              <p className="text-xs text-muted-foreground mt-1">
                分镜结构与技术参数
              </p>
            </div>
            <div className="grid grid-cols-3 gap-4 text-sm">
              <div>
                <div className="text-xs text-muted-foreground font-medium mb-1">钩子类型</div>
                <div className="text-foreground">{dash(script.hookType)}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground font-medium mb-1">镜头数</div>
                <div className="text-foreground">
                  {ms?.shotCount ? `${ms.shotCount} 镜` : '—'}
                </div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground font-medium mb-1">总时长</div>
                <div className="text-foreground">{script.duration ? `${script.duration}s` : '—'}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground font-medium mb-1">景别与运镜</div>
                <div className="text-foreground break-words">{dash(ms?.lensLanguage)}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground font-medium mb-1">转场风格</div>
                <div className="text-foreground break-words">{dash(ms?.transitionStyle)}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground font-medium mb-1">BGM 风格</div>
                <div className="text-foreground break-words">{dash(ms?.bgmStyle)}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground font-medium mb-1">Ken Burns</div>
                <div className="text-foreground">
                  {ms?.kenBurns === undefined ? '—' : ms.kenBurns ? '开启' : '关闭'}
                </div>
              </div>
              <div className="col-span-2">
                <div className="text-xs text-muted-foreground font-medium mb-1">贴纸配置</div>
                <div className="text-foreground break-words text-xs">
                  {formatStickerConfig(script.stickerConfig)}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 关联信息 */}
        {(script.relatedProductCode ||
          script.referenceVideoUrl) && (
          <div>
            <SectionTitle>关联信息</SectionTitle>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
              {script.relatedProductCode && (
                <div>
                  <div className="text-xs text-muted-foreground mb-1">
                    关联产品编号
                  </div>
                  <div className="text-foreground font-mono">
                    {script.relatedProductCode}
                  </div>
                </div>
              )}
              {script.referenceVideoUrl && (
                <div>
                  <div className="text-xs text-muted-foreground mb-1">
                    参考视频链接
                  </div>
                  <UniversalLink
                    to={script.referenceVideoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-primary hover:underline break-all"
                  >
                    {script.referenceVideoUrl}
                  </UniversalLink>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Before-After */}
        <div>
          <SectionTitle>Before-After 约束</SectionTitle>
          <div className="bg-background border border-border rounded-md p-4 text-sm text-foreground whitespace-pre-wrap">
            {script.beforeAfter || '暂无'}
          </div>
        </div>

        {/* 分镜表 */}
        <div>
          <SectionTitle>
            分镜表（共 {(script.shots || []).length} 镜）
          </SectionTitle>

          {/* 桌面端：表格 */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm border-collapse min-w-[1100px]">
              <thead>
                <tr className="bg-muted/60 text-muted-foreground text-xs">
                  <th className="text-left px-3 py-2 font-medium border-b border-border w-16">
                    镜号
                  </th>
                  <th className="text-left px-3 py-2 font-medium border-b border-border w-20">
                    时长
                  </th>
                  <th className="text-left px-3 py-2 font-medium border-b border-border w-28">
                    景别·特写
                  </th>
                  <th className="text-left px-3 py-2 font-medium border-b border-border w-24">
                    镜头角度
                  </th>
                  <th className="text-left px-3 py-2 font-medium border-b border-border w-24">
                    转场方式
                  </th>
                  <th className="text-left px-3 py-2 font-medium border-b border-border">
                    画面描述
                  </th>
                  <th className="text-left px-3 py-2 font-medium border-b border-border">
                    口播台词
                  </th>
                  <th className="text-left px-3 py-2 font-medium border-b border-border">
                    字幕文案
                  </th>
                </tr>
              </thead>
              <tbody>
                {(script.shots || []).map(
                  (shot: ScriptShot, idx: number) => (
                    <tr key={idx} className="border-b border-border">
                      <td className="px-3 py-2 font-mono text-foreground align-top">
                        {shot.shotNo}
                      </td>
                      <td className="px-3 py-2 text-foreground align-top">
                        {shot.duration}s
                      </td>
                      <td className="px-3 py-2 text-foreground align-top">
                        {shot.shotType || <span className="text-muted-foreground italic">-- 待补充 --</span>}
                      </td>
                      <td className="px-3 py-2 text-foreground align-top">
                        {shot.shotAngle || <span className="text-muted-foreground italic">-- 待补充 --</span>}
                      </td>
                      <td className="px-3 py-2 text-foreground align-top">
                        {shot.transition || <span className="text-muted-foreground italic">-- 待补充 --</span>}
                      </td>
                      <td className="px-3 py-2 text-foreground align-top max-w-xs break-words">
                        {shot.description || <span className="text-muted-foreground italic">-- 待补充 --</span>}
                      </td>
                      <td className="px-3 py-2 text-foreground align-top max-w-md break-words">
                        <div className="space-y-0.5">
                          {shot.dialogueOriginal && (
                            <div className="text-sm italic text-foreground">
                              {shot.dialogueOriginal}
                            </div>
                          )}
                          {shot.dialogueChinese &&
                            shot.dialogueChinese !== shot.dialogueOriginal && (
                              <div className="text-xs text-muted-foreground">
                                {shot.dialogueChinese}
                              </div>
                            )}
                          {!shot.dialogueOriginal && !shot.dialogueChinese && (
                            <span className="text-muted-foreground italic">-- 待补充 --</span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-foreground align-top max-w-xs break-words">
                        {shot.subtitle ? (
                          <div className="text-sm text-primary">{shot.subtitle}</div>
                        ) : (
                          <span className="text-muted-foreground italic">-- 待补充 --</span>
                        )}
                      </td>
                    </tr>
                  ),
                )}
                {(script.shots || []).length === 0 && (
                  <tr>
                    <td
                      colSpan={8}
                      className="px-3 py-6 text-center text-muted-foreground"
                    >
                      暂无分镜数据
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* 移动端：卡片堆叠 */}
          <div className="md:hidden space-y-3">
            {(script.shots || []).map(
              (shot: ScriptShot, idx: number) => (
                <div
                  key={idx}
                  className="bg-background border border-border rounded-md p-3 space-y-2.5"
                >
                  {/* 顶部：镜号 + 时长 + 景别 + 角度 + 转场 */}
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-foreground text-sm font-medium">
                      #{shot.shotNo}
                    </span>
                    <Tag color="blue">{shot.duration}s</Tag>
                    {shot.shotType && (
                      <Tag color="gray">{shot.shotType}</Tag>
                    )}
                    {shot.shotAngle && (
                      <Tag color="gray">{shot.shotAngle}</Tag>
                    )}
                    {shot.transition && (
                      <Tag color="gray">{shot.transition}</Tag>
                    )}
                  </div>

                  {/* 画面描述 */}
                  {shot.description && (
                    <div>
                      <div className="text-xs text-muted-foreground mb-1">
                        画面描述
                      </div>
                      <div className="text-sm text-foreground break-words">
                        {shot.description}
                      </div>
                    </div>
                  )}

                  {/* 口播台词：原文 + 中文对照（紧凑） */}
                  {(shot.dialogueOriginal ||
                    shot.dialogueChinese) && (
                    <div>
                      <div className="text-xs text-muted-foreground mb-1">
                        口播台词
                      </div>
                      <div className="space-y-0.5">
                        {shot.dialogueOriginal && (
                          <div className="text-sm italic text-foreground break-words">
                            {shot.dialogueOriginal}
                          </div>
                        )}
                        {shot.dialogueChinese &&
                          shot.dialogueChinese !== shot.dialogueOriginal && (
                            <div className="text-xs text-muted-foreground break-words">
                              {shot.dialogueChinese}
                            </div>
                          )}
                      </div>
                    </div>
                  )}

                  {/* 字幕文案：原文 + 中文意思 */}
                  {shot.subtitle && (
                    <div>
                      <div className="text-xs text-muted-foreground mb-1">
                        字幕文案
                      </div>
                      <div className="space-y-0.5">
                        <div className="text-sm text-primary break-words">
                          {shot.subtitle}
                        </div>
                        {shot.dialogueChinese &&
                          shot.dialogueChinese !== shot.subtitle && (
                            <div className="text-xs text-muted-foreground break-words">
                              （{shot.dialogueChinese}）
                            </div>
                          )}
                      </div>
                    </div>
                  )}
                </div>
              ),
            )}
            {(script.shots || []).length === 0 && (
              <div className="text-center py-6 text-sm text-muted-foreground border border-dashed border-border rounded-md">
                暂无分镜数据
              </div>
            )}
          </div>
        </div>

        {/* 口播全文 */}
        <div>
          <SectionTitle>口播全文</SectionTitle>
          <pre className="bg-background border border-border rounded-md p-4 text-sm text-foreground whitespace-pre-wrap font-sans">
            {script.fullNarration || '暂无'}
          </pre>
        </div>

        {/* 负面提示词 */}
        <div>
          <SectionTitle>负面提示词</SectionTitle>
          <div className="flex flex-wrap gap-2">
            {(script.negativePrompts || []).length === 0 ? (
              <span className="text-sm text-muted-foreground">
                暂无负面提示词
              </span>
            ) : (
              script.negativePrompts.map((p: string, i: number) => (
                <Tag key={i} color="red">
                  {p}
                </Tag>
              ))
            )}
          </div>
        </div>

        {/* 发布素材 */}
        <div>
          <SectionTitle>发布素材</SectionTitle>
          <PublishCopySection
            data={{
              publishTitle: script.publishTitle,
              publishCaption: script.publishCaption,
              publishHashtags: script.publishHashtags,
              publishGenStatus: script.publishGenStatus,
              publishGenError: script.publishGenError,
            }}
            onGenerate={() => generateMutation.mutate()}
            generating={generateMutation.isPending}
          />
        </div>
      </div>
    </div>
  );
};

export default ScriptDetail;
