import React, { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { RefreshCw, Save, KeyRound, Cpu } from 'lucide-react';
import PageHeader from '@client/src/components/ui/PageHeader';
import Tag from '@client/src/components/ui/Tag';
import { Card, CardContent, CardHeader, CardTitle } from '@client/src/components/ui/card';
import { Button } from '@client/src/components/ui/button';
import { Input } from '@client/src/components/ui/input';
import { Switch } from '@client/src/components/ui/switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@client/src/components/ui/select';
import {
  getBindings,
  getProviders,
  getProviderModels,
  updateBinding,
  type BindingItem,
  type ProviderItem,
  type ProviderModelItem,
} from '@client/src/api/model-config-v2';

interface ModelOption {
  modelId: string;
  capability: string;
  providerCode: string;
}

const CAP_LABELS: Record<string, string> = {
  text: '文本生成',
  image_generation: '图片生成',
  video_generation: '视频生成',
  video_editing: '视频剪辑',
  vision: '视觉理解',
  tts: '语音合成',
  asr: '语音转写',
  embedding: '向量',
  video_understanding: '视频理解',
  agent: 'Agent 调用',
  image_editing: '图片编辑',
  audio: '音频',
  rerank: '重排',
};

const STATUS_TAG: Record<string, 'green' | 'yellow' | 'gray'> = {
  connected: 'green',
  abnormal: 'yellow',
  disabled: 'gray',
};

const ModelBindingsPage: React.FC = () => {
  const [providers, setProviders] = useState<ProviderItem[]>([]);
  const [bindings, setBindings] = useState<BindingItem[]>([]);
  const [models, setModels] = useState<ModelOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [drafts, setDrafts] = useState<Record<string, Partial<BindingItem>>>({});
  const [saving, setSaving] = useState<string | null>(null);
  const [keyword, setKeyword] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const [p, b] = await Promise.all([getProviders(), getBindings()]);
      setProviders(p);
      setBindings(b);
      const modelLists = await Promise.all(
        p.map((x) => getProviderModels(x.providerCode).catch(() => [] as ProviderModelItem[])),
      );
      const flat: ModelOption[] = [];
      modelLists.forEach((list, idx) => {
        list.forEach((m) => {
          flat.push({ modelId: m.modelId, capability: m.capability, providerCode: p[idx].providerCode });
        });
      });
      setModels(flat);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '加载模型配置失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const modelOptions = useMemo(() => {
    const seen = new Set<string>();
    return models.filter((m) => {
      const key = `${m.providerCode}:${m.modelId}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [models]);

  const filtered = useMemo(
    () =>
      bindings.filter(
        (b) => !keyword || b.callPoint.toLowerCase().includes(keyword.toLowerCase()),
      ),
    [bindings, keyword],
  );

  const setDraft = (callPoint: string, patch: Partial<BindingItem>) => {
    setDrafts((prev) => ({ ...prev, [callPoint]: { ...prev[callPoint], ...patch } }));
  };

  const valueOf = <K extends keyof BindingItem>(b: BindingItem, key: K): BindingItem[K] =>
    (drafts[b.callPoint]?.[key] ?? b[key]) as BindingItem[K];

  const save = async (b: BindingItem) => {
    const draft = drafts[b.callPoint];
    if (!draft) return;
    setSaving(b.callPoint);
    try {
      const updated = await updateBinding(b.callPoint, {
        primaryModel: draft.primaryModel,
        fallbackModels: draft.fallbackModels,
        timeoutS: draft.timeoutS ?? null,
        concurrency: draft.concurrency ?? null,
        enabled: draft.enabled,
      });
      setBindings((prev) => prev.map((x) => (x.callPoint === b.callPoint ? updated : x)));
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[b.callPoint];
        return next;
      });
      toast.success(`已保存：${b.callPoint}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '保存失败');
    } finally {
      setSaving(null);
    }
  };

  return (
    <div className="p-6 space-y-6">
      <PageHeader
        title="模型绑定"
        description="按调用点独立配置主模型与备选链路，改完即时生效"
        action={
          <Button variant="outline" onClick={() => void load()} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            刷新
          </Button>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {providers.map((p) => (
          <Card key={p.providerCode}>
            <CardHeader>
              <div className="flex items-center gap-2 flex-wrap">
                <CardTitle className="text-base">{p.displayName}</CardTitle>
                <Tag color={STATUS_TAG[p.status] ?? 'gray'}>{p.status}</Tag>
                <Tag color="yellow">优先级 {p.priority ?? '-'}</Tag>
              </div>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              <div>
                <span className="text-muted-foreground">Base URL</span>
                <p className="font-mono truncate">{p.baseUrl || '-'}</p>
              </div>
              <div className="flex items-center gap-1">
                <KeyRound className="h-3 w-3 text-muted-foreground" />
                <span className="font-mono">{p.maskedKey || '未配置'}</span>
                <span className="text-muted-foreground">/ {p.authType ?? '-'}</span>
              </div>
              <div className="flex items-center gap-1">
                <Cpu className="h-3 w-3 text-muted-foreground" />
                <span>可用模型 {p.modelCount} 个</span>
              </div>
              {(p.capabilities ?? []).length > 0 && (
                <div className="flex flex-wrap gap-1 pt-1">
                  {(p.capabilities ?? []).map((c) => (
                    <Tag key={c} color="blue">
                      {CAP_LABELS[c] ?? c}
                    </Tag>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <CardTitle className="text-base">调用点绑定（{bindings.length} 个）</CardTitle>
            <Input
              value={keyword}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setKeyword(e.target.value)}
              placeholder="搜索调用点"
              className="w-56 h-8 text-xs"
            />
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-border text-muted-foreground">
                  <th className="text-left py-2 pr-3 font-medium">调用点</th>
                  <th className="text-left py-2 pr-3 font-medium min-w-[260px]">主模型</th>
                  <th className="text-left py-2 pr-3 font-medium">备选</th>
                  <th className="text-left py-2 pr-3 font-medium w-24">超时(s)</th>
                  <th className="text-left py-2 pr-3 font-medium w-20">启用</th>
                  <th className="text-left py-2 font-medium w-24">操作</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((b) => {
                  const dirty = Boolean(drafts[b.callPoint]);
                  return (
                    <tr key={b.callPoint} className="border-b border-border/60">
                      <td className="py-1.5 pr-3 font-mono">{b.callPoint}</td>
                      <td className="py-1.5 pr-3">
                        <Select
                          value={valueOf(b, 'primaryModel')}
                          onValueChange={(val: string) => setDraft(b.callPoint, { primaryModel: val })}
                        >
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {modelOptions.map((m) => (
                              <SelectItem key={`${m.providerCode}:${m.modelId}`} value={m.modelId}>
                                {m.modelId}（{CAP_LABELS[m.capability] ?? m.capability}）
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </td>
                      <td className="py-1.5 pr-3 text-muted-foreground">
                        {b.fallbackModels.length === 0
                          ? '无'
                          : b.fallbackModels.map((f) => f.model).join(' → ')}
                      </td>
                      <td className="py-1.5 pr-3">
                        <Input
                          type="number"
                          value={valueOf(b, 'timeoutS') ?? ''}
                          onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                            setDraft(b.callPoint, {
                              timeoutS: e.target.value === '' ? null : Number(e.target.value),
                            })
                          }
                          className="h-8 text-xs w-20"
                        />
                      </td>
                      <td className="py-1.5 pr-3">
                        <Switch
                          checked={Boolean(valueOf(b, 'enabled'))}
                          onCheckedChange={(v: boolean) => setDraft(b.callPoint, { enabled: v })}
                        />
                      </td>
                      <td className="py-1.5">
                        <Button
                          size="sm"
                          variant={dirty ? 'default' : 'outline'}
                          disabled={!dirty || saving === b.callPoint}
                          onClick={() => void save(b)}
                          className="h-7 text-xs"
                        >
                          <Save className="h-3 w-3" />
                          {saving === b.callPoint ? '保存中' : '保存'}
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {loading && <p className="text-center text-xs text-muted-foreground py-6">加载中...</p>}
        </CardContent>
      </Card>
    </div>
  );
};

export default ModelBindingsPage;