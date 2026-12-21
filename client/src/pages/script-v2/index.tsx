import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ChevronDown,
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
  getScriptMetaV2,
  listScriptsV2,
  type ScriptMeta,
  type ScriptV2,
} from '@client/src/api/script-v2';
import { getApiErrorMessage } from '@client/src/lib/api-error';
import { listProductsV2 } from '@client/src/api/products-v2';
import TemplatePanel from '@client/src/pages/script-v2/TemplatePanel';
import ScriptExpandedPanel from '@client/src/pages/script-v2/ScriptExpandedPanel';
import {
  HOOK_TYPE_VALUES,
  SCRIPT_V2_SOURCES,
  SCRIPT_V2_STATUSES,
  SPEED_OPTIONS,
  STATUS_TAG_COLOR,
  formatDateTime,
  optionLabel,
  optionValue,
} from '@client/src/pages/script-v2/types';

interface AppliedFilters {
  keyword: string;
  status: string;
  source: string;
  countryCode: string;
  langCode: string;
  categoryCode: string;
  sku: string;
}

const EMPTY_FILTERS: AppliedFilters = {
  keyword: '',
  status: '',
  source: '',
  countryCode: '',
  langCode: '',
  categoryCode: '',
  sku: '',
};

interface CreateForm {
  title: string;
  categoryCode: string;
  sku: string;
  countryCode: string;
  langCode: string;
  voiceCode: string;
  speed: string;
  styling: string;
  bgmId: string;
  hookType: string;
  source: string;
}

const EMPTY_CREATE: CreateForm = {
  title: '',
  categoryCode: '',
  sku: '',
  countryCode: '',
  langCode: '',
  voiceCode: '',
  speed: '1.0',
  styling: '',
  bgmId: '',
  hookType: '',
  source: '人工',
};

const PAGE_SIZE_OPTIONS = [10, 20, 50];

