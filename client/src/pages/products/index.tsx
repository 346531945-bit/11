import React, { useState, useRef, useMemo } from 'react';
import {
  Plus,
  Pencil,
  Trash2,
  Search,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  Star,
  Eye,
  Upload,
  AlertCircle,
  RefreshCw,
  ImageIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import { useNavigate } from 'react-router-dom';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { QueryErrorState } from '@client/src/components/QueryErrorState';
import {
  Alert,
  AlertDescription,
} from '@client/src/components/ui/alert';
import { logger } from '@lark-apaas/client-toolkit/logger';
import { getDataloom } from '@lark-apaas/client-toolkit/dataloom';
import { getDefaultBucketId } from '@lark-apaas/client-toolkit/tools/storage';
import PageHeader from '@client/src/components/ui/PageHeader';
import Tag from '@client/src/components/ui/Tag';
import ConfirmDialog from '@client/src/components/ui/ConfirmDialog';
import { Button } from '@client/src/components/ui/button';
import { Input } from '@client/src/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@client/src/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@client/src/components/ui/dialog';
import {
  listProductsV2,
  getProductV2,
  createProductV2,
  updateProductV2,
  deleteProductV2,
  listProductCategoriesV2,
  bulkCategoryV2,
  createCategoryV2,
  updateCategoryV2,
  deleteCategoryV2,
  addProductImage,
  updateProductImage,
  deleteProductImage,
  reorderProductImages,
  type ProductV2Detail,
  type ProductV2CreatePayload,
  type ProductImageItem,
  type ProductCategoryV2,
} from '@client/src/api/products-v2';

/** 用途标签 / 二级标签（二级标签仅在用途=细节时可编辑） */
const USAGE_TAGS = ['三视图', '正面', '侧面', '背面', '平铺', '细节', '上身', '场景', '尺寸表'];
const SUB_TAGS = ['蕾丝边', '腰头', '缝线', '网眼'];
const SCORE_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const PAGE_SIZE = 20;

/** 取后端校验/业务报错 message；取不到时回退兜底文案 */
function backendErrorMessage(err: unknown, fallback: string): string {
  if (err && typeof err === 'object') {
    const response = (err as { response?: { data?: { message?: string } } }).response;
    const message = response?.data?.message;
    if (typeof message === 'string' && message) return message;
  }
  return err instanceof Error && err.message ? err.message : fallback;
}

interface FormState {
  sku: string;
  productName: string;
  categoryCode: string;
  description: string;
  audience: string;
  painPoint: string;
  sp1Core: string;
  sp2Function: string;
  sp3Compare: string;
  sp4Detail: string;
  sp5Scene: string;
  forbidden: string;
  material: string;
  specText: string;
  functionDesc: string;
  sceneText: string;
  usageText: string;
  styleTags: string;
  hookType: string;
  costPrice: string;
  videoScore: number | null;
}

const EMPTY_FORM: FormState = {
  sku: '',
  productName: '',
  categoryCode: '',
  description: '',
  audience: '',
  painPoint: '',
  sp1Core: '',
  sp2Function: '',
  sp3Compare: '',
  sp4Detail: '',
  sp5Scene: '',
  forbidden: '',
  material: '',
  specText: '',
  functionDesc: '',
  sceneText: '',
  usageText: '',
  styleTags: '',
  hookType: '',
  costPrice: '',
  videoScore: 5,
};

/** 弹窗内图子表条目（新建时为本地临时态，编辑时回写真实图 id） */
interface DialogImage {
  id: string;
  url: string;
  usageTag: string | null;
  subTag: string | null;
  isMain: boolean;
  seq: number;
}

const toForm = (detail: ProductV2Detail): FormState => ({
  sku: detail.sku,
  productName: detail.productName ?? '',
  categoryCode: detail.categoryCode ?? '',
  description: detail.description ?? '',
  audience: detail.audience ?? '',
  painPoint: detail.painPoint ?? '',
  sp1Core: detail.sp1Core ?? detail.sellingPoints?.[0] ?? '',
  sp2Function: detail.sp2Function ?? detail.sellingPoints?.[1] ?? '',
  sp3Compare: detail.sp3Compare ?? detail.sellingPoints?.[2] ?? '',
  sp4Detail: detail.sp4Detail ?? detail.sellingPoints?.[3] ?? '',
  sp5Scene: detail.sp5Scene ?? detail.sellingPoints?.[4] ?? '',
  forbidden: detail.forbidden ?? '',
  material: detail.material ?? '',
  specText: detail.specText ?? '',
  functionDesc: detail.functionDesc ?? '',
  sceneText: detail.sceneText ?? '',
  usageText: detail.usageText ?? '',
  styleTags: (detail.styleTags ?? []).join('、'),
  hookType: detail.hookType ?? '',
  costPrice: detail.costPrice === null || detail.costPrice === undefined ? '' : String(detail.costPrice),
  videoScore: detail.videoScore === null || detail.videoScore === undefined ? null : Number(detail.videoScore),
});

const toDialogImage = (img: ProductImageItem): DialogImage => ({
  id: img.id,
  url: img.url,
  usageTag: img.usageTag,
  subTag: img.subTag,
  isMain: img.isMain,
  seq: img.seq,
});

const formatDate = (iso: string | null | undefined): string => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' });
};

const Field: React.FC<{
  label: string;
  value: string;
  onChange: (v: string) => void;
  hint?: string;
  type?: string;
}> = ({ label, value, onChange, hint, type = 'text' }) => (
  <div>
    <label className="text-xs text-muted-foreground">{label}</label>
    <Input
      type={type}
      value={value}
      onChange={(e: React.ChangeEvent<HTMLInputElement>) => onChange(e.target.value)}
      className="mt-1 h-8 text-xs"
    />
    {hint && <p className="text-[11px] text-muted-foreground/70 mt-0.5">{hint}</p>}
  </div>
);

