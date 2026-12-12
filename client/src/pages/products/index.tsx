import React, { useState, useRef, useMemo } from 'react';
import {
  Plus,
  Pencil,
  Trash2,
  Upload,
  X,
  Loader2,
  Sparkles,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  ChevronLeft,
  Eye,
  PlusCircle,
  MinusCircle,
  ImageIcon,
  Search,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import { toast } from 'sonner';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { QueryErrorState } from '@client/src/components/QueryErrorState';
import {
  Alert,
  AlertDescription,
} from '@client/src/components/ui/alert';
import { logger } from '@lark-apaas/client-toolkit/logger';
import { getDataloom } from '@lark-apaas/client-toolkit/dataloom';
import { getDefaultBucketId } from '@lark-apaas/client-toolkit/tools/storage';
import PageHeader from '@client/src/components/ui/PageHeader';
import SectionTitle from '@client/src/components/ui/SectionTitle';
import Tag from '@client/src/components/ui/Tag';
import ConfirmDialog from '@client/src/components/ui/ConfirmDialog';
import { Image } from '@client/src/components/ui/image';
import { Button } from '@client/src/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@client/src/components/ui/dialog';
import { Input } from '@client/src/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@client/src/components/ui/select';
import {
  getProducts,
  createProduct,
  updateProduct,
  deleteProduct,
  aiExtractProduct,
  batchDeleteProducts,
  batchUpdateProductsCategory,
  batchCreateProducts,
} from '@client/src/api/products';
import {
  getAllCategories,
  getCategories,
  createCategory,
  updateCategory,
  deleteCategory,
  recommendCategory,
} from '@client/src/api/categories';
import type {
  Product,
  Category,
  RecommendCategoryResponse,
} from '@shared/api.interface';

interface ProductFormData {
  code: string;
  name: string;
  category: string;
  cost: number;
  material: string;
  sizeSpec: string;
  description: string;
  functionDesc: string;
  targetAudience: string;
  painPoints: string;
  sellingPoints: string[];
  uniqueSellingPoint: string;
  recommendedScene: string;
  howToUse: string;
  styleTags: string[];
  shortVideoScore: number;
  visualImpactScore: number;
  hookType: string;
  negativeConstraints: string;
  refImages: string[];
  extractStatus: 'pending' | 'success' | 'failed' | 'partial';
  extractErrorMsg: string;
}

const EMPTY_FORM: ProductFormData = {
  code: '',
  name: '',
  category: '',
  cost: 0,
  material: '',
  sizeSpec: '',
  description: '',
  functionDesc: '',
  targetAudience: '',
  painPoints: '',
  sellingPoints: ['', '', ''],
  uniqueSellingPoint: '',
  recommendedScene: '',
  howToUse: '',
  styleTags: [],
  shortVideoScore: 3,
  visualImpactScore: 3,
  hookType: '',
  negativeConstraints: '',
  refImages: [],
  extractStatus: 'pending',
  extractErrorMsg: '',
};

const MAX_REF_IMAGES = 10;

const inputClass =
  'w-full bg-background border border-border rounded-md px-3 py-2 text-sm text-foreground focus:border-primary focus:outline-none transition-colors';
const labelClass = 'block text-sm font-medium text-foreground mb-1.5';
const textareaClass = `${inputClass} resize-y min-h-[80px]`;
const skeletonRow = 'h-4 bg-muted rounded animate-pulse';

interface ImageUploaderProps {
  values: string[];
  onChange: (urls: string[]) => void;
  max?: number;
}

interface UploadingItem {
  id: string;
  name: string;
  progress: number;
  status: 'uploading' | 'done' | 'error';
}

const ImageUploader: React.FC<ImageUploaderProps> = ({ values, onChange, max = MAX_REF_IMAGES }) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploadingItems, setUploadingItems] = useState<UploadingItem[]>([]);
  const [previewIndex, setPreviewIndex] = useState<number>(-1);
  const [dragSourceIndex, setDragSourceIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const prevValuesRef = useRef<string[] | null>(null);

  const isUploading = uploadingItems.some((item: UploadingItem) => item.status === 'uploading');
  const canAddMore = values.length < max;

  const handleAddClick = () => {
    if (isUploading || !canAddMore) return;
    inputRef.current?.click();
  };

  const handleRemove = (index: number, e: React.MouseEvent) => {
    e.stopPropagation();
    onChange(values.filter((_, i) => i !== index));
  };

  const handleSetCover = (index: number, e: React.MouseEvent) => {
    e.stopPropagation();
    if (index === 0) return;
    const newUrls = [...values];
    const [item] = newUrls.splice(index, 1);
    newUrls.unshift(item);
    onChange(newUrls);
    toast.success('已设为主图');
  };

  const handleMoveUp = (index: number, e: React.MouseEvent) => {
    e.stopPropagation();
    if (index === 0) return;
    const newUrls = [...values];
    const tmp = newUrls[index - 1];
    newUrls[index - 1] = newUrls[index];
    newUrls[index] = tmp;
    onChange(newUrls);
  };

  const handleMoveDown = (index: number, e: React.MouseEvent) => {
    e.stopPropagation();
    if (index === values.length - 1) return;
    const newUrls = [...values];
    const tmp = newUrls[index + 1];
    newUrls[index + 1] = newUrls[index];
    newUrls[index] = tmp;
    onChange(newUrls);
  };

  const handleDragStart = (e: React.DragEvent, index: number) => {
    setDragSourceIndex(index);
    prevValuesRef.current = [...values];
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setDragOverIndex(index);
  };

  const handleDragLeave = () => {
    setDragOverIndex(null);
  };

  const handleDrop = (e: React.DragEvent, targetIndex: number) => {
    e.preventDefault();
    const sourceIndex = dragSourceIndex;
    if (
      sourceIndex === null ||
      sourceIndex === targetIndex ||
      sourceIndex < 0 ||
      targetIndex < 0 ||
      sourceIndex >= values.length ||
      targetIndex >= values.length
    ) {
      setDragOverIndex(null);
      setDragSourceIndex(null);
      return;
    }
    const newUrls = [...values];
    const [moved] = newUrls.splice(sourceIndex, 1);
    newUrls.splice(targetIndex, 0, moved);
    onChange(newUrls);
    setDragOverIndex(null);
    setDragSourceIndex(null);
  };

  const handleDragEnd = () => {
    setDragOverIndex(null);
    setDragSourceIndex(null);
    prevValuesRef.current = null;
  };

  const handlePreview = (index: number, e: React.MouseEvent) => {
    e.stopPropagation();
    setPreviewIndex(index);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const imageFiles = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (imageFiles.length === 0) {
      toast.error('请选择图片文件');
      e.target.value = '';
      return;
    }

    const remainingSlots = max - values.length;
    if (imageFiles.length > remainingSlots) {
      toast.warning(`最多上传 ${max} 张，已自动截取前 ${remainingSlots} 张`);
      imageFiles.splice(remainingSlots);
    }

    const newItems: UploadingItem[] = imageFiles.map((f, i) => ({
      id: `upload-${Date.now()}-${i}`,
      name: f.name,
      progress: 0,
      status: 'uploading' as const,
    }));
    setUploadingItems(newItems);
    e.target.value = '';

    const dataloom = await getDataloom();
    const uploadedUrls: string[] = [];
    let successCount = 0;
    let failCount = 0;

    for (let i = 0; i < imageFiles.length; i += 1) {
      const file = imageFiles[i];
      try {
        const result = await dataloom
          .storage.from(getDefaultBucketId())
          .uploadFile(file);
        if (result.error) {
          throw result.error;
        }
        uploadedUrls.push(result.data.download_url);
        setUploadingItems((prev) =>
          prev.map((item, idx) =>
            idx === i ? { ...item, progress: 100, status: 'done' as const } : item,
          ),
        );
        successCount += 1;
      } catch (err) {
        logger.error('图片上传失败', err);
        setUploadingItems((prev) =>
          prev.map((item, idx) =>
            idx === i ? { ...item, status: 'error' as const } : item,
          ),
        );
        failCount += 1;
      }
    }

    if (uploadedUrls.length > 0) {
      onChange([...values, ...uploadedUrls]);
    }

    if (successCount > 0 && failCount === 0) {
      toast.success(`成功上传 ${successCount} 张图片`);
    } else if (successCount > 0 && failCount > 0) {
      toast.error(`${successCount} 张成功，${failCount} 张失败`);
    } else {
      toast.error('上传失败，请重试');
    }

    setTimeout(() => {
      setUploadingItems([]);
    }, 1500);
  };

  const totalProgress = uploadingItems.length > 0
    ? Math.round(
        uploadingItems.reduce((sum: number, item: UploadingItem) => {
          if (item.status === 'done') return sum + 100;
          if (item.status === 'error') return sum + 100;
          return sum + item.progress;
        }, 0) / uploadingItems.length,
      )
    : 0;

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
        {values.map((url, index) => {
          const isDragging = dragSourceIndex === index;
          const isDropTarget = dragOverIndex === index && dragSourceIndex !== null && dragSourceIndex !== index;
          return (
            <div key={index} className="flex flex-col gap-1.5">
              <div
                draggable
                onDragStart={(e) => handleDragStart(e, index)}
                onDragOver={(e) => handleDragOver(e, index)}
                onDragLeave={handleDragLeave}
                onDrop={(e) => handleDrop(e, index)}
                onDragEnd={handleDragEnd}
                className={`relative aspect-square border rounded-md overflow-hidden group cursor-grab active:cursor-grabbing transition-all ${isDragging ? 'opacity-30 scale-95' : ''} ${isDropTarget ? 'border-primary border-2 border-dashed scale-105 ring-2 ring-primary/20' : 'border-border'}`}
              >
                <Image
                  src={url}
                  alt={`参考图 ${index + 1}${index === 0 ? '（主图）' : ''}`}
                  className="w-full h-full object-cover cursor-pointer"
                  onClick={(e) => handlePreview(index, e)}
                />
                {index === 0 && (
                  <div className="absolute top-2 left-2 px-2 py-0.5 bg-primary text-primary-foreground text-[10px] font-medium rounded-full">
                    主图
                  </div>
                )}
                <div className="absolute inset-0 md:bg-black/0 md:group-hover:bg-black/40 transition-all flex items-end md:opacity-0 md:group-hover:opacity-100">
                  <div className="w-full p-2 flex items-center gap-1 bg-gradient-to-t from-black/50 to-transparent md:bg-transparent">
                    <Button
                      size="icon"
                      variant="secondary"
                      className="w-7 h-7"
                      onClick={(e) => handlePreview(index, e)}
                      aria-label={`预览参考图 ${index + 1}`}
                    >
                      <Eye className="w-4 h-4" />
                    </Button>
                    {index > 0 && (
                      <Button
                        size="icon"
                        variant="secondary"
                        className="w-7 h-7"
                        onClick={(e) => handleSetCover(index, e)}
                        aria-label={`设为主图 ${index + 1}`}
                        title="设为主图"
                      >
                        <Upload className="w-4 h-4" />
                      </Button>
                    )}
                    {index > 0 && (
                      <Button
                        size="icon"
                        variant="secondary"
                        className="w-7 h-7"
                        onClick={(e) => handleMoveUp(index, e)}
                        aria-label="上移"
                        title="上移"
                      >
                        <ChevronUp className="w-4 h-4" />
                      </Button>
                    )}
                    {index < values.length - 1 && (
                      <Button
                        size="icon"
                        variant="secondary"
                        className="w-7 h-7"
                        onClick={(e) => handleMoveDown(index, e)}
                        aria-label="下移"
                        title="下移"
                      >
                        <ChevronDown className="w-4 h-4" />
                      </Button>
                    )}
                    <div className="flex-1" />
                    <Button
                      size="icon"
                      variant="destructive"
                      className="w-7 h-7"
                      onClick={(e) => handleRemove(index, e)}
                      aria-label={`删除参考图 ${index + 1}`}
                    >
                      <X className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
        {uploadingItems.map((item) => (
          <div
            key={item.id}
            className="relative aspect-square border border-border border-dashed rounded-md bg-background/50 flex flex-col items-center justify-center gap-2 text-muted-foreground"
          >
            {item.status === 'uploading' && (
              <>
                <Loader2 className="w-6 h-6 animate-spin" />
                <span className="text-xs truncate max-w-[80%]" title={item.name}>
                  {item.name}
                </span>
              </>
            )}
            {item.status === 'done' && (
              <span className="text-xs text-emerald-600">上传完成</span>
            )}
            {item.status === 'error' && (
              <span className="text-xs text-red-500">上传失败</span>
            )}
          </div>
        ))}
        {!isUploading && canAddMore && (
          <div
            onClick={handleAddClick}
            className="aspect-square border border-border border-dashed rounded-md bg-background/50 flex items-center justify-center cursor-pointer hover:border-primary/60 hover:bg-accent/10 transition-all"
          >
            <input
              ref={inputRef}
              type="file"
              accept="image/*"
              multiple
              onChange={handleFileChange}
              className="hidden"
            />
            <div className="flex flex-col items-center gap-1.5 text-muted-foreground">
              <Plus className="w-5 h-5" />
              <span className="text-xs">添加图片</span>
              <span className="text-[10px] text-muted-foreground/70">可批量选择</span>
            </div>
          </div>
        )}
      </div>
      {uploadingItems.length > 0 && (
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          <div className="flex-1 h-1.5 bg-secondary rounded-full overflow-hidden">
            <div
              className="h-full bg-primary transition-all duration-300"
              style={{ width: `${totalProgress}%` }}
            />
          </div>
          <span className="shrink-0 tabular-nums">{totalProgress}%</span>
        </div>
      )}
      {values.length > 0 && (
        <div className="text-xs text-muted-foreground">
          共 {values.length} 张图片，第一张为主图。悬停图片可预览、排序、设主图或删除。
        </div>
      )}

      <Dialog open={previewIndex >= 0} onOpenChange={(open) => !open && setPreviewIndex(-1)}>
        <DialogContent className="max-w-4xl p-0 overflow-hidden">
          <DialogHeader className="sr-only">
            <DialogTitle>图片预览</DialogTitle>
          </DialogHeader>
          {previewIndex >= 0 && values[previewIndex] && (
            <div className="relative">
              <Image
                src={values[previewIndex]}
                alt={`参考图 ${previewIndex + 1}`}
                className="w-full h-auto max-h-[75vh] object-contain bg-black/5"
              />
              <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-2 px-4 py-2 bg-black/70 text-white rounded-full text-sm">
                <Button
                  size="icon"
                  variant="ghost"
                  className="w-8 h-8 text-white hover:text-white hover:bg-white/20"
                  onClick={() => setPreviewIndex(Math.max(0, previewIndex - 1))}
                  disabled={previewIndex === 0}
                  aria-label="上一张"
                >
                  <ChevronLeft className="w-5 h-5" />
                </Button>
                <span className="tabular-nums min-w-[60px] text-center">
                  {previewIndex + 1} / {values.length}
                </span>
                <Button
                  size="icon"
                  variant="ghost"
                  className="w-8 h-8 text-white hover:text-white hover:bg-white/20"
                  onClick={() => setPreviewIndex(Math.min(values.length - 1, previewIndex + 1))}
                  disabled={previewIndex === values.length - 1}
                  aria-label="下一张"
                >
                  <ChevronRight className="w-5 h-5" />
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

function getProductThumbnail(product: Product): string {
  return product.refImages?.[0] || '';
}

function ProductsPage() {
  // 搜索与筛选
  const navigate = useNavigate();
  const [jumpSku, setJumpSku] = useState<string>('');
  const [keywordInput, setKeywordInput] = useState<string>('');
  const [keyword, setKeyword] = useState<string>('');
  const [categoryFilter, setCategoryFilter] = useState<string>('');
  const [page, setPage] = useState<number>(1);
  const PAGE_SIZE = 20;
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const { data: productsData, isLoading: loading, isError, error, refetch: refetchProducts, isPlaceholderData } = useQuery({
    queryKey: ['products', keyword, categoryFilter, page, PAGE_SIZE],
    queryFn: () =>
      getProducts({
        keyword: keyword || undefined,
        category: categoryFilter || undefined,
        page,
        pageSize: PAGE_SIZE,
      }),
    placeholderData: keepPreviousData,
  });

  const products = productsData?.items ?? [];
  const total = productsData?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const hasStaleData = isError && products.length > 0;

  const fetchProducts = (): void => {
    void refetchProducts();
  };

  // 搜索输入防抖
  const handleKeywordChange = (value: string) => {
    setKeywordInput(value);
    if (searchDebounceRef.current) {
      clearTimeout(searchDebounceRef.current);
    }
    searchDebounceRef.current = setTimeout(() => {
      setKeyword(value.trim());
      setPage(1);
    }, 300);
  };

  const handleKeywordKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      if (searchDebounceRef.current) {
        clearTimeout(searchDebounceRef.current);
      }
      setKeyword(keywordInput.trim());
      setPage(1);
    }
  };

  const handleCategoryChange = (value: string) => {
    setCategoryFilter(value);
    setPage(1);
    setSelectedIds([]);
  };

  const handlePageChange = (nextPage: number) => {
    if (nextPage < 1 || nextPage > totalPages) return;
    setPage(nextPage);
    setSelectedIds([]);
  };

  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formData, setFormData] = useState<ProductFormData>({
    ...EMPTY_FORM,
    sellingPoints: ['', '', ''],
    refImages: [],
  });
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [aiExtracting, setAiExtracting] = useState<boolean>(false);
  const [confirmOpen, setConfirmOpen] = useState<boolean>(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<boolean>(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [detailOpen, setDetailOpen] = useState<boolean>(false);
  const [detailProduct, setDetailProduct] = useState<Product | null>(null);
  const [urlInputOpen, setUrlInputOpen] = useState<boolean>(false);
  const [imageDialogOpen, setImageDialogOpen] = useState<boolean>(false);
  const [imageDialogProduct, setImageDialogProduct] = useState<Product | null>(
    null,
  );
  const [activeTab, setActiveTab] = useState<'products' | 'categories'>('products');
  const [categoryModalOpen, setCategoryModalOpen] = useState<boolean>(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [categoryFormName, setCategoryFormName] = useState<string>('');
  const [categorySubmitting, setCategorySubmitting] = useState<boolean>(false);
  const [categoryConfirmOpen, setCategoryConfirmOpen] = useState<boolean>(false);
  const [deletingCategoryId, setDeletingCategoryId] = useState<string | null>(null);
  const [categoryDeleting, setCategoryDeleting] = useState<boolean>(false);
  const [categoryFormDescription, setCategoryFormDescription] = useState<string>('');
  const [categoryFormKeywords, setCategoryFormKeywords] = useState<string>('');

  // 自动推荐分类
  const [recommendLoading, setRecommendLoading] = useState<boolean>(false);
  const [recommendResult, setRecommendResult] = useState<RecommendCategoryResponse | null>(null);
  const recommendDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 批量操作
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [batchDeleteOpen, setBatchDeleteOpen] = useState<boolean>(false);
  const [batchDeleteLoading, setBatchDeleteLoading] = useState<boolean>(false);
  const [batchCategoryOpen, setBatchCategoryOpen] = useState<boolean>(false);
  const [batchCategoryValue, setBatchCategoryValue] = useState<string>('');
  const [batchCategoryLoading, setBatchCategoryLoading] = useState<boolean>(false);

  // 批量录入
  const [batchImportOpen, setBatchImportOpen] = useState<boolean>(false);
  const [batchImportText, setBatchImportText] = useState<string>('');
  const [batchImportLoading, setBatchImportLoading] = useState<boolean>(false);
  const [batchImportResult, setBatchImportResult] = useState<{
    successCount: number;
    failCount: number;
    errors: Array<{ index: number; code?: string; message: string }>;
  } | null>(null);

  const queryClient = useQueryClient();

  const { data: categoriesData, isLoading: categoriesLoading } = useQuery({
    queryKey: ['categories-all'],
    queryFn: () => getAllCategories(),
  });

  const { data: categoryListData, isLoading: categoryListLoading } = useQuery({
    queryKey: ['categories-list'],
    queryFn: () => getCategories(),
  });

  const categoryNames = categoriesData?.items?.map((c: Category) => c.name) ?? [];

  // 分类筛选选项（全部 + 已有分类）
  const categoryOptions = useMemo(() => {
    return ['', ...categoryNames];
  }, [categoryNames]);

  const createCategoryMutation = useMutation({
    mutationFn: (data: { name: string; description: string; keywords: string[] }) =>
      createCategory(data),
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['categories-all'] });
      void queryClient.invalidateQueries({ queryKey: ['categories-list'] });
      void queryClient.invalidateQueries({ queryKey: ['products'] });
      fetchProducts();
    },
  });

  const updateCategoryMutation = useMutation({
    mutationFn: ({
      id,
      name,
      description,
      keywords,
    }: {
      id: string;
      name: string;
      description: string;
      keywords: string[];
    }) => updateCategory(id, { name, description, keywords }),
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['categories-all'] });
      void queryClient.invalidateQueries({ queryKey: ['categories-list'] });
      void queryClient.invalidateQueries({ queryKey: ['products'] });
      fetchProducts();
    },
  });

  const deleteCategoryMutation = useMutation({
    mutationFn: (id: string) => deleteCategory(id),
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['categories-all'] });
      void queryClient.invalidateQueries({ queryKey: ['categories-list'] });
      void queryClient.invalidateQueries({ queryKey: ['products'] });
      fetchProducts();
    },
  });

  const hasAnyRefImage = useMemo(() => {
    return formData.refImages.some((v: string) => v.trim() !== '');
  }, [formData.refImages]);

  const openCreateModal = () => {
    setEditingId(null);
    setFormData({
      ...EMPTY_FORM,
      sellingPoints: ['', '', ''],
      refImages: [],
    });
    setRecommendResult(null);
    setModalOpen(true);
  };

  const openCreateCategoryModal = () => {
    setEditingCategory(null);
    setCategoryFormName('');
    setCategoryFormDescription('');
    setCategoryFormKeywords('');
    setCategoryModalOpen(true);
  };

  const openEditCategoryModal = (category: Category) => {
    setEditingCategory(category);
    setCategoryFormName(category.name);
    setCategoryFormDescription(category.description || '');
    setCategoryFormKeywords((category.keywords || []).join(', '));
    setCategoryModalOpen(true);
  };

  const closeCategoryModal = () => {
    setCategoryModalOpen(false);
    setEditingCategory(null);
    setCategoryFormName('');
    setCategoryFormDescription('');
    setCategoryFormKeywords('');
  };

  const handleCategorySubmit = async () => {
    if (!categoryFormName.trim()) {
      toast.error('请输入类目名称');
      return;
    }
    const name = categoryFormName.trim();

    if (editingCategory) {
      const duplicate = categoryNames.some(
        (n: string) => n === name && n !== editingCategory.name,
      );
      if (duplicate) {
        toast.error(`类目「${name}」已存在，请换一个名称`);
        return;
      }
    } else {
      const duplicate = categoryNames.some((n: string) => n === name);
      if (duplicate) {
        toast.error(`类目「${name}」已存在，请换一个名称`);
        return;
      }
    }

    try {
      setCategorySubmitting(true);
      const description = categoryFormDescription.trim();
      const keywords = categoryFormKeywords
        .split(/[,，]/)
        .map((k: string) => k.trim())
        .filter((k: string) => k.length > 0);
      if (editingCategory) {
        await updateCategoryMutation.mutateAsync({
          id: editingCategory.id,
          name,
          description,
          keywords,
        });
        toast.success('保存成功');
      } else {
        await createCategoryMutation.mutateAsync({ name, description, keywords });
        toast.success('创建成功');
      }
      closeCategoryModal();
    } catch (err) {
      logger.error(editingCategory ? '更新类目失败' : '创建类目失败', err);
      const msg =
        (err as { response?: { data?: { error?: { message?: string } } } })
          .response?.data?.error?.message ||
        (editingCategory ? '保存失败' : '创建失败');
      toast.error(msg);
    } finally {
      setCategorySubmitting(false);
    }
  };

  const openCategoryDeleteConfirm = (id: string) => {
    setDeletingCategoryId(id);
    setCategoryConfirmOpen(true);
  };

  const handleCategoryDelete = async () => {
    if (!deletingCategoryId) return;
    try {
      setCategoryDeleting(true);
      await deleteCategoryMutation.mutateAsync(deletingCategoryId);
      setCategoryConfirmOpen(false);
      setDeletingCategoryId(null);
      toast.success('删除成功');
    } catch (err) {
      logger.error('删除类目失败', err);
      const msg =
        (err as { response?: { data?: { error?: { message?: string } } } })
          .response?.data?.error?.message || '删除失败';
      toast.error(msg);
    } finally {
      setCategoryDeleting(false);
    }
  };

  const openEditModal = (product: Product) => {
    setEditingId(product.id);
    setFormData({
      code: product.code,
      name: product.name,
      category: product.category,
      cost: product.cost ?? 0,
      material: product.material ?? '',
      sizeSpec: product.sizeSpec ?? '',
      description: product.description ?? '',
      functionDesc: product.functionDesc ?? '',
      targetAudience: product.targetAudience ?? '',
      painPoints: product.painPoints ?? '',
      sellingPoints:
        product.sellingPoints?.length > 0
          ? [...product.sellingPoints]
          : ['', '', ''],
      uniqueSellingPoint: product.uniqueSellingPoint ?? '',
      recommendedScene: product.recommendedScene ?? '',
      howToUse: product.howToUse ?? '',
      styleTags: product.styleTags?.length > 0 ? [...product.styleTags] : [],
      shortVideoScore: product.shortVideoScore ?? 3,
      visualImpactScore: product.visualImpactScore ?? 3,
      hookType: product.hookType ?? '',
      negativeConstraints: product.negativeConstraints ?? '',
      refImages: product.refImages ? [...product.refImages] : [],
      extractStatus: product.extractStatus ?? 'success',
      extractErrorMsg: product.extractErrorMsg ?? '',
    });
    setRecommendResult(null);
    setModalOpen(true);
  };

  const openDetailModal = (product: Product) => {
    setDetailProduct(product);
    setDetailOpen(true);
  };

  const openImageDialog = (product: Product) => {
    setImageDialogProduct(product);
    setImageDialogOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setEditingId(null);
    setAiExtracting(false);
    setRecommendResult(null);
    if (recommendDebounceRef.current) {
      clearTimeout(recommendDebounceRef.current);
      recommendDebounceRef.current = null;
    }
  };

  const closeDetail = () => {
    setDetailOpen(false);
    setDetailProduct(null);
  };

  const closeImageDialog = () => {
    setImageDialogOpen(false);
    setImageDialogProduct(null);
  };

  const toggleRow = (id: string) => {
    setExpandedId(expandedId === id ? null : id);
  };

  const productIdsOnPage = useMemo(
    () => products.map((p: Product) => p.id),
    [products],
  );

  const allSelectedOnPage =
    productIdsOnPage.length > 0 &&
    productIdsOnPage.every((id: string) => selectedIds.includes(id));

  const toggleSelectAll = () => {
    if (allSelectedOnPage) {
      setSelectedIds((prev) =>
        prev.filter((id: string) => !productIdsOnPage.includes(id)),
      );
    } else {
      setSelectedIds((prev) => {
        const set = new Set(prev);
        productIdsOnPage.forEach((id: string) => set.add(id));
        return Array.from(set);
      });
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x: string) => x !== id) : [...prev, id],
    );
  };

  const handleBatchDelete = async () => {
    if (selectedIds.length === 0) return;
    try {
      setBatchDeleteLoading(true);
      const result = await batchDeleteProducts(selectedIds);
      setBatchDeleteOpen(false);
      setSelectedIds([]);
      fetchProducts();
      if (result.failCount > 0) {
        toast.success(
          `批量删除完成：成功 ${result.successCount} 个，失败 ${result.failCount} 个`,
        );
      } else {
        toast.success(`成功删除 ${result.successCount} 个产品`);
      }
    } catch (err) {
      logger.error('批量删除产品失败', err);
      const msg =
        (err as { response?: { data?: { error?: { message?: string } } } })
          .response?.data?.error?.message || '批量删除失败';
      toast.error(msg);
    } finally {
      setBatchDeleteLoading(false);
    }
  };

  const openBatchCategory = () => {
    setBatchCategoryValue('');
    setBatchCategoryOpen(true);
  };

  const handleBatchUpdateCategory = async () => {
    if (selectedIds.length === 0 || !batchCategoryValue) {
      toast.error('请选择目标类目');
      return;
    }
    try {
      setBatchCategoryLoading(true);
      const result = await batchUpdateProductsCategory(
        selectedIds,
        batchCategoryValue,
      );
      setBatchCategoryOpen(false);
      setBatchCategoryValue('');
      setSelectedIds([]);
      fetchProducts();
      if (result.failCount > 0) {
        toast.success(
          `批量修改类目完成：成功 ${result.successCount} 个，失败 ${result.failCount} 个`,
        );
      } else {
        toast.success(`成功修改 ${result.successCount} 个产品的类目`);
      }
    } catch (err) {
      logger.error('批量修改类目失败', err);
      const msg =
        (err as { response?: { data?: { error?: { message?: string } } } })
          .response?.data?.error?.message || '批量修改类目失败';
      toast.error(msg);
    } finally {
      setBatchCategoryLoading(false);
    }
  };

  const handleAiExtract = async () => {
    if (!hasAnyRefImage) {
      toast.error('请先上传至少一张产品图片');
      return;
    }
    try {
      setAiExtracting(true);
      const result = await aiExtractProduct(formData.refImages);
      setFormData((prev) => ({
        ...prev,
        name: result.name ?? prev.name,
        category: result.category ?? prev.category,
        targetAudience: result.targetAudience ?? prev.targetAudience,
        painPoints: result.painPoints ?? prev.painPoints,
        sellingPoints: result.sellingPoints?.length
          ? result.sellingPoints
          : prev.sellingPoints,
        uniqueSellingPoint: result.uniqueSellingPoint ?? prev.uniqueSellingPoint,
        material: result.material ?? prev.material,
        hookType: result.hookType ?? prev.hookType,
        howToUse: result.howToUse ?? prev.howToUse,
        negativeConstraints: result.negativeConstraints ?? prev.negativeConstraints,
        recommendedScene: result.recommendedScene ?? prev.recommendedScene,
        description: result.description ?? prev.description,
        functionDesc: (result as { functionDesc?: string }).functionDesc ?? prev.functionDesc,
        styleTags: result.styleTags?.length ? result.styleTags : prev.styleTags,
        shortVideoScore: result.shortVideoScore ?? prev.shortVideoScore,
        visualImpactScore: result.visualImpactScore ?? prev.visualImpactScore,
      }));
      toast.success('AI 提炼完成');
    } catch (err) {
      logger.error('AI提炼失败', err);
      const msg =
        (err as { response?: { data?: { error?: { message?: string } } } })
          .response?.data?.error?.message || 'AI 提炼失败，请重试';
      toast.error(msg);
    } finally {
      setAiExtracting(false);
    }
  };

  const updateField = <K extends keyof ProductFormData>(
    field: K,
    value: ProductFormData[K],
  ) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (field === 'name' || field === 'targetAudience' || field === 'painPoints') {
      triggerRecommend({ ...formData, [field]: value });
    }
  };

  const triggerRecommend = (data: ProductFormData) => {
    if (recommendDebounceRef.current) {
      clearTimeout(recommendDebounceRef.current);
    }
    const hasInput = data.name.trim() || data.targetAudience.trim() || data.painPoints.trim();
    if (!hasInput) {
      setRecommendResult(null);
      return;
    }
    const sellingPoints = data.sellingPoints.filter((s: string) => s.trim());
    recommendDebounceRef.current = setTimeout(() => {
      void runRecommend({
        name: data.name.trim() || undefined,
        description: data.targetAudience.trim() || data.painPoints.trim() || undefined,
        sellingPoints: sellingPoints.length > 0 ? sellingPoints : undefined,
      });
    }, 500);
  };

  const runRecommend = async (params: {
    name?: string;
    description?: string;
    sellingPoints?: string[];
  }) => {
    try {
      setRecommendLoading(true);
      const result = await recommendCategory(params);
      setRecommendResult(result);
    } catch (err) {
      logger.error('推荐类目失败', err);
      setRecommendResult(null);
    } finally {
      setRecommendLoading(false);
    }
  };

  const applyRecommendCategory = (categoryName: string) => {
    setFormData((prev) => ({ ...prev, category: categoryName }));
    setRecommendResult(null);
  };

  const updateRefImages = (urls: string[]) => {
    setFormData((prev) => ({
      ...prev,
      refImages: urls,
    }));
  };

  const updateSellingPoint = (idx: number, value: string) => {
    setFormData((prev) => {
      const next = [...prev.sellingPoints];
      next[idx] = value;
      const updated = { ...prev, sellingPoints: next };
      triggerRecommend(updated);
      return updated;
    });
  };

  const addSellingPoint = () => {
    setFormData((prev) => ({
      ...prev,
      sellingPoints: [...prev.sellingPoints, ''],
    }));
  };

  const removeSellingPoint = (idx: number) => {
    setFormData((prev) => {
      if (prev.sellingPoints.length <= 1) return prev;
      const next = prev.sellingPoints.filter((_, i) => i !== idx);
      return { ...prev, sellingPoints: next };
    });
  };

  const handleSubmit = async () => {
    const sellingPoints = formData.sellingPoints
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    if (!formData.code.trim()) {
      toast.error('请输入产品编号');
      return;
    }
    if (!formData.name.trim()) {
      toast.error('请输入产品名称');
      return;
    }
    if (!formData.category) {
      toast.error('请选择类目');
      return;
    }
    if (sellingPoints.length < 3 || sellingPoints.length > 5) {
      toast.warning('建议填写 3-5 个卖点');
    }
    if (!formData.description.trim()) {
      toast.error('请输入产品描述');
      return;
    }
    try {
      setSubmitting(true);
      const payload = {
        code: formData.code.trim(),
        name: formData.name.trim(),
        category: formData.category,
        cost: formData.cost,
        material: formData.material.trim(),
        sizeSpec: formData.sizeSpec.trim(),
        description: formData.description.trim(),
        functionDesc: formData.functionDesc.trim(),
        targetAudience: formData.targetAudience.trim(),
        painPoints: formData.painPoints.trim(),
        sellingPoints,
        uniqueSellingPoint: formData.uniqueSellingPoint.trim(),
        recommendedScene: formData.recommendedScene.trim(),
        howToUse: formData.howToUse.trim(),
        hookType: formData.hookType.trim(),
        negativeConstraints: formData.negativeConstraints.trim(),
        refImages: formData.refImages,
        styleTags: formData.styleTags
          .map((s: string) => s.trim())
          .filter((s: string) => s.length > 0),
        shortVideoScore: formData.shortVideoScore,
        visualImpactScore: formData.visualImpactScore,
      };
      if (editingId) {
        await updateProduct(editingId, payload);
      } else {
        await createProduct(payload);
      }
      toast.success(editingId ? '保存成功' : '创建成功');
      closeModal();
      fetchProducts();
    } catch (err) {
      logger.error(editingId ? '更新产品失败' : '创建产品失败', err);
      const msg =
        (err as { response?: { data?: { error?: { message?: string } } } })
          .response?.data?.error?.message ||
        (editingId ? '保存失败' : '创建失败');
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const openDeleteConfirm = (id: string) => {
    setDeletingId(id);
    setConfirmOpen(true);
  };

  const handleDelete = async () => {
    if (!deletingId) return;
    try {
      setDeleting(true);
      await deleteProduct(deletingId);
      setConfirmOpen(false);
      setDeletingId(null);
      if (expandedId === deletingId) setExpandedId(null);
      fetchProducts();
      toast.success('删除成功');
    } catch (err) {
      logger.error('删除产品失败', err);
      const msg =
        (err as { response?: { data?: { error?: { message?: string } } } })
          .response?.data?.error?.message || '删除失败';
      toast.error(msg);
    } finally {
      setDeleting(false);
    }
  };

  const renderSellingPointsInput = () => (
    <div className="space-y-2">
      {formData.sellingPoints.map((point, idx) => (
        <div key={idx} className="flex items-start gap-2">
          <input
            type="text"
            value={point}
            onChange={(e) => updateSellingPoint(idx, e.target.value)}
            placeholder={`核心卖点 ${idx + 1}`}
            className={inputClass}
          />
          <button
            type="button"
            onClick={() => removeSellingPoint(idx)}
            disabled={formData.sellingPoints.length <= 1}
            className="flex-shrink-0 mt-2 text-muted-foreground hover:text-red-400 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            aria-label="删除卖点"
          >
            <MinusCircle className="w-5 h-5" />
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={addSellingPoint}
        className="flex items-center gap-1.5 text-sm text-primary hover:text-primary/80 transition-colors"
      >
        <PlusCircle className="w-4 h-4" />
        添加卖点
      </button>
    </div>
  );

  const renderDetailSection = (product: Product) => {
    const missing = <span className="text-muted-foreground italic">-- 待补充 --</span>;
    const orMissing = (v: string) => (v && v.trim().length > 0 ? v : missing);
    const orMissingArr = (arr: string[]) => (arr && arr.length > 0 ? arr : null);

    const sectionTitle = 'text-xs font-semibold text-muted-foreground uppercase tracking-wider';
    const fieldLabel = 'text-xs text-muted-foreground mb-1';

    const sellingPointsArr = orMissingArr(product.sellingPoints);
    const refImagesArr = orMissingArr(product.refImages);
    const styleTagsArr = orMissingArr(product.styleTags ?? []);

    return (
      <div className="space-y-8">
        {/* 产品图片 */}
        <div className="space-y-3">
          <h4 className={sectionTitle}>产品参考图</h4>
          {refImagesArr ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {refImagesArr.map((url: string, index: number) => (
                <div
                  key={index}
                  className="aspect-square bg-background border border-border rounded-md overflow-hidden relative"
                >
                  {index === 0 && (
                    <div className="absolute top-2 left-2 px-2 py-0.5 bg-primary text-primary-foreground text-[10px] font-medium rounded-full z-10">
                      主图
                    </div>
                  )}
                  <Image
                    src={url}
                    alt={`产品图 ${index + 1}`}
                    className="w-full h-full object-cover"
                  />
                </div>
              ))}
            </div>
          ) : (
            <div className="text-muted-foreground italic text-sm py-4">-- 待补充 --</div>
          )}
        </div>

        {/* 基础信息 */}
        <div className="space-y-3">
          <h4 className={sectionTitle}>基础信息</h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">
            <div>
              <div className={fieldLabel}>产品编号</div>
              <div className="font-mono text-xs text-foreground">{product.code}</div>
            </div>
            <div>
              <div className={fieldLabel}>产品名称</div>
              <div className="text-base font-semibold text-foreground">{product.name || '未命名产品'}</div>
            </div>
            <div>
              <div className={fieldLabel}>类目</div>
              <div className="flex items-center gap-2 flex-wrap">
                {product.category ? (
                  <Tag color="blue">{product.category}</Tag>
                ) : (
                  <span className="text-muted-foreground italic text-sm">-- 待补充 --</span>
                )}
              </div>
            </div>
            <div>
              <div className={fieldLabel}>成本</div>
              <div className="text-sm text-foreground">
                {product.cost != null ? `¥${product.cost}` : missing}
              </div>
            </div>
            <div>
              <div className={fieldLabel}>材质</div>
              <div className="text-sm text-foreground">{orMissing(product.material)}</div>
            </div>
            <div>
              <div className={fieldLabel}>尺寸/规格/重量</div>
              <div className="text-sm text-foreground whitespace-pre-wrap break-words">{orMissing(product.sizeSpec)}</div>
            </div>
          </div>
        </div>

        {/* 产品描述 */}
        <div className="space-y-3">
          <h4 className={sectionTitle}>产品描述</h4>
          <div className="text-sm text-foreground leading-[1.6] whitespace-pre-wrap break-words">
            {orMissing(product.description)}
          </div>
        </div>

        {/* 功能描述 */}
        <div className="space-y-3">
          <h4 className={sectionTitle}>功能</h4>
          <div className="text-sm text-foreground leading-[1.6] whitespace-pre-wrap break-words">
            {orMissing(product.functionDesc)}
          </div>
        </div>

        {/* 人群与痛点 */}
        <div className="space-y-3">
          <h4 className={sectionTitle}>人群与痛点</h4>
          <div className="space-y-2.5">
            <div>
              <div className={fieldLabel}>目标人群</div>
              <div className="text-sm text-foreground whitespace-pre-wrap break-words">{orMissing(product.targetAudience)}</div>
            </div>
            <div>
              <div className={fieldLabel}>人群痛点</div>
              <div className="text-sm text-foreground whitespace-pre-wrap break-words">{orMissing(product.painPoints)}</div>
            </div>
          </div>
        </div>

        {/* 卖点 */}
        <div className="space-y-3">
          <h4 className={sectionTitle}>卖点</h4>
          <div className="space-y-2.5">
            <div>
              <div className={fieldLabel}>核心卖点</div>
              {sellingPointsArr ? (
                <ul className="space-y-1">
                  {sellingPointsArr.map((p: string, i: number) => (
                    <li key={i} className="text-sm text-foreground flex items-start gap-2">
                      <span className="text-primary mt-1.5">•</span>
                      <span className="break-words">{p}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="text-muted-foreground italic text-sm">-- 待补充 --</div>
              )}
            </div>
            <div>
              <div className={fieldLabel}>差异化卖点</div>
              <div className="text-sm text-foreground whitespace-pre-wrap break-words">{orMissing(product.uniqueSellingPoint)}</div>
            </div>
          </div>
        </div>

        {/* 使用与场景 */}
        <div className="space-y-3">
          <h4 className={sectionTitle}>使用与场景</h4>
          <div className="space-y-2.5">
            <div>
              <div className={fieldLabel}>推荐场景</div>
              <div className="text-sm text-foreground whitespace-pre-wrap break-words">{orMissing(product.recommendedScene)}</div>
            </div>
            <div>
              <div className={fieldLabel}>使用方法</div>
              <div className="text-sm text-foreground whitespace-pre-wrap break-words">{orMissing(product.howToUse)}</div>
            </div>
          </div>
        </div>

        {/* 风格标签 */}
        <div className="space-y-3">
          <h4 className={sectionTitle}>风格标签</h4>
          <div className="flex flex-wrap gap-1.5">
            {styleTagsArr ? (
              styleTagsArr.map((tag: string, i: number) => (
                <span
                  key={i}
                  className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-mono bg-secondary text-foreground"
                >
                  #{tag}
                </span>
              ))
            ) : (
              <span className="text-muted-foreground italic text-sm">-- 待补充 --</span>
            )}
          </div>
        </div>

        {/* 评分 */}
        <div className="space-y-3">
          <h4 className={sectionTitle}>评分</h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">
            <div>
              <div className={fieldLabel}>短视频潜力评分</div>
              <div className="flex items-center gap-2">
                <div className="w-24 h-2 bg-secondary rounded-full overflow-hidden">
                  <div
                    className="h-full bg-tag-yellow-bg rounded-full"
                    style={{ width: `${((product.shortVideoScore ?? 0) / 5) * 100}%` }}
                  />
                </div>
                <span className="text-xs text-foreground tabular-nums font-medium">
                  {product.shortVideoScore ?? 0} / 5
                </span>
              </div>
            </div>
            <div>
              <div className={fieldLabel}>视觉冲击评分</div>
              <div className="flex items-center gap-2">
                <div className="w-24 h-2 bg-secondary rounded-full overflow-hidden">
                  <div
                    className="h-full bg-tag-blue-bg rounded-full"
                    style={{ width: `${((product.visualImpactScore ?? 0) / 5) * 100}%` }}
                  />
                </div>
                <span className="text-xs text-foreground tabular-nums font-medium">
                  {product.visualImpactScore ?? 0} / 5
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* 钩子类型 */}
        <div className="space-y-3">
          <h4 className={sectionTitle}>钩子类型</h4>
          <div className="text-sm text-foreground">{orMissing(product.hookType)}</div>
        </div>

        {/* 禁忌事项 */}
        <div className="space-y-3">
          <h4 className={sectionTitle}>禁忌事项</h4>
          <div className="text-sm text-foreground whitespace-pre-wrap break-words">
            {orMissing(product.negativeConstraints)}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="pb-8">
      <PageHeader
        title="产品库"
        description="管理所有带货产品信息"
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

      {/* 二级页签 */}
      <div className="flex border-b border-border mb-6">
        <button
          onClick={() => setActiveTab('products')}
          className={`relative px-6 py-3 text-sm font-medium transition-colors flex-1 sm:flex-none sm:text-left ${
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
          className={`relative px-6 py-3 text-sm font-medium transition-colors flex-1 sm:flex-none sm:text-left ${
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
                  placeholder="搜索产品编号/名称"
                  value={keywordInput}
                  onChange={(e) => handleKeywordChange(e.target.value)}
                  onKeyDown={handleKeywordKeyDown}
                  className="pl-9 rounded-md"
                />
              </div>
              <Select value={categoryFilter} onValueChange={handleCategoryChange}>
                <SelectTrigger className="w-[140px] rounded-md">
                  <SelectValue placeholder="全部分类" />
                </SelectTrigger>
                <SelectContent>
                  {categoryOptions.map((cat: string) => (
                    <SelectItem key={cat || 'all'} value={cat}>
                      {cat || '全部'}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setBatchImportOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm rounded-md bg-secondary text-foreground hover:bg-accent transition-colors"
              >
                <Upload className="w-4 h-4" />
                批量录入
              </button>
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
          {selectedIds.length > 0 && (
            <div className="sticky top-0 z-20 mb-3 flex items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/5 px-4 py-2.5 shadow-sm backdrop-blur">
              <div className="text-sm text-foreground">
                已选 <span className="font-semibold text-primary">{selectedIds.length}</span> 项
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={openBatchCategory}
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

          {/* 错误状态：有旧数据时顶部提示 + 保留列表展示 */}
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

          {/* 错误状态：无旧数据时展示完整错误态 */}
          {isError && products.length === 0 && (
            <QueryErrorState
              error={error}
              onRetry={() => refetchProducts()}
              title="加载失败"
            />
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
                      <div className={skeletonRow} style={{ width: '60%' }} />
                      <div className={skeletonRow} style={{ width: '80%' }} />
                      <div className={skeletonRow} style={{ width: '40%' }} />
                    </div>
                  </div>
                </div>
              ))
            ) : products.length === 0 ? (
              <div className="bg-card border border-border rounded-2xl py-10 text-center text-muted-foreground text-sm">
                {keyword || categoryFilter ? '没有找到匹配的产品' : '暂无产品，点击右上角添加'}
              </div>
            ) : (
              products.map((product: Product) => {
                const thumb = getProductThumbnail(product);
                const isSelected = selectedIds.includes(product.id);
                return (
                  <div
                    key={product.id}
                    className={`bg-card border rounded-2xl p-4 transition-colors ${
                      isSelected ? 'border-primary bg-primary/5' : 'border-border'
                    }`}
                  >
                    <div className="flex gap-3">
                      <div className="flex flex-col items-center gap-2 pt-1">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectOne(product.id)}
                          className="h-4 w-4 cursor-pointer rounded border-border bg-background text-primary accent-primary"
                          aria-label={`选择 ${product.code}`}
                        />
                      </div>
                      <button
                        onClick={() => openImageDialog(product)}
                        className="w-16 h-16 rounded-lg overflow-hidden bg-muted border border-border flex-shrink-0 hover:border-primary transition-colors"
                        aria-label={`查看${product.code}参考图`}
                      >
                        {thumb ? (
                          <Image
                            src={thumb}
                            alt={product.code}
                            className="w-full h-full object-cover"
                            width={64}
                            height={64}
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-muted-foreground">
                            <ImageIcon className="w-5 h-5" />
                          </div>
                        )}
                      </button>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2 mb-0.5">
                          <span className="text-xs text-muted-foreground font-mono">
                            {product.code}
                          </span>
                        </div>
                        <h3 className="text-sm font-semibold text-foreground truncate mb-1.5">
                          {product.name || '未命名产品'}
                        </h3>
                        <div className="flex items-center gap-1.5 flex-wrap mb-1.5">
                          <Tag color="blue" className="!text-[11px] !px-2 !py-0.5">
                            {product.category}
                          </Tag>
                          {(product.shortVideoScore ?? 0) > 0 && (
                            <Tag color="yellow" className="!text-[11px] !px-2 !py-0.5">
                              潜力 {product.shortVideoScore}/5
                            </Tag>
                          )}
                        </div>
                        {product.styleTags && product.styleTags.length > 0 && (
                          <div className="flex items-center gap-1 flex-wrap mb-1.5">
                            {product.styleTags.slice(0, 4).map((tag: string, ti: number) => (
                              <span
                                key={ti}
                                className="text-[10px] px-1.5 py-0.5 rounded-md bg-secondary text-muted-foreground font-mono"
                              >
                                #{tag}
                              </span>
                            ))}
                            {product.styleTags.length > 4 && (
                              <span className="text-[10px] text-muted-foreground">
                                +{product.styleTags.length - 4}
                              </span>
                            )}
                          </div>
                        )}
                        <p className="text-xs text-muted-foreground line-clamp-2 mb-2">
                          {product.targetAudience || '—'}
                        </p>
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => openDetailModal(product)}
                            className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                            aria-label="查看详情"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => openEditModal(product)}
                            className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                            aria-label="编辑"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => openDeleteConfirm(product.id)}
                            className="p-1.5 rounded-md text-red-500 hover:bg-red-500/10 transition-colors"
                            aria-label="删除"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* 桌面端表格 */}
          <div className="hidden sm:block bg-card border border-border rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[960px]">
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
                <th className="w-10 px-3 py-3 font-medium" />
                <th className="px-4 py-3 font-medium">缩略图</th>
                <th className="px-4 py-3 font-medium">货号</th>
                <th className="px-4 py-3 font-medium">品名</th>
                <th className="px-4 py-3 font-medium">类目</th>
                <th className="px-4 py-3 font-medium">成本</th>
                <th className="px-4 py-3 font-medium">潜力分</th>
                <th className="px-4 py-3 font-medium">视觉分</th>
                <th className="px-4 py-3 font-medium text-right">操作</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i} className="border-b border-border last:border-b-0">
                    <td className="px-3 py-3" />
                    <td className="px-3 py-3" />
                    <td className="px-4 py-3"><div className="w-11 h-11 rounded-md bg-muted" /></td>
                    <td className="px-4 py-3"><div className={skeletonRow} style={{ width: '80px' }} /></td>
                    <td className="px-4 py-3"><div className={skeletonRow} style={{ width: '120px' }} /></td>
                    <td className="px-4 py-3"><div className={skeletonRow} style={{ width: '60px' }} /></td>
                    <td className="px-4 py-3"><div className={skeletonRow} style={{ width: '50px' }} /></td>
                    <td className="px-4 py-3"><div className={skeletonRow} style={{ width: '80px' }} /></td>
                    <td className="px-4 py-3"><div className={skeletonRow} style={{ width: '80px' }} /></td>
                    <td className="px-4 py-3"><div className={skeletonRow} style={{ width: '50px' }} /></td>
                    <td className="px-4 py-3"><div className={skeletonRow} style={{ width: '100px', marginLeft: 'auto' }} /></td>
                  </tr>
                ))
              ) : products.length === 0 ? (
                <tr>
                  <td colSpan={11} className="px-4 py-10 text-center text-muted-foreground">
                    {keyword || categoryFilter ? '没有找到匹配的产品' : '暂无产品，点击右上角添加'}
                  </td>
                </tr>
              ) : (
                products.flatMap((product: Product) => {
                  const isExpanded = expandedId === product.id;
                  const thumb = getProductThumbnail(product);
                  const rows: React.ReactNode[] = [];
                  rows.push(
                    <tr
                      key={`row-${product.id}`}
                      className={`border-b border-border last:border-b-0 transition-colors ${
                        selectedIds.includes(product.id)
                          ? 'bg-primary/5 hover:bg-primary/10'
                          : 'hover:bg-accent/20'
                      }`}
                    >
                      <td className="px-3 py-3">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(product.id)}
                          onChange={() => toggleSelectOne(product.id)}
                          className="h-4 w-4 cursor-pointer rounded border-border bg-background text-primary accent-primary"
                          aria-label={`选择 ${product.code}`}
                        />
                      </td>
                      <td className="px-3 py-3">
                        <button
                          onClick={() => toggleRow(product.id)}
                          aria-label={isExpanded ? '收起' : '展开'}
                          className="text-muted-foreground hover:text-foreground transition-colors"
                        >
                          {isExpanded ? (
                            <ChevronDown className="w-4 h-4" />
                          ) : (
                            <ChevronRight className="w-4 h-4" />
                          )}
                        </button>
                      </td>
                      <td className="px-4 py-3">
                        <button
                          onClick={() => openImageDialog(product)}
                          className="w-11 h-11 rounded-md overflow-hidden bg-background border border-border hover:border-primary transition-colors"
                          aria-label={`查看${product.code}参考图`}
                          title="查看产品图片"
                        >
                          {thumb ? (
                            <Image
                              src={thumb}
                              alt={product.code}
                              className="w-full h-full object-cover"
                              width={44}
                              height={44}
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-muted-foreground">
                              <ImageIcon className="w-5 h-5" />
                            </div>
                          )}
                        </button>
                      </td>
                      <td className="px-4 py-3">
                        <span className="text-foreground font-mono text-xs">{product.code}</span>
                      </td>
                      <td className="px-4 py-3 text-foreground">{product.name || '未命名产品'}</td>
                      <td className="px-4 py-3 text-foreground">{product.category || '-'}</td>
                      <td className="px-4 py-3 text-foreground tabular-nums">
                        {product.cost != null ? `¥${product.cost}` : '-'}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <div className="w-16 h-1.5 bg-secondary rounded-full overflow-hidden">
                            <div
                              className="h-full bg-tag-yellow-bg rounded-full transition-all"
                              style={{ width: `${((product.shortVideoScore ?? 0) / 5) * 100}%` }}
                            />
                          </div>
                          <span className="text-xs text-muted-foreground tabular-nums">{product.shortVideoScore ?? 0}/5</span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <div className="w-16 h-1.5 bg-secondary rounded-full overflow-hidden">
                            <div
                              className="h-full bg-tag-blue-bg rounded-full transition-all"
                              style={{ width: `${((product.visualImpactScore ?? 0) / 5) * 100}%` }}
                            />
                          </div>
                          <span className="text-xs text-muted-foreground tabular-nums">{product.visualImpactScore ?? 0}/5</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button
                          onClick={() => openDetailModal(product)}
                          className="p-1.5 text-xs rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition-colors mr-1"
                          aria-label="查看详情"
                          title="查看详情"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => openEditModal(product)}
                          className="p-1.5 text-xs rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition-colors mr-1"
                          aria-label="编辑"
                          title="编辑"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => openDeleteConfirm(product.id)}
                          className="p-1.5 text-xs rounded-md text-red-400 hover:bg-red-500/10 transition-colors"
                          aria-label="删除"
                          title="删除"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>,
                  );
                  if (isExpanded) {
                    rows.push(
                      <tr key={`exp-${product.id}`} className="bg-accent/10">
                        <td colSpan={11} className="px-6 py-5">
                          {renderDetailSection(product)}
                        </td>
                      </tr>,
                    );
                  }
                  return rows;
                })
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
        <>
          <div className="flex justify-end mb-4">
            <button
              onClick={openCreateCategoryModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm rounded-md bg-primary text-primary-foreground hover:opacity-90 transition-opacity"
            >
              <Plus className="w-4 h-4" />
              添加类目
            </button>
          </div>

          <div className="bg-card border border-border rounded-lg overflow-hidden">
            {categoryListLoading ? (
              <div className="divide-y divide-border">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="flex items-center justify-between px-5 py-4">
                    <div className="flex items-center gap-3">
                      <div className={skeletonRow} style={{ width: '100px' }} />
                      <div className={skeletonRow} style={{ width: '60px' }} />
                    </div>
                    <div className={skeletonRow} style={{ width: '80px' }} />
                  </div>
                ))}
              </div>
            ) : !categoryListData?.items?.length ? (
              <div className="px-5 py-12 text-center text-muted-foreground text-sm">
                暂无类目，点击右上角添加
              </div>
            ) : (
              <div className="divide-y divide-border">
                {categoryListData.items.map((category: Category) => (
                  <div
                    key={category.id}
                    className="flex flex-col gap-2 px-5 py-4 hover:bg-accent/10 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-3 min-w-0">
                      <div className="flex items-center gap-3 min-w-0 flex-wrap">
                        <span className="text-foreground font-medium truncate">
                          {category.name}
                        </span>
                        {category.isBuiltin && (
                          <Tag color="gray">内置</Tag>
                        )}
                        <span className="text-xs text-muted-foreground">
                          {category.productCount ?? 0} 个产品
                        </span>
                      </div>
                      <div className="flex items-center gap-1 flex-shrink-0">
                        <button
                          onClick={() => openEditCategoryModal(category)}
                          className="p-1.5 text-xs rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
                          aria-label="编辑类目"
                          title="编辑"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        {!(category.isBuiltin && category.name === '其他') && (
                          <button
                            onClick={() => openCategoryDeleteConfirm(category.id)}
                            className="p-1.5 text-xs rounded-md text-red-400 hover:bg-red-500/10 transition-colors"
                            aria-label="删除类目"
                            title="删除"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                    {(category.description || (category.keywords?.length ?? 0) > 0) && (
                      <div className="pl-0 space-y-1.5">
                        {category.description && (
                          <p className="text-xs text-muted-foreground leading-relaxed">
                            <span className="text-foreground/70 font-medium">判定规则：</span>
                            {category.description}
                          </p>
                        )}
                        {category.keywords?.length ? (
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs text-foreground/70 font-medium">关键词：</span>
                            {category.keywords.map((kw: string, i: number) => (
                              <span
                                key={i}
                                className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-mono bg-secondary text-foreground/80"
                              >
                                {kw}
                              </span>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {/* 批量删除确认 */}
      {batchDeleteOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/60"
            onClick={() => setBatchDeleteOpen(false)}
          />
          <div className="relative z-10 w-full max-w-md bg-card border border-border rounded-lg shadow-xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-border">
              <h3 className="text-lg font-semibold text-foreground">
                确认批量删除
              </h3>
              <button
                onClick={() => setBatchDeleteOpen(false)}
                className="text-muted-foreground hover:text-foreground transition-colors"
                aria-label="关闭"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6">
              <p className="text-sm text-foreground">
                确认删除选中的{' '}
                <span className="font-semibold text-red-400">
                  {selectedIds.length}
                </span>{' '}
                个产品？
              </p>
              <p className="mt-2 text-xs text-muted-foreground">
                仅删除产品记录，已生成的脚本、视频、成片保留，相关引用将置空，删除后不可恢复。
              </p>
            </div>
            <div className="flex justify-end gap-3 px-6 py-4 border-t border-border">
              <button
                onClick={() => setBatchDeleteOpen(false)}
                className="px-4 py-2 text-sm rounded-md bg-secondary text-foreground hover:bg-accent transition-colors"
              >
                取消
              </button>
              <button
                onClick={handleBatchDelete}
                disabled={batchDeleteLoading}
                className="px-4 py-2 text-sm rounded-md bg-red-500 text-white hover:bg-red-500/90 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {batchDeleteLoading ? '删除中...' : '确认删除'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 批量修改类目 */}
      {batchCategoryOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/60"
            onClick={() => setBatchCategoryOpen(false)}
          />
          <div className="relative z-10 w-full max-w-md bg-card border border-border rounded-lg shadow-xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-border">
              <h3 className="text-lg font-semibold text-foreground">
                批量修改类目
              </h3>
              <button
                onClick={() => setBatchCategoryOpen(false)}
                className="text-muted-foreground hover:text-foreground transition-colors"
                aria-label="关闭"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <p className="text-sm text-foreground">
                  将选中的{' '}
                  <span className="font-semibold text-primary">
                    {selectedIds.length}
                  </span>{' '}
                  个产品的类目修改为：
                </p>
              </div>
              <div>
                <label className={labelClass}>目标类目 <span className="text-red-400">*</span></label>
                <select
                  value={batchCategoryValue}
                  onChange={(e) => setBatchCategoryValue(e.target.value)}
                  className={inputClass}
                  autoFocus
                >
                  <option value="">请选择类目</option>
                  {categoryNames.map((cat: string) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-3 px-6 py-4 border-t border-border">
              <button
                onClick={() => setBatchCategoryOpen(false)}
                className="px-4 py-2 text-sm rounded-md bg-secondary text-foreground hover:bg-accent transition-colors"
              >
                取消
              </button>
              <button
                onClick={handleBatchUpdateCategory}
                disabled={batchCategoryLoading || !batchCategoryValue}
                className="px-4 py-2 text-sm rounded-md bg-primary text-primary-foreground hover:opacity-90 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {batchCategoryLoading ? '提交中...' : '确认修改'}
              </button>
            </div>
          </div>
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-4">
          <div
            className="absolute inset-0 bg-black/60"
            onClick={closeModal}
          />
          <div className="relative z-10 w-full sm:max-w-4xl max-h-[100vh] sm:max-h-[92vh] overflow-y-auto bg-card border border-border sm:rounded-lg shadow-xl">
            <div className="sticky top-0 z-10 flex items-center justify-between px-6 py-4 bg-card border-b border-border">
              <h3 className="text-lg font-semibold text-foreground">
                {editingId ? '编辑产品' : '添加产品'}
              </h3>
              <button
                onClick={closeModal}
                className="text-muted-foreground hover:text-foreground transition-colors"
                aria-label="关闭"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-6">
              {/* 参考图上传模块（置顶） */}
              <div>
                <SectionTitle>产品白底参考图</SectionTitle>
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs text-muted-foreground">
                    最多 {MAX_REF_IMAGES} 张，第一张为主图
                  </span>
                  <button
                    type="button"
                    onClick={() => setUrlInputOpen(!urlInputOpen)}
                    className="text-xs text-muted-foreground hover:text-foreground transition-colors"
                  >
                    {urlInputOpen ? '收起 URL 输入' : '粘贴图片URL'}
                  </button>
                </div>
                <ImageUploader
                  values={formData.refImages}
                  onChange={updateRefImages}
                  max={MAX_REF_IMAGES}
                />
                {urlInputOpen && (
                  <div className="mt-3">
                    <label className="text-xs text-muted-foreground mb-1 block">图片URL（每行一个）</label>
                    <textarea
                      value={formData.refImages.join('\n')}
                      onChange={(e) => {
                        const urls = e.target.value.split('\n').map(s => s.trim()).filter(Boolean);
                        updateRefImages(urls.slice(0, MAX_REF_IMAGES));
                      }}
                      placeholder="每行一个图片URL"
                      className={`${textareaClass} min-h-[100px]`}
                    />
                  </div>
                )}
              </div>

              {/* AI 提炼按钮 */}
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleAiExtract}
                  disabled={aiExtracting || !hasAnyRefImage}
                  title={hasAnyRefImage ? 'AI 提炼产品信息' : '请先上传至少一张产品图片'}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm rounded-md bg-gradient-to-r from-primary to-emerald-400 text-primary-foreground font-medium hover:opacity-90 transition-opacity disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {aiExtracting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                  {aiExtracting ? 'AI分析中...' : 'AI 提炼产品信息'}
                </button>
                {!hasAnyRefImage && (
                  <span className="text-xs text-muted-foreground">
                    请先上传至少一张产品图片
                  </span>
                )}
              </div>

              {/* AI 提炼状态 */}
              {formData.extractStatus && formData.extractStatus !== 'success' && editingId && (
                <div className={`mt-3 p-3 rounded-md text-xs ${
                  formData.extractStatus === 'failed'
                    ? 'bg-red-50 text-red-600 border border-red-200'
                    : formData.extractStatus === 'partial'
                    ? 'bg-amber-50 text-amber-700 border border-amber-200'
                    : 'bg-blue-50 text-blue-600 border border-blue-200'
                }`}>
                  <div className="font-medium mb-1">
                    {formData.extractStatus === 'failed' && 'AI 提炼失败'}
                    {formData.extractStatus === 'partial' && '提炼结果质量欠佳（部分字段缺失或评分为兜底值）'}
                    {formData.extractStatus === 'pending' && '待提炼'}
                  </div>
                  {formData.extractErrorMsg && (
                    <div className="opacity-80">原因：{formData.extractErrorMsg}</div>
                  )}
                  {formData.extractStatus !== 'pending' && (
                    <div className="mt-1">可点击上方「AI 提炼产品信息」按钮重新提炼</div>
                  )}
                </div>
              )}

              {/* 基础信息区块 */}
              <div>
                <SectionTitle>基础信息</SectionTitle>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* 货号 + 品名 */}
                  <div>
                    <label className={labelClass}>货号 <span className="text-red-400">*</span></label>
                    <input
                      type="text"
                      value={formData.code}
                      onChange={(e) => updateField('code', e.target.value)}
                      placeholder="请输入产品编号"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>品名 <span className="text-red-400">*</span></label>
                    <input
                      type="text"
                      value={formData.name}
                      onChange={(e) => updateField('name', e.target.value)}
                      placeholder="请输入产品名称"
                      className={inputClass}
                    />
                  </div>

                  {/* 类目 + 成本 */}
                  <div>
                    <label className={labelClass}>类目 <span className="text-red-400">*</span></label>
                    {(recommendLoading || recommendResult) && (
                      <div className="mb-2 px-3 py-2 rounded-md bg-primary/5 border border-primary/20 text-xs">
                        {recommendLoading ? (
                          <span className="text-muted-foreground flex items-center gap-1.5">
                            <Loader2 className="w-3 h-3 animate-spin" />
                            正在智能推荐类目...
                          </span>
                        ) : recommendResult?.recommended ? (
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className="text-foreground">
                              💡 系统推荐分类：
                              <button
                                onClick={() => applyRecommendCategory(recommendResult.recommended.name)}
                                className="font-semibold text-primary underline underline-offset-2 hover:opacity-80 transition-opacity ml-0.5"
                              >
                                「{recommendResult.recommended.name}」
                              </button>
                              {recommendResult.matches?.[0]?.hitKeywords?.length ? (
                                <span className="text-muted-foreground ml-2">
                                  （命中关键词：{recommendResult.matches[0].hitKeywords.join('、')}）
                                </span>
                              ) : null}
                            </span>
                          </div>
                        ) : null}
                      </div>
                    )}
                    <select
                      value={formData.category}
                      onChange={(e) => updateField('category', e.target.value)}
                      className={inputClass}
                    >
                      <option value="">请选择类目</option>
                      {categoryNames.map((cat: string) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={labelClass}>成本（元）</label>
                    <input
                      type="number"
                      value={formData.cost}
                      onChange={(e) => updateField('cost', Number(e.target.value))}
                      placeholder="请输入成本"
                      className={inputClass}
                      min="0"
                      step="0.01"
                    />
                  </div>

                  {/* 材质 + 尺寸/规格/重量 */}
                  <div>
                    <label className={labelClass}>材质</label>
                    <input
                      type="text"
                      value={formData.material}
                      onChange={(e) => updateField('material', e.target.value)}
                      placeholder="请输入材质"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>尺寸/规格/重量</label>
                    <input
                      type="text"
                      value={formData.sizeSpec}
                      onChange={(e) => updateField('sizeSpec', e.target.value)}
                      placeholder="尺寸、规格、重量"
                      className={inputClass}
                    />
                  </div>

                  {/* 产品描述（整行） */}
                  <div className="sm:col-span-2">
                    <label className={labelClass}>
                      产品描述 <span className="text-red-400">*</span>
                    </label>
                    <textarea
                      value={formData.description}
                      onChange={(e) => updateField('description', e.target.value)}
                      placeholder="产品特点、材质、使用感受..."
                      rows={4}
                      className={textareaClass}
                    />
                  </div>

                  {/* 功能（整行） */}
                  <div className="sm:col-span-2">
                    <label className={labelClass}>功能</label>
                    <textarea
                      value={formData.functionDesc}
                      onChange={(e) => updateField('functionDesc', e.target.value)}
                      placeholder="请详细描述产品的核心功能和工作原理"
                      rows={3}
                      className={textareaClass}
                    />
                  </div>

                  {/* 目标人群 + 钩子类型 */}
                  <div>
                    <label className={labelClass}>目标人群</label>
                    <input
                      type="text"
                      value={formData.targetAudience}
                      onChange={(e) => updateField('targetAudience', e.target.value)}
                      placeholder="请描述目标人群"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>钩子类型</label>
                    <input
                      type="text"
                      value={formData.hookType}
                      onChange={(e) => updateField('hookType', e.target.value)}
                      placeholder="如：痛点开场、效果展示等"
                      className={inputClass}
                    />
                  </div>

                  {/* 人群痛点（整行） */}
                  <div className="sm:col-span-2">
                    <label className={labelClass}>人群痛点</label>
                    <textarea
                      value={formData.painPoints}
                      onChange={(e) => updateField('painPoints', e.target.value)}
                      placeholder="请描述人群痛点"
                      rows={2}
                      className={textareaClass}
                    />
                  </div>

                  {/* 核心卖点（整行） */}
                  <div className="sm:col-span-2">
                    <label className={labelClass}>
                      核心卖点 <span className="text-red-400">*</span>
                      <span className="text-xs text-muted-foreground ml-2">（3-5 条）</span>
                    </label>
                    {renderSellingPointsInput()}
                  </div>

                  {/* 差异化卖点（整行） */}
                  <div className="sm:col-span-2">
                    <label className={labelClass}>差异化卖点</label>
                    <textarea
                      value={formData.uniqueSellingPoint}
                      onChange={(e) => updateField('uniqueSellingPoint', e.target.value)}
                      placeholder="请输入差异化卖点"
                      rows={2}
                      className={textareaClass}
                    />
                  </div>

                  {/* 推荐场景（整行） */}
                  <div className="sm:col-span-2">
                    <label className={labelClass}>推荐场景</label>
                    <textarea
                      value={formData.recommendedScene}
                      onChange={(e) => updateField('recommendedScene', e.target.value)}
                      placeholder="请描述推荐使用场景"
                      rows={2}
                      className={textareaClass}
                    />
                  </div>

                  {/* 使用方法（整行） */}
                  <div className="sm:col-span-2">
                    <label className={labelClass}>使用方法</label>
                    <textarea
                      value={formData.howToUse}
                      onChange={(e) => updateField('howToUse', e.target.value)}
                      placeholder="产品的使用步骤和方法"
                      rows={2}
                      className={textareaClass}
                    />
                  </div>

                  {/* 风格标签（整行） */}
                  <div className="sm:col-span-2">
                    <label className={labelClass}>产品风格标签（逗号分隔）</label>
                    <input
                      type="text"
                      value={formData.styleTags.join(', ')}
                      onChange={(e) => {
                        const tags = e.target.value
                          .split(/[,，]/)
                          .map((s: string) => s.trim())
                          .filter((s: string) => s.length > 0);
                        setFormData((prev) => ({ ...prev, styleTags: tags }));
                      }}
                      placeholder="如：美妆, 日常, 反差感（用逗号分隔）"
                      className={inputClass}
                    />
                    {formData.styleTags.length > 0 && (
                      <div className="flex items-center gap-1 flex-wrap mt-2">
                        {formData.styleTags.map((tag: string, ti: number) => (
                          <span
                            key={ti}
                            className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-secondary text-foreground"
                          >
                            #{tag}
                            <button
                              type="button"
                              onClick={() => {
                                setFormData((prev) => ({
                                  ...prev,
                                  styleTags: prev.styleTags.filter((_, i: number) => i !== ti),
                                }));
                              }}
                              className="text-muted-foreground hover:text-foreground"
                              aria-label={`删除标签 ${tag}`}
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* 短视频潜力评分 + 视觉冲击评分 */}
                  <div>
                    <label className={labelClass}>短视频潜力评分</label>
                    <select
                      value={String(formData.shortVideoScore)}
                      onChange={(e) => {
                        setFormData((prev) => ({
                          ...prev,
                          shortVideoScore: Number(e.target.value),
                        }));
                      }}
                      className={inputClass}
                    >
                      {[1, 2, 3, 4, 5].map((n: number) => (
                        <option key={n} value={n}>{n} 分</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={labelClass}>视觉冲击评分</label>
                    <select
                      value={String(formData.visualImpactScore)}
                      onChange={(e) => {
                        setFormData((prev) => ({
                          ...prev,
                          visualImpactScore: Number(e.target.value),
                        }));
                      }}
                      className={inputClass}
                    >
                      {[1, 2, 3, 4, 5].map((n: number) => (
                        <option key={n} value={n}>{n} 分</option>
                      ))}
                    </select>
                  </div>

                  {/* 禁忌事项（整行） */}
                  <div className="sm:col-span-2">
                    <label className={labelClass}>禁忌事项</label>
                    <textarea
                      value={formData.negativeConstraints}
                      onChange={(e) => updateField('negativeConstraints', e.target.value)}
                      placeholder="产品的使用禁忌和注意事项"
                      rows={2}
                      className={textareaClass}
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="sticky bottom-0 flex justify-end gap-3 px-6 py-4 bg-card border-t border-border">
              <button
                onClick={closeModal}
                className="px-4 py-2 text-sm rounded-md bg-secondary text-foreground hover:bg-accent transition-colors"
              >
                取消
              </button>
              <button
                onClick={handleSubmit}
                disabled={submitting}
                className="px-4 py-2 text-sm rounded-md bg-primary text-primary-foreground hover:opacity-90 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {submitting ? '提交中...' : editingId ? '保存' : '创建'}
              </button>
            </div>
          </div>
        </div>
      )}

      {detailOpen && detailProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-4">
          <div
            className="absolute inset-0 bg-black/60"
            onClick={closeDetail}
          />
          <div className="relative z-10 w-full sm:max-w-4xl max-h-[100vh] sm:max-h-[92vh] overflow-y-auto bg-card border border-border sm:rounded-lg shadow-xl">
            <div className="sticky top-0 z-10 flex items-center justify-between px-6 py-4 bg-card border-b border-border">
              <h3 className="text-lg font-semibold text-foreground">
                产品详情
                <span className="ml-3 text-sm font-mono text-muted-foreground">
                  {detailProduct.code}
                </span>
              </h3>
              <button
                onClick={closeDetail}
                className="text-muted-foreground hover:text-foreground transition-colors"
                aria-label="关闭"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6">
              {renderDetailSection(detailProduct)}
            </div>
          </div>
        </div>
      )}

      {imageDialogOpen && imageDialogProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/70"
            onClick={closeImageDialog}
          />
          <div className="relative z-10 w-full max-w-4xl max-h-[92vh] overflow-y-auto bg-card border border-border rounded-lg shadow-xl">
            <div className="sticky top-0 z-10 flex items-center justify-between px-6 py-4 bg-card border-b border-border">
              <h3 className="text-lg font-semibold text-foreground">
                产品图片
                <span className="ml-3 text-sm font-mono text-muted-foreground">
                  {imageDialogProduct.code}
                </span>
              </h3>
              <button
                onClick={closeImageDialog}
                className="text-muted-foreground hover:text-foreground transition-colors"
                aria-label="关闭"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6">
              {imageDialogProduct.refImages?.length > 0 ? (
                <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                  {imageDialogProduct.refImages.map((url, index) => (
                    <div key={index} className="space-y-2">
                      <div className="text-xs text-muted-foreground text-center">
                        图 {index + 1}{index === 0 ? '（主图）' : ''}
                      </div>
                      <div className="aspect-square bg-background border border-border rounded-md overflow-hidden flex items-center justify-center">
                        <Image
                          src={url}
                          alt={`参考图 ${index + 1}`}
                          className="w-full h-full object-contain"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-sm text-muted-foreground text-center py-12">
                  暂无产品图片
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmOpen}
        title="确认删除产品"
        message="仅删除当前产品记录，已生成的脚本、视频、成片保留，相关引用将置空，无法恢复。"
        confirmText="确认删除"
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => {
          setConfirmOpen(false);
          setDeletingId(null);
        }}
      />

      {categoryModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/60"
            onClick={closeCategoryModal}
          />
          <div className="relative z-10 w-full max-w-md bg-card border border-border rounded-lg shadow-xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-border">
              <h3 className="text-lg font-semibold text-foreground">
                {editingCategory ? '编辑类目' : '添加类目'}
              </h3>
              <button
                onClick={closeCategoryModal}
                className="text-muted-foreground hover:text-foreground transition-colors"
                aria-label="关闭"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className={labelClass}>类目名称 <span className="text-red-400">*</span></label>
                <input
                  type="text"
                  value={categoryFormName}
                  onChange={(e) => setCategoryFormName(e.target.value)}
                  placeholder="请输入类目名称"
                  className={inputClass}
                  autoFocus
                />
              </div>
              <div>
                <label className={labelClass}>判定规则说明</label>
                <textarea
                  value={categoryFormDescription}
                  onChange={(e) => setCategoryFormDescription(e.target.value)}
                  placeholder="描述该类目的判定标准，例如：含有玻尿酸成分、主打保湿功效的护肤品"
                  rows={3}
                  className={textareaClass}
                />
              </div>
              <div>
                <label className={labelClass}>关键词标签</label>
                <input
                  type="text"
                  value={categoryFormKeywords}
                  onChange={(e) => setCategoryFormKeywords(e.target.value)}
                  placeholder="多个关键词用英文逗号分隔，如：保湿, 玻尿酸, 精华"
                  className={inputClass}
                />
                <p className="text-xs text-muted-foreground mt-1.5">
                  用于智能推荐分类，输入产品信息时会自动匹配关键词
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-3 px-6 py-4 border-t border-border">
              <button
                onClick={closeCategoryModal}
                className="px-4 py-2 text-sm rounded-md bg-secondary text-foreground hover:bg-accent transition-colors"
              >
                取消
              </button>
              <button
                onClick={handleCategorySubmit}
                disabled={categorySubmitting}
                className="px-4 py-2 text-sm rounded-md bg-primary text-primary-foreground hover:opacity-90 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {categorySubmitting ? '提交中...' : editingCategory ? '保存' : '创建'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={categoryConfirmOpen}
        title="确认删除类目"
        message="删除后无法恢复，确定要删除该类目吗？"
        confirmText="确认删除"
        loading={categoryDeleting}
        onConfirm={handleCategoryDelete}
        onCancel={() => {
          setCategoryConfirmOpen(false);
          setDeletingCategoryId(null);
        }}
      />
    </div>
  );
}

export default ProductsPage;
