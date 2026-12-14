import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowUpRight,
  Copy,
  Download,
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
  exportScriptV2,
  forkScriptV2,
  getScriptMetaV2,
  getScriptV2,
  scoreScriptV2,
  updateScriptStatusV2,
  updateScriptV2,
  upgradeScriptV2,
  type ScriptMeta,
  type ScriptV2,
} from '@client/src/api/script-v2';
import { getApiErrorMessage } from '@client/src/lib/api-error';
import {
  HOOK_TYPE_VALUES,
  SPEED_OPTIONS,
  SCRIPT_V2_SOURCES,
  SCRIPT_V2_STATUSES,
  STATUS_TAG_COLOR,
  formatDateTime,
  optionLabel,
  optionValue,
  validateQualityScore,
} from '@client/src/pages/script-v2/types';

interface FormState {
  title: string;
  categoryCode: string;
  sku: string;
  source: string;
  status: string;
  qualityScore: number;
  refVideoUrl: string;
  countryCode: string;
  langCode: string;
  charId: string;
  charDesc: string;
  voiceCode: string;
  speed: string;
  stressWords: string;
  styling: string;
  bgmId: string;
  hookType: string;
}

const fromScript = (s: ScriptV2): FormState => ({
  title: s.title ?? '',
  categoryCode: s.categoryCode ?? '',
  sku: s.sku ?? '',
  source: s.source ?? '人工',
  status: s.status ?? '草稿',
  qualityScore: s.qualityScore,
  refVideoUrl: s.refVideoUrl ?? '',
  countryCode: s.countryCode ?? '',
  langCode: s.langCode ?? '',
  charId: s.charId ?? '',
  charDesc: s.charDesc ?? '',
  voiceCode: s.voiceCode ?? '',
  speed: s.speed || '1.0',
  stressWords: s.stressWords ?? '',
  styling: s.styling ?? '',
  bgmId: s.bgmId ?? '',
  hookType: s.hookType ?? '',
});

const labelClass = 'block text-xs text-muted-foreground mb-1.5';
const inputClass = 'h-8 text-xs';

const EditPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [detail, setDetail] = useState<ScriptV2 | null>(null);
  const [meta, setMeta] = useState<ScriptMeta | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [scoreSaving, setScoreSaving] = useState(false);
  const [statusSaving, setStatusSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [confirmAction, setConfirmAction] = useState<'upgrade' | 'fork' | null>(null);

  const reload = async () => {
    if (!id) return;
    setLoading(true);
    try {
      const [d, m] = await Promise.all([
        getScriptV2(id),
        getScriptMetaV2().catch(() => null),
      ]);
      setDetail(d);
      setMeta(m);
      setForm(fromScript(d));
    } catch (err) {
      toast.error(getApiErrorMessage(err, '加载脚本详情失败'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const patchForm = (patch: Partial<FormState>) => {
    setForm((prev) => (prev ? { ...prev, ...patch } : prev));
  };

  const validateMain = (): string | null => {
    if (!form) return '表单未加载';
    if (!form.title.trim()) return '标题必填';
    if (!form.categoryCode) return '类目必选';
    if (!form.countryCode) return '国家必选';
    if (!form.langCode) return '语言必选';
    if (!form.voiceCode.trim()) return '音色必填';
    if (!form.styling.trim()) return '造型必填';
    if (!form.bgmId) return 'BGM 必选';
    if (!form.hookType) return '钩子类型必选';
    if (!form.charId.trim() && !form.charDesc.trim()) {
      return '人物（char_id）与人物描述至少填写一个';
    }
    const scoreErr = validateQualityScore(form.qualityScore);
    if (scoreErr) return scoreErr;
    if (meta) {
      const bgmValues = meta.bgms.map(optionValue);
      if (bgmValues.length > 0 && !bgmValues.includes(form.bgmId)) {
        return '所选 BGM 不在 BGM 库中';
      }
    }
    return null;
  };

  const saveMain = async () => {
    if (!id || !form) return;
    const err = validateMain();
    if (err) {
      toast.error(err);
      return;
    }
    setSaving(true);
    try {
      const updated = await updateScriptV2(id, {
        title: form.title.trim(),
        categoryCode: form.categoryCode,
        sku: form.sku.trim() || null,
        source: form.source,
        status: form.status,
        qualityScore: form.qualityScore,
        refVideoUrl: form.refVideoUrl.trim() || null,
        countryCode: form.countryCode,
        langCode: form.langCode,
        charId: form.charId.trim() || null,
        charDesc: form.charDesc.trim() || null,
        voiceCode: form.voiceCode.trim(),
        speed: form.speed,
        stressWords: form.stressWords.trim() || null,
        styling: form.styling.trim(),
        bgmId: form.bgmId,
        hookType: form.hookType,
      });
      setDetail(updated);
      setForm(fromScript(updated));
      toast.success('基础信息已保存');
    } catch (err) {
      toast.error(getApiErrorMessage(err, '保存基础信息失败'));
    } finally {
      setSaving(false);
    }
  };

  const applyScore = async (score: number) => {
    if (!id || scoreSaving) return;
    setScoreSaving(true);
    try {
      const updated = await scoreScriptV2(id, { qualityScore: score });
      setDetail(updated);
      setForm(fromScript(updated));
      toast.success(`质量分已保存：${score}`);
    } catch (err) {
      toast.error(getApiErrorMessage(err, '保存质量分失败'));
    } finally {
      setScoreSaving(false);
    }
  };

  const changeStatus = async (status: string) => {
    if (!id || statusSaving) return;
    setStatusSaving(true);
    try {
      const updated = await updateScriptStatusV2(id, { status });
      setDetail(updated);
      setForm(fromScript(updated));
      toast.success(`状态已切换为「${status}」`);
    } catch (err) {
      toast.error(getApiErrorMessage(err, '切换状态失败'));
    } finally {
      setStatusSaving(false);
    }
  };

  const doUpgrade = async () => {
    if (!id) return;
    setConfirmAction(null);
    try {
      const res = await upgradeScriptV2(id, {});
      toast.success(`已升版，新脚本编号：${res.scriptId}`);
      navigate(`/scripts-v2/${res.scriptId}`);
    } catch (err) {
      toast.error(getApiErrorMessage(err, '升版失败'));
    }
  };

  const doFork = async () => {
    if (!id) return;
    setConfirmAction(null);
    try {
      const res = await forkScriptV2(id, {});
      toast.success(`已裂变，新脚本编号：${res.scriptId}`);
      navigate(`/scripts-v2/${res.scriptId}`);
    } catch (err) {
      toast.error(getApiErrorMessage(err, '裂变失败'));
    }
  };

  const handleExport = async () => {
    if (!id) return;
    setExporting(true);
    try {
      const data = await exportScriptV2(id);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${detail?.scriptId ?? id}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success('已导出 JSON');
    } catch (err) {
      toast.error(getApiErrorMessage(err, '导出 JSON 失败'));
    } finally {
      setExporting(false);
    }
  };

  if (loading || !form || !detail) {
    return <p className="p-6 text-xs text-muted-foreground">加载中...</p>;
  }

  const statusOptions = meta?.statusOptions ?? SCRIPT_V2_STATUSES.map((s) => s);
  const sourceOptions = meta?.sourceOptions ?? SCRIPT_V2_SOURCES.map((s) => s);
  const speedOptions = meta?.speedOptions ?? SPEED_OPTIONS.map((s) => s);
  const hookOptions = meta?.hookTypeOptions ?? HOOK_TYPE_VALUES.map((h) => h);
  const countryOptions = meta?.countries ?? [];
  const langOptions = meta?.langs ?? [];
  const bgmOptions = meta?.bgms ?? [];
  // 人物下拉按国家过滤：国家未选时显示全部；选中国家后只显示同国家人物
  const charOptions = (meta?.chars ?? []).filter((o) => {
    if (!form?.countryCode) return true;
    const code = typeof o === 'string' ? o : o.countryCode;
    return code === form.countryCode;
  });
  const categoryOptions = meta?.categories ?? [];

  return (
    <div className="p-6 space-y-6">
      <PageHeader
        title={detail.title || '脚本编辑'}
        description={`编号 ${detail.scriptId} · 分镜 ${detail.shotCount ?? '--'} 个 · 计划时长 ${
          detail.planDuration === null || detail.planDuration === undefined
            ? '--'
            : `${detail.planDuration}s`
        }`}
        action={
          <div className="flex items-center gap-2 flex-wrap">
            <Button variant="outline" onClick={() => navigate('/scripts-v2')}>
              <ArrowLeft className="h-4 w-4" />
              返回
            </Button>
            <Button variant="outline" onClick={() => void handleExport()} disabled={exporting}>
              <Download className="h-4 w-4" />
              {exporting ? '导出中...' : '导出 JSON'}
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
              {saving ? '保存中...' : '保存'}
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* 主表信息 */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">主表信息</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <label className={labelClass}>
                标题 <span className="text-destructive">*</span>
              </label>
              <Input
                value={form.title}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  patchForm({ title: e.target.value })
                }
                className={inputClass}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelClass}>
                  类目 <span className="text-destructive">*</span>
                </label>
                <Select
                  value={form.categoryCode}
                  onValueChange={(v: string) => patchForm({ categoryCode: v })}
                >
                  <SelectTrigger className={inputClass}>
                    <SelectValue placeholder="选择类目" />
                  </SelectTrigger>
                  <SelectContent>
                    {categoryOptions.map((o) => (
                      <SelectItem key={optionValue(o)} value={optionValue(o)}>
                        {optionLabel(o)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className={labelClass}>适用产品 SKU</label>
                <Input
                  value={form.sku}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                    patchForm({ sku: e.target.value })
                  }
                  placeholder="空 = 类目通用脚本"
                  className={inputClass}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelClass}>
                  国家 <span className="text-destructive">*</span>
                </label>
                <Select
                  value={form.countryCode}
                  onValueChange={(v: string) => patchForm({ countryCode: v })}
                >
                  <SelectTrigger className={inputClass}>
                    <SelectValue placeholder="选择国家" />
                  </SelectTrigger>
                  <SelectContent>
                    {countryOptions.map((o) => (
                      <SelectItem key={optionValue(o)} value={optionValue(o)}>
                        {optionLabel(o)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className={labelClass}>
                  语言 <span className="text-destructive">*</span>
                </label>
                <Select
                  value={form.langCode}
                  onValueChange={(v: string) => patchForm({ langCode: v })}
                >
                  <SelectTrigger className={inputClass}>
                    <SelectValue placeholder="选择语言" />
                  </SelectTrigger>
                  <SelectContent>
                    {langOptions.map((o) => (
                      <SelectItem key={optionValue(o)} value={optionValue(o)}>
                        {optionLabel(o)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelClass}>人物（char_id）</label>
                <Select
                  value={form.charId}
                  onValueChange={(v: string) => patchForm({ charId: v })}
                >
                  <SelectTrigger className={inputClass}>
                    <SelectValue placeholder="选择人物或填写描述" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="">未选择</SelectItem>
                    {charOptions.map((o) => (
                      <SelectItem key={optionValue(o)} value={optionValue(o)}>
                        {optionLabel(o)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {!form.countryCode && (
                  <p className="text-[11px] text-muted-foreground mt-1">先选国家，再按国家筛选人物</p>
                )}
              </div>
              <div>
                <label className={labelClass}>人物描述</label>
                <Input
                  value={form.charDesc}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                    patchForm({ charDesc: e.target.value })
                  }
                  placeholder="人物与人物描述至少填一个"
                  className={inputClass}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelClass}>
                  音色 <span className="text-destructive">*</span>
                </label>
                <Input
                  value={form.voiceCode}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                    patchForm({ voiceCode: e.target.value })
                  }
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>语速</label>
                <Select
                  value={form.speed}
                  onValueChange={(v: string) => patchForm({ speed: v })}
                >
                  <SelectTrigger className={inputClass}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {speedOptions.map((o) => (
                      <SelectItem key={optionValue(o)} value={optionValue(o)}>
                        {optionLabel(o)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelClass}>重音词（顿号分隔）</label>
                <Input
                  value={form.stressWords}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                    patchForm({ stressWords: e.target.value })
                  }
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>
                  造型 <span className="text-destructive">*</span>
                </label>
                <Input
                  value={form.styling}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                    patchForm({ styling: e.target.value })
                  }
                  className={inputClass}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelClass}>
                  BGM <span className="text-destructive">*</span>
                </label>
                <Select
                  value={form.bgmId}
                  onValueChange={(v: string) => patchForm({ bgmId: v })}
                >
                  <SelectTrigger className={inputClass}>
                    <SelectValue placeholder="选择 BGM" />
                  </SelectTrigger>
                  <SelectContent>
                    {bgmOptions.map((o) => (
                      <SelectItem key={optionValue(o)} value={optionValue(o)}>
                        {optionLabel(o)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className={labelClass}>
                  钩子类型 <span className="text-destructive">*</span>
                </label>
                <Select
                  value={form.hookType}
                  onValueChange={(v: string) => patchForm({ hookType: v })}
                >
                  <SelectTrigger className={inputClass}>
                    <SelectValue placeholder="选择钩子类型" />
                  </SelectTrigger>
                  <SelectContent>
                    {hookOptions.map((o) => (
                      <SelectItem key={optionValue(o)} value={optionValue(o)}>
                        {optionLabel(o)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelClass}>来源</label>
                <Select
                  value={form.source}
                  onValueChange={(v: string) => patchForm({ source: v })}
                >
                  <SelectTrigger className={inputClass}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {sourceOptions.map((o) => (
                      <SelectItem key={optionValue(o)} value={optionValue(o)}>
                        {optionLabel(o)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className={labelClass}>参考视频链接</label>
                <Input
                  value={form.refVideoUrl}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                    patchForm({ refVideoUrl: e.target.value })
                  }
                  placeholder="https://..."
                  className={inputClass}
                />
              </div>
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
                <label className="text-xs text-muted-foreground">质量分（1–10）</label>
                <span className="text-xs text-muted-foreground">
                  {detail.scoredAt ? `评分时间 ${formatDateTime(detail.scoredAt)}` : '未评分'}
                </span>
              </div>
              <div className="flex flex-wrap gap-1">
                {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                  <Button
                    key={n}
                    size="sm"
                    variant={detail.qualityScore === n ? 'default' : 'outline'}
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
                value={form.status}
                onValueChange={(v: string) => void changeStatus(v)}
              >
                <SelectTrigger className={inputClass}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {statusOptions.map((o) => (
                    <SelectItem key={optionValue(o)} value={optionValue(o)}>
                      {optionLabel(o)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="mt-2">
                <Tag color={STATUS_TAG_COLOR[detail.status] ?? 'gray'}>{detail.status}</Tag>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-border">
              <div>
                <label className={labelClass}>分镜数（只读）</label>
                <p className="text-sm text-foreground">{detail.shotCount ?? '--'}</p>
              </div>
              <div>
                <label className={labelClass}>计划时长（只读）</label>
                <p className="text-sm text-foreground">
                  {detail.planDuration === null || detail.planDuration === undefined
                    ? '--'
                    : `${detail.planDuration}s`}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 分镜 */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">分镜（{detail.shotCount ?? 0} 条）</CardTitle>
        </CardHeader>
        <CardContent>
          <ShotTable scriptId={detail.scriptId} onSaved={() => void reload()} />
        </CardContent>
      </Card>

      {/* 升版 / 裂变二次确认 */}
      <ConfirmDialog
        open={confirmAction !== null}
        title={confirmAction === 'upgrade' ? '确认升版' : '确认裂变'}
        message={
          confirmAction === 'upgrade'
            ? '将基于当前脚本生成一个新版本脚本（-v2、-v3…），确认继续？'
            : '将基于当前脚本裂变出一个新脚本（-f1、-f2…），确认继续？'
        }
        confirmText={confirmAction === 'upgrade' ? '确认升版' : '确认裂变'}
        onConfirm={() => void (confirmAction === 'upgrade' ? doUpgrade() : doFork())}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
};

export default EditPage;
