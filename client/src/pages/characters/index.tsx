import React, { useRef, useState } from 'react';
import {
  Plus,
  Search,
  Pencil,
  Trash2,
  X,
  ChevronLeft,
  ChevronRight,
  ImageIcon,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { QueryErrorState } from '@client/src/components/QueryErrorState';
import { Alert, AlertDescription } from '@client/src/components/ui/alert';
import { toast } from 'sonner';
import { logger } from '@lark-apaas/client-toolkit/logger';
import PageHeader from '@client/src/components/ui/PageHeader';
import ConfirmDialog from '@client/src/components/ui/ConfirmDialog';
import { Button } from '@client/src/components/ui/button';
import { Input } from '@client/src/components/ui/input';
import Tag from '@client/src/components/ui/Tag';
import {
  Dialog,
  DialogContent,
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
import {
  listCharactersV2,
  getCharacterMetaV2,
  createCharacterV2,
  updateCharacterV2,
  deleteCharacterV2,
  generateCharId,
  type CharV2Item,
} from '@client/src/api/characters-v2';

const PAGE_SIZE = 10;

function isValidImageUrl(url: string): boolean {
  if (!url || !url.trim()) return false;
  return /^(https?:\/\/|data:image\/|\/)\S+$/i.test(url.trim());
}

/** 取后端校验/业务报错 message；取不到时回退兜底文案 */
function backendErrorMessage(err: unknown, fallback: string): string {
  if (err && typeof err === 'object') {
    const data = (err as {
      response?: { data?: { message?: string; error?: { message?: string } } };
    }).response?.data;
    if (typeof data?.message === 'string' && data.message.trim()) return data.message;
    if (typeof data?.error?.message === 'string' && data.error.message.trim()) return data.error.message;
  }
  return err instanceof Error && err.message ? err.message : fallback;
}

interface CharFormState {
  displayName: string;
  countryCode: string;
  voiceCode: string;
  views: string[];
  newView: string;
}

const EMPTY_FORM: CharFormState = {
  displayName: '',
  countryCode: '',
  voiceCode: '',
  views: [],
  newView: '',
};

function CharactersPage() {
  // 搜索与筛选
  const [keywordInput, setKeywordInput] = useState('');
  const [keyword, setKeyword] = useState('');
  const [countryFilter, setCountryFilter] = useState('');
  const [page, setPage] = useState(1);
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 表单字典
  const { data: meta } = useQuery({
    queryKey: ['characters-v2-meta'],
    queryFn: getCharacterMetaV2,
  });
  const countries = meta?.countries ?? [];
  const voices = meta?.voices ?? [];

  // 列表
  const {
    data: listData,
    isLoading: loading,
    isError,
    error,
    refetch: refetchList,
  } = useQuery({
    queryKey: ['characters-v2', keyword, countryFilter, page, PAGE_SIZE],
    queryFn: () =>
      listCharactersV2({
        keyword: keyword || undefined,
        countryCode: countryFilter || undefined,
        page,
        pageSize: PAGE_SIZE,
      }),
    placeholderData: keepPreviousData,
  });

  const items = listData?.items ?? [];
  const total = listData?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const hasStaleData = isError && items.length > 0;

  // 新增 / 编辑弹窗
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCharId, setEditingCharId] = useState<string | null>(null);
  const [form, setForm] = useState<CharFormState>({ ...EMPTY_FORM });
  const [submitting, setSubmitting] = useState(false);

  // 删除确认
  const [deletingCharId, setDeletingCharId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const countryLabel = (code: string): string =>
    countries.find((c) => c.value === code)?.label ?? code;

  const handleKeywordChange = (value: string) => {
    setKeywordInput(value);
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    searchDebounceRef.current = setTimeout(() => {
      setKeyword(value.trim());
      setPage(1);
    }, 300);
  };

  const handleKeywordKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
      setKeyword(keywordInput.trim());
      setPage(1);
    }
  };

  const handleCountryFilterChange = (value: string) => {
    setCountryFilter(value);
    setPage(1);
  };

  const handlePageChange = (nextPage: number) => {
    if (nextPage < 1 || nextPage > totalPages) return;
    setPage(nextPage);
  };

  const openCreateModal = () => {
    setEditingCharId(null);
    setForm({ ...EMPTY_FORM, countryCode: countries[0]?.value ?? '' });
    setModalOpen(true);
  };

  const openEditModal = (item: CharV2Item) => {
    setEditingCharId(item.charId);
    setForm({
      displayName: item.displayName ?? '',
      countryCode: item.countryCode,
      voiceCode: item.voiceCode ?? '',
      views: item.views,
      newView: '',
    });
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setEditingCharId(null);
    setForm({ ...EMPTY_FORM });
  };

  const addView = () => {
    const url = form.newView.trim();
    if (!url) return;
    if (!isValidImageUrl(url)) {
      toast.error('请输入有效的图片地址');
      return;
    }
    if (form.views.includes(url)) {
      toast.error('该图片已在列表中');
      return;
    }
    setForm((prev) => ({ ...prev, views: [...prev.views, url], newView: '' }));
  };

  const removeView = (url: string) => {
    setForm((prev) => ({ ...prev, views: prev.views.filter((v) => v !== url) }));
  };

  const handleSubmit = async () => {
    const displayName = form.displayName.trim();
    const countryCode = form.countryCode.trim();
    const voiceCode = form.voiceCode.trim();
    if (!countryCode) {
      toast.error('请选择国家');
      return;
    }
    if (form.views.length === 0) {
      toast.error('三视图至少需要 1 个图片地址');
      return;
    }
    setSubmitting(true);
    try {
      if (editingCharId) {
        await updateCharacterV2(editingCharId, {
          displayName,
          countryCode,
          viewsUrl: form.views,
          voiceCode,
        });
        toast.success('保存成功');
      } else {
        await createCharacterV2({
          charId: generateCharId(),
          displayName,
          countryCode,
          viewsUrl: form.views,
          voiceCode,
        });
        toast.success('创建成功');
      }
      closeModal();
      void refetchList();
    } catch (err) {
      logger.error(editingCharId ? '更新人物失败' : '创建人物失败', err);
      toast.error(backendErrorMessage(err, editingCharId ? '更新人物失败' : '创建人物失败'));
    } finally {
      setSubmitting(false);
    }
  };

  const openDeleteConfirm = (charId: string) => {
    setDeletingCharId(charId);
  };

  const handleDelete = async () => {
    if (!deletingCharId) return;
    setDeleting(true);
    try {
      await deleteCharacterV2(deletingCharId);
      toast.success('已删除人物');
      setDeletingCharId(null);
      void refetchList();
    } catch (err) {
      logger.error('删除人物失败', err);
      toast.error(backendErrorMessage(err, '删除人物失败'));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="pb-8">
      <PageHeader
        title="人物形象库"
        description="管理带货视频中的人物形象、三视图与音色"
        action={
          <button
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm rounded-md bg-primary text-primary-foreground hover:opacity-90 transition-opacity"
          >
            <Plus className="w-4 h-4" />
            添加人物
          </button>
        }
      />

      {/* 筛选栏 */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
        <div className="flex flex-col sm:flex-row gap-3 flex-1 max-w-lg">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
            <Input
              placeholder="搜索人物编号 / 名称"
              value={keywordInput}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => handleKeywordChange(e.target.value)}
              onKeyDown={handleKeywordKeyDown}
              className="pl-9"
            />
          </div>
          <Select value={countryFilter} onValueChange={handleCountryFilterChange}>
            <SelectTrigger className="sm:w-36 rounded-md">
              <SelectValue placeholder="全部国家" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="">全部国家</SelectItem>
              {countries.map((c) => (
                <SelectItem key={c.value} value={c.value}>
                  {c.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* 错误状态：有旧数据时顶部提示 */}
      {hasStaleData && (
        <Alert variant="destructive" className="mb-4">
          <AlertCircle className="size-4" />
          <AlertDescription className="flex items-center justify-between gap-4">
            <span>数据加载失败，当前显示的可能是过期数据</span>
            <button
              onClick={() => void refetchList()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md border border-destructive text-destructive hover:bg-destructive/10 transition-colors shrink-0"
            >
              <RefreshCw className="size-3.5" />
              点击重试
            </button>
          </AlertDescription>
        </Alert>
      )}

      {isError && items.length === 0 && !loading && (
        <QueryErrorState error={error} onRetry={() => void refetchList()} title="加载失败" />
      )}

      {(!isError || items.length > 0) && (
        <div className="bg-card border border-border rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[720px]">
              <thead>
                <tr className="bg-muted text-muted-foreground text-left">
                  <th className="px-4 py-3 font-medium">名称</th>
                  <th className="px-4 py-3 font-medium">国家</th>
                  <th className="px-4 py-3 font-medium">三视图</th>
                  <th className="px-4 py-3 font-medium">音色</th>
                  <th className="px-4 py-3 font-medium text-right">操作</th>
                </tr>
              </thead>
              <tbody>
                {loading && items.length === 0 ? (
                  Array.from({ length: 6 }).map((_, i) => (
                    <tr key={i} className="border-b border-border last:border-b-0">
                      <td colSpan={5} className="px-4 py-6">
                        <div className="h-4 bg-muted rounded animate-pulse" />
                      </td>
                    </tr>
                  ))
                ) : items.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">
                      暂无人物，点击右上角添加
                    </td>
                  </tr>
                ) : (
                  items.map((item) => (
                    <tr key={item.charId} className="border-b border-border last:border-b-0">
                      <td className="px-4 py-3">
                        <div className="text-foreground">
                          {item.displayName || item.charId}
                        </div>
                        {item.displayName && (
                          <div className="font-mono text-xs text-muted-foreground mt-0.5">
                            {item.charId}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <Tag color="gray">{countryLabel(item.countryCode)}</Tag>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          {item.views.slice(0, 3).map((url) => (
                            <img
                              key={url}
                              src={url}
                              alt="三视图"
                              className="w-12 h-12 rounded-md object-cover border border-border"
                              onError={(e) => {
                                (e.target as HTMLImageElement).style.display = 'none';
                              }}
                            />
                          ))}
                          {item.views.length === 0 && (
                            <div className="w-12 h-12 rounded-md bg-muted flex items-center justify-center text-muted-foreground">
                              <ImageIcon className="w-5 h-5" />
                            </div>
                          )}
                          {item.views.length > 3 && (
                            <span className="text-xs text-muted-foreground">+{item.views.length - 3}</span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-foreground">{item.voiceCode || '—'}</td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button
                          onClick={() => openEditModal(item)}
                          className="p-1.5 text-xs rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition-colors mr-1"
                          aria-label="编辑"
                          title="编辑"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => openDeleteConfirm(item.charId)}
                          className="p-1.5 text-xs rounded-md text-red-400 hover:bg-red-500/10 transition-colors"
                          aria-label="删除"
                          title="删除"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* 分页 */}
          {!loading && total > 0 && (
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mt-4 px-4 pb-4">
              <div className="text-xs text-muted-foreground">
                共 <span className="font-medium text-foreground">{total}</span> 条，第{' '}
                <span className="font-medium text-foreground">{page}</span> /{' '}
                <span className="font-medium text-foreground">{totalPages}</span> 页
              </div>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => handlePageChange(1)}
                  disabled={page === 1}
                  className="px-2.5 py-1.5 text-xs rounded-md border border-border bg-background text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  aria-label="第一页"
                >
                  首页
                </button>
                <button
                  onClick={() => handlePageChange(page - 1)}
                  disabled={page === 1}
                  className="p-1.5 rounded-md border border-border bg-background text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  aria-label="上一页"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="px-3 py-1 text-xs text-foreground font-medium">
                  {page} / {totalPages}
                </span>
                <button
                  onClick={() => handlePageChange(page + 1)}
                  disabled={page === totalPages}
                  className="p-1.5 rounded-md border border-border bg-background text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  aria-label="下一页"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  onClick={() => handlePageChange(totalPages)}
                  disabled={page === totalPages}
                  className="px-2.5 py-1.5 text-xs rounded-md border border-border bg-background text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  aria-label="最后一页"
                >
                  末页
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 新增 / 编辑弹窗 */}
      <Dialog open={modalOpen} onOpenChange={(open) => !open && closeModal()}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingCharId ? '编辑人物' : '添加人物'}</DialogTitle>
          </DialogHeader>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-muted-foreground mb-1.5">名称</label>
              <Input
                value={form.displayName}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setForm((prev) => ({ ...prev, displayName: e.target.value }))
                }
                placeholder="人物名称"
                className="h-9"
              />
            </div>
            <div>
              <label className="block text-xs text-muted-foreground mb-1.5">国家</label>
              <Select
                value={form.countryCode}
                onValueChange={(v: string) => setForm((prev) => ({ ...prev, countryCode: v }))}
              >
                <SelectTrigger className="h-9 rounded-md">
                  <SelectValue placeholder="选择国家" />
                </SelectTrigger>
                <SelectContent>
                  {countries.map((c) => (
                    <SelectItem key={c.value} value={c.value}>
                      {c.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="mt-4">
            <label className="block text-xs text-muted-foreground mb-1.5">
              三视图 <span className="text-red-400">*</span>
              <span className="text-muted-foreground ml-1.5">支持多张，至少 1 个图片地址</span>
            </label>
            {form.views.length > 0 && (
              <div className="flex flex-wrap gap-2 mb-2">
                {form.views.map((url) => (
                  <div key={url} className="relative group">
                    <img
                      src={url}
                      alt="三视图"
                      className="w-16 h-16 rounded-lg object-cover border border-border"
                      onError={(e) => {
                        (e.target as HTMLImageElement).style.display = 'none';
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => removeView(url)}
                      className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-black/80 transition-colors"
                      aria-label="移除图片"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className="flex gap-2">
              <Input
                value={form.newView}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setForm((prev) => ({ ...prev, newView: e.target.value }))
                }
                onKeyDown={(e: React.KeyboardEvent<HTMLInputElement>) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addView();
                  }
                }}
                placeholder="粘贴图片地址，回车添加"
                className="h-9 font-mono text-xs"
              />
              <Button size="sm" variant="outline" onClick={addView} className="h-9">
                <Plus className="h-3 w-3" />
                添加
              </Button>
            </div>
          </div>

          <div className="mt-4">
            <label className="block text-xs text-muted-foreground mb-1.5">音色</label>
            <Input
              list="voice-code-options"
              value={form.voiceCode}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                setForm((prev) => ({ ...prev, voiceCode: e.target.value }))
              }
              placeholder="选择或手填音色编码"
              className="h-9"
            />
            <datalist id="voice-code-options">
              {voices.map((v) => (
                <option key={v} value={v} />
              ))}
            </datalist>
          </div>

          <div className="flex justify-end gap-2 mt-6">
            <Button variant="outline" onClick={closeModal} disabled={submitting}>
              取消
            </Button>
            <Button onClick={() => void handleSubmit()} disabled={submitting}>
              {submitting ? '提交中…' : editingCharId ? '保存' : '创建'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* 删除确认 */}
      <ConfirmDialog
        open={deletingCharId !== null}
        title="确认删除人物"
        message="删除后该人物记录将被软删；仍被脚本引用时无法删除。"
        confirmText="确认删除"
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeletingCharId(null)}
      />
    </div>
  );
}

export default CharactersPage;
