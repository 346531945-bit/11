import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import PageHeader from '@client/src/components/ui/PageHeader';
import Tag from '@client/src/components/ui/Tag';
import { Button } from '@client/src/components/ui/button';
import { Input } from '@client/src/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@client/src/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@client/src/components/ui/select';
import ConfirmDialog from '@client/src/components/ui/ConfirmDialog';
import {
  createScriptV2,
  deleteScriptV2,
  forkScriptV2,
  listScriptsV2,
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
import EditPage from '@client/src/pages/script-v2/edit';

type View = { mode: 'list' } | { mode: 'edit'; scriptId: string };

interface CreateForm {
  title: string;
  categoryCode: string;
  sku: string;
  hookType: string;
  refVideoUrl: string;
}

const emptyCreateForm: CreateForm = {
  title: '',
  categoryCode: '',
  sku: '',
  hookType: '',
  refVideoUrl: '',
};

const PAGE_SIZE_OPTIONS = [10, 20, 50];

const ScriptV2ListPage: React.FC = () => {
  const [view, setView] = useState<View>({ mode: 'list' });

  const [items, setItems] = useState<ScriptV2Item[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [loading, setLoading] = useState(false);

  const [keywordDraft, setKeywordDraft] = useState('');
  const [skuDraft, setSkuDraft] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [applied, setApplied] = useState({ keyword: '', status: '', sku: '' });

  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState<CreateForm>(emptyCreateForm);
  const [creating, setCreating] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ScriptV2Item | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await listScriptsV2({
        page,
        pageSize,
        keyword: applied.keyword,
        status: applied.status,
        sku: applied.sku,
      });
      setItems(res.items ?? []);
      setTotal(res.total ?? 0);
    } catch (err) {
      toast.error(getApiErrorMessage(err, '加载脚本列表失败'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, pageSize, applied]);

  const applySearch = () => {
    setApplied({ keyword: keywordDraft.trim(), status: statusFilter, sku: skuDraft.trim() });
    setPage(1);
  };

  const openCreate = () => {
    setCreateForm(emptyCreateForm);
    setCreateOpen(true);
  };

  const submitCreate = async () => {
    if (!createForm.title.trim()) {
      toast.error('标题必填');
      return;
    }
    setCreating(true);
    try {
      const created = await createScriptV2({
        title: createForm.title.trim(),
        categoryCode: createForm.categoryCode.trim() || undefined,
        sku: createForm.sku.trim() || undefined,
        hookType: createForm.hookType || undefined,
        refVideoUrl: createForm.refVideoUrl.trim() || undefined,
      });
      setCreateOpen(false);
      await load();
      setView({ mode: 'edit', scriptId: created.scriptId });
    } catch (err) {
      toast.error(getApiErrorMessage(err, '创建脚本失败'));
    } finally {
      setCreating(false);
    }
  };

  const handleFork = async (item: ScriptV2Item) => {
    try {
      const copied = await forkScriptV2(item.scriptId);
      toast.success(`已复制新脚本：${copied.scriptId}`);
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err, '复制脚本失败'));
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteScriptV2(deleteTarget.scriptId);
      toast.success('脚本已删除');
      setDeleteTarget(null);
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err, '删除脚本失败'));
    } finally {
      setDeleting(false);
    }
  };

  if (view.mode === 'edit') {
    return (
      <EditPage
        scriptId={view.scriptId}
        onBack={() => {
          void load();
          setView({ mode: 'list' });
        }}
      />
    );
  }

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="p-6 space-y-6">
      <PageHeader
        title="脚本库 V2"
        description="P-10 脚本列表：新建、编辑、复制、删除脚本，分镜与预设在编辑页维护"
        action={
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={() => void load()} disabled={loading}>
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              刷新
            </Button>
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" />
              新建脚本
            </Button>
          </div>
        }
      />

      {/* 筛选区 */}
      <div className="flex flex-wrap items-center gap-2">
        <Input
          value={keywordDraft}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setKeywordDraft(e.target.value)}
          onKeyDown={(e: React.KeyboardEvent<HTMLInputElement>) => {
            if (e.key === 'Enter') applySearch();
          }}
          placeholder="搜索标题 / 编号"
          className="w-56 h-8 text-xs"
        />
        <Input
          value={skuDraft}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSkuDraft(e.target.value)}
          onKeyDown={(e: React.KeyboardEvent<HTMLInputElement>) => {
            if (e.key === 'Enter') applySearch();
          }}
          placeholder="适用产品 SKU"
          className="w-40 h-8 text-xs"
        />
        <Select
          value={statusFilter}
          onValueChange={(v: string) => {
            setStatusFilter(v);
            setApplied((prev) => ({ ...prev, status: v }));
            setPage(1);
          }}
        >
          <SelectTrigger className="h-8 w-32 text-xs">
            <SelectValue placeholder="全部状态" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="">全部状态</SelectItem>
            {SCRIPT_V2_STATUSES.map((s) => (
              <SelectItem key={s} value={s}>
                {s}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={String(pageSize)}
          onValueChange={(v: string) => {
            setPageSize(Number(v));
            setPage(1);
          }}
        >
          <SelectTrigger className="h-8 w-24 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PAGE_SIZE_OPTIONS.map((n) => (
              <SelectItem key={n} value={String(n)}>
                {n} 条/页
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button size="sm" variant="secondary" onClick={applySearch}>
          <Search className="h-3 w-3" />
          搜索
        </Button>
      </div>

      {/* 列表表格 */}
      <div className="border border-border rounded-md overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-border text-muted-foreground bg-secondary/40">
                <th className="text-left py-2 pr-3 font-medium">脚本编号</th>
                <th className="text-left py-2 pr-3 font-medium min-w-[160px]">标题</th>
                <th className="text-left py-2 pr-3 font-medium">类目</th>
                <th className="text-left py-2 pr-3 font-medium">适用产品</th>
                <th className="text-left py-2 pr-3 font-medium">钩子类型</th>
                <th className="text-left py-2 pr-3 font-medium">状态</th>
                <th className="text-left py-2 pr-3 font-medium">质量分</th>
                <th className="text-left py-2 pr-3 font-medium">镜头数</th>
                <th className="text-left py-2 pr-3 font-medium">计划时长</th>
                <th className="text-left py-2 pr-3 font-medium">评分时间</th>
                <th className="text-left py-2 font-medium w-32">操作</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr
                  key={item.scriptId}
                  className="border-b border-border/60 hover:bg-secondary/30 cursor-pointer"
                  onClick={() => setView({ mode: 'edit', scriptId: item.scriptId })}
                >
                  <td className="py-1.5 pr-3 font-mono">{item.scriptId}</td>
                  <td className="py-1.5 pr-3 font-medium">{item.title || '--'}</td>
                  <td className="py-1.5 pr-3">{item.categoryCode ?? '--'}</td>
                  <td className="py-1.5 pr-3">{item.sku ?? '--'}</td>
                  <td className="py-1.5 pr-3">{hookTypeLabel(item.hookType)}</td>
                  <td className="py-1.5 pr-3">
                    <Tag color={STATUS_TAG_COLOR[item.status] ?? 'gray'}>{item.status || '--'}</Tag>
                  </td>
                  <td className="py-1.5 pr-3">
                    {item.qualityScore === null ? '--' : item.qualityScore}
                  </td>
                  <td className="py-1.5 pr-3">{item.shotCount ?? '--'}</td>
                  <td className="py-1.5 pr-3">
                    {item.planDuration === null ? '--' : `${item.planDuration}s`}
                  </td>
                  <td className="py-1.5 pr-3">{formatDateTime(item.scoredAt)}</td>
                  <td className="py-1.5">
                    <div className="flex items-center gap-1">
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 text-muted-foreground"
                        title="编辑"
                        onClick={(e) => {
                          e.stopPropagation();
                          setView({ mode: 'edit', scriptId: item.scriptId });
                        }}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 text-muted-foreground"
                        title="复制"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleFork(item);
                        }}
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 text-muted-foreground hover:text-destructive"
                        title="删除"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDeleteTarget(item);
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
              {!loading && items.length === 0 && (
                <tr>
                  <td colSpan={11} className="py-10 text-center text-xs text-muted-foreground">
                    暂无脚本，点击「新建脚本」开始
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 分页 */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mt-4">
        <div className="text-xs text-muted-foreground">
          共 <span className="font-medium text-foreground">{total}</span> 条，第 {page} /{' '}
          {totalPages} 页
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page === 1}
            className="p-1.5 rounded-md border border-border bg-background text-muted-foreground hover:bg-secondary disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            aria-label="上一页"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="px-3 py-1 text-xs text-foreground font-medium">
            {page} / {totalPages}
          </span>
          <button
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            disabled={page === totalPages}
            className="p-1.5 rounded-md border border-border bg-background text-muted-foreground hover:bg-secondary disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            aria-label="下一页"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 新建脚本弹窗 */}
      <Dialog open={createOpen} onOpenChange={(open) => !open && setCreateOpen(false)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>新建脚本</DialogTitle>
            <DialogDescription>填写基础信息，创建后进入编辑页维护分镜与预设</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <label className="block text-xs text-muted-foreground mb-1.5">
                标题 <span className="text-destructive">*</span>
              </label>
              <Input
                value={createForm.title}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setCreateForm((f) => ({ ...f, title: e.target.value }))
                }
                placeholder="脚本标题"
                className="h-8 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-muted-foreground mb-1.5">类目编码</label>
                <Input
                  value={createForm.categoryCode}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                    setCreateForm((f) => ({ ...f, categoryCode: e.target.value }))
                  }
                  placeholder="如 beauty"
                  className="h-8 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs text-muted-foreground mb-1.5">适用产品 SKU</label>
                <Input
                  value={createForm.sku}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                    setCreateForm((f) => ({ ...f, sku: e.target.value }))
                  }
                  placeholder="SKU"
                  className="h-8 text-xs"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs text-muted-foreground mb-1.5">钩子类型</label>
              <Select
                value={createForm.hookType}
                onValueChange={(v: string) => setCreateForm((f) => ({ ...f, hookType: v }))}
              >
                <SelectTrigger className="h-8 text-xs">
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
              <label className="block text-xs text-muted-foreground mb-1.5">参考视频链接</label>
              <Input
                value={createForm.refVideoUrl}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setCreateForm((f) => ({ ...f, refVideoUrl: e.target.value }))
                }
                placeholder="https://..."
                className="h-8 text-xs"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)} disabled={creating}>
              取消
            </Button>
            <Button onClick={() => void submitCreate()} disabled={creating}>
              {creating ? '创建中...' : '创建并进入编辑'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 删除确认 */}
      <ConfirmDialog
        open={deleteTarget !== null}
        title="删除脚本"
        message={
          <>
            确认删除脚本「{deleteTarget?.title}」（{deleteTarget?.scriptId}）？该操作为软删除，删除后列表不再展示。
          </>
        }
        confirmText="确认删除"
        loading={deleting}
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};

export default ScriptV2ListPage;
