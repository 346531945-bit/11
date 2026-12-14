import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowUpRight, Copy, GitFork } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@client/src/components/ui/card';
import Tag from '@client/src/components/ui/Tag';
import { Button } from '@client/src/components/ui/button';
import {
  forkScriptV2,
  getScriptShotsV2,
  getScriptV2,
  upgradeScriptV2,
  type MetaOption,
  type ScriptMeta,
  type ScriptShotV2,
  type ScriptV2,
} from '@client/src/api/script-v2';
import { getApiErrorMessage } from '@client/src/lib/api-error';
import {
  STATUS_TAG_COLOR,
  formatDateTime,
  optionLabel,
  optionValue,
} from '@client/src/pages/script-v2/types';

interface ScriptExpandedPanelProps {
  scriptId: string;
  meta: ScriptMeta | null;
  /** 升版 / 裂变成功后刷新列表 */
  onReload: () => void;
}

const ScriptExpandedPanel: React.FC<ScriptExpandedPanelProps> = ({
  scriptId,
  meta,
  onReload,
}) => {
  const navigate = useNavigate();
  const [detail, setDetail] = useState<ScriptV2 | null>(null);
  const [shots, setShots] = useState<ScriptShotV2[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [shotsError, setShotsError] = useState(false);
  const [acting, setActing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setError(null);
      setShotsError(false);
      // 先取详情：详情接口已内联 shots，即使分镜接口异常也能渲染
      let d: ScriptV2 | null = null;
      try {
        d = await getScriptV2(scriptId);
      } catch (err) {
        if (!cancelled) {
          setError(getApiErrorMessage(err, '加载脚本详情失败'));
          setLoading(false);
        }
        return;
      }
      if (cancelled) return;
      const inlineShots = ((d as unknown as { shots?: ScriptShotV2[] }).shots ?? []) as ScriptShotV2[];
      setDetail(d);
      setShots(inlineShots);
      // 再独立拉分镜，失败只影响分镜区，不拖垮整块面板
      try {
        const s = await getScriptShotsV2(scriptId);
        if (cancelled) return;
        if ((s.items ?? []).length > 0) setShots(s.items);
      } catch {
        if (!cancelled && inlineShots.length === 0) setShotsError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [scriptId]);

  const labelOf = (options: MetaOption[], value: string): string => {
    const hit = options.find((o) => optionValue(o) === value);
    return hit ? optionLabel(hit) : '';
  };

  const copyText = async (text: string, label: string) => {
    if (!text) {
      toast.error(`暂无${label}可复制`);
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${label}已复制`);
    } catch (err) {
      toast.error(getApiErrorMessage(err, '复制失败，请手动选择复制'));
    }
  };

  if (loading) {
    return (
      <tr>
        <td colSpan={13} className="py-8 text-center text-xs text-muted-foreground">
          脚本详情加载中...
        </td>
      </tr>
    );
  }

  if (error || !detail) {
    return (
      <tr>
        <td colSpan={13} className="py-8 text-center text-xs text-destructive">
          {error ?? '脚本详情加载失败'}
        </td>
      </tr>
    );
  }

  const charName = detail.charId ? labelOf(meta?.chars ?? [], detail.charId) : '';
  const charDisplay = detail.charId
    ? charName || detail.charDesc || detail.charId
    : detail.charDesc || '—';

  const cnNarration = shots
    .map((s) => s.voiceTextCn?.trim())
    .filter(Boolean)
    .join(' ');
  const localNarration = shots
    .map((s) => s.voiceTextLocal?.trim())
    .filter(Boolean)
    .join(' ');

  const handleUpgrade = async () => {
    if (acting) return;
    setActing(true);
    try {
      const res = await upgradeScriptV2(detail.scriptId, {});
      toast.success(`已升版，新脚本编号：${res.scriptId}`);
      onReload();
      navigate(`/scripts-v2/${res.scriptId}`);
    } catch (err) {
      toast.error(getApiErrorMessage(err, '升版失败'));
    } finally {
      setActing(false);
    }
  };

  const handleFork = async () => {
    if (acting) return;
    setActing(true);
    try {
      const res = await forkScriptV2(detail.scriptId, {});
      toast.success(`已裂变，新脚本编号：${res.scriptId}`);
      onReload();
      navigate(`/scripts-v2/${res.scriptId}`);
    } catch (err) {
      toast.error(getApiErrorMessage(err, '裂变失败'));
    } finally {
      setActing(false);
    }
  };

  const infoItem = (label: string, content: React.ReactNode) => (
    <div className="min-w-[150px]">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-xs mt-0.5 break-all">{content}</div>
    </div>
  );

  const versionLink = (id: string | null) =>
    id ? (
      <Link
        to={`/scripts-v2/${id}`}
        className="text-primary hover:underline font-mono"
        onClick={(e) => e.stopPropagation()}
      >
        {id}
      </Link>
    ) : (
      '—'
    );

  return (
    <tr>
      <td colSpan={13} className="border-t border-border bg-secondary/20 p-4">
        <div className="space-y-4">
          {/* a) 基础信息 */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">基础信息</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-x-6 gap-y-3">
              {infoItem('脚本编号', <span className="font-mono">{detail.scriptId}</span>)}
              {infoItem('标题', detail.title || '—')}
              {infoItem('来源', detail.source || '—')}
              {infoItem(
                '状态',
                <Tag color={STATUS_TAG_COLOR[detail.status] ?? 'gray'}>
                  {detail.status || '—'}
                </Tag>,
              )}
              {infoItem('质量分', detail.qualityScore)}
              {infoItem(
                '类目',
                labelOf(meta?.categories ?? [], detail.categoryCode) || detail.categoryCode || '—',
              )}
              {infoItem('SKU', detail.sku || '类目通用')}
              {infoItem('参考视频链接', detail.refVideoUrl || '—')}
              {infoItem('创建时间', formatDateTime(detail.createdAt))}
            </CardContent>
          </Card>

          {/* b) 生成参数 */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">生成参数</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-x-6 gap-y-3">
              {infoItem('国家', labelOf(meta?.countries ?? [], detail.countryCode) || detail.countryCode || '—')}
              {infoItem('语言', labelOf(meta?.langs ?? [], detail.langCode) || detail.langCode || '—')}
              {infoItem('人物', charDisplay)}
              {infoItem('音色', detail.voiceCode || '—')}
              {infoItem('语速', detail.speed || '1.0')}
              {infoItem('重音词', detail.stressWords || '—')}
              {infoItem('造型', detail.styling || '—')}
              {infoItem('BGM', labelOf(meta?.bgms ?? [], detail.bgmId) || detail.bgmId || '—')}
              {infoItem('钩子类型', detail.hookType || '—')}
              {infoItem('镜数', detail.shotCount ?? '—')}
              {infoItem(
                '总时长',
                detail.planDuration === null || detail.planDuration === undefined
                  ? '—'
                  : `${detail.planDuration}s`,
              )}
            </CardContent>
          </Card>

          {/* c) 分镜表（口播中文 / 本地语言上下对照） */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">分镜表（{shots.length} 条）</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-xs min-w-[1400px]">
                  <thead>
                    <tr className="border-b border-border text-muted-foreground bg-secondary/40">
                      <th className="text-left py-2 pr-3 font-medium w-12">镜号</th>
                      <th className="text-left py-2 pr-3 font-medium min-w-[120px]">场景名</th>
                      <th className="text-left py-2 pr-3 font-medium min-w-[160px]">场景描述</th>
                      <th className="text-left py-2 pr-3 font-medium w-20">时长(s)</th>
                      <th className="text-left py-2 pr-3 font-medium w-20">景别</th>
                      <th className="text-left py-2 pr-3 font-medium w-20">运镜</th>
                      <th className="text-left py-2 pr-3 font-medium w-20">转场</th>
                      <th className="text-left py-2 pr-3 font-medium min-w-[160px]">画面描述</th>
                      <th className="text-left py-2 pr-3 font-medium w-28">动作</th>
                      <th className="text-left py-2 pr-3 font-medium min-w-[180px]">口播（中文 / 本地）</th>
                      <th className="text-left py-2 pr-3 font-medium w-24">贴纸关键词</th>
                      <th className="text-left py-2 pr-3 font-medium w-28">参考图需求</th>
                      <th className="text-left py-2 pr-3 font-medium w-24">音效</th>
                      <th className="text-left py-2 pr-3 font-medium w-28">后期意图</th>
                      <th className="text-left py-2 pr-3 font-medium w-16">字数</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shots.map((shot, index) => (
                      <tr key={`${shot.shotNo}-${index}`} className="border-b border-border/60">
                        <td className="py-1.5 pr-3 font-mono">{index + 1}</td>
                        <td className="py-1.5 pr-3">{shot.sceneName || '—'}</td>
                        <td className="py-1.5 pr-3">{shot.sceneDesc || '—'}</td>
                        <td className="py-1.5 pr-3">{shot.duration}</td>
                        <td className="py-1.5 pr-3">{shot.shotSize || '—'}</td>
                        <td className="py-1.5 pr-3">{shot.camera || '—'}</td>
                        <td className="py-1.5 pr-3">{shot.transition || '—'}</td>
                        <td className="py-1.5 pr-3">{shot.visualDesc || '—'}</td>
                        <td className="py-1.5 pr-3">{shot.action || '—'}</td>
                        <td className="py-1.5 pr-3">
                          <div className="leading-5">{shot.voiceTextCn || '—'}</div>
                          <div className="leading-5 text-muted-foreground">
                            {shot.voiceTextLocal || '—'}
                          </div>
                        </td>
                        <td className="py-1.5 pr-3">{shot.stickerText || '—'}</td>
                        <td className="py-1.5 pr-3">{shot.refNeed || '—'}</td>
                        <td className="py-1.5 pr-3">{shot.sfx || '—'}</td>
                        <td className="py-1.5 pr-3">{shot.postIntent || '—'}</td>
                        <td className="py-1.5 pr-3">{shot.charCount ?? '—'}</td>
                      </tr>
                    ))}
                    {shots.length === 0 && (
                      <tr>
                        <td colSpan={15} className="py-8 text-center text-muted-foreground">
                          {shotsError ? '分镜加载失败，请重试' : '暂无分镜'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>

          {/* d) 口播全文 */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">口播全文</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs text-muted-foreground">中文母版</span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => void copyText(cnNarration, '中文口播')}
                  >
                    <Copy className="h-3.5 w-3.5" />
                    复制
                  </Button>
                </div>
                <p className="text-xs leading-6 break-all">
                  {cnNarration || (shotsError ? '分镜加载失败，暂无中文母版' : '暂无中文母版口播')}
                </p>
              </div>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs text-muted-foreground">本地语言</span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => void copyText(localNarration, '本地语言口播')}
                  >
                    <Copy className="h-3.5 w-3.5" />
                    复制
                  </Button>
                </div>
                <p className="text-xs leading-6 break-all">{localNarration || '—'}</p>
              </div>
            </CardContent>
          </Card>

          {/* e) 版本与来源 */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">版本与来源</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center gap-x-6 gap-y-3">
              {infoItem('父脚本', versionLink(detail.parentScriptId))}
              {infoItem('根脚本', versionLink(detail.rootScriptId))}
              {infoItem('当前源', detail.source || '—')}
              <div className="flex items-center gap-2">
                <Button size="sm" variant="outline" disabled={acting} onClick={() => void handleUpgrade()}>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                  升版
                </Button>
                <Button size="sm" variant="outline" disabled={acting} onClick={() => void handleFork()}>
                  <GitFork className="h-3.5 w-3.5" />
                  裂变
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </td>
    </tr>
  );
};

export default ScriptExpandedPanel;
