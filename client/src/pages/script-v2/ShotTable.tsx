import React, { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { ChevronDown, ChevronUp, Plus, Save, Trash2 } from 'lucide-react';
import { Button } from '@client/src/components/ui/button';
import { Input } from '@client/src/components/ui/input';
import { Textarea } from '@client/src/components/ui/textarea';
import {
  getScriptShotsV2,
  saveScriptShotsV2,
  type ScriptShotPayload,
  type ScriptShotV2,
} from '@client/src/api/script-v2';
import { getApiErrorMessage } from '@client/src/lib/api-error';
import { validateStickerText } from '@client/src/pages/script-v2/types';

interface ShotTableProps {
  scriptId: string;
  /** 整表保存成功后回调（编辑页据此刷新主表分镜数 / 计划时长） */
  onSaved?: () => void;
}

type ShotTextField =
  | 'sceneName'
  | 'sceneDesc'
  | 'shotSize'
  | 'camera'
  | 'transition'
  | 'visualDesc'
  | 'action'
  | 'voiceTextCn'
  | 'voiceTextLocal'
  | 'stickerText'
  | 'refNeed'
  | 'sfx'
  | 'postIntent';

const toEmptyShot = (shotNo: number): ScriptShotV2 => ({
  scriptId: '',
  shotNo,
  sceneName: '',
  sceneDesc: '',
  duration: 4.0,
  shotSize: '',
  camera: '',
  transition: '',
  visualDesc: '',
  action: '',
  voiceTextCn: '',
  voiceTextLocal: '',
  stickerText: '',
  refNeed: '',
  sfx: '',
  postIntent: '',
  charCount: null,
  isDeleted: false,
});

function cloneShots(shots: ScriptShotV2[]): ScriptShotV2[] {
  return shots.map((s) => ({ ...s }));
}

const ShotTable: React.FC<ShotTableProps> = ({ scriptId, onSaved }) => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [shots, setShots] = useState<ScriptShotV2[]>([]);
  const [snapshot, setSnapshot] = useState<string>('');

  const load = async () => {
    setLoading(true);
    try {
      const res = await getScriptShotsV2(scriptId);
      const raw = res.items ?? [];
      if (raw.length === 0) {
        // 0 分镜脚本进入编辑页时自动铺 4 行空白分镜（对应模板默认 shotCount=4）
        const seeded = [1, 2, 3, 4].map((n) => toEmptyShot(n));
        setShots(cloneShots(seeded));
        setSnapshot(JSON.stringify(seeded));
      } else {
        setShots(cloneShots(raw));
        setSnapshot(JSON.stringify(raw));
      }
    } catch (err) {
      toast.error(getApiErrorMessage(err, '加载分镜失败'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scriptId]);

  const dirty = useMemo(() => JSON.stringify(shots) !== snapshot, [shots, snapshot]);

  const updateRow = (index: number, patch: Partial<ScriptShotV2>) => {
    setShots((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  };

  const updateText = (index: number, field: ShotTextField, value: string) => {
    updateRow(index, { [field]: value } as Partial<ScriptShotV2>);
  };

  const addRow = () => {
    setShots((prev) => [...prev, toEmptyShot(prev.length + 1)]);
  };

  const removeRow = (index: number) => {
    setShots((prev) => prev.filter((_, i) => i !== index));
  };

  const moveRow = (index: number, direction: -1 | 1) => {
    setShots((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  /** 与后端一致的即时校验，返回第一条中文错误原因；放行返回 null */
  const validate = (): string | null => {
    if (shots.length === 0) return null; // 清空允许
    if (shots.length < 4) return '分镜数不能少于 4 个（如需清空请先删除全部镜头）';
    for (let i = 0; i < shots.length; i++) {
      const row = shots[i];
      const no = i + 1;
      if (!(row.duration > 0) || row.duration > 5) {
        return `第 ${no} 镜时长须大于 0 且不超过 5 秒`;
      }
      if (!row.voiceTextCn.trim()) return `第 ${no} 镜口播中文不能为空`;
      if (!row.voiceTextLocal.trim()) return `第 ${no} 镜口播本地语不能为空`;
      const stickerErr = validateStickerText(row.stickerText);
      if (stickerErr) return `第 ${no} 镜贴纸：${stickerErr}`;
    }
    return null;
  };

  const save = async () => {
    const err = validate();
    if (err) {
      toast.error(err);
      return;
    }
    setSaving(true);
    try {
      const payload: ScriptShotPayload[] = shots.map((row, idx) => ({
        shotNo: idx + 1,
        sceneName: row.sceneName.trim(),
        sceneDesc: row.sceneDesc?.trim() || null,
        duration: row.duration,
        shotSize: row.shotSize?.trim() || null,
        camera: row.camera?.trim() || null,
        transition: row.transition?.trim() || null,
        visualDesc: row.visualDesc?.trim() || null,
        action: row.action?.trim() || null,
        voiceTextCn: row.voiceTextCn.trim(),
        voiceTextLocal: row.voiceTextLocal.trim(),
        stickerText: row.stickerText?.trim() || null,
        refNeed: row.refNeed?.trim() || null,
        sfx: row.sfx?.trim() || null,
        postIntent: row.postIntent?.trim() || null,
      }));
      const res = await saveScriptShotsV2(scriptId, payload);
      setShots(cloneShots(res.items ?? []));
      setSnapshot(JSON.stringify(res.items ?? []));
      toast.success('分镜已保存');
      onSaved?.();
    } catch (err) {
      toast.error(getApiErrorMessage(err, '保存分镜失败'));
    } finally {
      setSaving(false);
    }
  };

  const textCell = (
    index: number,
    field: ShotTextField,
    placeholder: string,
    className = 'h-7 text-xs',
  ) => (
    <Input
      value={shots[index][field] ?? ''}
      onChange={(e: React.ChangeEvent<HTMLInputElement>) => updateText(index, field, e.target.value)}
      placeholder={placeholder}
      className={className}
    />
  );

  const areaCell = (index: number, field: ShotTextField, placeholder: string) => (
    <Textarea
      value={shots[index][field] ?? ''}
      onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => updateText(index, field, e.target.value)}
      placeholder={placeholder}
      className="min-h-[2.5rem] h-auto text-xs"
    />
  );

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span>分镜 {shots.length} 条</span>
          {dirty && <span className="text-yellow-600 font-medium">有未保存改动</span>}
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={addRow} disabled={saving}>
            <Plus className="h-3 w-3" />
            新增镜头
          </Button>
          <Button size="sm" onClick={() => void save()} disabled={saving || !dirty}>
            <Save className="h-3 w-3" />
            {saving ? '保存中...' : '保存分镜'}
          </Button>
        </div>
      </div>

      {loading ? (
        <p className="text-center text-xs text-muted-foreground py-8">加载中...</p>
      ) : shots.length === 0 ? (
        <div className="border border-dashed border-border rounded-md py-10 text-center text-xs text-muted-foreground">
          还没有分镜，点『新增镜头』开始
        </div>
      ) : (
        <div className="overflow-x-auto border border-border rounded-md">
          <table className="w-full text-xs">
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
                <th className="text-left py-2 pr-3 font-medium min-w-[160px]">口播中文</th>
                <th className="text-left py-2 pr-3 font-medium min-w-[160px]">口播本地语</th>
                <th className="text-left py-2 pr-3 font-medium w-24">贴纸关键词</th>
                <th className="text-left py-2 pr-3 font-medium w-28">参考图需求</th>
                <th className="text-left py-2 pr-3 font-medium w-24">音效</th>
                <th className="text-left py-2 pr-3 font-medium w-28">后期意图</th>
                <th className="text-left py-2 font-medium w-24">操作</th>
              </tr>
            </thead>
            <tbody>
              {shots.map((row, index) => (
                <tr key={`${row.shotNo}-${index}`} className="border-b border-border/60">
                  <td className="py-1.5 pr-3 font-mono">{index + 1}</td>
                  <td className="py-1.5 pr-3">{textCell(index, 'sceneName', '如 卧室梳妆台')}</td>
                  <td className="py-1.5 pr-3">{areaCell(index, 'sceneDesc', '光线/时段/背景')}</td>
                  <td className="py-1.5 pr-3">
                    <Input
                      type="number"
                      min={0}
                      max={5}
                      step={0.1}
                      value={row.duration}
                      onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                        updateRow(index, { duration: Number(e.target.value) || 0 })
                      }
                      className="h-7 text-xs w-20"
                    />
                  </td>
                  <td className="py-1.5 pr-3">{textCell(index, 'shotSize', '景别')}</td>
                  <td className="py-1.5 pr-3">{textCell(index, 'camera', '运镜')}</td>
                  <td className="py-1.5 pr-3">{textCell(index, 'transition', '转场')}</td>
                  <td className="py-1.5 pr-3">{areaCell(index, 'visualDesc', '画面描述')}</td>
                  <td className="py-1.5 pr-3">{textCell(index, 'action', '动作')}</td>
                  <td className="py-1.5 pr-3">{areaCell(index, 'voiceTextCn', '口播中文母版')}</td>
                  <td className="py-1.5 pr-3">
                    {areaCell(index, 'voiceTextLocal', '口播本地语言')}
                  </td>
                  <td className="py-1.5 pr-3">{textCell(index, 'stickerText', '单个关键词')}</td>
                  <td className="py-1.5 pr-3">{textCell(index, 'refNeed', '参考图需求')}</td>
                  <td className="py-1.5 pr-3">{textCell(index, 'sfx', '音效')}</td>
                  <td className="py-1.5 pr-3">{textCell(index, 'postIntent', '后期意图')}</td>
                  <td className="py-1.5">
                    <div className="flex items-center gap-0.5">
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 text-muted-foreground"
                        title="上移"
                        disabled={index === 0 || saving}
                        onClick={() => moveRow(index, -1)}
                      >
                        <ChevronUp className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 text-muted-foreground"
                        title="下移"
                        disabled={index === shots.length - 1 || saving}
                        onClick={() => moveRow(index, 1)}
                      >
                        <ChevronDown className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 text-muted-foreground hover:text-destructive"
                        title="删除镜头"
                        disabled={saving}
                        onClick={() => removeRow(index)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default ShotTable;