const ScriptV2ListPage: React.FC = () => {
  const navigate = useNavigate();

  const [items, setItems] = useState<ScriptV2[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [loading, setLoading] = useState(false);
  const [meta, setMeta] = useState<ScriptMeta | null>(null);
  const [products, setProducts] = useState<Array<{ sku: string; productName: string; categoryCode: string; imageCount?: number }>>([]);

  const [searchParams] = useSearchParams();
  // 从创意采集等页面跳转时可带 ?scriptId= 定位单条脚本，或 ?sku= 按货号过滤
  const scriptIdParam = searchParams.get('scriptId') || '';
  const skuParam = searchParams.get('sku') || '';

  const [keywordDraft, setKeywordDraft] = useState('');
  const [applied, setApplied] = useState<AppliedFilters>(() => ({
    ...EMPTY_FILTERS,
    keyword: scriptIdParam,
    sku: skuParam,
  }));

  const [activeTab, setActiveTab] = useState<'list' | 'template'>('list');
  const [expandedId, setExpandedId] = useState<string | null>(scriptIdParam || null);
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState<CreateForm>(EMPTY_CREATE);
  const [creating, setCreating] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ScriptV2 | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    void listProductsV2({ page: 1, pageSize: 200 })
      .then((res) => setProducts((res.items ?? []).map((it) => ({
        sku: it.sku,
        productName: it.productName,
        categoryCode: it.categoryCode,
      }))))
      .catch(() => setProducts([]));
  }, []);

  useEffect(() => {
    void getScriptMetaV2()
      .then((m) => setMeta(m))
      .catch(() => {
        /* 字典加载失败不阻塞列表，下拉退化为常量取值 */
      });
  }, []);

  const load = async () => {
    setLoading(true);
    try {
      const res = await listScriptsV2({
        page,
        pageSize,
        keyword: applied.keyword || undefined,
        status: applied.status || undefined,
        source: applied.source || undefined,
        countryCode: applied.countryCode || undefined,
        langCode: applied.langCode || undefined,
        categoryCode: applied.categoryCode || undefined,
        sku: applied.sku || undefined,
      });
      setItems(res.items ?? []);
      setTotal(res.total ?? 0);
      if (scriptIdParam) {
        const hit = (res.items ?? []).find((it) => it.scriptId === scriptIdParam);
        if (hit) setExpandedId(hit.scriptId);
      }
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

  const productNameOf = (sku: string) =>
    products.find((p) => p.sku === sku)?.productName ?? sku;

  const patchApplied = (patch: Partial<AppliedFilters>) => {
    setApplied((prev) => ({ ...prev, ...patch }));
    setPage(1);
  };

  const applySearch = () => {
    patchApplied({ keyword: keywordDraft.trim() });
  };

  const openCreate = () => {
    setCreateForm(EMPTY_CREATE);
    setCreateOpen(true);
  };

  const handleUseTemplate = (defaults: Record<string, string | number>) => {
    setActiveTab('list');
    setCreateForm({
      ...EMPTY_CREATE,
      countryCode: String(defaults.countryCode ?? ''),
      langCode: String(defaults.langCode ?? ''),
      speed: String(defaults.speed ?? '1.0'),
    });
    setCreateOpen(true);
  };

  const toggleExpand = (id: string) => {
    setExpandedId((prev) => (prev === id ? null : id));
  };

  const submitCreate = async () => {
    if (!createForm.title.trim()) {
      toast.error('标题必填');
      return;
    }
    if (!createForm.sku) {
      toast.error('产品必选（脚本按产品生成）');
      return;
    }
    if (!createForm.countryCode) {
      toast.error('国家必选');
      return;
    }
    if (!createForm.langCode) {
      toast.error('语言必选');
      return;
    }
    if (!createForm.voiceCode.trim()) {
      toast.error('音色必填');
      return;
    }
    if (!createForm.styling.trim()) {
      toast.error('造型必填');
      return;
    }
    if (!createForm.bgmId) {
      toast.error('BGM 必选');
      return;
    }
    if (!createForm.hookType) {
      toast.error('钩子类型必选');
      return;
    }
    setCreating(true);
    try {
      const created = await createScriptV2({
        title: createForm.title.trim(),
        categoryCode: createForm.categoryCode,
        sku: createForm.sku.trim(),
        countryCode: createForm.countryCode,
        langCode: createForm.langCode,
        voiceCode: createForm.voiceCode.trim(),
        speed: createForm.speed || '1.0',
        styling: createForm.styling.trim(),
        bgmId: createForm.bgmId,
        hookType: createForm.hookType,
        source: createForm.source,
      });
      setCreateOpen(false);
      toast.success(`已创建脚本：${created.scriptId}`);
      navigate(`/scripts-v2/${created.scriptId}`);
    } catch (err) {
      toast.error(getApiErrorMessage(err, '创建脚本失败'));
    } finally {
      setCreating(false);
    }
  };

  const handleFork = async (item: ScriptV2) => {
    try {
      const copied = await forkScriptV2(item.scriptId, {});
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

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const statusOptions = meta?.statusOptions ?? SCRIPT_V2_STATUSES.map((s) => s);
  const sourceOptions = meta?.sourceOptions ?? SCRIPT_V2_SOURCES.map((s) => s);
  const hookOptions = meta?.hookTypeOptions ?? HOOK_TYPE_VALUES.map((h) => h);
  const countryOptions = meta?.countries ?? [];
  const langOptions = meta?.langs ?? [];
  const categoryOptions = meta?.categories ?? [];

  return (
    <div className="p-6 space-y-6">
      <PageHeader
        title="脚本库 V2"
        description="新建、编辑、复制、删除脚本；分镜与主表信息在编辑页维护"
        action={
          activeTab === 'list' ? (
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
          ) : undefined
        }
      />

      {/* 页签 */}
      <div className="flex border-b border-border">
        <button
          onClick={() => setActiveTab('list')}
          className={`relative px-6 py-3 text-sm font-medium transition-colors ${
            activeTab === 'list'
              ? 'text-primary'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          脚本列表
          {activeTab === 'list' && (
            <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary rounded-t-full" />
          )}
        </button>
        <button
          onClick={() => setActiveTab('template')}
          className={`relative px-6 py-3 text-sm font-medium transition-colors ${
            activeTab === 'template'
              ? 'text-primary'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          脚本模板
          {activeTab === 'template' && (
            <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary rounded-t-full" />
          )}
        </button>
      </div>

      {activeTab === 'template' && <TemplatePanel onUseTemplate={handleUseTemplate} />}

      {activeTab === 'list' && (
        <>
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
        <Select
          value={applied.status}
          onValueChange={(v: string) => patchApplied({ status: v })}
        >
          <SelectTrigger className="h-8 w-32 text-xs">
            <SelectValue placeholder="全部状态" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="">全部状态</SelectItem>
            {statusOptions.map((o) => (
              <SelectItem key={optionValue(o)} value={optionValue(o)}>
                {optionLabel(o)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={applied.source}
          onValueChange={(v: string) => patchApplied({ source: v })}
        >
          <SelectTrigger className="h-8 w-32 text-xs">
            <SelectValue placeholder="全部来源" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="">全部来源</SelectItem>
            {sourceOptions.map((o) => (
              <SelectItem key={optionValue(o)} value={optionValue(o)}>
                {optionLabel(o)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={applied.countryCode}
          onValueChange={(v: string) => patchApplied({ countryCode: v })}
        >
          <SelectTrigger className="h-8 w-32 text-xs">
            <SelectValue placeholder="全部国家" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="">全部国家</SelectItem>
            {countryOptions.map((o) => (
              <SelectItem key={optionValue(o)} value={optionValue(o)}>
                {optionLabel(o)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={applied.langCode}
          onValueChange={(v: string) => patchApplied({ langCode: v })}
        >
          <SelectTrigger className="h-8 w-32 text-xs">
            <SelectValue placeholder="全部语言" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="">全部语言</SelectItem>
            {langOptions.map((o) => (
              <SelectItem key={optionValue(o)} value={optionValue(o)}>
                {optionLabel(o)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={applied.categoryCode}
          onValueChange={(v: string) => patchApplied({ categoryCode: v })}
        >
          <SelectTrigger className="h-8 w-36 text-xs">
            <SelectValue placeholder="全部类目" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="">全部类目</SelectItem>
            {categoryOptions.map((o) => (
              <SelectItem key={optionValue(o)} value={optionValue(o)}>
                {optionLabel(o)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={applied.sku}
          onValueChange={(v: string) => patchApplied({ sku: v })}
        >
          <SelectTrigger className="h-8 w-44 text-xs">
            <SelectValue placeholder="全部产品" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="">全部产品</SelectItem>
            {products.map((o) => (
              <SelectItem key={o.sku} value={o.sku}>
                {o.productName}（{o.sku}）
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
                <th className="text-left py-2 pr-3 font-medium min-w-[180px]">产品</th>
                <th className="text-left py-2 pr-3 font-medium">国家</th>
                <th className="text-left py-2 pr-3 font-medium">语言</th>
                <th className="text-left py-2 pr-3 font-medium">钩子类型</th>
                <th className="text-left py-2 pr-3 font-medium">状态</th>
                <th className="text-left py-2 pr-3 font-medium">质量分</th>
                <th className="text-left py-2 pr-3 font-medium">分镜数</th>
                <th className="text-left py-2 pr-3 font-medium">计划时长</th>
                <th className="text-left py-2 pr-3 font-medium">创建时间</th>
                <th className="text-left py-2 font-medium w-32">操作</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <React.Fragment key={item.scriptId}>
                <tr
                  className="border-b border-border/60 hover:bg-secondary/30 cursor-pointer"
                  onClick={() => toggleExpand(item.scriptId)}
                >
                  <td className="py-1.5 pr-3">
                    <div className="flex items-center gap-1.5">
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-6 w-6 text-muted-foreground"
                        title={expandedId === item.scriptId ? '收起' : '展开'}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleExpand(item.scriptId);
                        }}
                      >
                        {expandedId === item.scriptId ? (
                          <ChevronDown className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5" />
                        )}
                      </Button>
                      <span className="font-mono">{item.scriptId}</span>
                    </div>
                  </td>
                  <td className="py-1.5 pr-3 font-medium">{item.title || '--'}</td>
                  <td className="py-1.5 pr-3">{item.categoryCode || '--'}</td>
                  <td className="py-1.5 pr-3">
                    {item.sku ? (
                      <div className="leading-tight">
                        <div className="font-medium">{productNameOf(item.sku)}</div>
                        <div className="text-[10px] text-muted-foreground font-mono">{item.sku}</div>
                      </div>
                    ) : (
                      '--'
                    )}
                  </td>
                  <td className="py-1.5 pr-3">{item.countryCode || '--'}</td>
                  <td className="py-1.5 pr-3">{item.langCode || '--'}</td>
                  <td className="py-1.5 pr-3">{item.hookType || '--'}</td>
                  <td className="py-1.5 pr-3">
                    <Tag color={STATUS_TAG_COLOR[item.status] ?? 'gray'}>
                      {item.status || '--'}
                    </Tag>
                  </td>
                  <td className="py-1.5 pr-3">{item.qualityScore}</td>
                  <td className="py-1.5 pr-3">{item.shotCount ?? '--'}</td>
                  <td className="py-1.5 pr-3">
                    {item.planDuration === null || item.planDuration === undefined
                      ? '--'
                      : `${item.planDuration}s`}
                  </td>
                  <td className="py-1.5 pr-3">{formatDateTime(item.createdAt)}</td>
                  <td className="py-1.5">
                    <div className="flex items-center gap-1">
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 text-muted-foreground"
                        title="编辑"
                        onClick={(e) => {
                          e.stopPropagation();
                          navigate(`/scripts-v2/${item.scriptId}`);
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
                {expandedId === item.scriptId && (
                  <ScriptExpandedPanel
                    scriptId={item.scriptId}
                    meta={meta}
                    onReload={load}
                  />
                )}
                </React.Fragment>
              ))}
              {!loading && items.length === 0 && (
                <tr>
                  <td colSpan={13} className="py-10 text-center text-xs text-muted-foreground">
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
        </>
      )}

      {/* 新建脚本弹窗 */}
      <Dialog open={createOpen} onOpenChange={(open) => !open && setCreateOpen(false)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>新建脚本</DialogTitle>
            <DialogDescription>填写必填基础信息，创建后进入编辑页维护分镜</DialogDescription>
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
            <div>
              <label className="block text-xs text-muted-foreground mb-1.5">
                产品 <span className="text-destructive">*</span>
              </label>
              <Select
                value={createForm.sku}
                onValueChange={(v: string) => {
                  const prod = products.find((x) => x.sku === v);
                  setCreateForm((f) => ({ ...f, sku: v, categoryCode: prod?.categoryCode ?? '' }));
                }}
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue placeholder="选择产品（脚本按产品生成）" />
                </SelectTrigger>
                <SelectContent>
                  {products.map((o) => (
                    <SelectItem key={o.sku} value={o.sku}>
                      {o.productName} · {o.categoryCode}（{o.sku}）
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="mt-1 text-[10px] text-muted-foreground">
                类目由产品带出：
                <span className="text-foreground font-medium">
                  {createForm.categoryCode || '选择产品后自动填充'}
                </span>
                ，不可手改
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-muted-foreground mb-1.5">
                  国家 <span className="text-destructive">*</span>
                </label>
                <Select
                  value={createForm.countryCode}
                  onValueChange={(v: string) =>
                    setCreateForm((f) => ({ ...f, countryCode: v }))
                  }
                >
                  <SelectTrigger className="h-8 text-xs">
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
                <label className="block text-xs text-muted-foreground mb-1.5">
                  语言 <span className="text-destructive">*</span>
                </label>
                <Select
                  value={createForm.langCode}
                  onValueChange={(v: string) =>
                    setCreateForm((f) => ({ ...f, langCode: v }))
                  }
                >
                  <SelectTrigger className="h-8 text-xs">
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
                <label className="block text-xs text-muted-foreground mb-1.5">
                  音色 <span className="text-destructive">*</span>
                </label>
                <Input
                  value={createForm.voiceCode}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                    setCreateForm((f) => ({ ...f, voiceCode: e.target.value }))
                  }
                  placeholder="音色编码"
                  className="h-8 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs text-muted-foreground mb-1.5">来源</label>
                <Select
                  value={createForm.source}
                  onValueChange={(v: string) => setCreateForm((f) => ({ ...f, source: v }))}
                >
                  <SelectTrigger className="h-8 text-xs">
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
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-muted-foreground mb-1.5">语速</label>
                <Select
                  value={createForm.speed}
                  onValueChange={(v: string) =>
                    setCreateForm((f) => ({ ...f, speed: v }))
                  }
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue placeholder="选择语速" />
                  </SelectTrigger>
                  <SelectContent>
                    {SPEED_OPTIONS.map((s) => (
                      <SelectItem key={s} value={s}>
                        {s}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <label className="block text-xs text-muted-foreground mb-1.5">
                造型 <span className="text-destructive">*</span>
              </label>
              <Input
                value={createForm.styling}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setCreateForm((f) => ({ ...f, styling: e.target.value }))
                }
                placeholder="人物造型 / 穿搭"
                className="h-8 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-muted-foreground mb-1.5">
                  BGM <span className="text-destructive">*</span>
                </label>
                <Select
                  value={createForm.bgmId}
                  onValueChange={(v: string) => setCreateForm((f) => ({ ...f, bgmId: v }))}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue placeholder="选择 BGM" />
                  </SelectTrigger>
                  <SelectContent>
                    {(meta?.bgms ?? []).map((o) => (
                      <SelectItem key={optionValue(o)} value={optionValue(o)}>
                        {optionLabel(o)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="block text-xs text-muted-foreground mb-1.5">
                  钩子类型 <span className="text-destructive">*</span>
                </label>
                <Select
                  value={createForm.hookType}
                  onValueChange={(v: string) => setCreateForm((f) => ({ ...f, hookType: v }))}
                >
                  <SelectTrigger className="h-8 text-xs">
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
            确认删除脚本「{deleteTarget?.title}」（{deleteTarget?.scriptId}）？该操作为软删除，连带分镜一并删除。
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
