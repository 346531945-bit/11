import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
  ArrowLeft,
  ArrowUpRight,
  Copy,
  Save,
} from 'lucide-react';
import PageHeader from '@client/src/components/ui/PageHeader';
import Tag from '@client/src/components/ui/Tag';
import { Card, CardContent, CardHeader, CardTitle } from '@client/src/components/ui/card';
import { Button } from '@client/src/components/ui/button';
import { Input } from '@client/src/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@client/src/components/ui/select';
import ConfirmDialog from '@client/src/components/ui/ConfirmDialog';
import ShotTable from '@client/src/pages/script-v2/ShotTable';
import {
  forkScriptV2,
  getScriptPresetsV2,
  getScriptTranslationsV2,
  getScriptV2,
  scoreScriptV2,
  updateScriptStatusV2,
  updateScriptV2,
  upgradeScriptV2,
  type ScriptPresetItem,
  type ScriptTranslationItem,
  type ScriptV2Item,
} from '@client/src/api/scripts-v2';
import { getApiErrorMessage } from '@client/src/lib/api-error';
import {
  HOOK_TYPE_OPTIONS,
  SCRIPT_V2_STATUSES,
  STATUS_TAG_COLOR,
  formatDateTime,
  hookTypeLabel,
} from '@client/src/pages/script-v2/types';

interface EditPageProps {
  scriptId: string;
  onBack?: () => void;
}

const labelClass = 'block text-xs text-muted-foreground mb-1.5';
const inputClass = 'h-8 text-xs';

