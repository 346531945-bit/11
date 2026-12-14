import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Plus,
  ArrowLeft,
  Search,
  Image as ImageIcon,
  RefreshCw,
  Trash2,
  Clock,
  CheckCircle2,
  XCircle,
  Loader2,
  Sparkles,
  Eye,
  ChevronRight,
  AlertCircle,
  AlertTriangle,
  Zap,
  Shirt,
  Layers,
  ArrowUpDown,
  Star,
  Download,
  User as UserIcon,
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { logger } from '@lark-apaas/client-toolkit/logger';

import PageHeader from '@client/src/components/ui/PageHeader';
import { Button } from '@client/src/components/ui/button';
import { Image } from '@client/src/components/ui/image';
import { Skeleton } from '@client/src/components/ui/skeleton';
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
  DialogDescription,
} from '@client/src/components/ui/dialog';
import Tag from '@client/src/components/ui/Tag';
import { useTaskModelSelector } from '@client/src/hooks/useTaskModelSelector';

import { productImageSets as api } from '@client/src/api';
import { listProductsForPicker } from '@client/src/api/products-v2';
import { listCharactersForPicker } from '@client/src/api/characters-v2';
import type { Product, Character, ProductImageTemplateDef } from '@shared/api.interface';
import TemplateSelector from './components/TemplateSelector';
import TemplatePreviewDrawer from './components/TemplatePreviewDrawer';
import { MARKET_LABELS, MARKETS } from '@shared/api.interface';
import {
  PRODUCT_IMAGE_STATUS_LABELS,
  PRODUCT_IMAGE_TEMPLATE_LABELS,
  PRODUCT_IMAGE_TEMPLATE_DESCRIPTIONS,
} from '@client/src/api/product-image-sets';
import type {
  ProductImageSet,
  ProductImageSetItem,
  ProductImageTemplate,
  ProductImageSetStatus,
  CreateProductImageSetBody,
} from '@client/src/api/product-image-sets';

import { usePolling } from '@client/src/hooks/usePolling';
import { useMarket } from '@client/src/hooks/useMarket';
import { getApiErrorMessage } from '@client/src/lib/api-error';
import { showConfirm } from '@lark-apaas/client-toolkit';

type ViewMode = 'list' | 'create' | 'detail';

const STATUS_OPTIONS: { value: string; label: string; color: string }[] = [
  { value: 'all', label: '全部状态', color: 'gray' },
  { value: 'queued', label: '排队中', color: 'gray' },
  { value: 'generating', label: '生成中', color: 'yellow' },
  { value: 'succeeded', label: '已完成', color: 'green' },
  { value: 'failed', label: '失败', color: 'red' },
];

function statusToTagColor(status: ProductImageSetStatus): 'green' | 'red' | 'yellow' | 'gray' {
  switch (status) {
    case 'succeeded':
      return 'green';
    case 'failed':
      return 'red';
    case 'generating':
      return 'yellow';
    case 'queued':
    default:
      return 'gray';
  }
}

const TEMPLATE_ICONS: Record<ProductImageTemplate, React.ReactNode> = {
  main_hero: <Sparkles className="w-5 h-5" />,
  material_detail: <Layers className="w-5 h-5" />,
  daily_outfit: <Shirt className="w-5 h-5" />,
  before_after: <ArrowUpDown className="w-5 h-5" />,
  selling_point: <Star className="w-5 h-5" />,
};

