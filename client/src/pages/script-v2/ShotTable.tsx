import React, { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Plus, Save, Trash2 } from 'lucide-react';
import { Button } from '@client/src/components/ui/button';
import { Input } from '@client/src/components/ui/input';
import { Textarea } from '@client/src/components/ui/textarea';
import {
  getScriptShotsV2,
  saveScriptShotsV2,
  type ScriptShotItem,
} from '@client/src/api/scripts-v2';
import { getApiErrorMessage } from '@client/src/lib/api-error';

interface ShotTableProps {
  scriptId: string;
  /** 整表保存成功后回调（编辑页据此刷新主表镜头数 / 计划时长） */
  onSaved?: () => void;
}

const toEmptyShot = (shotNo: number): ScriptShotItem => ({
  shotNo,
  sceneId: null,
  duration: 3,
  shotSize: null,
  camera: null,
  transition: null,
  visualDesc: '',
  action: null,
  voiceText: '',
  refNeed: null,
  postIntent: null,
  sfx: '',
  charCount: null,
});

function cloneShots(shots: ScriptShotItem[]): ScriptShotItem[] {
  return shots.map((s) => ({ ...s }));
}

const ShotTable: React.FC<ShotTableProps> = ({ scriptId, onSaved }) => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [shots, setShots] = useState<ScriptShotItem[]>([]);
  const [snapshot, setSnapshot] = useState<string>('');

  const load = async () => {
    setLoading(true);
    try {
      const list = await getScriptShotsV2(scriptId);
      setShots(cloneShots(list));
      setSnapshot(JSON.stringify(list));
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

  const dirty = useMemo(
    () => JSON.stringify(shots) !== snapshot,
    [shots, snapshot],
  );

  const rowDirty = useMemo(() => {
    const saved: ScriptShotItem[] = JSON.parse(snapshot || '[]');
    const savedMap = new Map(saved.map((s) => [s.shotNo, JSON.stringify(s)]));
    const set = new Set<number>();
    shots.forEach((row) => {
      if (savedMap.get(row.shotNo) !== JSON.stringify(row)) set.add(row.shotNo);
    });
    return set;
  }, [shots, snapshot]);

  const updateRow = (shotNo: number, patch: Partial<ScriptShotItem>) => {
    setShots((prev) =>
      prev.map((row) => (row.shotNo === shotNo ? { ...row, ...patch } : row)),
    );
  };

  const addRow = () => {
    setShots((prev) => {
      const nextNo = prev.reduce((max, s) => Math.max(max, s.shotNo), 0) + 1;
      return [...prev, toEmptyShot(nextNo)];
    });
  };

  const removeRow = (shotNo: number) => {
    setShots((prev) => prev.filter((row) => row.shotNo !== shotNo));
  };

  const save = async () => {
    setSaving(true);
    try {
      const saved = await saveScriptShotsV2(scriptId, cloneShots(shots));
      setShots(cloneShots(saved));
      setSnapshot(JSON.stringify(saved));
      toast.success('分镜已保存');
      onSaved?.();
    } catch (err) {
      toast.error(getApiErrorMessage(err, '保存分镜失败'));
    } finally {
      setSaving(false);
    }
  };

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
          <Button
            size="sm"
            onClick={() => void save()}
            disabled={saving || !dirty}
          >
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
                <th className="text-left py-2 pr-3 font-medium w-14">镜号</th>
                <th className="text-left py-2 pr-3 font-medium w-20">时长(s)</th>
                <th className="text-left py-2 pr-3 font-medium min-w-[220px]">画面描述</th>
                <th className="text-left py-2 pr-3 font-medium min-w-[220px]">口播</th>
                <th className="text-left py-2 pr-3 font-medium w-32">音效</th>
                <th className="text-left py-2 font-medium w-16">操作</th>
              </tr>
            </thead>
            <tbody>
              {shots.map((row) => (
                <tr key={row.shotNo} className="border-b border-border/60">
                  <td className="py-1.5 pr-3 font-mono">
                    {row.shotNo}
                    {rowDirty.has(row.shotNo) && (
                      <span className="ml-1 inline-block w-1.5 h-1.5 rounded-full bg-yellow-500 align-middle" />
                    )}
                  </td>
                  <td className="py-1.5 pr-3">
                    <Input
                      type="number"
                      min={0}
                      value={row.duration}
                      onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                        updateRow(row.shotNo, {
                          duration: Number(e.target.value) || 0,
                        })
                      }
                      className="h-8 text-xs w-20"
                    />
                  </td>
                  <td className="py-1.5 pr-3">
                    <Textarea
                      value={row.visualDesc ?? ''}
                      onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
                        updateRow(row.shotNo, { visualDesc: e.target.value })
                      }
                      placeholder="画面描述"
                      className="min-h-[2.5rem] h-auto text-xs"
                    />
                  </td>
                  <td className="py-1.5 pr-3">
                    <Textarea
                      value={row.voiceText ?? ''}
                      onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
                        updateRow(row.shotNo, { voiceText: e.target.value })
                      }
                      placeholder="口播文案"
                      className="min-h-[2.5rem] h-auto text-xs"
                    />
                  </td>
                  <td className="py-1.5 pr-3">
                    <Input
                      value={row.sfx ?? ''}
                      onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                        updateRow(row.shotNo, { sfx: e.target.value })
                      }
                      placeholder="音效"
                      className="h-8 text-xs"
                    />
                  </td>
                  <td className="py-1.5">
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7 text-muted-foreground hover:text-destructive"
                      onClick={() => removeRow(row.shotNo)}
                      disabled={saving}
                      aria-label="删除镜头"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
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