const EditPage: React.FC<EditPageProps> = ({ scriptId, onBack }) => {
  const [currentId, setCurrentId] = useState(scriptId);
  const [script, setScript] = useState<ScriptV2Item | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [scoreSaving, setScoreSaving] = useState(false);
  const [statusSaving, setStatusSaving] = useState(false);
  const [confirmAction, setConfirmAction] = useState<'upgrade' | 'fork' | null>(null);

  const [title, setTitle] = useState('');
  const [categoryCode, setCategoryCode] = useState('');
  const [sku, setSku] = useState('');
  const [hookType, setHookType] = useState('');
  const [refVideoUrl, setRefVideoUrl] = useState('');
  const [planDuration, setPlanDuration] = useState('');

  const [presets, setPresets] = useState<ScriptPresetItem[]>([]);
  const [translations, setTranslations] = useState<ScriptTranslationItem[]>([]);

  const reloadScript = async () => {
    try {
      const detail = await getScriptV2(currentId);
      setScript(detail);
      setTitle(detail.title ?? '');
      setCategoryCode(detail.categoryCode ?? '');
      setSku(detail.sku ?? '');
      setHookType(detail.hookType ?? '');
      setRefVideoUrl(detail.refVideoUrl ?? '');
      setPlanDuration(detail.planDuration === null ? '' : String(detail.planDuration));
      const [p, t] = await Promise.all([
        getScriptPresetsV2(currentId).catch(() => [] as ScriptPresetItem[]),
        getScriptTranslationsV2(currentId).catch(() => [] as ScriptTranslationItem[]),
      ]);
      setPresets(p);
      setTranslations(t);
    } catch (err) {
      toast.error(getApiErrorMessage(err, '加载脚本详情失败'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setLoading(true);
    void reloadScript();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentId]);

  const saveMain = async () => {
    if (!script) return;
    setSaving(true);
    try {
      const updated = await updateScriptV2(currentId, {
        title: title.trim(),
        categoryCode: categoryCode.trim(),
        sku: sku.trim() || null,
        hookType,
        refVideoUrl: refVideoUrl.trim() || null,
        planDuration: planDuration === '' ? null : Number(planDuration),
      });
      setScript(updated);
      toast.success('基础信息已保存');
    } catch (err) {
      toast.error(getApiErrorMessage(err, '保存基础信息失败'));
    } finally {
      setSaving(false);
    }
  };

  const applyScore = async (score: number) => {
    if (!script || scoreSaving) return;
    setScoreSaving(true);
    try {
      const updated = await scoreScriptV2(currentId, { qualityScore: score });
      setScript(updated);
      toast.success(`质量分已保存：${score}`);
    } catch (err) {
      toast.error(getApiErrorMessage(err, '保存质量分失败'));
    } finally {
      setScoreSaving(false);
    }
  };

  const changeStatus = async (status: string) => {
    if (!script || statusSaving) return;
    setStatusSaving(true);
    try {
      const updated = await updateScriptStatusV2(currentId, { status });
      setScript(updated);
      toast.success(`状态已切换为「${status}」`);
    } catch (err) {
      toast.error(getApiErrorMessage(err, '切换状态失败'));
    } finally {
      setStatusSaving(false);
    }
  };

  const doUpgrade = async () => {
    setConfirmAction(null);
    try {
      const res = await upgradeScriptV2(currentId);
      toast.success(`已升版，新脚本编号：${res.scriptId}`);
      setCurrentId(res.scriptId);
    } catch (err) {
      toast.error(getApiErrorMessage(err, '升版失败'));
    }
  };

  const doFork = async () => {
    setConfirmAction(null);
    try {
      const res = await forkScriptV2(currentId);
      toast.success(`已裂变，新脚本编号：${res.scriptId}`);
      setCurrentId(res.scriptId);
    } catch (err) {
      toast.error(getApiErrorMessage(err, '裂变失败'));
    }
  };

  if (loading) {
    return <p className="p-6 text-xs text-muted-foreground">加载中...</p>;
  }

  return (
    <div className="p-6 space-y-6">
      <PageHeader
        title={script?.title ?? '脚本编辑'}
        description={
          script ? `编号 ${script.scriptId} · 钩子 ${hookTypeLabel(script.hookType)}` : undefined
        }
        action={
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={onBack}>
              <ArrowLeft className="h-4 w-4" />
              返回列表
            </Button>
            <Button variant="secondary" onClick={() => setConfirmAction('upgrade')}>
              <ArrowUpRight className="h-4 w-4" />
              升版
            </Button>
            <Button variant="secondary" onClick={() => setConfirmAction('fork')}>
              <Copy className="h-4 w-4" />
              裂变
            </Button>
            <Button onClick={() => void saveMain()} disabled={saving}>
              <Save className="h-4 w-4" />
              {saving ? '保存中...' : '保存基础信息'}
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* 基础信息 */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">基础信息</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <label className={labelClass}>标题</label>
              <Input
                value={title}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setTitle(e.target.value)}
                className={inputClass}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelClass}>类目编码</label>
                <Input
                  value={categoryCode}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                    setCategoryCode(e.target.value)
                  }
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>适用产品 SKU</label>
                <Input
                  value={sku}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSku(e.target.value)}
                  className={inputClass}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelClass}>钩子类型</label>
                <Select value={hookType} onValueChange={setHookType}>
                  <SelectTrigger className={inputClass}>
                    <SelectValue placeholder="未选择" />
                  </SelectTrigger>
                  <SelectContent>
                    {HOOK_TYPE_OPTIONS.map((o) => (
                      <SelectItem key={o.value} value={o.value}>
                        {o.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className={labelClass}>计划时长（秒）</label>
                <Input
                  type="number"
                  min={0}
                  value={planDuration}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                    setPlanDuration(e.target.value)
                  }
                  className={inputClass}
                />
              </div>
            </div>
            <div>
              <label className={labelClass}>参考视频链接</label>
              <Input
                value={refVideoUrl}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setRefVideoUrl(e.target.value)
                }
                className={inputClass}
              />
            </div>
          </CardContent>
        </Card>

        {/* 质量分 / 状态 */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">质量分与状态</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs text-muted-foreground">质量分（0-10）</label>
                <span className="text-xs text-muted-foreground">
                  {script?.scoredAt ? `评分时间 ${formatDateTime(script.scoredAt)}` : '未评分'}
                </span>
              </div>
              <div className="flex flex-wrap gap-1">
                {Array.from({ length: 11 }, (_, i) => i).map((n) => (
                  <Button
                    key={n}
                    size="sm"
                    variant={script?.qualityScore === n ? 'default' : 'outline'}
                    disabled={scoreSaving}
                    className="h-7 w-8 px-0 text-xs"
                    onClick={() => void applyScore(n)}
                  >
                    {n}
                  </Button>
                ))}
              </div>
            </div>
            <div>
              <label className={labelClass}>状态</label>
              <Select
                value={script?.status ?? ''}
                onValueChange={(v: string) => void changeStatus(v)}
              >
                <SelectTrigger className={inputClass}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SCRIPT_V2_STATUSES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {script && (
                <div className="mt-2">
                  <Tag color={STATUS_TAG_COLOR[script.status] ?? 'gray'}>{script.status}</Tag>
                </div>
              )}
            </div>
            {statusSaving && (
              <p className="text-xs text-muted-foreground">状态切换中...</p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* 分镜 */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">分镜（P-12）</CardTitle>
        </CardHeader>
        <CardContent>
          <ShotTable
            scriptId={currentId}
            onSaved={() => void reloadScript()}
          />
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* 预设（只读） */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              预设（{presets.length} 个）
            </CardTitle>
          </CardHeader>
          <CardContent>
            {presets.length === 0 ? (
              <p className="text-xs text-muted-foreground">暂无预设</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border text-muted-foreground">
                      <th className="text-left py-1.5 pr-3 font-medium">编号</th>
                      <th className="text-left py-1.5 pr-3 font-medium">国家/语言</th>
                      <th className="text-left py-1.5 pr-3 font-medium">角色</th>
                      <th className="text-left py-1.5 font-medium">语速</th>
                    </tr>
                  </thead>
                  <tbody>
                    {presets.slice(0, 5).map((p) => (
                      <tr key={p.presetId} className="border-b border-border/60">
                        <td className="py-1.5 pr-3 font-mono">{p.presetId}</td>
                        <td className="py-1.5 pr-3">
                          {p.countryCode ?? '--'} / {p.langCode ?? '--'}
                        </td>
                        <td className="py-1.5 pr-3">{p.charId ?? '--'}</td>
                        <td className="py-1.5">{p.speed ?? '--'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>

        {/* 译文（只读） */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">译文（{translations.length} 条）</CardTitle>
          </CardHeader>
          <CardContent>
            {translations.length === 0 ? (
              <p className="text-xs text-muted-foreground">暂无译文</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border text-muted-foreground">
                      <th className="text-left py-1.5 pr-3 font-medium">镜号</th>
                      <th className="text-left py-1.5 pr-3 font-medium">语言/类型</th>
                      <th className="text-left py-1.5 pr-3 font-medium">状态</th>
                      <th className="text-left py-1.5 font-medium">内容</th>
                    </tr>
                  </thead>
                  <tbody>
                    {translations.slice(0, 5).map((t, idx) => (
                      <tr key={`${t.shotNo}-${t.langCode}-${t.copyType}-${idx}`} className="border-b border-border/60">
                        <td className="py-1.5 pr-3">{t.shotNo}</td>
                        <td className="py-1.5 pr-3">
                          {t.langCode} / {t.copyType}
                        </td>
                        <td className="py-1.5 pr-3">{t.confirmStatus ?? '--'}</td>
                        <td className="py-1.5 max-w-[220px] truncate">{t.content ?? '--'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* 升版 / 裂变二次确认 */}
      <ConfirmDialog
        open={confirmAction !== null}
        title={confirmAction === 'upgrade' ? '确认升版' : '确认裂变'}
        message={
          confirmAction === 'upgrade'
            ? '将基于当前脚本生成一个新版本脚本，确认继续？'
            : '将基于当前脚本裂变出一个新脚本，确认继续？'
        }
        confirmText={confirmAction === 'upgrade' ? '确认升版' : '确认裂变'}
        onConfirm={() => void (confirmAction === 'upgrade' ? doUpgrade() : doFork())}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
};

export default EditPage;