const ProductImageSetsPage: React.FC = () => {
  const queryClient = useQueryClient();
  const { market: currentMarket } = useMarket();

  const [view, setView] = useState<ViewMode>('list');
  const [detailId, setDetailId] = useState<string | null>(null);

  // 筛选
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [productKeyword, setProductKeyword] = useState<string>('');
  const [marketFilter, setMarketFilter] = useState<string>('all');
  const [page, setPage] = useState<number>(1);
  const pageSize = 12;

  // 新建向导
  const [createStep, setCreateStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [selectedMarket, setSelectedMarket] = useState<string>(currentMarket);
  const [selectedCharacterId, setSelectedCharacterId] = useState<string | null>(null);
  const [selectedTemplateIds, setSelectedTemplateIds] = useState<string[]>([]);
  const [previewDrawerOpen, setPreviewDrawerOpen] = useState<boolean>(false);
  const [previewTemplate, setPreviewTemplate] = useState<ProductImageTemplateDef | null>(null);
  const [imageGenerationModel, setImageGenerationModel] = useState<string>('');
  const [scriptGenerationModel, setScriptGenerationModel] = useState<string>('');
  const [productSearch, setProductSearch] = useState<string>('');
  const [productDropdownOpen, setProductDropdownOpen] = useState<boolean>(false);
  const productSearchRef = useRef<HTMLDivElement>(null);

  // 模型选择
  const {
    options: imageGenerationOptions,
    primaryModel: imageGenerationPrimary,
    primaryLabel: imageGenerationPrimaryLabel,
    isLoading: imageGenerationLoading,
  } = useTaskModelSelector('image_product_set');
  const {
    options: scriptGenerationOptions,
    primaryModel: scriptGenerationPrimary,
    primaryLabel: scriptGenerationPrimaryLabel,
    isLoading: scriptGenerationLoading,
  } = useTaskModelSelector('text_product_selling_copy');

  const buildModelOverrides = (): CreateProductImageSetBody['modelOverrides'] | undefined => {
    const overrides: NonNullable<CreateProductImageSetBody['modelOverrides']> = {};
    if (imageGenerationModel) overrides.imageGeneration = imageGenerationModel;
    if (scriptGenerationModel) overrides.scriptGeneration = scriptGenerationModel;
    return Object.keys(overrides).length > 0 ? overrides : undefined;
  };
  const [downloadAllOpen, setDownloadAllOpen] = useState<boolean>(false);
  const [regenerateSetDialogOpen, setRegenerateSetDialogOpen] = useState<boolean>(false);

  // 大图预览
  const [previewItem, setPreviewItem] = useState<ProductImageSetItem | null>(null);
  const [imageLoadErrors, setImageLoadErrors] = useState<Record<string, boolean>>({});

  const handleImageError = (itemId: string) => {
    setImageLoadErrors((prev) => ({ ...prev, [itemId]: true }));
  };

  // 列表查询
  const {
    data: listData,
    isLoading: listLoading,
    refetch: refetchList,
  } = useQuery({
    queryKey: ['productImageSets', page, statusFilter, productKeyword, marketFilter],
    queryFn: () =>
      api.getProductImageSets({
        page,
        pageSize,
        status: statusFilter === 'all' ? undefined : statusFilter,
        productCode: productKeyword || undefined,
        market: marketFilter === 'all' ? undefined : marketFilter,
      }),
  });

  const sets: ProductImageSet[] = listData?.items ?? [];
  const total: number = listData?.total ?? 0;

  // 产品搜索
  const { data: productSearchData } = useQuery({
    queryKey: ['products-search', productSearch, selectedMarket],
    queryFn: () =>
      listProductsForPicker({
        keyword: productSearch || undefined,
        pageSize: 10,
      }),
    enabled: view === 'create' && createStep === 1 && productDropdownOpen,
  });

  const productOptions: Product[] = productSearchData?.items ?? [];

  // 详情查询
  const {
    data: detailData,
    isLoading: detailLoading,
    refetch: refetchDetail,
  } = useQuery({
    queryKey: ['productImageSet', detailId],
    queryFn: () => api.getProductImageSet(detailId!),
    enabled: view === 'detail' && !!detailId,
  });

  // 详情轮询
  const isPollingNeeded = (d: ProductImageSet | undefined): boolean =>
    !!d && (d.status === 'queued' || d.status === 'generating');

  const detailPolling = usePolling({
    fn: async () => {
      const result = await api.getProductImageSet(detailId!);
      return result;
    },
    interval: 5000,
    enabled: view === 'detail' && !!detailId && isPollingNeeded(detailData),
    maxRetries: 60,
    backoff: false,
    stopOnTerminal: true,
    isTerminal: (data) =>
      data.status === 'succeeded' || data.status === 'failed',
    onSuccess: (data) => {
      queryClient.setQueryData(['productImageSet', detailId], data);
    },
    onError: (err: unknown) => {
      logger.error('套图详情轮询失败', err);
    },
  });

  // 创建
  const createMutation = useMutation({
    mutationFn: (body: CreateProductImageSetBody) => api.createProductImageSet(body),
    onSuccess: (data: ProductImageSet) => {
      toast.success('套图创建成功，开始生成...');
      void queryClient.invalidateQueries({ queryKey: ['productImageSets'] });
      setDetailId(data.id);
      setView('detail');
      resetCreateForm();
    },
    onError: (error: unknown) => {
      toast.error(getApiErrorMessage(error, '创建套图失败'));
      logger.error('创建套图失败', error);
    },
    retry: false,
  });

  // 重生成单张
  const regenerateMutation = useMutation({
    mutationFn: ({ setId, itemId }: { setId: string; itemId: string }) =>
      api.regenerateImageSetItem(setId, itemId),
    onSuccess: () => {
      toast.success('已提交重生成');
      void queryClient.invalidateQueries({ queryKey: ['productImageSet', detailId] });
      void queryClient.invalidateQueries({ queryKey: ['productImageSets'] });
    },
    onError: (error: unknown) => {
      toast.error(getApiErrorMessage(error, '重生成失败'));
      logger.error('重生成失败', error);
    },
    retry: false,
  });

  // 整组重生成
  const regenerateSetMutation = useMutation({
    mutationFn: (setId: string) => api.regenerateProductImageSet(setId),
    onSuccess: () => {
      toast.success('已提交整组重生成');
      setRegenerateSetDialogOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['productImageSet', detailId] });
      void queryClient.invalidateQueries({ queryKey: ['productImageSets'] });
    },
    onError: (error: unknown) => {
      toast.error(getApiErrorMessage(error, '整组重生成失败'));
      logger.error('整组重生成失败', error);
    },
    retry: false,
  });

  // 人物列表（向导用）
  const { data: characterListData } = useQuery({
    queryKey: ['characters-wizard', selectedMarket || 'all'],
    queryFn: () => listCharactersForPicker(selectedMarket || undefined),
    enabled: view === 'create' && createStep === 3,
  });

  const characterOptions: Character[] = characterListData?.items ?? [];

  const selectedCharacter: Character | undefined = characterOptions.find(
    (c: Character) => c.id === selectedCharacterId,
  );

  // 模板列表（向导用，与 TemplateSelector 同 queryKey，React Query 去重）
  const { data: templateGroupData } = useQuery({
    queryKey: ['productImageTemplates', selectedProduct?.code],
    queryFn: () => api.getTemplatesByProduct(selectedProduct!.code),
    enabled: view === 'create' && createStep >= 4 && !!selectedProduct?.code,
  });

  const allTemplateIds: string[] = templateGroupData?.templates?.map((t: ProductImageTemplateDef) => t.id) ?? [];

  // 首次加载模板时默认全选
  useEffect(() => {
    if (
      view === 'create' &&
      createStep === 4 &&
      allTemplateIds.length > 0 &&
      selectedTemplateIds.length === 0
    ) {
      setSelectedTemplateIds(allTemplateIds);
    }
  }, [view, createStep, allTemplateIds, selectedTemplateIds.length]);

  const handleToggleTemplate = (id: string) => {
    setSelectedTemplateIds((prev) =>
      prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id],
    );
  };

  const handleSelectAllTemplates = () => {
    if (allTemplateIds.length > 0) {
      setSelectedTemplateIds(allTemplateIds);
    }
  };

  const handleClearTemplates = () => {
    setSelectedTemplateIds([]);
  };

  const handlePreviewTemplate = (template: ProductImageTemplateDef) => {
    setPreviewTemplate(template);
    setPreviewDrawerOpen(true);
  };

  // 删除
  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.deleteProductImageSet(id),
    onSuccess: () => {
      toast.success('删除成功');
      void queryClient.invalidateQueries({ queryKey: ['productImageSets'] });
      setView('list');
      setDetailId(null);
    },
    onError: (error: unknown) => {
      toast.error(getApiErrorMessage(error, '删除失败'));
      logger.error('删除失败', error);
    },
    retry: false,
  });

  // 产品搜索下拉点击外部关闭
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        productSearchRef.current &&
        !productSearchRef.current.contains(e.target as Node)
      ) {
        setProductDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const resetCreateForm = () => {
    setCreateStep(1);
    setSelectedProduct(null);
    setSelectedMarket(currentMarket);
    setSelectedCharacterId(null);
    setSelectedTemplateIds([]);
    setPreviewDrawerOpen(false);
    setPreviewTemplate(null);
    setProductSearch('');
  };

  const handleStartCreate = () => {
    resetCreateForm();
    setView('create');
  };

  const handleSelectProduct = (product: Product) => {
    setSelectedProduct(product);
    setProductSearch(product.name);
    setProductDropdownOpen(false);
    setSelectedTemplateIds([]);
  };

  const handleNextStep = () => {
    if (createStep === 1 && !selectedProduct) {
      toast.error('请选择产品');
      return;
    }
    if (createStep === 4 && selectedTemplateIds.length === 0) {
      toast.error('请至少选择 1 张模板');
      return;
    }
    if (createStep < 5) {
      setCreateStep((s) => (s + 1) as 1 | 2 | 3 | 4 | 5);
    }
  };

  const handlePrevStep = () => {
    if (createStep > 1) {
      setCreateStep((s) => (s - 1) as 1 | 2 | 3 | 4 | 5);
    }
  };

  const handleConfirmCreate = () => {
    if (!selectedProduct) {
      toast.error('请选择产品');
      return;
    }
    createMutation.mutate({
      productCode: selectedProduct.code,
      market: selectedMarket,
      characterId: selectedCharacterId ?? undefined,
      modelOverrides: buildModelOverrides(),
    });
  };

  const handleOpenDetail = (id: string) => {
    setDetailId(id);
    setView('detail');
  };

  const handleBackToList = () => {
    setView('list');
    setDetailId(null);
    setPreviewItem(null);
  };

  const handleRegenerateItem = (item: ProductImageSetItem) => {
    if (!detailId) return;
    regenerateMutation.mutate({ setId: detailId, itemId: item.id });
  };

  const handleDeleteSet = async () => {
    if (!detailId) return;
    if (
      await showConfirm(
        '仅删除套图记录，已生成的图片保留，相关引用将置空，此操作不可撤销。',
      )
    ) {
      deleteMutation.mutate(detailId);
    }
  };

  const handleRegenerateSet = () => {
    if (!detailId || !detailData) return;
    regenerateSetMutation.mutate(detailId);
  };

  // 下载单张图片
  const handleDownloadItem = (item: ProductImageSetItem, setNo: string) => {
    const url = item.compositeResultUrl || item.resultUrl;
    if (!url) return;
    const fileName = `${setNo}_${item.templateKey}.png`;
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  // 首图缩略图
  const getHeroThumb = (set: ProductImageSet): string | undefined => {
    const hero = set.items.find(
      (i: ProductImageSetItem) => i.templateKey === 'main_hero',
    );
    return hero?.thumbnailUrl || hero?.resultUrl;
  };

  // ========== 列表页骨架 ==========
  const renderListSkeleton = () => (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="rounded-2xl border border-border bg-card shadow-sm overflow-hidden">
          <Skeleton className="aspect-[4/3] w-full" />
          <div className="p-5 space-y-3">
            <Skeleton className="h-5 w-3/4" />
            <Skeleton className="h-4 w-1/2" />
            <div className="flex justify-between items-center pt-2">
              <Skeleton className="h-5 w-16 rounded-full" />
              <Skeleton className="h-4 w-20" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );

  // ========== 列表页空态 ==========
  const renderEmptyState = () => (
    <div className="flex flex-col items-center justify-center py-20 text-center">
      <div className="w-16 h-16 rounded-2xl bg-secondary flex items-center justify-center mb-4">
        <ImageIcon className="w-8 h-8 text-muted-foreground" />
      </div>
      <h3 className="text-lg font-semibold mb-2">暂无主图套图</h3>
      <p className="text-sm text-muted-foreground mb-6">
        点击右上角「新建套图」开始生成主图套图
      </p>
      <Button onClick={handleStartCreate}>
        <Plus className="w-4 h-4" />
        新建主图套图
      </Button>
    </div>
  );

  // ========== 列表卡片 ==========
  const renderListCards = () => (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
      {sets.map((set: ProductImageSet) => {
        const thumb = getHeroThumb(set);
        return (
          <div
            key={set.id}
            onClick={() => handleOpenDetail(set.id)}
            className="rounded-2xl border border-border bg-card shadow-sm overflow-hidden cursor-pointer hover:shadow-md hover:border-foreground/20 transition-all group"
          >
            <div className="aspect-[4/3] bg-gray-100 relative overflow-hidden">
              {thumb ? (
                <Image
                  src={thumb}
                  alt={set.productName}
                  className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center">
                  <ImageIcon className="w-10 h-10 text-gray-300" />
                </div>
              )}
              <div className="absolute top-3 left-3">
                <Tag color={statusToTagColor(set.status)}>
                  {PRODUCT_IMAGE_STATUS_LABELS[set.status]}
                </Tag>
              </div>
              <div className="absolute top-3 right-3">
                <Tag color="blue">{set.setNo}</Tag>
              </div>
            </div>
            <div className="p-5">
              <h3 className="font-medium text-base mb-1 line-clamp-1">
                {set.productName}
              </h3>
              <p className="text-sm text-muted-foreground mb-3">
                {set.productCode}
              </p>
              <div className="flex items-center justify-between">
                <Tag color="gray">{MARKET_LABELS[set.market as keyof typeof MARKET_LABELS] ?? set.market}</Tag>
                <div className="text-xs text-muted-foreground flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {set.completedImages}/{set.totalImages} 张
                </div>
              </div>
              <div className="mt-3 pt-3 border-t border-border flex items-center justify-between text-xs text-muted-foreground">
                <span className="flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" />
                  {new Date(set.createdAt).toLocaleDateString('zh-CN')}
                </span>
                <span className="flex items-center gap-1">
                  <Zap className="w-3.5 h-3.5" />
                  {set.actualPoints || set.estimatedPoints} 积分
                </span>
              </div>
              {(set.status === 'succeeded' || set.status === 'failed') && (
                <div className="pt-2 flex justify-end">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      void showConfirm(
                        '仅删除套图记录，已生成的图片保留，相关引用将置空，此操作不可撤销。',
                      ).then((ok) => {
                        if (ok) deleteMutation.mutate(set.id);
                      });
                    }}
                    className="text-destructive hover:text-destructive h-7 px-2"
                    aria-label="删除套图"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );

  // ========== 列表页 ==========
  const renderListView = () => (
    <div className="p-6 md:p-8">
      <PageHeader
        title="产品主图套图生成"
        description="一键生成产品宣传图矩阵，覆盖主图、细节、场景、对比等模板"
        action={
          <Button onClick={handleStartCreate}>
            <Plus className="w-4 h-4" />
            新建主图套图
          </Button>
        }
      />

      {/* 筛选区 */}
      <div className="flex flex-wrap gap-3 mb-6">
        <div className="w-40">
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder="状态" />
            </SelectTrigger>
            <SelectContent>
              {STATUS_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="w-40">
          <Select value={marketFilter} onValueChange={setMarketFilter}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder="市场" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部市场</SelectItem>
              {MARKETS.map((m) => (
                <SelectItem key={m} value={m}>
                  {MARKET_LABELS[m]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="w-56 relative">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              value={productKeyword}
              onChange={(e) => setProductKeyword(e.target.value)}
              placeholder="搜索产品编号"
              className="pl-9"
            />
          </div>
        </div>
      </div>

      {/* 列表 */}
      {listLoading ? (
        renderListSkeleton()
      ) : sets.length === 0 ? (
        renderEmptyState()
      ) : (
        renderListCards()
      )}

      {/* 分页（简易） */}
      {!listLoading && total > pageSize && (
        <div className="flex justify-center items-center gap-2 mt-8">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page === 1}
          >
            上一页
          </Button>
          <span className="text-sm text-muted-foreground">
            第 {page} 页 / 共 {Math.ceil(total / pageSize)} 页
          </span>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setPage((p) => p + 1)}
            disabled={page * pageSize >= total}
          >
            下一页
          </Button>
        </div>
      )}
    </div>
  );

  // ========== 新建向导 ==========
  const renderCreateView = () => {
    const steps = [
      { num: 1, title: '选择产品' },
      { num: 2, title: '选择市场' },
      { num: 3, title: '选择人物' },
      { num: 4, title: '选择版式模板' },
      { num: 5, title: '确认生成' },
    ];

    return (
      <div className="p-6 md:p-8 max-w-4xl mx-auto">
        {/* 顶部返回 */}
        <button
          onClick={handleBackToList}
          className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors mb-6"
        >
          <ArrowLeft className="w-4 h-4" />
          返回列表
        </button>

        <PageHeader
          title="新建产品主图套图"
          description="五步创建产品 AI 宣传图矩阵"
        />

        {/* 步骤指示器 */}
        <div className="flex items-center justify-between mb-8 bg-card rounded-2xl border border-border p-5">
          {steps.map((step, index) => (
            <React.Fragment key={step.num}>
              <div className="flex items-center gap-3">
                <div
                  className={`w-9 h-9 rounded-full flex items-center justify-center text-sm font-semibold ${
                    createStep >= step.num
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-secondary text-muted-foreground'
                  }`}
                >
                  {createStep > step.num ? (
                    <CheckCircle2 className="w-5 h-5" />
                  ) : (
                    step.num
                  )}
                </div>
                <div>
                  <div
                    className={`text-sm font-medium ${
                      createStep >= step.num
                        ? 'text-foreground'
                        : 'text-muted-foreground'
                    }`}
                  >
                    {step.title}
                  </div>
                </div>
              </div>
              {index < steps.length - 1 && (
                <div className="flex-1 mx-4">
                  <div className="h-0.5 bg-border rounded-full overflow-hidden">
                    <div
                      className="h-full bg-primary transition-all duration-300"
                      style={{
                        width: createStep > step.num ? '100%' : '0%',
                      }}
                    />
                  </div>
                </div>
              )}
            </React.Fragment>
          ))}
        </div>

        {/* Step 1: 选择产品 */}
        {createStep === 1 && (
          <div className="bg-card rounded-2xl border border-border p-6">
            <h2 className="text-lg font-semibold mb-1">选择产品</h2>
            <p className="text-sm text-muted-foreground mb-5">
              搜索并选择要生成宣传图的产品
            </p>

            <div ref={productSearchRef} className="relative mb-2">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                  value={productSearch}
                  onChange={(e) => {
                    setProductSearch(e.target.value);
                    setProductDropdownOpen(true);
                  }}
                  onFocus={() => setProductDropdownOpen(true)}
                  placeholder="搜索产品名称或编号..."
                  className="pl-9"
                />
              </div>

              {productDropdownOpen && productOptions.length > 0 && (
                <div className="absolute top-full left-0 right-0 mt-1 bg-card border border-border rounded-lg shadow-md z-10 max-h-72 overflow-y-auto">
                  {productOptions.map((p) => (
                    <div
                      key={p.id}
                      onClick={() => handleSelectProduct(p)}
                      className="flex items-center gap-3 px-3 py-2.5 hover:bg-secondary cursor-pointer transition-colors"
                    >
                      <div className="w-10 h-10 rounded-md bg-gray-100 flex-shrink-0 overflow-hidden">
                        {p.refImages && p.refImages[0] ? (
                          <Image
                            src={p.refImages[0]}
                            alt={p.name}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center">
                            <ImageIcon className="w-4 h-4 text-gray-300" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium truncate">
                          {p.name}
                        </div>
                        <div className="text-xs text-muted-foreground truncate">
                          {p.code} · {p.category}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 选中产品卡片 */}
            {selectedProduct && (
              <div className="mt-4 p-4 rounded-xl bg-secondary/50 border border-border flex gap-4">
                <div className="w-24 h-24 rounded-lg bg-gray-100 flex-shrink-0 overflow-hidden">
                  {selectedProduct.refImages && selectedProduct.refImages[0] ? (
                    <Image
                      src={selectedProduct.refImages[0]}
                      alt={selectedProduct.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <ImageIcon className="w-6 h-6 text-gray-300" />
                    </div>
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="font-semibold text-base mb-1">
                    {selectedProduct.name}
                  </h3>
                  <p className="text-sm text-muted-foreground mb-2">
                    编号：{selectedProduct.code}
                  </p>
                  <p className="text-sm text-muted-foreground line-clamp-2">
                    卖点：{selectedProduct.sellingPoints?.join('、') || '—'}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSelectedProduct(null);
                    setProductSearch('');
                  }}
                  className="flex-shrink-0"
                >
                  更换
                </Button>
              </div>
            )}

            <div className="flex justify-end mt-6">
              <Button onClick={handleNextStep} disabled={!selectedProduct}>
                下一步
                <ChevronRight className="w-4 h-4" />
              </Button>
            </div>
          </div>
        )}

        {/* Step 2: 选择市场 */}
        {createStep === 2 && (
          <div className="bg-card rounded-2xl border border-border p-6">
            <h2 className="text-lg font-semibold mb-1">选择市场</h2>
            <p className="text-sm text-muted-foreground mb-5">
              人物国籍、场景风格将按所选国家定位
            </p>

            <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mb-6">
              {MARKETS.map((m) => (
                <button
                  key={m}
                  onClick={() => setSelectedMarket(m)}
                  className={`p-4 rounded-xl border-2 text-left transition-all ${
                    selectedMarket === m
                      ? 'border-primary bg-primary/5'
                      : 'border-border hover:border-foreground/30 bg-card'
                  }`}
                >
                  <div className="text-2xl mb-2">
                    {m === 'cn'
                      ? '🇨🇳'
                      : m === 'vn'
                      ? '🇻🇳'
                      : m === 'th'
                      ? '🇹🇭'
                      : m === 'id'
                      ? '🇮🇩'
                      : '🌐'}
                  </div>
                  <div className="font-medium text-sm">{MARKET_LABELS[m]}</div>
                  <div className="text-xs text-muted-foreground mt-0.5">
                    {m.toUpperCase()}
                  </div>
                </button>
              ))}
            </div>

            <div className="flex justify-between mt-6">
              <Button variant="secondary" onClick={handlePrevStep}>
                <ArrowLeft className="w-4 h-4" />
                上一步
              </Button>
              <Button onClick={handleNextStep}>
                下一步
                <ChevronRight className="w-4 h-4" />
              </Button>
            </div>
          </div>
        )}

        {/* Step 3: 选择人物 */}
        {createStep === 3 && (
          <div className="bg-card rounded-2xl border border-border p-6">
            <h2 className="text-lg font-semibold mb-1">选择人物形象（可选）</h2>
            <p className="text-sm text-muted-foreground mb-5">
              可从人物库选择指定形象，未选择时按所选市场自动生成默认人物形象
            </p>

            {characterOptions.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-center border border-dashed border-border rounded-xl bg-secondary/30">
                <div className="w-14 h-14 rounded-2xl bg-secondary flex items-center justify-center mb-3">
                  <UserIcon className="w-7 h-7 text-muted-foreground" />
                </div>
                <h3 className="text-sm font-medium mb-1">暂未选择人物</h3>
                <p className="text-xs text-muted-foreground mb-4 max-w-xs">
                  人物库功能建设中，将按所选市场自动生成默认人物形象
                </p>
                <Button variant="ghost" size="sm" onClick={handleNextStep}>
                  跳过，自动生成
                  <ChevronRight className="w-4 h-4" />
                </Button>
              </div>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mb-6 max-h-96 overflow-y-auto pr-1">
                {characterOptions.map((c: Character) => {
                  const isSelected = selectedCharacterId === c.id;
                  return (
                    <button
                      key={c.id}
                      onClick={() =>
                        setSelectedCharacterId(isSelected ? null : c.id)
                      }
                      className={`p-3 rounded-xl border-2 text-left transition-all ${isSelected
                          ? 'border-primary bg-primary/5'
                          : 'border-border hover:border-foreground/30 bg-card'
                        }`}
                    >
                      <div className="aspect-square rounded-lg bg-gray-100 overflow-hidden mb-2">
                        {c.avatar ? (
                          <Image
                            src={c.avatar}
                            alt={c.name}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center">
                            <UserIcon className="w-8 h-8 text-gray-300" />
                          </div>
                        )}
                      </div>
                      <div className="font-medium text-sm truncate">
                        {c.name}
                      </div>
                      <div className="text-xs text-muted-foreground truncate mt-0.5">
                        {c.vibe || c.description || '—'}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex justify-between mt-6">
              <Button variant="secondary" onClick={handlePrevStep}>
                <ArrowLeft className="w-4 h-4" />
                上一步
              </Button>
              <Button onClick={handleNextStep}>
                下一步
                <ChevronRight className="w-4 h-4" />
              </Button>
            </div>
          </div>
        )}

        {/* Step 4: 选择版式模板 */}
        {createStep === 4 && selectedProduct && (
          <div className="bg-card rounded-2xl border border-border p-6">
            <h2 className="text-lg font-semibold mb-1">选择版式模板</h2>
            <p className="text-sm text-muted-foreground mb-5">
              选择要生成的套图版式，支持单选或全选，点击「预览」可查看 prompt 效果
            </p>

            <TemplateSelector
              productCode={selectedProduct.code}
              selectedIds={selectedTemplateIds}
              onToggle={handleToggleTemplate}
              onSelectAll={handleSelectAllTemplates}
              onClear={handleClearTemplates}
              onPreview={handlePreviewTemplate}
            />

            <div className="flex justify-between mt-6">
              <Button variant="secondary" onClick={handlePrevStep}>
                <ArrowLeft className="w-4 h-4" />
                上一步
              </Button>
              <Button
                onClick={handleNextStep}
                disabled={selectedTemplateIds.length === 0}
              >
                下一步
                <ChevronRight className="w-4 h-4" />
              </Button>
            </div>
          </div>
        )}

        {/* Step 5: 确认生成 */}
        {createStep === 5 && (
          <div className="bg-card rounded-2xl border border-border p-6">
            <h2 className="text-lg font-semibold mb-1">确认生成</h2>
            <p className="text-sm text-muted-foreground mb-5">
              将为您生成以下 {selectedTemplateIds.length || 5} 张产品宣传图
            </p>

            {/* 产品摘要 */}
            <div className="p-4 rounded-xl bg-secondary/30 border border-border mb-4 flex items-center gap-4">
              <div className="w-14 h-14 rounded-lg bg-gray-100 flex-shrink-0 overflow-hidden">
                {selectedProduct?.refImages?.[0] ? (
                  <Image
                    src={selectedProduct.refImages[0]}
                    alt={selectedProduct.name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center">
                    <ImageIcon className="w-5 h-5 text-gray-300" />
                  </div>
                )}
              </div>
              <div className="flex-1 min-w-0">
                <div className="font-medium">
                  {selectedProduct?.name}
                </div>
                <div className="text-xs text-muted-foreground">
                  {selectedProduct?.code} ·{' '}
                  {MARKET_LABELS[selectedMarket as keyof typeof MARKET_LABELS] ??
                    selectedMarket}
                </div>
              </div>
              <Tag color="blue">{selectedTemplateIds.length || 5} 张图</Tag>
            </div>

            {/* 人物摘要 */}
            <div className="p-4 rounded-xl bg-secondary/30 border border-border mb-5 flex items-center gap-4">
              <div className="w-12 h-12 rounded-full bg-gray-100 flex-shrink-0 overflow-hidden flex items-center justify-center">
                {selectedCharacter?.avatar ? (
                  <Image
                    src={selectedCharacter.avatar}
                    alt={selectedCharacter.name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <UserIcon className="w-5 h-5 text-gray-300" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <div className="font-medium text-sm">
                  {selectedCharacter
                    ? selectedCharacter.name
                    : '未选择人物（自动生成）'}
                </div>
                <div className="text-xs text-muted-foreground">
                  {selectedCharacter
                    ? selectedCharacter.vibe || selectedCharacter.description
                    : '将按所选市场自动生成默认人物形象'}
                </div>
              </div>
              <Tag color={selectedCharacter ? 'green' : 'gray'}>
                {selectedCharacter ? '已选择' : '自动生成'}
              </Tag>
            </div>

            {/* 选中模板列表 */}
            <div className="mb-6">
              <p className="text-sm font-medium mb-3">
                已选模板 ({selectedTemplateIds.length} 张)
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {templateGroupData?.templates?.length ? (
                  templateGroupData.templates
                    .filter((t: ProductImageTemplateDef) =>
                      selectedTemplateIds.includes(t.id),
                    )
                    .map((tpl: ProductImageTemplateDef, index: number) => (
                      <div
                        key={tpl.id}
                        className="p-4 rounded-xl border border-border bg-card flex gap-3"
                      >
                        <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0 text-primary">
                          <Sparkles className="w-5 h-5" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs text-muted-foreground font-mono">
                              {String(index + 1).padStart(2, '0')}
                            </span>
                            <span className="font-medium text-sm">
                              {tpl.name}
                            </span>
                          </div>
                          <p className="text-xs text-muted-foreground mt-1">
                            {tpl.purpose || tpl.layoutType}
                          </p>
                        </div>
                      </div>
                    ))
                ) : (
                  (Object.keys(PRODUCT_IMAGE_TEMPLATE_LABELS) as ProductImageTemplate[]).map(
                    (key: ProductImageTemplate, index: number) => (
                      <div
                        key={key}
                        className="p-4 rounded-xl border border-border bg-card flex gap-3"
                      >
                        <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0 text-primary">
                          {TEMPLATE_ICONS[key]}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs text-muted-foreground font-mono">
                              {String(index + 1).padStart(2, '0')}
                            </span>
                            <span className="font-medium text-sm">
                              {PRODUCT_IMAGE_TEMPLATE_LABELS[key]}
                            </span>
                          </div>
                          <p className="text-xs text-muted-foreground mt-1">
                            {PRODUCT_IMAGE_TEMPLATE_DESCRIPTIONS[key]}
                          </p>
                        </div>
                      </div>
                    ),
                  )
                )}
              </div>
            </div>

            {/* 模型配置 */}
            <div className="bg-muted/30 rounded-xl p-4 border border-border/50 space-y-3 mb-6">
              <p className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                <Zap size={12} />
                模型配置
              </p>

              <div className="flex items-center justify-between gap-4">
                <label className="text-xs text-muted-foreground flex-shrink-0">
                  图片生成模型
                </label>
                <Select
                  value={imageGenerationModel}
                  onValueChange={(value: string) =>
                    setImageGenerationModel(value === '' ? '' : value)
                  }
                  disabled={imageGenerationLoading}
                >
                  <SelectTrigger className="w-[280px]">
                    <SelectValue
                      placeholder={
                        imageGenerationLoading
                          ? '加载中...'
                          : `默认模型 · ${imageGenerationPrimaryLabel || imageGenerationPrimary}`
                      }
                    />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="">使用默认模型</SelectItem>
                    {imageGenerationOptions.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                        {opt.isPrimary ? '（主）' : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex items-center justify-between gap-4">
                <label className="text-xs text-muted-foreground flex-shrink-0">
                  卖点文案模型
                </label>
                <Select
                  value={scriptGenerationModel}
                  onValueChange={(value: string) =>
                    setScriptGenerationModel(value === '' ? '' : value)
                  }
                  disabled={scriptGenerationLoading}
                >
                  <SelectTrigger className="w-[280px]">
                    <SelectValue
                      placeholder={
                        scriptGenerationLoading
                          ? '加载中...'
                          : `默认模型 · ${scriptGenerationPrimaryLabel || scriptGenerationPrimary}`
                      }
                    />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="">使用默认模型</SelectItem>
                    {scriptGenerationOptions.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                        {opt.isPrimary ? '（主）' : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex justify-between mt-6">
              <Button variant="secondary" onClick={handlePrevStep}>
                <ArrowLeft className="w-4 h-4" />
                上一步
              </Button>
              <Button
                onClick={handleConfirmCreate}
                disabled={createMutation.isPending}
              >
                {createMutation.isPending ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    创建中...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    开始生成
                  </>
                )}
              </Button>
            </div>
          </div>
        )}

        {/* 模板预览抽屉 */}
        <TemplatePreviewDrawer
          open={previewDrawerOpen}
          onOpenChange={setPreviewDrawerOpen}
          template={previewTemplate}
          defaultProductCode={selectedProduct?.code}
          defaultMarket={selectedMarket}
          defaultCharacterId={selectedCharacterId ?? ''}
        />
      </div>
    );
  };

  // ========== 详情页 ==========
  const renderDetailView = () => {
    const detail = detailData;

    if (detailLoading && !detail) {
      return (
        <div className="p-6 md:p-8">
          <div className="flex items-center gap-3 mb-6">
            <Skeleton className="h-9 w-24" />
          </div>
          <Skeleton className="h-16 w-full rounded-2xl mb-6" />
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="rounded-2xl border border-border overflow-hidden">
                <Skeleton className="aspect-[9/16] w-full" />
                <div className="p-4 space-y-2">
                  <Skeleton className="h-4 w-1/2" />
                  <Skeleton className="h-3 w-2/3" />
                </div>
              </div>
            ))}
          </div>
        </div>
      );
    }

    if (!detail) {
      return (
        <div className="p-6 md:p-8">
          <button
            onClick={handleBackToList}
            className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors mb-6"
          >
            <ArrowLeft className="w-4 h-4" />
            返回列表
          </button>
          <div className="text-center py-20 text-muted-foreground">
            套图不存在或已被删除
          </div>
        </div>
      );
    }

    return (
      <div className="p-6 md:p-8">
        {/* 返回 */}
        <button
          onClick={handleBackToList}
          className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors mb-4"
        >
          <ArrowLeft className="w-4 h-4" />
          返回列表
        </button>

        {/* 顶部信息栏 */}
        <div className="rounded-2xl border border-border bg-card p-5 mb-6 flex flex-wrap items-center gap-4 justify-between">
          <div className="flex items-center gap-4 flex-wrap">
            <div>
              <div className="flex items-center gap-3 mb-1">
                <h1 className="text-2xl font-semibold tracking-tight">
                  {detail.productName}
                </h1>
                <Tag color={statusToTagColor(detail.status)}>
                  {PRODUCT_IMAGE_STATUS_LABELS[detail.status]}
                </Tag>
              </div>
              <div className="text-sm text-muted-foreground flex items-center gap-3">
                <span>套图编号：{detail.setNo}</span>
                <span>·</span>
                <span>
                  {MARKET_LABELS[detail.market as keyof typeof MARKET_LABELS] ??
                    detail.market}
                </span>
                {detail.characterName && (
                  <>
                    <span>·</span>
                    <span>模特：{detail.characterName}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-6 flex-wrap">
            <div className="text-right">
              <div className="text-lg font-semibold">
                {detail.completedImages}
                <span className="text-muted-foreground text-sm font-normal">
                  {' '}
                  / {detail.totalImages} 张
                </span>
              </div>
              <div className="text-xs text-muted-foreground flex items-center gap-1 justify-end">
                <Zap className="w-3.5 h-3.5" />
                实际消耗 {detail.actualPoints ?? 0} 积分
              </div>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {detail.sellingCopyGenerated === false && (
                <div className="text-xs text-muted-foreground bg-muted px-3 py-1.5 rounded-md flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5" />
                  本次套图未生成卖点文案
                </div>
              )}
              <Button
                variant="outline"
                size="sm"
                onClick={() => setDownloadAllOpen(true)}
                disabled={detail.completedImages === 0}
                aria-label="下载全部图片"
              >
                <Download className="w-4 h-4" />
                下载全部
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setRegenerateSetDialogOpen(true)}
                disabled={detail.retryCount >= 5}
                aria-label="重新生成整组"
                title={
                  detail.retryCount >= 5
                    ? '已达最大重试次数'
                    : `当前是第 ${detail.retryCount} 次重试（最多 5 次）`
                }
              >
                <RefreshCw className="w-4 h-4" />
                重新生成整组
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={handleDeleteSet}
                className="text-destructive hover:text-destructive"
              >
                <Trash2 className="w-4 h-4" />
                删除
              </Button>
            </div>
          </div>
        </div>

        {/* 5 宫格 */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {detail.items.map((item: ProductImageSetItem) => (
            <div
              key={item.id}
              className={`rounded-2xl border bg-card shadow-sm overflow-hidden group ${
                item.status === 'failed'
                  ? 'border-destructive/30'
                  : 'border-border'
              }`}
            >
              {/* 图片区 */}
              <div className="aspect-[9/16] bg-gray-100 relative overflow-hidden">
                {item.status === 'queued' && (
                  <div className="w-full h-full flex flex-col items-center justify-center gap-2">
                    <Clock className="w-8 h-8 text-gray-400" />
                    <span className="text-sm text-muted-foreground">
                      等待生成
                    </span>
                  </div>
                )}

                {item.status === 'generating' && (
                  <div className="w-full h-full flex flex-col items-center justify-center gap-3">
                    <div className="w-3/4">
                      <div className="h-1 bg-gray-200 rounded-full overflow-hidden">
                        <div className="h-full bg-primary rounded-full animate-pulse w-2/3" />
                      </div>
                    </div>
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      生成中...
                    </div>
                  </div>
                )}

                {item.status === 'succeeded' && item.resultUrl && (
                  <>
                    {imageLoadErrors[item.id] ? (
                      <div className="w-full h-full flex flex-col items-center justify-center gap-2 px-4 text-center">
                        <AlertTriangle className="w-8 h-8 text-yellow-500" />
                        <span className="text-sm text-yellow-700 font-medium">
                          素材已失效
                        </span>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRegenerateItem(item);
                          }}
                          disabled={regenerateMutation.isPending}
                          className="mt-2"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          重新生成
                        </Button>
                      </div>
                    ) : (
                      <>
                        <Image
                          src={item.resultUrl}
                          alt={item.templateName}
                          className="w-full h-full object-contain"
                          onError={() => handleImageError(item.id)}
                        />
                        <div className="absolute inset-0 bg-black/0 hover:bg-black/40 transition-all flex items-center justify-center opacity-0 hover:opacity-100">
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => setPreviewItem(item)}
                          >
                            <Eye className="w-4 h-4" />
                            查看大图
                          </Button>
                        </div>
                      </>
                    )}
                  </>
                )}

                {item.status === 'failed' && (
                  <div className="w-full h-full flex flex-col items-center justify-center gap-2 px-4 text-center">
                    <XCircle className="w-8 h-8 text-destructive" />
                    <span className="text-sm text-destructive font-medium">
                      生成失败
                    </span>
                    {item.errorMessage && (
                      <span className="text-xs text-muted-foreground line-clamp-2">
                        {item.errorMessage}
                      </span>
                    )}
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => handleRegenerateItem(item)}
                      disabled={regenerateMutation.isPending}
                      className="mt-2"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      重试
                    </Button>
                  </div>
                )}

                {/* 状态徽标（succeeded 时右上角重生成按钮） */}
                {item.status === 'succeeded' && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRegenerateItem(item);
                    }}
                    className="absolute top-3 right-3 p-2 rounded-lg bg-background/80 backdrop-blur-sm border border-border hover:bg-secondary transition-colors opacity-0 group-hover:opacity-100"
                    title="重生成"
                    aria-label={`重生成${item.templateName}`}
                  >
                    <RefreshCw className="w-4 h-4 text-foreground" />
                  </button>
                )}

                {/* 下载按钮（succeeded 时右下角） */}
                {item.status === 'succeeded' && (item.compositeResultUrl || item.resultUrl) && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDownloadItem(item, detailData?.setNo || '');
                    }}
                    className="absolute bottom-3 right-3 p-2 rounded-lg bg-background/80 backdrop-blur-sm border border-border hover:bg-secondary transition-colors opacity-0 group-hover:opacity-100"
                    title="下载图片"
                    aria-label={`下载${item.templateName}`}
                  >
                    <Download className="w-4 h-4 text-foreground" />
                  </button>
                )}

                {/* 模板编号徽标 */}
                <div className="absolute top-3 left-3">
                  <Tag color="gray">{item.templateName}</Tag>
                </div>
              </div>

              {/* 底部信息 */}
              <div className="p-4">
                <div className="flex items-center justify-between mb-1">
                  <span className="font-medium text-sm">
                    {item.templateName}
                  </span>
                  <Tag color={statusToTagColor(item.status)}>
                    {PRODUCT_IMAGE_STATUS_LABELS[item.status]}
                  </Tag>
                </div>
                {item.modelName && (
                  <p className="text-xs text-muted-foreground mb-2">
                    {item.providerName ? `${item.providerName} · ` : ''}
                    {item.modelName}
                  </p>
                )}
                {/* 卖点文案 */}
                {item.sellingTextVi && (
                  <div className="mb-3 p-3 rounded-lg bg-secondary/50 border border-border">
                    <div className="flex items-center gap-2 mb-1.5">
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-background border border-border text-muted-foreground">
                        文案已就绪·合成待启用
                      </span>
                    </div>
                    <p className="text-sm font-medium text-foreground leading-relaxed mb-1">
                      {item.sellingTextVi}
                    </p>
                    {item.sellingTextZh && (
                      <p className="text-xs text-muted-foreground leading-relaxed">
                        {item.sellingTextZh}
                      </p>
                    )}
                  </div>
                )}
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  {item.latencyMs ? (
                    <span className="flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      {Math.round(item.latencyMs / 1000)}s
                    </span>
                  ) : (
                    <span />
                  )}
                  <span className="flex items-center gap-1">
                    <Zap className="w-3.5 h-3.5" />
                    {item.pointsCharged || 0} 积分
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* 大图预览 Dialog */}
        <Dialog open={!!previewItem} onOpenChange={(o) => !o && setPreviewItem(null)}>
          <DialogContent className="max-w-3xl p-0 overflow-hidden">
            {previewItem && (
              <>
                <div className="bg-gray-100 flex items-center justify-center max-h-[70vh] overflow-auto">
                  <Image
                    src={previewItem.resultUrl || ''}
                    alt={previewItem.templateName}
                    className="w-full h-auto max-h-[70vh] object-contain"
                  />
                </div>
                <div className="p-5">
                  <DialogHeader className="mb-3">
                    <DialogTitle>{previewItem.templateName}</DialogTitle>
                    <DialogDescription>
                      {previewItem.modelName &&
                        `${previewItem.providerName ? previewItem.providerName + ' · ' : ''}${previewItem.modelName}`}
                    </DialogDescription>
                  </DialogHeader>
                  <div className="space-y-2">
                    <div>
                      <div className="text-xs text-muted-foreground mb-1">
                        正向提示词
                      </div>
                      <p className="text-sm bg-muted rounded-lg p-3 whitespace-pre-wrap">
                        {previewItem.prompt}
                      </p>
                    </div>
                    {previewItem.negativePrompt && (
                      <div>
                        <div className="text-xs text-muted-foreground mb-1">
                          负向提示词
                        </div>
                        <p className="text-sm bg-muted rounded-lg p-3 whitespace-pre-wrap">
                          {previewItem.negativePrompt}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}
          </DialogContent>
        </Dialog>

        {/* 下载全部 Dialog */}
        <Dialog open={downloadAllOpen} onOpenChange={setDownloadAllOpen}>
          <DialogContent className="max-w-2xl">
            <DialogHeader>
              <DialogTitle>下载全部图片</DialogTitle>
              <DialogDescription>
                共 {detailData?.items.filter((i: ProductImageSetItem) => i.status === 'succeeded').length ?? 0} 张已生成图片，点击逐张下载
              </DialogDescription>
            </DialogHeader>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3 max-h-[60vh] overflow-y-auto">
              {detailData?.items
                .filter((i: ProductImageSetItem) => i.status === 'succeeded')
                .map((item: ProductImageSetItem) => (
                  <div
                    key={item.id}
                    className="border border-border rounded-lg overflow-hidden bg-card"
                  >
                    <div className="aspect-[9/16] bg-gray-100">
                      {(item.compositeResultUrl || item.resultUrl) && (
                        <Image
                          src={item.compositeResultUrl || item.resultUrl || ''}
                          alt={item.templateName}
                          className="w-full h-full object-contain"
                        />
                      )}
                    </div>
                    <div className="p-2">
                      <p className="text-xs font-medium truncate mb-1.5">
                        {item.templateName}
                      </p>
                      <Button
                        variant="secondary"
                        size="sm"
                        className="w-full"
                        onClick={() =>
                          handleDownloadItem(item, detailData?.setNo || '')
                        }
                        aria-label={`下载${item.templateName}`}
                      >
                        <Download className="w-3.5 h-3.5" />
                        下载
                      </Button>
                    </div>
                  </div>
                ))}
            </div>
          </DialogContent>
        </Dialog>

        {/* 整组重生成确认 Dialog */}
        <Dialog
          open={regenerateSetDialogOpen}
          onOpenChange={setRegenerateSetDialogOpen}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>重新生成整组图片</DialogTitle>
              <DialogDescription>
                确定重新生成整组图片吗？已有的图片将被覆盖。
              </DialogDescription>
            </DialogHeader>
            <div className="py-2">
              <p className="text-sm text-muted-foreground">
                当前是第{' '}
                <span className="font-semibold text-foreground">
                  {detailData?.retryCount ?? 0}
                </span>{' '}
                次重试（最多 5 次）
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <Button
                variant="secondary"
                onClick={() => setRegenerateSetDialogOpen(false)}
              >
                取消
              </Button>
              <Button
                onClick={handleRegenerateSet}
                disabled={
                  regenerateSetMutation.isPending ||
                  (detailData?.retryCount ?? 0) >= 5
                }
              >
                {regenerateSetMutation.isPending ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    提交中...
                  </>
                ) : (
                  <>
                    <RefreshCw className="w-4 h-4" />
                    确认重生成
                  </>
                )}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    );
  };

  // ========== 主渲染 ==========
  if (view === 'create') return renderCreateView();
  if (view === 'detail') return renderDetailView();
  return renderListView();
};

export default ProductImageSetsPage;