const TextArea: React.FC<{
  label: string;
  value: string;
  onChange: (v: string) => void;
  rows?: number;
  hint?: string;
}> = ({ label, value, onChange, rows = 3, hint }) => (
  <div>
    <label className="text-xs text-muted-foreground">{label}</label>
    <textarea
      value={value}
      onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => onChange(e.target.value)}
      rows={rows}
      className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-xs"
    />
    {hint && <p className="text-[11px] text-muted-foreground/70 mt-0.5">{hint}</p>}
  </div>
);

const selectClass =
  'mt-1 w-full h-7 rounded border border-input bg-background px-1 text-[11px] text-foreground';

function ProductsPage() {
  const navigate = useNavigate();

  // 搜索与筛选
  const [jumpSku, setJumpSku] = useState('');
  const [keywordInput, setKeywordInput] = useState('');
  const [keyword, setKeyword] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [page, setPage] = useState(1);
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const {
    data: productsData,
    isLoading: loading,
    isError,
    error,
    refetch: refetchProducts,
  } = useQuery({
    queryKey: ['products-v2', keyword, categoryFilter, page, PAGE_SIZE],
    queryFn: () =>
      listProductsV2({
        keyword: keyword || undefined,
        categoryCode: categoryFilter || undefined,
        page,
        pageSize: PAGE_SIZE,
      }),
    placeholderData: keepPreviousData,
  });

  const { data: categories = [] } = useQuery({
    queryKey: ['product-categories-v2'],
    queryFn: () => listProductCategoriesV2(),
  });

  const products = productsData?.items ?? [];
  const total = productsData?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const hasStaleData = isError && products.length > 0;

  const fetchProducts = (): void => {
    void refetchProducts();
  };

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

  const handleCategoryChange = (value: string) => {
    setCategoryFilter(value);
    setPage(1);
    setSelectedSkus([]);
  };

  const handlePageChange = (nextPage: number) => {
    if (nextPage < 1 || nextPage > totalPages) return;
    setPage(nextPage);
    setSelectedSkus([]);
  };

  // ===== 新增 / 编辑弹窗 =====
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSku, setEditingSku] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>({ ...EMPTY_FORM });
  const [submitting, setSubmitting] = useState(false);
  const [images, setImages] = useState<DialogImage[]>([]);
  const [newUrl, setNewUrl] = useState('');
  const [newUsage, setNewUsage] = useState('');
  const [newSub, setNewSub] = useState('');
  const [imageUploading, setImageUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // ===== 批量操作 =====
  const [selectedSkus, setSelectedSkus] = useState<string[]>([]);
  const [batchDeleteOpen, setBatchDeleteOpen] = useState(false);
  const [batchDeleteLoading, setBatchDeleteLoading] = useState(false);
  const [batchCategoryOpen, setBatchCategoryOpen] = useState(false);
  const [batchCategoryValue, setBatchCategoryValue] = useState('');
  const [batchCategoryLoading, setBatchCategoryLoading] = useState(false);

  // ===== 单条删除确认 =====
  const [deletingSku, setDeletingSku] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  // ===== 页签：产品 / 类目管理 =====
  const [activeTab, setActiveTab] = useState<'products' | 'categories'>('products');

  // 类目管理：v2 app.category（与产品筛选下拉同源，含停用类目）
  const { data: v2Categories, refetch: refetchV2Categories } = useQuery({
    queryKey: ['v2-categories'],
    queryFn: () => listProductCategoriesV2(true),
  });
  const v2CategoryItems = v2Categories ?? [];
  const [categoryDialogOpen, setCategoryDialogOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<ProductCategoryV2 | null>(null);
  const [categoryCode, setCategoryCode] = useState('');
  const [categoryName, setCategoryName] = useState('');
  const [categorySaving, setCategorySaving] = useState(false);
  const [deletingCategory, setDeletingCategory] = useState<ProductCategoryV2 | null>(null);

  const productSkusOnPage = useMemo(() => products.map((p) => p.sku), [products]);
  const allSelectedOnPage =
    productSkusOnPage.length > 0 && productSkusOnPage.every((s) => selectedSkus.includes(s));

  const toggleSelectAll = () => {
    if (allSelectedOnPage) {
      setSelectedSkus((prev) => prev.filter((s) => !productSkusOnPage.includes(s)));
    } else {
      setSelectedSkus((prev) => {
        const set = new Set(prev);
        productSkusOnPage.forEach((s) => set.add(s));
        return Array.from(set);
      });
    }
  };

  const toggleSelectOne = (sku: string) => {
    setSelectedSkus((prev) =>
      prev.includes(sku) ? prev.filter((x) => x !== sku) : [...prev, sku],
    );
  };

  const set = (key: keyof FormState, value: string) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const openCreateModal = () => {
    setEditingSku(null);
    setForm({ ...EMPTY_FORM });
    setImages([]);
    setNewUrl('');
    setNewUsage('');
    setNewSub('');
    setModalOpen(true);
  };

  const openEditModal = async (sku: string) => {
    try {
      const detail = await getProductV2(sku);
      setEditingSku(sku);
      setForm(toForm(detail));
      setImages(detail.images.map(toDialogImage));
      setNewUrl('');
      setNewUsage('');
      setNewSub('');
      setModalOpen(true);
    } catch (err) {
      logger.error('加载产品详情失败', err);
      toast.error(err instanceof Error ? err.message : '加载产品失败');
    }
  };

  const closeModal = () => {
    setModalOpen(false);
    setEditingSku(null);
    setImages([]);
    setNewUrl('');
    setNewUsage('');
    setNewSub('');
  };

  // ===== 图子表：本地态同步（新建）/ 接口回写（编辑） =====
  const refreshImages = (list: ProductImageItem[]) => setImages(list.map(toDialogImage));

  const addImageLocal = (url: string, usageTag: string | null, subTag: string | null) => {
    setImages((prev) => [
      ...prev,
      {
        id: `local-${Date.now()}-${prev.length}`,
        url,
        usageTag,
        subTag,
        isMain: prev.length === 0,
        seq: prev.length + 1,
      },
    ]);
  };

  const handleAddImage = async () => {
    const url = newUrl.trim();
    if (!url) return;
    const usage = newUsage || null;
    const sub = newUsage === '细节' ? newSub || null : null;
    if (editingSku) {
      try {
        refreshImages(
          await addProductImage(editingSku, url, { usageTag: usage, subTag: sub }),
        );
      } catch (err) {
        logger.error('添加产品图失败', err);
        toast.error(err instanceof Error ? err.message : '添加图片失败');
        return;
      }
    } else {
      addImageLocal(url, usage, sub);
    }
    setNewUrl('');
    setNewUsage('');
    setNewSub('');
  };

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []).filter((f) => f.type.startsWith('image/'));
    if (files.length === 0) return;
    setImageUploading(true);
    try {
      const dataloom = await getDataloom();
      for (const file of files) {
        const result = await dataloom.storage.from(getDefaultBucketId()).uploadFile(file);
        if (result.error) throw result.error;
        const url: string = result.data.download_url;
        if (editingSku) {
          refreshImages(
            await addProductImage(editingSku, url, {
              usageTag: newUsage || null,
              subTag: newUsage === '细节' ? newSub || null : null,
            }),
          );
        } else {
          addImageLocal(url, newUsage || null, newUsage === '细节' ? newSub || null : null);
        }
      }
      toast.success(`已上传 ${files.length} 张图片`);
    } catch (err) {
      logger.error('图片上传失败', err);
      toast.error(err instanceof Error ? err.message : '图片上传失败');
    } finally {
      setImageUploading(false);
      e.target.value = '';
    }
  };

  const handleSetMain = async (id: string) => {
    if (editingSku) {
      try {
        refreshImages(await updateProductImage(editingSku, id, { isMain: true }));
      } catch (err) {
        logger.error('设置主图失败', err);
        toast.error('设置主图失败');
      }
    } else {
      setImages((prev) => prev.map((img) => ({ ...img, isMain: img.id === id })));
    }
  };

  const moveImage = async (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= images.length) return;
    const next = [...images];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);
    next.forEach((img, i) => {
      img.seq = i + 1;
    });
    setImages(next);
    if (editingSku) {
      try {
        refreshImages(await reorderProductImages(editingSku, next.map((img) => img.id)));
      } catch (err) {
        logger.error('图片排序失败', err);
        toast.error('排序失败');
      }
    }
  };

  const handleRemoveImage = async (id: string) => {
    if (editingSku) {
      try {
        refreshImages(await deleteProductImage(editingSku, id));
      } catch (err) {
        logger.error('删除产品图失败', err);
        toast.error('删除失败');
      }
    } else {
      setImages((prev) => prev.filter((img) => img.id !== id));
    }
  };

  const handleTagChange = async (
    id: string,
    patch: { usageTag?: string | null; subTag?: string | null },
  ) => {
    if (editingSku) {
      try {
        refreshImages(await updateProductImage(editingSku, id, patch));
      } catch (err) {
        logger.error('图片标签保存失败', err);
        toast.error('标签保存失败');
      }
    } else {
      setImages((prev) =>
        prev.map((img) => {
          if (img.id !== id) return img;
          const next = { ...img, ...patch };
          if (next.usageTag !== '细节') next.subTag = null;
          return next;
        }),
      );
    }
  };

  // ===== 提交（新建 / 更新） =====
  const buildPayload = (): ProductV2CreatePayload => ({
    sku: form.sku.trim(),
    productName: form.productName.trim(),
    categoryCode: form.categoryCode.trim(),
    description: form.description.trim(),
    audience: form.audience.trim(),
    painPoint: form.painPoint.trim(),
    sp1Core: form.sp1Core.trim(),
    sp2Function: form.sp2Function.trim(),
    sp3Compare: form.sp3Compare.trim(),
    sp4Detail: form.sp4Detail.trim(),
    sp5Scene: form.sp5Scene.trim(),
    forbidden: form.forbidden.trim(),
    material: form.material.trim() || null,
    specText: form.specText.trim() || null,
    functionDesc: form.functionDesc.trim() || null,
    sceneText: form.sceneText.trim() || null,
    usageText: form.usageText.trim() || null,
    styleTags: form.styleTags
      .split(/[、,;，；|/]+/)
      .map((t) => t.trim())
      .filter((t) => t.length > 0),
    videoScore: form.videoScore,
    hookType: form.hookType.trim() || null,
    costPrice: form.costPrice.trim() === '' ? null : Number(form.costPrice),
  });

  const handleSubmit = async () => {
    if (!form.sku.trim()) {
      toast.error('请输入货号');
      return;
    }
    if (!form.productName.trim()) {
      toast.error('请输入品名');
      return;
    }
    if (!form.categoryCode.trim()) {
      toast.error('请选择类目');
      return;
    }
    setSubmitting(true);
    try {
      const payload = buildPayload();
      if (editingSku) {
        const patch: Record<string, unknown> = { ...payload };
        delete patch.sku;
        await updateProductV2(editingSku, patch);
        toast.success('保存成功');
      } else {
        const created = await createProductV2(payload);
        // 新建后把弹窗内录入的图片子表落库
        if (images.length > 0) {
          for (const img of images) {
            await addProductImage(created.sku, img.url, {
              usageTag: img.usageTag,
              subTag: img.subTag,
              isMain: img.isMain,
              seq: img.seq,
            });
          }
        }
        toast.success('创建成功');
      }
      closeModal();
      fetchProducts();
    } catch (err) {
      logger.error(editingSku ? '更新产品失败' : '创建产品失败', err);
      toast.error(err instanceof Error ? err.message : '提交失败');
    } finally {
      setSubmitting(false);
    }
  };

  // ===== 单条删除 =====
  const handleDelete = async () => {
    if (!deletingSku) return;
    try {
      setDeleting(true);
      await deleteProductV2(deletingSku);
      setDeletingSku(null);
      setSelectedSkus((prev) => prev.filter((s) => s !== deletingSku));
      toast.success('已删除');
      fetchProducts();
    } catch (err) {
      logger.error('删除产品失败', err);
      toast.error(err instanceof Error ? err.message : '删除失败');
    } finally {
      setDeleting(false);
    }
  };

  // ===== 批量删除 =====
  const handleBatchDelete = async () => {
    if (selectedSkus.length === 0) return;
    let failCount = 0;
    setBatchDeleteLoading(true);
    try {
      for (const sku of selectedSkus) {
        try {
          await deleteProductV2(sku);
        } catch (err) {
          failCount += 1;
          logger.error(`批量删除失败：${sku}`, err);
        }
      }
      setBatchDeleteOpen(false);
      setSelectedSkus([]);
      fetchProducts();
      if (failCount > 0) {
        toast.success(`批量删除完成：失败 ${failCount} 个`);
      } else {
        toast.success(`成功删除 ${selectedSkus.length} 个产品`);
      }
    } finally {
      setBatchDeleteLoading(false);
    }
  };

  // ===== 批量改类目 =====
  const handleBatchCategory = async () => {
    if (selectedSkus.length === 0 || !batchCategoryValue) {
      toast.error('请选择目标类目');
      return;
    }
    try {
      setBatchCategoryLoading(true);
      const result = await bulkCategoryV2(selectedSkus, batchCategoryValue);
      setBatchCategoryOpen(false);
      setBatchCategoryValue('');
      setSelectedSkus([]);
      fetchProducts();
      toast.success(`已更新 ${result.updated} 个产品的类目`);
    } catch (err) {
      logger.error('批量修改类目失败', err);
      toast.error(err instanceof Error ? err.message : '批量修改类目失败');
    } finally {
      setBatchCategoryLoading(false);
    }
  };

  const categoryLabel = (code: string): string =>
    categories.find((c: ProductCategoryV2) => c.code === code)?.name ?? code;

  // ===== 类目管理：新增 / 改名 / 启停 / 删除（v2 app.category） =====
  const openCategoryDialog = (cat: ProductCategoryV2 | null) => {
    setEditingCategory(cat);
    setCategoryCode(cat?.code ?? '');
    setCategoryName(cat?.name ?? '');
    setCategoryDialogOpen(true);
  };

  const closeCategoryDialog = () => {
    setCategoryDialogOpen(false);
    setEditingCategory(null);
    setCategoryCode('');
    setCategoryName('');
  };

  const handleCategorySubmit = async () => {
    const code = categoryCode.trim();
    const name = categoryName.trim();
    if (!code) {
      toast.error('请输入类目编码');
      return;
    }
    if (!name) {
      toast.error('请输入类目名称');
      return;
    }
    setCategorySaving(true);
    try {
      if (editingCategory) {
        await updateCategoryV2(editingCategory.code, { categoryName: name });
        toast.success('已改名');
      } else {
        await createCategoryV2({ categoryCode: code, categoryName: name });
        toast.success('已新增类目');
      }
      closeCategoryDialog();
      void refetchV2Categories();
    } catch (err) {
      logger.error('保存类目失败', err);
      toast.error(backendErrorMessage(err, '保存类目失败'));
    } finally {
      setCategorySaving(false);
    }
  };

  const handleCategoryToggleStatus = async (cat: ProductCategoryV2) => {
    const nextStatus: '启用' | '停用' = (cat.status ?? '启用') === '启用' ? '停用' : '启用';
    try {
      await updateCategoryV2(cat.code, { status: nextStatus });
      toast.success(`已${nextStatus}类目「${cat.name}」`);
      void refetchV2Categories();
    } catch (err) {
      logger.error('更新类目状态失败', err);
      toast.error(backendErrorMessage(err, '更新类目状态失败'));
    }
  };

  const handleCategoryDelete = async () => {
    if (!deletingCategory) return;
    try {
      await deleteCategoryV2(deletingCategory.code);
      toast.success(`已删除类目「${deletingCategory.name}」`);
      setDeletingCategory(null);
      void refetchV2Categories();
    } catch (err) {
      logger.error('删除类目失败', err);
      toast.error(backendErrorMessage(err, '删除类目失败'));
    }
  };

  return (
    <div className="pb-8">
      <PageHeader
        title="产品库"
        description="管理所有带货产品信息（V2 规格库）"
        action={
          <div className="flex items-center gap-2">
            <Input
              value={jumpSku}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setJumpSku(e.target.value)}
              onKeyDown={(e: React.KeyboardEvent<HTMLInputElement>) => {
                if (e.key === 'Enter' && jumpSku.trim()) navigate(`/products/${jumpSku.trim()}`);
              }}
              placeholder="输入货号打开详情"
              className="h-8 w-44 text-xs"
            />
            <Button
              variant="outline"
              className="h-8 text-xs"
              onClick={() => jumpSku.trim() && navigate(`/products/${jumpSku.trim()}`)}
            >
              打开详情
            </Button>
            <Button
              size="sm"
              className="h-8 text-xs"
              onClick={() => navigate('/products/import')}
            >
              批量导入
            </Button>
          </div>
        }
      />

      {/* 页签 */}
      <div className="flex border-b border-border mb-4">
        <button
          onClick={() => setActiveTab('products')}
          className={`relative px-6 py-3 text-sm font-medium transition-colors ${
            activeTab === 'products'
              ? 'text-primary'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          产品管理
          {activeTab === 'products' && (
            <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary rounded-t-full" />
          )}
        </button>
        <button
          onClick={() => setActiveTab('categories')}
          className={`relative px-6 py-3 text-sm font-medium transition-colors ${
            activeTab === 'categories'
              ? 'text-primary'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          类目管理
          {activeTab === 'categories' && (
            <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary rounded-t-full" />
          )}
        </button>
      </div>

      {activeTab === 'products' && (
        <>
      {/* 筛选栏 */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
        <div className="flex items-center gap-2 flex-1 max-w-lg">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              type="text"
              placeholder="搜索货号 / 品名 / 描述"
              value={keywordInput}
              onChange={(e) => handleKeywordChange(e.target.value)}
              onKeyDown={handleKeywordKeyDown}
              className="pl-9 rounded-md"
            />
          </div>
          <Select value={categoryFilter} onValueChange={handleCategoryChange}>
            <SelectTrigger className="w-[160px] rounded-md">
              <SelectValue placeholder="全部分类" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="">全部</SelectItem>
              {categories.map((cat: ProductCategoryV2) => (
                <SelectItem key={cat.code} value={cat.code}>
                  {cat.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm rounded-md bg-primary text-primary-foreground hover:opacity-90 transition-opacity"
          >
            <Plus className="w-4 h-4" />
            添加产品
          </button>
        </div>
      </div>

      {/* 批量操作栏 */}
      {selectedSkus.length > 0 && (
        <div className="sticky top-0 z-20 mb-3 flex items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/5 px-4 py-2.5 shadow-sm backdrop-blur">
          <div className="text-sm text-foreground">
            已选 <span className="font-semibold text-primary">{selectedSkus.length}</span> 项
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setBatchCategoryOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md bg-secondary text-foreground hover:bg-accent transition-colors"
            >
              批量修改类目
            </button>
            <button
              onClick={() => setBatchDeleteOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md bg-red-500/15 text-red-400 hover:bg-red-500/25 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              批量删除
            </button>
          </div>
        </div>
      )}

      {hasStaleData && (
        <Alert variant="destructive" className="mb-4">
          <AlertCircle className="size-4" />
          <AlertDescription className="flex items-center justify-between gap-4">
            <span>数据加载失败，当前显示的可能是过期数据</span>
            <Button
              size="sm"
              variant="outline"
              onClick={() => refetchProducts()}
              className="shrink-0 border-destructive text-destructive hover:bg-destructive/10"
            >
              <RefreshCw className="mr-1.5 size-3.5" />
              点击重试
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {isError && products.length === 0 && (
        <QueryErrorState error={error} onRetry={() => refetchProducts()} title="加载失败" />
      )}

      {(!isError || products.length > 0) && (
        <>
          {/* 移动端卡片列表 */}
          <div className="sm:hidden space-y-3">
            {loading && products.length === 0 ? (
              Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="bg-card border border-border rounded-2xl p-4">
                  <div className="flex gap-3">
                    <div className="w-16 h-16 rounded-lg bg-muted" />
                    <div className="flex-1 space-y-2">
                      <div className="h-4 bg-muted rounded animate-pulse" style={{ width: '60%' }} />
                      <div className="h-4 bg-muted rounded animate-pulse" style={{ width: '80%' }} />
                      <div className="h-4 bg-muted rounded animate-pulse" style={{ width: '40%' }} />
                    </div>
                  </div>
                </div>
              ))
            ) : products.length === 0 ? (
              <div className="bg-card border border-border rounded-2xl py-10 text-center text-muted-foreground text-sm">
                {keyword || categoryFilter ? '没有找到匹配的产品' : '暂无产品，点击右上角添加'}
              </div>
            ) : (
              products.map((product) => (
                <div key={product.sku} className="bg-card border border-border rounded-2xl p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex gap-3 min-w-0">
                      {product.mainImageUrl ? (
                        <img
                          src={product.mainImageUrl}
                          alt={product.sku}
                          className="w-14 h-14 rounded-lg object-cover border border-border flex-shrink-0"
                        />
                      ) : (
                        <div className="w-14 h-14 rounded-lg bg-muted flex items-center justify-center text-muted-foreground flex-shrink-0">
                          <ImageIcon className="w-5 h-5" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs text-muted-foreground">{product.sku}</span>
                          <Tag color="gray">{categoryLabel(product.categoryCode)}</Tag>
                        </div>
                        <p className="text-sm font-medium text-foreground mt-1 truncate">
                          {product.productName || '未命名产品'}
                        </p>
                        <p className="text-xs text-muted-foreground line-clamp-2 mt-1">
                          {product.audience || '—'}
                        </p>
                      </div>
                      </div>
                    <div className="flex items-center gap-1 flex-shrink-0">
                      <button
                        onClick={() => navigate(`/products/${product.sku}`)}
                        className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                        aria-label="查看详情"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => void openEditModal(product.sku)}
                        className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                        aria-label="编辑"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => setDeletingSku(product.sku)}
                        className="p-1.5 rounded-md text-red-500 hover:bg-red-500/10 transition-colors"
                        aria-label="删除"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 mt-2 text-xs text-muted-foreground">
                    <span>成本 {product.costPrice != null ? `¥${product.costPrice}` : '—'}</span>
                    <span>图片 {product.imageCount ?? 0}</span>
                    <span>
                      评分 {product.videoScore == null ? '—' : `${product.videoScore}/10`}
                    </span>
                    {product.hookType && <span>钩子：{product.hookType}</span>}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* 桌面端表格 */}
          <div className="hidden sm:block bg-card border border-border rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[1080px]">
                <thead>
                  <tr className="bg-muted text-muted-foreground text-left">
                    <th className="w-10 px-3 py-3 font-medium">
                      <input
                        type="checkbox"
                        checked={allSelectedOnPage}
                        onChange={toggleSelectAll}
                        className="h-4 w-4 cursor-pointer rounded border-border bg-background text-primary accent-primary"
                        aria-label={allSelectedOnPage ? '取消全选当前页' : '全选当前页'}
                      />
                    </th>
                    <th className="px-4 py-3 font-medium">缩略图</th>
                    <th className="px-4 py-3 font-medium">货号</th>
                    <th className="px-4 py-3 font-medium">品名</th>
                    <th className="px-4 py-3 font-medium">类目</th>
                    <th className="px-4 py-3 font-medium">目标人群</th>
                    <th className="px-4 py-3 font-medium">成本</th>
                    <th className="px-4 py-3 font-medium">图片数</th>
                    <th className="px-4 py-3 font-medium">潜力评分</th>
                    <th className="px-4 py-3 font-medium">钩子类型</th>
                    <th className="px-4 py-3 font-medium">创建时间</th>
                    <th className="px-4 py-3 font-medium text-right">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {loading && products.length === 0 ? (
                    Array.from({ length: 5 }).map((_, i) => (
                      <tr key={i} className="border-b border-border last:border-b-0">
                        {Array.from({ length: 12 }).map((_, j) => (
                          <td key={j} className="px-4 py-3">
                            <div className="h-4 bg-muted rounded animate-pulse" style={{ width: '70%' }} />
                          </td>
                        ))}
                      </tr>
                    ))
                  ) : products.length === 0 ? (
                    <tr>
                      <td colSpan={12} className="px-4 py-10 text-center text-muted-foreground">
                        {keyword || categoryFilter ? '没有找到匹配的产品' : '暂无产品，点击右上角添加'}
                      </td>
                    </tr>
                  ) : (
                    products.map((product) => (
                      <tr
                        key={product.sku}
                        className={`border-b border-border last:border-b-0 transition-colors ${
                          selectedSkus.includes(product.sku)
                            ? 'bg-primary/5 hover:bg-primary/10'
                            : 'hover:bg-accent/20'
                        }`}
                      >
                        <td className="px-3 py-3">
                          <input
                            type="checkbox"
                            checked={selectedSkus.includes(product.sku)}
                            onChange={() => toggleSelectOne(product.sku)}
                            className="h-4 w-4 cursor-pointer rounded border-border bg-background text-primary accent-primary"
                            aria-label={`选择 ${product.sku}`}
                          />
                        </td>
                        <td className="px-4 py-3">
                          {product.mainImageUrl ? (
                            <img
                              src={product.mainImageUrl}
                              alt={product.sku}
                              className="w-11 h-11 rounded-md object-cover border border-border"
                            />
                          ) : (
                            <div className="w-11 h-11 rounded-md bg-muted flex items-center justify-center text-muted-foreground">
                              <ImageIcon className="w-5 h-5" />
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span className="text-foreground font-mono text-xs">{product.sku}</span>
                        </td>
                        <td className="px-4 py-3 text-foreground">
                          {product.productName || '未命名产品'}
                        </td>
                        <td className="px-4 py-3 text-foreground">
                          {categoryLabel(product.categoryCode)}
                        </td>
                        <td className="px-4 py-3 text-foreground">
                          {product.audience || '—'}
                        </td>
                        <td className="px-4 py-3 text-foreground tabular-nums">
                          {product.costPrice != null ? `¥${product.costPrice}` : '—'}
                        </td>
                        <td className="px-4 py-3 text-foreground tabular-nums">
                          {product.imageCount ?? 0}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5">
                            <div className="w-16 h-1.5 bg-secondary rounded-full overflow-hidden">
                              <div
                                className="h-full bg-tag-yellow-bg rounded-full transition-all"
                                style={{
                                  width: `${((product.videoScore ?? 0) / 10) * 100}%`,
                                }}
                              />
                            </div>
                            <span className="text-xs text-muted-foreground tabular-nums">
                              {product.videoScore == null ? '—' : `${product.videoScore}/10`}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-foreground">
                          {product.hookType || '—'}
                        </td>
                        <td className="px-4 py-3 text-muted-foreground text-xs tabular-nums">
                          {formatDate(product.createdAt)}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <button
                            onClick={() => navigate(`/products/${product.sku}`)}
                            className="p-1.5 text-xs rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition-colors mr-1"
                            aria-label="查看详情"
                            title="查看详情"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => void openEditModal(product.sku)}
                            className="p-1.5 text-xs rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition-colors mr-1"
                            aria-label="编辑"
                            title="编辑"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => setDeletingSku(product.sku)}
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
          </div>

          {/* 分页 */}
          {!loading && total > 0 && (
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mt-4 px-1">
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
        </>
      )}
      </>
      )}

      {activeTab === 'categories' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              onClick={() => openCategoryDialog(null)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm rounded-md bg-primary text-primary-foreground hover:opacity-90 transition-opacity"
            >
              <Plus className="w-4 h-4" />
              新增类目
            </button>
          </div>
          <div className="bg-card border border-border rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[720px]">
                <thead>
                  <tr className="bg-muted text-muted-foreground text-left">
                    <th className="px-4 py-3 font-medium">类目编码</th>
                    <th className="px-4 py-3 font-medium">类目名称</th>
                    <th className="px-4 py-3 font-medium">产品数</th>
                    <th className="px-4 py-3 font-medium">状态</th>
                    <th className="px-4 py-3 font-medium text-right">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {v2CategoryItems.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">
                        暂无类目，点击右上角新增
                      </td>
                    </tr>
                  ) : (
                    v2CategoryItems.map((cat) => {
                      const status = cat.status ?? '启用';
                      const isActive = status === '启用';
                      return (
                        <tr key={cat.code} className="border-b border-border last:border-b-0">
                          <td className="px-4 py-3">
                            <span className="font-mono text-xs text-muted-foreground">{cat.code}</span>
                          </td>
                          <td className="px-4 py-3 text-foreground">{cat.name}</td>
                          <td className="px-4 py-3 tabular-nums">{cat.productCount ?? 0}</td>
                          <td className="px-4 py-3">
                            <Tag color={isActive ? 'green' : 'gray'}>{status}</Tag>
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <button
                              onClick={() => openCategoryDialog(cat)}
                              className="p-1.5 text-xs rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition-colors mr-1"
                              aria-label="改名"
                              title="改名"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => void handleCategoryToggleStatus(cat)}
                              className="p-1.5 text-xs rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition-colors mr-1"
                              aria-label={isActive ? '停用' : '启用'}
                              title={isActive ? '停用' : '启用'}
                            >
                              {isActive ? '停用' : '启用'}
                            </button>
                            <button
                              onClick={() => setDeletingCategory(cat)}
                              className="p-1.5 text-xs rounded-md text-red-400 hover:bg-red-500/10 transition-colors"
                              aria-label="删除"
                              title="删除"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 新增 / 编辑弹窗 */}
      <Dialog open={modalOpen} onOpenChange={(open) => !open && closeModal()}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingSku ? '编辑产品' : '添加产品'}</DialogTitle>
          </DialogHeader>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <Field
              label="货号"
              value={form.sku}
              onChange={(v) => set('sku', v)}
              hint="货号为主键，新建后不可改"
            />
            <Field label="品名" value={form.productName} onChange={(v) => set('productName', v)} />
            <Select value={form.categoryCode} onValueChange={(v) => set('categoryCode', v)}>
              <div>
                <label className="text-xs text-muted-foreground">类目</label>
                <SelectTrigger className="mt-1 h-8 w-full rounded-md">
                  <SelectValue placeholder="选择类目" />
                </SelectTrigger>
                <SelectContent>
                  {categories.map((cat: ProductCategoryV2) => (
                    <SelectItem key={cat.code} value={cat.code}>
                      {cat.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </div>
            </Select>
            <Field
              label="成本（元）"
              value={form.costPrice}
              onChange={(v) => set('costPrice', v)}
              type="number"
            />
            <Field label="目标人群" value={form.audience} onChange={(v) => set('audience', v)} />
            <Field label="人群痛点" value={form.painPoint} onChange={(v) => set('painPoint', v)} />
            <Field label="材质" value={form.material} onChange={(v) => set('material', v)} />
            <Field
              label="尺寸/规格/重量"
              value={form.specText}
              onChange={(v) => set('specText', v)}
              hint="尺码、规格、克重写在同一字段"
            />
            <Field
              label="功能"
              value={form.functionDesc}
              onChange={(v) => set('functionDesc', v)}
              hint="产品起什么作用；与卖点②（对外那句话）不写重"
            />
            <Field
              label="推荐场景"
              value={form.sceneText}
              onChange={(v) => set('sceneText', v)}
              hint="家居 / 卧室 / 试衣间 / 街拍"
            />
            <Field
              label="钩子类型"
              value={form.hookType}
              onChange={(v) => set('hookType', v)}
              hint="效果展示开场 / 痛点开场 / 对比开场"
            />
            <Field
              label="风格标签"
              value={form.styleTags}
              onChange={(v) => set('styleTags', v)}
              hint="多个用「、」分隔，如 轻奢、日常"
            />
            <div>
              <label className="text-xs text-muted-foreground">短视频潜力评分（1–10，可空）</label>
              <Select
                value={form.videoScore == null ? '' : String(form.videoScore)}
                onValueChange={(v) =>
                  setForm((prev) => ({
                    ...prev,
                    videoScore: v === '' ? null : Number(v),
                  }))
                }
              >
                <SelectTrigger className="mt-1 h-8 w-full rounded-md">
                  <SelectValue placeholder="选择评分（可空）" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">空</SelectItem>
                  {SCORE_OPTIONS.map((n) => (
                    <SelectItem key={n} value={String(n)}>
                      {n}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="md:col-span-3">
              <TextArea
                label="使用方法"
                value={form.usageText}
                onChange={(v) => set('usageText', v)}
                hint="怎么穿、怎么用"
              />
            </div>
            <div className="md:col-span-3">
              <TextArea
                label="产品描述"
                value={form.description}
                onChange={(v) => set('description', v)}
              />
            </div>
            <div className="md:col-span-3">
              <TextArea
                label="禁忌事项"
                value={form.forbidden}
                onChange={(v) => set('forbidden', v)}
                rows={2}
                hint="不能出现什么，写入负面提示词"
              />
            </div>
          </div>

          {/* 五档卖点 */}
          <div className="mt-5">
            <h3 className="text-sm font-medium text-foreground mb-3">五档卖点</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <Field label="① 核心卖点" value={form.sp1Core} onChange={(v) => set('sp1Core', v)} />
              <Field label="② 功能卖点" value={form.sp2Function} onChange={(v) => set('sp2Function', v)} />
              <Field label="③ 对比卖点" value={form.sp3Compare} onChange={(v) => set('sp3Compare', v)} />
              <Field label="④ 细节卖点" value={form.sp4Detail} onChange={(v) => set('sp4Detail', v)} />
              <Field label="⑤ 场景卖点" value={form.sp5Scene} onChange={(v) => set('sp5Scene', v)} />
            </div>
          </div>

          {/* 图子表录入 */}
          <div className="mt-5">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <h3 className="text-sm font-medium text-foreground">产品图（{images.length}）</h3>
              <div className="flex items-center gap-2 flex-wrap">
                <Input
                  value={newUrl}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNewUrl(e.target.value)}
                  placeholder="粘贴图片地址，如 /uploads/xxx.png"
                  className="h-8 w-64 text-xs font-mono"
                />
                <Select value={newUsage} onValueChange={setNewUsage}>
                  <SelectTrigger className="h-8 w-[120px] rounded-md">
                    <SelectValue placeholder="用途标签" />
                  </SelectTrigger>
                  <SelectContent>
                    {USAGE_TAGS.map((t) => (
                      <SelectItem key={t} value={t}>
                        {t}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select
                  value={newSub}
                  onValueChange={setNewSub}
                  disabled={newUsage !== '细节'}
                >
                  <SelectTrigger className="h-8 w-[120px] rounded-md">
                    <SelectValue placeholder="二级标签" />
                  </SelectTrigger>
                  <SelectContent>
                    {SUB_TAGS.map((t) => (
                      <SelectItem key={t} value={t}>
                        {t}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button size="sm" variant="outline" onClick={() => void handleAddImage()} className="h-8 text-xs">
                  <Plus className="h-3 w-3" />
                  添加
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={imageUploading}
                  className="h-8 text-xs"
                >
                  <Upload className="h-3 w-3" />
                  {imageUploading ? '上传中…' : '上传图片'}
                </Button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={(e) => void handleFilePick(e)}
                  className="hidden"
                />
              </div>
            </div>

            {images.length === 0 ? (
              <p className="text-xs text-muted-foreground py-6 text-center">还没有产品图</p>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-3 mt-3">
                {images.map((img, idx) => (
                  <div key={img.id} className="rounded-lg border border-border overflow-hidden group">
                    <div className="relative aspect-square bg-muted">
                      <img src={img.url} alt={`图 ${img.seq}`} className="w-full h-full object-cover" />
                      {img.isMain && (
                        <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-primary text-primary-foreground text-[10px]">
                          主图
                        </span>
                      )}
                    </div>
                    <div className="px-1 pt-1 space-y-1">
                      <select
                        value={img.usageTag ?? ''}
                        onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                          void handleTagChange(img.id, { usageTag: e.target.value || null })
                        }
                        className={selectClass}
                        aria-label="用途标签"
                      >
                        <option value="">用途标签（空）</option>
                        {USAGE_TAGS.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                      <select
                        value={img.subTag ?? ''}
                        disabled={img.usageTag !== '细节'}
                        onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                          void handleTagChange(img.id, { subTag: e.target.value || null })
                        }
                        className={selectClass}
                        aria-label="二级标签"
                      >
                        <option value="">二级标签（空）</option>
                        {SUB_TAGS.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex items-center justify-between px-1 py-1">
                      <span className="text-[10px] text-muted-foreground">#{img.seq}</span>
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => void handleSetMain(img.id)}
                          title="设为主图"
                          className={`p-1 hover:text-primary ${img.isMain ? 'text-primary' : 'text-muted-foreground'}`}
                        >
                          <Star className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void moveImage(idx, -1)}
                          disabled={idx === 0}
                          title="前移"
                          className="p-1 text-muted-foreground hover:text-foreground disabled:opacity-30"
                        >
                          <ChevronUp className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void moveImage(idx, 1)}
                          disabled={idx === images.length - 1}
                          title="后移"
                          className="p-1 text-muted-foreground hover:text-foreground disabled:opacity-30"
                        >
                          <ChevronDown className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleRemoveImage(img.id)}
                          title="删除"
                          className="p-1 text-muted-foreground hover:text-red-500"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 mt-6">
            <Button variant="outline" onClick={closeModal} disabled={submitting}>
              取消
            </Button>
            <Button onClick={() => void handleSubmit()} disabled={submitting}>
              {submitting ? '提交中…' : editingSku ? '保存' : '创建'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* 单条删除确认 */}
      <ConfirmDialog
        open={deletingSku !== null}
        title="确认删除"
        message={`确定删除货号 ${deletingSku ?? ''} 的产品吗？其产品图将一并删除，操作不可恢复。`}
        confirmText="确认删除"
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeletingSku(null)}
        loading={deleting}
      />

      {/* 批量删除确认 */}
      <ConfirmDialog
        open={batchDeleteOpen}
        title="批量删除"
        message={`确定删除选中的 ${selectedSkus.length} 个产品吗？其产品图将一并删除，操作不可恢复。`}
        confirmText="确认删除"
        onConfirm={() => void handleBatchDelete()}
        onCancel={() => setBatchDeleteOpen(false)}
        loading={batchDeleteLoading}
      />

      {/* 批量修改类目 */}
      <Dialog open={batchCategoryOpen} onOpenChange={(open) => !open && setBatchCategoryOpen(false)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>批量修改类目</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            将选中的 {selectedSkus.length} 个产品统一调整到以下类目：
          </p>
          <Select value={batchCategoryValue} onValueChange={setBatchCategoryValue}>
            <SelectTrigger className="mt-2 h-9 w-full rounded-md">
              <SelectValue placeholder="选择目标类目" />
            </SelectTrigger>
            <SelectContent>
              {categories.map((cat: ProductCategoryV2) => (
                <SelectItem key={cat.code} value={cat.code}>
                  {cat.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="flex justify-end gap-2 mt-5">
            <Button variant="outline" onClick={() => setBatchCategoryOpen(false)} disabled={batchCategoryLoading}>
              取消
            </Button>
            <Button onClick={() => void handleBatchCategory()} disabled={batchCategoryLoading || !batchCategoryValue}>
              {batchCategoryLoading ? '提交中…' : '确认修改'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* 类目：新增 / 改名 */}
      <Dialog open={categoryDialogOpen} onOpenChange={(open) => !open && closeCategoryDialog()}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{editingCategory ? '类目改名' : '新增类目'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs text-muted-foreground">类目编码</label>
              <Input
                value={categoryCode}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setCategoryCode(e.target.value)}
                disabled={editingCategory !== null}
                placeholder="英文 / 拼音，如 shapewear"
                className="h-9 font-mono"
              />
              <p className="text-[11px] text-muted-foreground">英文或拼音，创建后不可修改</p>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs text-muted-foreground">类目名称</label>
              <Input
                value={categoryName}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setCategoryName(e.target.value)}
                placeholder="输入类目名称"
                className="h-9"
                onKeyDown={(e: React.KeyboardEvent<HTMLInputElement>) => {
                  if (e.key === 'Enter') void handleCategorySubmit();
                }}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 mt-5">
            <Button variant="outline" onClick={closeCategoryDialog} disabled={categorySaving}>
              取消
            </Button>
            <Button
              onClick={() => void handleCategorySubmit()}
              disabled={categorySaving || !categoryName.trim() || !categoryCode.trim()}
            >
              {categorySaving ? '提交中…' : editingCategory ? '保存' : '新增'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* 类目：删除确认 */}
      <ConfirmDialog
        open={deletingCategory !== null}
        title="删除类目"
        message={`确定删除类目「${deletingCategory?.name ?? ''}」吗？该类目下仍有产品时无法删除，请先批量改类目。`}
        confirmText="确认删除"
        onConfirm={() => void handleCategoryDelete()}
        onCancel={() => setDeletingCategory(null)}
      />
    </div>
  );
}

export default ProductsPage;
