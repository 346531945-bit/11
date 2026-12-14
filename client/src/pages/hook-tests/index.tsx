import React, { useState, useCallback, useMemo, useRef } from 'react';
import {
  Video,
  ImagePlus,
  Upload,
  X,
  Wand2,
  Loader2,
  FileVideo,
  Sparkles,
  Check,
  Trash2,
  History,
  ChevronUp,
  ChevronDown,
  Pencil,
  AtSign,
  User,
  Mountain,
  Package,
  Search,
  ChevronRight,
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { logger } from '@lark-apaas/client-toolkit/logger';
import { getDataloom } from '@lark-apaas/client-toolkit/dataloom';
import { getDefaultBucketId } from '@lark-apaas/client-toolkit/tools/storage';
import { showConfirm } from '@lark-apaas/client-toolkit';
import { Button } from '@client/src/components/ui/button';
import { Input } from '@client/src/components/ui/input';
import { Textarea } from '@client/src/components/ui/textarea';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@client/src/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@client/src/components/ui/select';
import { Label } from '@client/src/components/ui/label';
import { Badge } from '@client/src/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@client/src/components/ui/dialog';
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@client/src/components/ui/toggle-group';
import {
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
} from '@client/src/components/ui/tabs';
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from '@client/src/components/ui/tooltip';
import Image from '@client/src/components/ui/image';
import VideoTaskList from '@client/src/components/video-task-list/VideoTaskList';
import { listProductsForPicker } from '@client/src/api/products-v2';
import {
  createVideoTask,
} from '@client/src/api/video-tasks';
import { getTaskBinding } from '@client/src/api/task-bindings';
import { getModelCatalog } from '@client/src/api/skills';
import {
  getHookTests,
  deleteHookTest,
} from '@client/src/api/hook-tests';
import { listCharactersForPicker } from '@client/src/api/characters-v2';
import { getApiErrorMessage } from '@client/src/lib/api-error';
import type {
  Product,
  TaskBinding,
  ModelGroupInfo,
  HookTest,
  HookTestRefCategory,
  HookTestRefSourceType,
  CreateVideoTaskRequest,
  Character,

  CharacterViewKey,
} from '@shared/api.interface';
import {
  HOOK_TEST_REF_CATEGORIES,
  HOOK_TEST_REF_CATEGORY_LABELS,
  HOOK_TEST_REF_SOURCE_TYPES,
  MAX_HOOK_TEST_REF_IMAGES,

  CHARACTER_VIEW_KEYS,
  CHARACTER_VIEW_LABELS,
} from '@shared/api.interface';
import PageHeader from '@client/src/components/ui/PageHeader';
import { validateReferenceAssets } from '@client/src/utils/asset-validation';
import { RESOLUTION_OPTIONS, ASPECT_RATIO_OPTIONS } from '../flow/flow-types';

const ASPECT_RATIOS = ASPECT_RATIO_OPTIONS;

interface ModelOption {
  value: string;
  label: string;
  modelId: string;
  providerId: string;
  providerName: string;
  model: string;
  isPrimary: boolean;
  displayName?: string;
}

interface LocalRefImage {
  id: string;
  category: HookTestRefCategory;
  imageUrl: string;
  thumbnailUrl?: string;
  filePath?: string;
  bucketId?: string;
  displayOrder: number;
  label?: string;
  note?: string;
  source?: string;
  sourceRef?: string;
  sourceType?: HookTestRefSourceType;
  sourceRefId?: string;
  selected?: boolean;
  isPersisted?: boolean;
}

interface ReferencedImageInfo {
  refIndex: number;
  imageId: string;
  category: HookTestRefCategory;
  imageUrl: string;
  label?: string;
}

const CATEGORY_ICONS: Record<
  HookTestRefCategory,
  React.ComponentType<{ className?: string }>
> = {
  product: Package,
  character: User,
  scene: Mountain,
};

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

const HookTestsPage: React.FC = () => {
  const queryClient = useQueryClient();

  // ===== 表单状态 =====
  const [productId, setProductId] = useState<string>('');
  const [prompt, setPrompt] = useState<string>('');
  const [modelValue, setModelValue] = useState<string>('');
  const [resolution, setResolution] = useState<string>('720p');
  const [aspectRatio, setAspectRatio] = useState<string>('9:16');
  const [duration, setDuration] = useState<string>('30');

  // 参考视频
  const [refVideoFile, setRefVideoFile] = useState<{
    name: string;
    size: number;
    filePath: string;
  } | null>(null);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [dragActive, setDragActive] = useState<boolean>(false);

  // 产品搜索
  const [productKeyword, setProductKeyword] = useState<string>('');

  // ===== 参考图分类管理 =====
  const [refImagesByCategory, setRefImagesByCategory] = useState<
    Record<HookTestRefCategory, LocalRefImage[]>
  >({
    product: [],
    character: [],
    scene: [],
  });
  const [activeRefCategory, setActiveRefCategory] =
    useState<HookTestRefCategory>('product');
  const [refImageUploading, setRefImageUploading] =
    useState<HookTestRefCategory | null>(null);
  const [editingImageId, setEditingImageId] = useState<string | null>(null);
  const [editingLabel, setEditingLabel] = useState<string>('');

  // ===== 参考图选择模式 =====
  const [refImageSelectMode, setRefImageSelectMode] = useState<boolean>(false);
  const [selectedRefImageIds, setSelectedRefImageIds] = useState<Set<string>>(new Set());

  // ===== 图库选择弹窗 =====
  const [productPickerOpen, setProductPickerOpen] = useState<boolean>(false);
  const [productPickerKeyword, setProductPickerKeyword] = useState<string>('');
  const [productPickerPage, setProductPickerPage] = useState<number>(1);
  const [selectedProductForPicker, setSelectedProductForPicker] = useState<Product | null>(null);
  const [pickerSelectedImageUrls, setPickerSelectedImageUrls] = useState<Set<string>>(new Set());

  const [characterPickerOpen, setCharacterPickerOpen] = useState<boolean>(false);
  const [characterPickerPage, setCharacterPickerPage] = useState<number>(1);
  const [characterPickerKeyword, setCharacterPickerKeyword] = useState<string>('');
  const [selectedCharacterForPicker, setSelectedCharacterForPicker] = useState<Character | null>(null);
  const [pickerSelectedViews, setPickerSelectedViews] = useState<Set<CharacterViewKey>>(new Set());

  // ===== @ 引用浮层 =====
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [showAtPicker, setShowAtPicker] = useState<boolean>(false);
  const [atPickerCategory, setAtPickerCategory] =
    useState<HookTestRefCategory>('product');
  const [atInsertPos, setAtInsertPos] = useState<number>(0);

  // 上传 file input refs 按分类
  const uploadInputRefs = useRef<
    Record<HookTestRefCategory, HTMLInputElement | null>
  >({
    product: null,
    character: null,
    scene: null,
  });

  // ===== 产品列表 =====
  const { data: productsData, isLoading: productsLoading } = useQuery({
    queryKey: ['products-all', productKeyword],
    queryFn: () =>
      listProductsForPicker({
        keyword: productKeyword || undefined,
        page: 1,
        pageSize: 50,
      }),
    staleTime: 60_000,
  });

  const products: Product[] = productsData?.items ?? [];

  // ===== 图库选择：产品库查询 =====
  const { data: pickerProductsData, isLoading: pickerProductsLoading } = useQuery({
    queryKey: ['picker-products', productPickerKeyword, productPickerPage],
    queryFn: () =>
      listProductsForPicker({
        keyword: productPickerKeyword || undefined,
        page: productPickerPage,
        pageSize: 20,
      }),
    enabled: productPickerOpen,
    staleTime: 60_000,
  });
  const pickerProducts: Product[] = pickerProductsData?.items ?? [];

  // ===== 图库选择：人物库查询 =====
  const { data: pickerCharactersData, isLoading: pickerCharactersLoading } = useQuery({
    queryKey: ['picker-characters', characterPickerPage],
    queryFn: () => listCharactersForPicker(),
    enabled: characterPickerOpen,
    staleTime: 60_000,
  });
  const pickerCharacters: Character[] = pickerCharactersData?.items ?? [];

  const selectedProduct: Product | undefined = useMemo(
    () => products.find((p: Product) => p.id === productId),
    [products, productId],
  );

  // 产品切换时自动带入产品参考图
  const handleProductChange = (id: string) => {
    setProductId(id);
    const p = products.find((item: Product) => item.id === id);
    const productImages: LocalRefImage[] = p
      ? (() => {
          const items: { url: string; filePath?: string; bucketId?: string; label?: string }[] = [];
          if (p.refImages && p.refImages.length > 0) {
            p.refImages.forEach((url: string, idx: number) => {
              items.push({
                url,
                label: `产品图 ${idx + 1}`,
              });
            });
          }
          return items.map((item, idx) => ({
            id: `product-${id}-${idx}`,
            category: 'product' as const,
            imageUrl: item.url,
            thumbnailUrl: item.url,
            filePath: item.filePath,
            bucketId: item.bucketId,
            displayOrder: idx,
            label: item.label ?? `产品图 ${idx + 1}`,
            sourceType: 'product_library' as const,
            sourceRefId: p.code,
            source: 'product',
            sourceRef: id,
            selected: idx === 0,
            isPersisted: false,
          }));
        })()
      : [];
    setRefImagesByCategory((prev) => ({
      ...prev,
      product: productImages,
    }));
  };

  // 切换产品图选择状态
  const toggleProductImage = (id: string) => {
    setRefImagesByCategory((prev) => ({
      ...prev,
      product: prev.product.map((img) =>
        img.id === id ? { ...img, selected: !img.selected } : img,
      ),
    }));
  };

  const selectedProductImageUrls: string[] = useMemo(
    () =>
      refImagesByCategory.product
        .filter((img) => img.selected)
        .map((img) => img.imageUrl),
    [refImagesByCategory.product],
  );

  // ===== 全部参考图扁平列表（用于全局编号） =====
  const allRefImages: LocalRefImage[] = useMemo(() => {
    const all: LocalRefImage[] = [];
    let globalIdx = 0;
    for (const cat of HOOK_TEST_REF_CATEGORIES) {
      const sorted = [...refImagesByCategory[cat]].sort(
        (a, b) => a.displayOrder - b.displayOrder,
      );
      for (const img of sorted) {
        all.push({ ...img, displayOrder: globalIdx });
        globalIdx += 1;
      }
    }
    return all;
  }, [refImagesByCategory]);

  // ===== 解析 prompt 中的 @图N 引用 =====
  const referencedImages: ReferencedImageInfo[] = useMemo(() => {
    const result: ReferencedImageInfo[] = [];
    const regex = /@图(\d+)/g;
    const seen = new Set<number>();
    let match: RegExpExecArray | null;
    while ((match = regex.exec(prompt)) !== null) {
      const idx = Number(match[1]);
      if (seen.has(idx)) continue;
      seen.add(idx);
      const img = allRefImages.find(
        (item) => item.displayOrder + 1 === idx,
      );
      if (img) {
        result.push({
          refIndex: idx,
          imageId: img.id,
          category: img.category,
          imageUrl: img.imageUrl,
          label: img.label,
        });
      }
    }
    return result.sort((a, b) => a.refIndex - b.refIndex);
  }, [prompt, allRefImages]);

  // ===== 模型列表 =====
  const { data: hookTestBinding, isLoading: modelsLoading } = useQuery<
    TaskBinding | undefined
  >({
    queryKey: ['task-binding', 'hook_test_video_generation'],
    queryFn: () =>
      getTaskBinding('hook_test_video_generation').catch((error: unknown) => {
        const status = (error as { response?: { status?: number } })?.response
          ?.status;
        if (status === 404) return undefined;
        throw error;
      }),
    staleTime: 300_000,
  });

  const { data: videoGenBinding } = useQuery<
    TaskBinding | undefined
  >({
    queryKey: ['task-binding', 'video_generation'],
    queryFn: () =>
      getTaskBinding('video_generation').catch((error: unknown) => {
        const status = (error as { response?: { status?: number } })?.response
          ?.status;
        if (status === 404) return undefined;
        throw error;
      }),
    staleTime: 300_000,
  });

  const hasValidModels = (b: TaskBinding | undefined): boolean => {
    if (!b) return false;
    if (b.primaryModel) return true;
    return (b.fallbackProviders ?? []).some((fb) => !!fb.model);
  };

  const taskBinding = hasValidModels(hookTestBinding) ? hookTestBinding : videoGenBinding;

  const { data: modelCatalog } = useQuery<ModelGroupInfo[]>({
    queryKey: ['model-catalog'],
    queryFn: () => getModelCatalog(),
    staleTime: 300_000,
  });

  const displayNameMap = useMemo(() => {
    const map = new Map<string, string>();
    if (!modelCatalog) return map;
    for (const group of modelCatalog) {
      for (const m of group.models) {
        if (m.providerId && m.displayName) {
          const key = `${m.providerId}|${m.modelId.toLowerCase()}`;
          map.set(key, m.displayName);
        }
      }
    }
    return map;
  }, [modelCatalog]);

  const modelOptions: ModelOption[] = useMemo(() => {
    if (!taskBinding) return [];
    const opts: ModelOption[] = [];
    if (taskBinding.primaryModel) {
      const providerId = taskBinding.primaryProviderId || 'unconfigured';
      const dnKey = `${providerId}|${taskBinding.primaryModel.toLowerCase()}`;
      const displayName = displayNameMap.get(dnKey);
      opts.push({
        value: `${providerId}:${taskBinding.primaryModel}`,
        label: `${taskBinding.primaryProviderName || taskBinding.primaryProviderId || '未配置服务商'} - ${displayName || taskBinding.primaryModel}`,
        modelId: taskBinding.primaryModel,
        providerId,
        providerName:
          taskBinding.primaryProviderName ??
          taskBinding.primaryProviderId ??
          '',
        model: taskBinding.primaryModel,
        isPrimary: true,
        displayName,
      });
    }
    (taskBinding.fallbackProviders ?? []).forEach((fb) => {
      if (!fb.model) return;
      const providerId = fb.providerId || 'unconfigured';
      const dnKey = `${providerId}|${fb.model.toLowerCase()}`;
      const displayName = displayNameMap.get(dnKey);
      opts.push({
        value: `${providerId}:${fb.model}`,
        label: `${fb.providerName || fb.providerId || '未配置服务商'} - ${displayName || fb.model}`,
        modelId: fb.model,
        providerId,
        providerName: fb.providerName || fb.providerId || '',
        model: fb.model,
        isPrimary: false,
        displayName,
      });
    });
    return opts;
  }, [taskBinding, displayNameMap]);

  React.useEffect(() => {
    if (!modelValue && modelOptions.length > 0) {
      const primary = modelOptions.find((m) => m.isPrimary);
      setModelValue((primary ?? modelOptions[0]).value);
    }
  }, [modelOptions, modelValue]);

  const selectedModelId: string = useMemo(() => {
    const parts = modelValue.split(':');
    if (parts.length < 2) return '';
    return parts.slice(1).join(':');
  }, [modelValue]);

  const selectedModelDisplayName: string | undefined = useMemo(() => {
    const opt = modelOptions.find((m: ModelOption) => m.value === modelValue);
    return opt?.displayName;
  }, [modelOptions, modelValue]);

  const MIN_DURATION = 0;
  const MAX_DURATION = 30;

  // ===== 参考视频上传 =====
  const handleFileUpload = async (file: File) => {
    if (!file) return;
    if (!file.type.startsWith('video/')) {
      toast.error('请上传视频文件');
      return;
    }
    if (file.size > 200 * 1024 * 1024) {
      toast.error('视频文件不能超过 200MB');
      return;
    }

    setIsUploading(true);
    try {
      const dataloom = await getDataloom();
      const bucketId = await getDefaultBucketId();
      const uploadResult = await dataloom.storage
        .from(bucketId)
        .uploadFile(file);
      if (uploadResult.error) {
        throw uploadResult.error;
      }
      const filePath = uploadResult.data?.file_path || '';
      setRefVideoFile({
        name: file.name,
        size: file.size,
        filePath,
      });
      toast.success('参考视频上传成功');
    } catch (error: unknown) {
      const msg =
        error instanceof Error ? error.message : '上传失败，请重试';
      toast.error(msg);
      logger.error('参考视频上传失败', error);
    } finally {
      setIsUploading(false);
    }
  };

  const handleDrop = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
      void handleFileUpload(files[0]);
    }
  }, []);

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
  };

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      void handleFileUpload(files[0]);
    }
    e.target.value = '';
  };

  const removeRefVideo = () => {
    setRefVideoFile(null);
  };

  const formatFileSize = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  // ===== 参考图上传 =====
  const uploadSingleImage = async (
    file: File,
    bucketId: string,
    dataloom: Awaited<ReturnType<typeof getDataloom>>,
  ): Promise<{ imageUrl: string; filePath: string; bucketId: string }> => {
    const result = await dataloom.storage.from(bucketId).uploadFile(file);
    if (result.error) {
      throw result.error;
    }
    const filePath = result.data?.file_path || '';
    const downloadUrl = result.data?.download_url || '';
    return { imageUrl: downloadUrl, filePath, bucketId };
  };

  const handleRefImageUpload = async (
    category: HookTestRefCategory,
    files: FileList | null,
  ) => {
    if (!files || files.length === 0) return;

    const currentTotal = allRefImages.length;
    if (currentTotal >= MAX_HOOK_TEST_REF_IMAGES) {
      toast.error(`参考图最多 ${MAX_HOOK_TEST_REF_IMAGES} 张`);
      return;
    }
    const allowedCount = MAX_HOOK_TEST_REF_IMAGES - currentTotal;

    const validFiles: File[] = [];
    for (let i = 0; i < files.length; i += 1) {
      const file = files[i];
      if (!file.type.startsWith('image/')) {
        toast.error(`${file.name} 不是图片文件，已跳过`);
        continue;
      }
      if (file.size > 10 * 1024 * 1024) {
        toast.error(`${file.name} 超过 10MB，已跳过`);
        continue;
      }
      validFiles.push(file);
    }

    if (validFiles.length === 0) return;

    let filesToUpload: File[] = validFiles;
    let skippedCount = 0;
    if (validFiles.length > allowedCount) {
      filesToUpload = validFiles.slice(0, allowedCount);
      skippedCount = validFiles.length - allowedCount;
    }

    setRefImageUploading(category);
    try {
      const dataloom = await getDataloom();
      const bucketId = await getDefaultBucketId();

      const newImages: LocalRefImage[] = [];
      const currentMaxOrder = refImagesByCategory[category].length;

      for (let i = 0; i < filesToUpload.length; i += 1) {
        const file = filesToUpload[i];
        try {
          const { imageUrl, filePath } = await uploadSingleImage(
            file,
            bucketId,
            dataloom,
          );
          const tempId = `local-${category}-${Date.now()}-${i}`;
          newImages.push({
            id: tempId,
            category,
            imageUrl,
            thumbnailUrl: imageUrl,
            filePath,
            bucketId,
            displayOrder: currentMaxOrder + i,
            label: file.name.replace(/\.[^.]+$/, ''),
            sourceType: 'upload',
            source: 'manual_upload',
            isPersisted: false,
          });
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : '上传失败';
          toast.error(`${file.name} 上传失败：${msg}`);
          logger.error('参考图上传失败', err);
        }
        if (i < filesToUpload.length - 1) {
          await sleep(200);
        }
      }

      if (newImages.length > 0) {
        setRefImagesByCategory((prev) => ({
          ...prev,
          [category]: [...prev[category], ...newImages],
        }));
        if (skippedCount > 0) {
          toast.success(`成功上传 ${newImages.length} 张图片，已超出上限跳过 ${skippedCount} 张`);
        } else {
          toast.success(`成功上传 ${newImages.length} 张图片`);
        }
      }
    } catch (error: unknown) {
      const msg =
        error instanceof Error ? error.message : '上传失败，请重试';
      toast.error(msg);
      logger.error('参考图批量上传失败', error);
    } finally {
      setRefImageUploading(null);
    }
  };

  const triggerImageUpload = (category: HookTestRefCategory) => {
    const input = uploadInputRefs.current[category];
    input?.click();
  };

  const handleImageFileInput =
    (category: HookTestRefCategory) =>
    (e: React.ChangeEvent<HTMLInputElement>) => {
      void handleRefImageUpload(category, e.target.files);
      e.target.value = '';
    };

  // ===== 删除参考图 =====
  const handleDeleteRefImage = async (
    category: HookTestRefCategory,
    imageId: string,
  ) => {
    const isReferenced = referencedImages.some(
      (ref) => ref.imageId === imageId,
    );
    const confirmMsg = isReferenced
      ? '该图片已被脚本引用，删除后引用标记将失效，确定删除吗？'
      : '确定删除这张参考图吗？';

    const confirmed = await showConfirm(confirmMsg);
    if (!confirmed) return;

    setRefImagesByCategory((prev) => ({
      ...prev,
      [category]: prev[category]
        .filter((img) => img.id !== imageId)
        .map((img, idx) => ({ ...img, displayOrder: idx })),
    }));
    toast.success('已删除');
  };

  // ===== 选择模式：切换进入/退出 =====
  const enterSelectMode = () => {
    setSelectedRefImageIds(new Set());
    setRefImageSelectMode(true);
  };

  const exitSelectMode = () => {
    setRefImageSelectMode(false);
    setSelectedRefImageIds(new Set());
  };

  // ===== 选择模式：切换单张选中 =====
  const toggleRefImageSelection = (imageId: string) => {
    setSelectedRefImageIds((prev) => {
      const next = new Set(prev);
      if (next.has(imageId)) {
        next.delete(imageId);
      } else {
        next.add(imageId);
      }
      return next;
    });
  };

  // ===== 选择模式：批量删除 =====
  const handleBatchDeleteSelected = async () => {
    if (selectedRefImageIds.size === 0) return;

    const referencedCount = Array.from(selectedRefImageIds).filter(
      (id: string) => referencedImages.some((ref) => ref.imageId === id),
    ).length;

    const totalSelected = selectedRefImageIds.size;
    let confirmMsg: string;
    if (referencedCount > 0) {
      confirmMsg = `选中的 ${totalSelected} 张图片中有 ${referencedCount} 张被脚本 @引用，删除后引用标记将失效，确定删除吗？`;
    } else {
      confirmMsg = `确定删除选中的 ${totalSelected} 张图片吗？`;
    }

    const confirmed = await showConfirm(confirmMsg);
    if (!confirmed) return;

    // 按分类收集待删除 ID，逐个删除并重排 displayOrder
    const toDeleteByCategory: Record<HookTestRefCategory, string[]> = {
      product: [],
      character: [],
      scene: [],
    };
    for (const id of selectedRefImageIds) {
      const img = allRefImages.find((item) => item.id === id);
      if (img) {
        toDeleteByCategory[img.category].push(id);
      }
    }

    setRefImagesByCategory((prev) => {
      const next = { ...prev };
      for (const cat of HOOK_TEST_REF_CATEGORIES) {
        if (toDeleteByCategory[cat].length > 0) {
          const remaining = prev[cat].filter(
            (img) => !toDeleteByCategory[cat].includes(img.id),
          );
          next[cat] = remaining.map((img, idx) => ({
            ...img,
            displayOrder: idx,
          }));
        }
      }
      return next;
    });

    toast.success(`已删除 ${totalSelected} 张`);
    exitSelectMode();
  };

  // ===== 键盘 Delete/Backspace 删除 =====
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Delete' && e.key !== 'Backspace') return;

      // 如果焦点在可编辑元素内，不触发
      const active = document.activeElement;
      if (active) {
        const tag = active.tagName.toLowerCase();
        if (tag === 'input' || tag === 'textarea') return;
        if ((active as HTMLElement).isContentEditable) return;
      }

      if (refImageSelectMode && selectedRefImageIds.size > 0) {
        e.preventDefault();
        void handleBatchDeleteSelected();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refImageSelectMode, selectedRefImageIds]);

  // ===== 编辑标签 =====
  const startEditLabel = (img: LocalRefImage) => {
    setEditingImageId(img.id);
    setEditingLabel(img.label || '');
  };

  const saveLabel = (category: HookTestRefCategory, imageId: string) => {
    setRefImagesByCategory((prev) => ({
      ...prev,
      [category]: prev[category].map((img) =>
        img.id === imageId ? { ...img, label: editingLabel } : img,
      ),
    }));
    setEditingImageId(null);
    setEditingLabel('');
  };

  // ===== 产品图库选择 =====
  const openProductPicker = () => {
    setProductPickerKeyword('');
    setProductPickerPage(1);
    setSelectedProductForPicker(null);
    setPickerSelectedImageUrls(new Set());

    // 预勾选已存在的产品类参考图
    const existing = new Set<string>();
    refImagesByCategory.product.forEach((img: LocalRefImage) => {
      existing.add(img.imageUrl);
    });
    setPickerSelectedImageUrls(existing);
    setProductPickerOpen(true);
  };

  const closeProductPicker = () => {
    setProductPickerOpen(false);
    setSelectedProductForPicker(null);
    setPickerSelectedImageUrls(new Set());
  };

  const pickProductForPicker = (product: Product) => {
    setSelectedProductForPicker(product);
    // 默认勾选产品已有全部图片
    const imageItems = getProductImages(product);
    const newSelected = new Set(pickerSelectedImageUrls);
    imageItems.forEach((item: { url: string }) => {
      // 已存在的保持勾选
    });
    setPickerSelectedImageUrls(newSelected);
  };

  const getProductImages = (product: Product): { url: string; filePath?: string; bucketId?: string }[] => {
    return (product.refImages ?? []).map((url: string) => ({ url }));
  };

  const togglePickerImage = (url: string) => {
    const next = new Set(pickerSelectedImageUrls);
    if (next.has(url)) {
      next.delete(url);
    } else {
      next.add(url);
    }
    setPickerSelectedImageUrls(next);
  };

  const isImageAlreadyAdded = (url: string): boolean => {
    return refImagesByCategory.product.some((img: LocalRefImage) => img.imageUrl === url);
  };

  const confirmProductPicker = () => {
    if (!selectedProductForPicker) {
      toast.error('请先选择产品');
      return;
    }
    const currentTotal = allRefImages.length;
    if (currentTotal >= MAX_HOOK_TEST_REF_IMAGES) {
      toast.error(`参考图最多 ${MAX_HOOK_TEST_REF_IMAGES} 张`);
      return;
    }
    const allowedCount = MAX_HOOK_TEST_REF_IMAGES - currentTotal;
    const productImages = getProductImages(selectedProductForPicker);
    const existingUrls = new Set(
      refImagesByCategory.product.map((img: LocalRefImage) => img.imageUrl),
    );
    const candidates: LocalRefImage[] = [];
    let nextOrder = refImagesByCategory.product.length;
    productImages.forEach((item) => {
      if (pickerSelectedImageUrls.has(item.url) && !existingUrls.has(item.url)) {
        candidates.push({
          id: `product-lib-${selectedProductForPicker.code}-${nextOrder}`,
          category: 'product',
          imageUrl: item.url,
          thumbnailUrl: item.url,
          filePath: item.filePath,
          bucketId: item.bucketId,
          displayOrder: nextOrder,
          sourceType: 'product_library',
          sourceRefId: selectedProductForPicker.code,
          source: 'product',
          sourceRef: selectedProductForPicker.id,
          label: `${selectedProductForPicker.name} - 产品图`,
          selected: true,
          isPersisted: false,
        });
        nextOrder += 1;
      }
    });
    if (candidates.length === 0) {
      toast.warning('没有新增图片');
      closeProductPicker();
      return;
    }
    const newImages: LocalRefImage[] = candidates.slice(0, allowedCount);
    const skippedCount = candidates.length - newImages.length;
    setRefImagesByCategory((prev) => ({
      ...prev,
      product: [...prev.product, ...newImages],
    }));
    if (skippedCount > 0) {
      toast.success(`已添加 ${newImages.length} 张产品参考图，已超出上限跳过 ${skippedCount} 张`);
    } else {
      toast.success(`已添加 ${newImages.length} 张产品参考图`);
    }
    closeProductPicker();
  };

  // ===== 人物图库选择 =====
  const openCharacterPicker = () => {
    setCharacterPickerPage(1);
    setCharacterPickerKeyword('');
    setSelectedCharacterForPicker(null);
    setPickerSelectedViews(new Set());
    setCharacterPickerOpen(true);
  };

  const closeCharacterPicker = () => {
    setCharacterPickerOpen(false);
    setSelectedCharacterForPicker(null);
    setPickerSelectedViews(new Set());
  };

  const pickCharacterForPicker = (character: Character) => {
    setSelectedCharacterForPicker(character);
    setPickerSelectedViews(new Set());
  };

  const togglePickerView = (view: CharacterViewKey) => {
    const next = new Set(pickerSelectedViews);
    if (next.has(view)) {
      next.delete(view);
    } else {
      next.add(view);
    }
    setPickerSelectedViews(next);
  };

  const getCharacterImageMap = (character: Character): Partial<Record<CharacterViewKey, string>> => {
    const map: Partial<Record<CharacterViewKey, string>> = {};
    if (character.avatar) map.avatar = character.avatar;
    if (character.frontImageUrl) map.front = character.frontImageUrl;
    if (character.sideImageUrl) map.side = character.sideImageUrl;
    if (character.backImageUrl) map.back = character.backImageUrl;
    if (character.threeViewImageUrl) map.three_view = character.threeViewImageUrl;
    return map;
  };

  const isCharacterViewAlreadyAdded = (character: Character, view: CharacterViewKey): boolean => {
    const urlMap = getCharacterImageMap(character);
    const url = urlMap[view];
    if (!url) return false;
    return refImagesByCategory.character.some((img: LocalRefImage) => img.imageUrl === url);
  };

  const confirmCharacterPicker = () => {
    if (!selectedCharacterForPicker) {
      toast.error('请先选择人物');
      return;
    }
    if (pickerSelectedViews.size === 0) {
      toast.error('请至少选择一个视角');
      return;
    }
    const currentTotal = allRefImages.length;
    if (currentTotal >= MAX_HOOK_TEST_REF_IMAGES) {
      toast.error(`参考图最多 ${MAX_HOOK_TEST_REF_IMAGES} 张`);
      return;
    }
    const allowedCount = MAX_HOOK_TEST_REF_IMAGES - currentTotal;
    const charImages = getCharacterImageMap(selectedCharacterForPicker);
    const existingUrls = new Set(
      refImagesByCategory.character.map((img: LocalRefImage) => img.imageUrl),
    );
    const candidates: LocalRefImage[] = [];
    let nextOrder = refImagesByCategory.character.length;
    pickerSelectedViews.forEach((view: CharacterViewKey) => {
      const url = charImages[view];
      if (url && !existingUrls.has(url)) {
        candidates.push({
          id: `character-lib-${selectedCharacterForPicker.id}-${view}`,
          category: 'character',
          imageUrl: url,
          thumbnailUrl: url,
          displayOrder: nextOrder,
          sourceType: 'character_library',
          sourceRefId: selectedCharacterForPicker.id,
          source: 'character',
          sourceRef: selectedCharacterForPicker.id,
          label: `${selectedCharacterForPicker.name} - ${CHARACTER_VIEW_LABELS[view]}`,
          isPersisted: false,
        });
        nextOrder += 1;
      }
    });
    if (candidates.length === 0) {
      toast.warning('没有新增图片');
      closeCharacterPicker();
      return;
    }
    const newImages: LocalRefImage[] = candidates.slice(0, allowedCount);
    const skippedCount = candidates.length - newImages.length;
    setRefImagesByCategory((prev) => ({
      ...prev,
      character: [...prev.character, ...newImages],
    }));
    if (skippedCount > 0) {
      toast.success(`已添加 ${newImages.length} 张人物参考图，已超出上限跳过 ${skippedCount} 张`);
    } else {
      toast.success(`已添加 ${newImages.length} 张人物参考图`);
    }
    closeCharacterPicker();
  };

  // ===== 排序（上下移动） =====
  const moveRefImage = (
    category: HookTestRefCategory,
    imageId: string,
    direction: 'up' | 'down',
  ) => {
    setRefImagesByCategory((prev) => {
      const list = [...prev[category]];
      const idx = list.findIndex((img) => img.id === imageId);
      if (idx === -1) return prev;
      if (direction === 'up' && idx === 0) return prev;
      if (direction === 'down' && idx === list.length - 1) return prev;

      const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
      const [moved] = list.splice(idx, 1);
      list.splice(targetIdx, 0, moved);

      const reindexed = list.map((img, i) => ({ ...img, displayOrder: i }));
      return { ...prev, [category]: reindexed };
    });
  };

  // ===== @ 引用浮层 =====
  const handleTextareaKeyDown = (
    e: React.KeyboardEvent<HTMLTextAreaElement>,
  ) => {
    if (e.key === '@') {
      setTimeout(() => {
        const ta = textareaRef.current;
        if (!ta) return;
        const pos = ta.selectionStart;
        setAtInsertPos(pos);
        setShowAtPicker(true);
      }, 0);
    } else if (e.key === 'Escape' && showAtPicker) {
      setShowAtPicker(false);
    }
  };

  const handleTextareaClick = () => {
    if (showAtPicker) {
      setShowAtPicker(false);
    }
  };

  const insertAtReference = (img: LocalRefImage, globalIdx: number) => {
    const ta = textareaRef.current;
    if (!ta) return;

    const refTag = `@图${globalIdx + 1}`;
    const atPos = atInsertPos - 1;
    const before = prompt.slice(0, atPos);
    const after = prompt.slice(atInsertPos);
    const newPrompt = before + refTag + after;
    setPrompt(newPrompt);

    setTimeout(() => {
      const newPos = atPos + refTag.length;
      ta.focus();
      ta.setSelectionRange(newPos, newPos);
    }, 0);

    setShowAtPicker(false);
  };

  const scrollToCategory = (category: HookTestRefCategory) => {
    setActiveRefCategory(category);
    const refSection = document.getElementById('ref-images-section');
    if (refSection) {
      refSection.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  };

  // ===== Hook 测试任务列表 =====
  const {
    data: hookTestsData,
    isLoading: hookTestsLoading,
  } = useQuery({
    queryKey: ['hook-tests'],
    queryFn: () => getHookTests({ page: 1, pageSize: 20 }),
    staleTime: 30_000,
  });
  const hookTestList: HookTest[] = hookTestsData?.items ?? [];

  const deleteHookMutation = useMutation({
    mutationFn: (id: string) => deleteHookTest(id),
    retry: false,
    onSuccess: () => {
      toast.success('删除成功');
      void queryClient.invalidateQueries({ queryKey: ['hook-tests'] });
    },
    onError: (error: unknown) => {
      logger.error('删除测试任务失败', error);
      toast.error(getApiErrorMessage(error, '删除失败'));
    },
  });

  const handleDeleteHookTest = async (id: string) => {
    if (
      await showConfirm(
        '仅删除该测试任务及其子步骤、变体记录，已生成的图片、视频任务保留，相关引用将置空，此操作不可撤销。',
      )
    ) {
      deleteHookMutation.mutate(id);
    }
  };

  // ===== 提交生成 =====
  const createMutation = useMutation({
    mutationFn: (body: CreateVideoTaskRequest) =>
      createVideoTask(body),
    retry: false,
    onSuccess: () => {
      toast.success('视频任务已提交，正在生成中...');
      setPrompt('');
      void queryClient.invalidateQueries({ queryKey: ['video-tasks'] });
    },
    onError: (error: unknown) => {
      const errMsg =
        (error as { response?: { data?: { error?: { message?: string } } } })
          ?.response?.data?.error?.message || '创建失败，请重试';
      toast.error(errMsg);
      logger.error('创建视频任务失败', error);
    },
  });

  const handleGenerate = () => {
    if (!productId) {
      toast.error('请选择产品');
      return;
    }
    if (!prompt.trim()) {
      toast.error('请输入视频描述或脚本内容');
      return;
    }
    if (!modelValue) {
      toast.error('请选择模型');
      return;
    }

    const [providerId, ...modelParts] = modelValue.split(':');
    const model = modelParts.join(':');
    if (!providerId || !model) {
      toast.error('模型选择无效');
      return;
    }

    const durNum = Number(duration);
    if (Number.isNaN(durNum) || durNum <= 0) {
      toast.error('请输入有效的时长');
      return;
    }

    const referenceVideos: string[] = [];
    if (refVideoFile?.filePath) {
      referenceVideos.push(refVideoFile.filePath);
    }

    const referenceImagesWithMeta = allRefImages.map((img) => ({
      fileId: img.imageUrl,
      localUrl: img.imageUrl,
      category: img.category,
      label: img.label,
      note: img.note,
      refIndex: img.displayOrder + 1,
      sourceType: img.sourceType ?? 'upload',
      sourceRefId: img.sourceRefId,
    }));

    const assetCheck = validateReferenceAssets({
      referenceImages: referenceImagesWithMeta.map((m) => m.localUrl),
      referenceVideos,
    });
    if (!assetCheck.valid) {
      toast.error(`素材校验不通过：${assetCheck.errors.join('；')}`);
      return;
    }

    createMutation.mutate({
      productId,
      model,
      providerConfigId: providerId !== 'unconfigured' ? providerId : undefined,
      prompt: prompt.trim(),
      referenceImages: referenceImagesWithMeta.map((m) => m.localUrl),
      referenceImageMeta: referenceImagesWithMeta,
      referenceVideos,
      duration: String(durNum),
      resolution,
      aspectRatio,
      source: 'hook_test',
      aiTaskType: 'hook_test_video_generation',
    });
  };

  // ===== 分类下的图片数量 =====
  const categoryCounts = useMemo(() => {
    const counts: Record<HookTestRefCategory, number> = {
      product: 0,
      character: 0,
      scene: 0,
    };
    for (const cat of HOOK_TEST_REF_CATEGORIES) {
      counts[cat] = refImagesByCategory[cat].length;
    }
    return counts;
  }, [refImagesByCategory]);

  // ===== 渲染：单张参考图卡片 =====
  const renderRefImageCard = (
    img: LocalRefImage,
    category: HookTestRefCategory,
    index: number,
    showSelect: boolean = false,
  ) => {
    const isEditing = editingImageId === img.id;
    const globalIdx = allRefImages.findIndex((i) => i.id === img.id);
    const refNumber = globalIdx >= 0 ? globalIdx + 1 : index + 1;
    const totalInCat = refImagesByCategory[category].length;
    const isSelectModeSelected = refImageSelectMode && selectedRefImageIds.has(img.id);

    const handleCardClick = () => {
      if (refImageSelectMode) {
        toggleRefImageSelection(img.id);
      } else if (showSelect) {
        toggleProductImage(img.id);
      }
    };

    const handleDeleteClick = (e: React.MouseEvent) => {
      e.stopPropagation();
      if (refImageSelectMode) {
        // 选择模式下点击单张删除按钮也只删这一张，但保持选择模式
        void handleDeleteRefImage(category, img.id);
        setSelectedRefImageIds((prev) => {
          const next = new Set(prev);
          next.delete(img.id);
          return next;
        });
      } else {
        void handleDeleteRefImage(category, img.id);
      }
    };

    return (
      <div
        key={img.id}
        onClick={handleCardClick}
        className={`relative group rounded-md overflow-hidden border-2 transition-all cursor-pointer ${
          isSelectModeSelected
            ? 'border-primary ring-2 ring-primary/20'
            : showSelect && img.selected
              ? 'border-primary ring-2 ring-primary/20'
              : 'border-border hover:border-muted-foreground/30'
        }`}
      >
        {(showSelect || refImageSelectMode) ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleCardClick();
            }}
            className="block w-full"
            aria-label={
              isSelectModeSelected || img.selected
                ? `取消选择参考图 ${refNumber}`
                : `选择参考图 ${refNumber}`
            }
          >
            <Image
              src={img.imageUrl}
              alt={img.label || `参考图 ${refNumber}`}
              className="w-full aspect-square object-cover"
              width={120}
              height={120}
            />
          </button>
        ) : (
          <Image
            src={img.imageUrl}
            alt={img.label || `参考图 ${refNumber}`}
            className="w-full aspect-square object-cover"
            width={120}
            height={120}
          />
        )}

        <div className="absolute top-1 left-1 px-1.5 py-0.5 bg-black/70 text-white text-[10px] font-mono rounded-sm">
          #{refNumber}
        </div>

        {img.sourceType && img.sourceType !== 'upload' && !refImageSelectMode && (
          <div className="absolute top-1 right-1 px-1.5 py-0.5 bg-black/50 text-white text-[9px] rounded-sm backdrop-blur-sm">
            {img.sourceType === 'product_library' ? '产品库' : img.sourceType === 'character_library' ? '人物库' : '本地上传'}
          </div>
        )}

        {(isSelectModeSelected || (showSelect && img.selected)) && (
          <div className="absolute top-1 right-1 w-5 h-5 bg-primary text-primary-foreground rounded-full flex items-center justify-center">
            <Check className="w-3 h-3" />
          </div>
        )}

        {refImageSelectMode && (
          <div className="absolute top-1 left-7 right-1 flex justify-end gap-1">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  size="icon"
                  variant="destructive"
                  className="h-6 w-6"
                  onClick={handleDeleteClick}
                  aria-label="删除图片"
                >
                  <Trash2 className="w-3 h-3" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>删除</TooltipContent>
            </Tooltip>
          </div>
        )}

        {!showSelect && !refImageSelectMode && (
          <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col justify-between p-1">
            <div className="flex justify-end gap-1">
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    size="icon"
                    variant="secondary"
                    className="h-6 w-6"
                    onClick={() => startEditLabel(img)}
                    aria-label="编辑标签"
                  >
                    <Pencil className="w-3 h-3" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>编辑标签</TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    size="icon"
                    variant="destructive"
                    className="h-6 w-6"
                    onClick={() => handleDeleteRefImage(category, img.id)}
                    aria-label="删除图片"
                  >
                    <Trash2 className="w-3 h-3" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>删除</TooltipContent>
              </Tooltip>
            </div>
            <div className="flex justify-center gap-1">
              <Button
                type="button"
                size="icon"
                variant="secondary"
                className="h-6 w-6"
                onClick={() => moveRefImage(category, img.id, 'up')}
                disabled={index === 0}
                aria-label="上移"
              >
                <ChevronUp className="w-3 h-3" />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="secondary"
                className="h-6 w-6"
                onClick={() => moveRefImage(category, img.id, 'down')}
                disabled={index === totalInCat - 1}
                aria-label="下移"
              >
                <ChevronDown className="w-3 h-3" />
              </Button>
            </div>
          </div>
        )}

        {isEditing && (
          <div className="absolute bottom-0 left-0 right-0 p-1 bg-background border-t border-border">
            <Input
              value={editingLabel}
              onChange={(e) => setEditingLabel(e.target.value)}
              onKeyDown={(e: React.KeyboardEvent<HTMLInputElement>) => {
                if (e.key === 'Enter') {
                  saveLabel(category, img.id);
                } else if (e.key === 'Escape') {
                  setEditingImageId(null);
                  setEditingLabel('');
                }
              }}
              onBlur={() => saveLabel(category, img.id)}
              className="h-7 text-xs"
              autoFocus
            />
          </div>
        )}

        {img.label && !isEditing && !showSelect && (
          <div className="px-1.5 py-1 bg-muted/80 text-xs truncate">
            {img.label}
          </div>
        )}
      </div>
    );
  };

  // ===== 渲染：@ 选择浮层 =====
  const renderAtPicker = () => {
    if (!showAtPicker) return null;

    const categoryImages = refImagesByCategory[atPickerCategory];
    const sortedImages = [...categoryImages].sort(
      (a, b) => a.displayOrder - b.displayOrder,
    );

    return (
      <div
        className="absolute z-50 w-80 left-0 top-0 -translate-y-full mb-2 border border-border bg-background rounded-md shadow-lg p-2"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-2 px-1">
          <span className="text-xs font-medium text-muted-foreground">
            选择参考图插入
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-6 w-6"
            onClick={() => setShowAtPicker(false)}
            aria-label="关闭"
          >
            <X className="w-3 h-3" />
          </Button>
        </div>
        <Tabs
          value={atPickerCategory}
          onValueChange={(val) =>
            setAtPickerCategory(val as HookTestRefCategory)
          }
          className="gap-1"
        >
          <TabsList className="w-full h-8">
            {HOOK_TEST_REF_CATEGORIES.map((cat) => (
              <TabsTrigger
                key={cat}
                value={cat}
                className="text-xs px-1.5 py-0.5"
              >
                {HOOK_TEST_REF_CATEGORY_LABELS[cat]}
                <span className="ml-1 text-[10px] text-muted-foreground">
                  ({categoryCounts[cat]})
                </span>
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <div className="mt-2 max-h-48 overflow-y-auto">
          {sortedImages.length === 0 && (
            <div className="text-center py-6 text-xs text-muted-foreground">
              该分类暂无参考图
            </div>
          )}
          <div className="grid grid-cols-4 gap-1.5">
            {sortedImages.map((img, idx) => {
              const globalIdx = allRefImages.findIndex(
                (i) => i.id === img.id,
              );
              const refNumber = globalIdx >= 0 ? globalIdx + 1 : idx + 1;
              return (
                <button
                  key={img.id}
                  type="button"
                  className="relative rounded-md overflow-hidden border border-border hover:border-primary transition-colors"
                  onClick={() => insertAtReference(img, globalIdx)}
                  aria-label={`插入 @图${refNumber}`}
                >
                  <Image
                    src={img.imageUrl}
                    alt={img.label || `图${refNumber}`}
                    className="w-full aspect-square object-cover"
                    width={60}
                    height={60}
                  />
                  <div className="absolute top-0.5 left-0.5 px-1 py-0 bg-black/60 text-white text-[9px] font-mono rounded-sm">
                    {refNumber}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="p-6 md:p-8 space-y-6">
      <PageHeader
        title="脚本测试"
        description="选择产品与参考图（支持分类管理），输入脚本描述（支持 @ 引用参考图），一键生成营销视频"
      />

      <Card className="shadow-sm border border-border">
        <CardHeader className="pb-4">
          <CardTitle className="text-xl font-semibold flex items-center gap-2">
            <Sparkles className="w-5 h-5" />
            生成参数
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* 左栏 */}
            <div className="lg:col-span-3 space-y-4" id="ref-images-section">
              <div className="space-y-2">
                <Label className="text-sm font-medium">
                  产品选择
                  <span className="text-destructive ml-1">*</span>
                </Label>
                <Select value={productId} onValueChange={handleProductChange}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="选择产品..." />
                  </SelectTrigger>
                  <SelectContent>
                    <div className="p-2 border-b border-border">
                      <Input
                        placeholder="搜索产品..."
                        value={productKeyword}
                        onChange={(e) => setProductKeyword(e.target.value)}
                        className="text-sm"
                      />
                    </div>
                    <div className="max-h-64 overflow-y-auto">
                      {productsLoading && (
                        <div className="px-3 py-2 text-sm text-muted-foreground">
                          加载中...
                        </div>
                      )}
                      {!productsLoading && products.length === 0 && (
                        <div className="px-3 py-2 text-sm text-muted-foreground">
                          无匹配产品
                        </div>
                      )}
                      {products.map((p: Product) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.name} ({p.code})
                        </SelectItem>
                      ))}
                    </div>
                  </SelectContent>
                </Select>
              </div>

              {/* 参考图分类管理 */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-sm font-medium">参考图管理</Label>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground">
                      共 {allRefImages.length}/{MAX_HOOK_TEST_REF_IMAGES} 张
                    </span>
                    {refImageSelectMode ? (
                      <>
                        <span className="text-xs text-muted-foreground">
                          已选 {selectedRefImageIds.size} 张
                        </span>
                        <Button
                          type="button"
                          variant="destructive"
                          size="sm"
                          className="h-6 text-xs px-2"
                          onClick={handleBatchDeleteSelected}
                          disabled={selectedRefImageIds.size === 0}
                        >
                          <Trash2 className="w-3 h-3 mr-1" />
                          删除选中
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-6 text-xs px-2"
                          onClick={exitSelectMode}
                        >
                          完成
                        </Button>
                      </>
                    ) : (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        className="h-6 text-xs px-2"
                        onClick={enterSelectMode}
                        disabled={allRefImages.length === 0}
                      >
                        选择
                      </Button>
                    )}
                  </div>
                </div>
                <Tabs
                  value={activeRefCategory}
                  onValueChange={(val) =>
                    setActiveRefCategory(val as HookTestRefCategory)
                  }
                  className="gap-2"
                >
                  <TabsList className="w-full flex-wrap h-auto p-1">
                    {HOOK_TEST_REF_CATEGORIES.map((cat) => {
                      const IconComp = CATEGORY_ICONS[cat];
                      return (
                        <TabsTrigger
                          key={cat}
                          value={cat}
                          className="text-xs px-2 py-1 gap-1 flex-1 min-w-fit"
                        >
                          <IconComp className="w-3 h-3" />
                          <span className="hidden sm:inline">
                            {HOOK_TEST_REF_CATEGORY_LABELS[cat]}
                          </span>
                          <span className="text-[10px] text-muted-foreground">
                            ({categoryCounts[cat]})
                          </span>
                        </TabsTrigger>
                      );
                    })}
                  </TabsList>

                  {HOOK_TEST_REF_CATEGORIES.map((cat) => {
                    const images = [...refImagesByCategory[cat]].sort(
                      (a, b) => a.displayOrder - b.displayOrder,
                    );
                    const isProductCat = cat === 'product';
                    const isCharacterCat = cat === 'character';

                    return (
                      <TabsContent key={cat} value={cat} className="mt-2">
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-xs text-muted-foreground">
                            {HOOK_TEST_REF_CATEGORY_LABELS[cat]}
                          </span>
                          <div className="flex items-center gap-1.5">
                            {isProductCat && (
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                className="h-7 text-xs"
                                onClick={openProductPicker}
                              >
                                <Package className="w-3 h-3 mr-1" />
                                从产品库选
                              </Button>
                            )}
                            {isCharacterCat && (
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                className="h-7 text-xs"
                                onClick={openCharacterPicker}
                              >
                                <User className="w-3 h-3 mr-1" />
                                从人物库选
                              </Button>
                            )}
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-7 text-xs"
                              onClick={() => triggerImageUpload(cat)}
                              disabled={refImageUploading === cat}
                            >
                              {refImageUploading === cat ? (
                                <>
                                  <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                                  上传中...
                                </>
                              ) : (
                                <>
                                  <ImagePlus className="w-3 h-3 mr-1" />
                                  上传图片
                                </>
                              )}
                            </Button>
                          </div>
                          <input
                            ref={(el) => {
                              uploadInputRefs.current[cat] = el;
                            }}
                            type="file"
                            accept="image/*"
                            multiple
                            className="hidden"
                            onChange={handleImageFileInput(cat)}
                          />
                        </div>

                        {isProductCat && !selectedProduct && (
                          <div className="text-sm text-muted-foreground border border-dashed border-border rounded-md p-4 text-center">
                            <Package className="w-8 h-8 mx-auto mb-2 opacity-40" />
                            请先选择产品
                          </div>
                        )}

                        {isCharacterCat && images.length === 0 && (
                          <div className="text-sm text-muted-foreground border border-dashed border-border rounded-md p-4 text-center space-y-2">
                            <User className="w-8 h-8 mx-auto opacity-40" />
                            <p className="text-xs">
                              人物图将在脚本生成时自动创建
                            </p>
                            <p className="text-[10px] text-muted-foreground/70">
                              也可手动上传参考图
                            </p>
                          </div>
                        )}

                        {images.length > 0 && (
                          <div className="grid grid-cols-3 gap-2 max-h-64 overflow-y-auto p-1">
                             {images.map((img, idx) =>
                              renderRefImageCard(img, cat, idx, isProductCat || refImageSelectMode),
                            )}
                          </div>
                        )}

                        {!isProductCat &&
                          !isCharacterCat &&
                          images.length === 0 && (
                            <div className="text-sm text-muted-foreground border border-dashed border-border rounded-md p-4 text-center">
                              <ImagePlus className="w-8 h-8 mx-auto mb-2 opacity-40" />
                              <p className="text-xs">点击上方按钮上传参考图</p>
                            </div>
                          )}

                        {isProductCat && images.length > 0 && (
                          <p className="text-[10px] text-muted-foreground mt-2">
                            已选 {selectedProductImageUrls.length} 张带入生成
                          </p>
                        )}
                      </TabsContent>
                    );
                  })}
                </Tabs>
              </div>

              {/* 参考视频上传 */}
              <div className="space-y-2">
                <Label className="text-sm font-medium">
                  参考视频
                  <span className="text-muted-foreground ml-1 text-xs font-normal">
                    （可选）
                  </span>
                </Label>
                {!refVideoFile && (
                  <div
                    onDrop={handleDrop}
                    onDragOver={handleDragOver}
                    onDragEnter={handleDragEnter}
                    onDragLeave={handleDragLeave}
                    onClick={() => {
                      const input =
                        document.getElementById('ref-video-input');
                      input?.click();
                    }}
                    className={`border-2 border-dashed rounded-md p-4 text-center cursor-pointer transition-all ${
                      dragActive
                        ? 'border-primary bg-muted'
                        : 'border-border hover:border-muted-foreground/50 hover:bg-muted/50'
                    }`}
                  >
                    <input
                      id="ref-video-input"
                      type="file"
                      accept="video/*"
                      className="hidden"
                      onChange={handleFileInput}
                    />
                    {isUploading ? (
                      <div className="flex flex-col items-center gap-2 py-2">
                        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
                        <span className="text-xs text-muted-foreground">
                          上传中...
                        </span>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center gap-1 py-2">
                        <Upload className="w-5 h-5 text-muted-foreground" />
                        <span className="text-xs text-muted-foreground">
                          拖拽或点击上传参考视频
                        </span>
                        <span className="text-[10px] text-muted-foreground/70">
                          支持 MP4 / MOV 等格式，最大 200MB
                        </span>
                      </div>
                    )}
                  </div>
                )}
                {refVideoFile && (
                  <div className="flex items-center gap-2 p-2 border border-border rounded-md bg-muted/30">
                    <FileVideo className="w-5 h-5 text-muted-foreground flex-shrink-0" />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium truncate">
                        {refVideoFile.name}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {formatFileSize(refVideoFile.size)}
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      onClick={removeRefVideo}
                      aria-label="删除参考视频"
                    >
                      <X className="w-4 h-4" />
                    </Button>
                  </div>
                )}
              </div>
            </div>

            {/* 中栏 */}
            <div className="lg:col-span-6 flex flex-col">
              <div className="flex items-center justify-between mb-2">
                <Label className="text-sm font-medium">
                  视频描述 / 脚本
                  <span className="text-destructive ml-1">*</span>
                </Label>
                <div className="flex items-center gap-1 text-xs text-muted-foreground">
                  <AtSign className="w-3 h-3" />
                  <span>输入 @ 可插入参考图引用</span>
                </div>
              </div>

              {referencedImages.length > 0 && (
                <div className="mb-2 flex items-center gap-2 overflow-x-auto pb-1">
                  <span className="text-xs text-muted-foreground flex-shrink-0">
                    已引用：
                  </span>
                  <div className="flex gap-1.5">
                    {referencedImages.map((ref) => {
                      const IconComp = CATEGORY_ICONS[ref.category];
                      return (
                        <button
                          key={ref.refIndex}
                          type="button"
                          onClick={() => scrollToCategory(ref.category)}
                          className="flex-shrink-0 flex items-center gap-1.5 px-2 py-1 rounded-md border border-border bg-muted/30 hover:bg-muted transition-colors"
                          aria-label={`跳转到 ${HOOK_TEST_REF_CATEGORY_LABELS[ref.category]}`}
                        >
                          <div className="relative w-6 h-6 rounded overflow-hidden">
                            <Image
                              src={ref.imageUrl}
                              alt={ref.label || `图${ref.refIndex}`}
                              className="w-full h-full object-cover"
                              width={24}
                              height={24}
                            />
                          </div>
                          <span className="text-xs font-mono font-medium">
                            图{ref.refIndex}
                          </span>
                          <Badge
                            variant="secondary"
                            className="text-[9px] h-4 px-1 flex items-center gap-0.5"
                          >
                            <IconComp className="w-2.5 h-2.5" />
                            <span className="hidden sm:inline">
                              {HOOK_TEST_REF_CATEGORY_LABELS[ref.category]}
                            </span>
                          </Badge>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="relative flex-1">
                {renderAtPicker()}
                <Textarea
                  ref={textareaRef}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  onKeyDown={handleTextareaKeyDown}
                  onClick={handleTextareaClick}
                  placeholder="输入视频描述，或直接粘贴脚本内容... 输入 @ 可插入参考图引用"
                  className="flex-1 min-h-[220px] resize-none text-sm leading-relaxed"
                />
              </div>

              <div className="mt-2 text-xs text-muted-foreground flex items-center justify-between">
                <span>提示：输入 @ 可在光标位置插入参考图引用</span>
                <span>{prompt.length} 字</span>
              </div>
            </div>

            {/* 右栏 */}
            <div className="lg:col-span-3 space-y-4">
              <div className="space-y-2">
                <Label className="text-sm font-medium">
                  生成模型
                  <span className="text-destructive ml-1">*</span>
                </Label>
                <Select
                  value={modelValue}
                  onValueChange={setModelValue}
                  disabled={modelOptions.length === 0 && !modelsLoading}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue
                      placeholder={
                        modelsLoading
                          ? '加载模型中...'
                          : modelOptions.length === 0
                            ? '暂无可用模型，请先在模型配置中设置'
                            : '请选择模型'
                      }
                    >
                      {modelOptions.find((o) => o.value === modelValue)
                        ?.displayName ||
                        modelOptions.find((o) => o.value === modelValue)
                          ?.model ||
                        ''}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {modelOptions.length === 0 && !modelsLoading && (
                      <div className="px-3 py-2 text-sm text-muted-foreground">
                        暂无可用模型，请前往「模型配置」页面设置
                      </div>
                    )}
                    {modelOptions.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        <div className="flex flex-col gap-0.5 py-0.5">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-medium">
                              {opt.displayName || opt.model}
                            </span>
                            {opt.isPrimary && (
                              <Badge
                                variant="secondary"
                                className="text-[10px] h-4 px-1.5"
                              >
                                主模型
                              </Badge>
                            )}
                          </div>
                          <div className="flex items-center gap-2 text-xs text-muted-foreground font-mono">
                            <span>{opt.providerName || opt.providerId}</span>
                            <span className="text-border">·</span>
                            <span>{opt.modelId}</span>
                          </div>
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label className="text-sm font-medium">分辨率</Label>
                <ToggleGroup
                  type="single"
                  value={resolution}
                  onValueChange={(val) => val && setResolution(val)}
                  className="justify-start"
                >
                  {RESOLUTION_OPTIONS.map((r) => (
                    <ToggleGroupItem
                      key={r}
                      value={r}
                      className="flex-1 data-[state=on]:bg-primary data-[state=on]:text-primary-foreground"
                    >
                      {r.toUpperCase()}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </div>

              <div className="space-y-2">
                <Label className="text-sm font-medium">画幅比例</Label>
                <Select value={aspectRatio} onValueChange={setAspectRatio}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ASPECT_RATIOS.map((r) => (
                      <SelectItem key={r} value={r}>
                        {r}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label className="text-sm font-medium">
                  时长（秒）
                  <span className="ml-1 text-xs text-muted-foreground">
                    支持 0-30 秒
                  </span>
                </Label>
                <Input
                  type="number"
                  min={0}
                  max={30}
                  step={1}
                  value={duration}
                  onChange={(e) => setDuration(e.target.value)}
                  onBlur={() => {
                    const val = Number(duration);
                    if (Number.isNaN(val)) {
                      setDuration('30');
                    } else if (val < 0) {
                      setDuration('0');
                      toast.warning('最短支持 0 秒，已自动调整');
                    } else if (val > 30) {
                      setDuration('30');
                      toast.warning('最长支持 30 秒，已自动调整');
                    }
                  }}
                  placeholder="输入 0-30 之间的整数"
                />
              </div>

              <div className="pt-2">
                <Button
                  type="button"
                  className="w-full h-11 text-base"
                  onClick={handleGenerate}
                  disabled={createMutation.isPending || isUploading}
                >
                  {createMutation.isPending ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      提交中...
                    </>
                  ) : (
                    <>
                      <Video className="w-4 h-4 mr-2" />
                      生成视频
                    </>
                  )}
                </Button>
                <p className="text-xs text-muted-foreground mt-2 text-center">
                  生成需数分钟，请耐心等待
                </p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Hook 测试任务历史 */}
      <Card className="shadow-sm border border-border">
        <CardHeader className="pb-2">
          <CardTitle className="text-xl font-semibold flex items-center gap-2">
            <History className="w-5 h-5" />
            测试任务历史
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-2">
          {hookTestsLoading && hookTestList.length === 0 && (
            <div className="text-center py-8 text-sm text-muted-foreground">
              <Loader2 className="w-5 h-5 mx-auto mb-2 animate-spin" />
              加载中...
            </div>
          )}
          {!hookTestsLoading && hookTestList.length === 0 && (
            <div className="text-center py-8 text-sm text-muted-foreground">
              暂无测试任务
            </div>
          )}
          {hookTestList.length > 0 && (
            <div className="space-y-2">
              {hookTestList.map((item: HookTest) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 p-3 rounded-lg border border-border hover:bg-muted/30 transition-colors group"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <Badge variant="secondary" className="text-[10px]">
                        {item.hookType}
                      </Badge>
                      <Badge variant="outline" className="text-[10px]">
                        {item.market.toUpperCase()}
                      </Badge>
                      <span className="text-xs text-muted-foreground">
                        {item.variantsCount} 变体 / {item.clipDuration}s
                      </span>
                    </div>
                    <p className="text-sm font-medium truncate">
                      {item.productName}
                    </p>
                    <p className="text-xs text-muted-foreground font-mono mt-0.5">
                      {new Date(item.createdAt).toLocaleString('zh-CN', {
                        month: '2-digit',
                        day: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <Badge
                      variant={
                        item.status === 'succeeded'
                          ? 'success'
                          : item.status === 'failed'
                            ? 'destructive'
                            : 'secondary'
                      }
                      className="text-[10px]"
                    >
                      {item.status === 'succeeded'
                        ? '已完成'
                        : item.status === 'failed'
                          ? '失败'
                          : '进行中'}
                    </Badge>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      aria-label="删除测试任务"
                      onClick={() => handleDeleteHookTest(item.id)}
                      disabled={deleteHookMutation.isPending}
                    >
                      <Trash2 className="w-4 h-4 text-muted-foreground hover:text-destructive" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* 任务列表 */}
      <Card className="shadow-sm border border-border">
        <CardHeader className="pb-2">
          <CardTitle className="text-xl font-semibold flex items-center gap-2">
            <Video className="w-5 h-5" />
            视频任务列表
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-2">
          <VideoTaskList
            view="embedded"
            showCancel
            pagination="pager"
            pageSize={10}
            enableSse
            showFilters={false}
            showStats={false}
            scopeFilter={{ source: 'hook_test' }}
          />
        </CardContent>
      </Card>

      {/* 产品库选择弹窗 */}
      <Dialog open={productPickerOpen} onOpenChange={(open) => !open && closeProductPicker()}>
        <DialogContent className="max-w-5xl max-h-[85vh] p-0 overflow-hidden flex flex-col">
          <DialogHeader className="p-4 pb-3 border-b border-border">
            <DialogTitle className="text-base font-semibold">从产品库选择参考图</DialogTitle>
          </DialogHeader>
          <div className="flex-1 flex overflow-hidden min-h-0">
            {/* 左侧产品列表 */}
            <div className="w-72 border-r border-border flex flex-col">
              <div className="p-3 border-b border-border">
                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    placeholder="搜索产品名称/编号"
                    value={productPickerKeyword}
                    onChange={(e) => {
                      setProductPickerKeyword(e.target.value);
                      setProductPickerPage(1);
                    }}
                    className="pl-8 h-8 text-xs"
                  />
                </div>
              </div>
              <div className="flex-1 overflow-y-auto">
                {pickerProductsLoading && (
                  <div className="p-4 text-center text-xs text-muted-foreground">
                    <Loader2 className="w-4 h-4 mx-auto mb-2 animate-spin" />
                    加载中...
                  </div>
                )}
                {!pickerProductsLoading && pickerProducts.length === 0 && (
                  <div className="p-4 text-center text-xs text-muted-foreground">
                    暂无产品
                  </div>
                )}
                {pickerProducts.map((p: Product) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => pickProductForPicker(p)}
                    className={`w-full flex items-center gap-2 px-3 py-2 text-left border-b border-border/60 hover:bg-muted/30 transition-colors ${
                      selectedProductForPicker?.id === p.id ? 'bg-muted' : ''
                    }`}
                  >
                    <div className="relative w-10 h-10 rounded-md overflow-hidden flex-shrink-0 bg-muted">
                      {p.refImages?.[0] && (
                        <Image
                          src={p.refImages[0]}
                          alt={p.name}
                          className="w-full h-full object-cover"
                          width={40}
                          height={40}
                        />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium truncate">{p.name}</div>
                      <div className="text-[10px] text-muted-foreground font-mono truncate">
                        {p.code}
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-muted-foreground flex-shrink-0" />
                  </button>
                ))}
              </div>
            </div>

            {/* 右侧图片选择 */}
            <div className="flex-1 flex flex-col min-w-0">
              <div className="p-3 border-b border-border flex items-center justify-between">
                {selectedProductForPicker ? (
                  <div className="text-sm font-medium truncate">
                    {selectedProductForPicker.name}
                    <span className="text-xs text-muted-foreground ml-2 font-mono">
                      {selectedProductForPicker.code}
                    </span>
                  </div>
                ) : (
                  <span className="text-xs text-muted-foreground">请选择左侧产品</span>
                )}

              </div>
              <div className="flex-1 overflow-y-auto p-3">
                {!selectedProductForPicker && (
                  <div className="h-full flex flex-col items-center justify-center text-xs text-muted-foreground">
                    <Package className="w-10 h-10 mb-2 opacity-30" />
                    请选择左侧产品查看图片
                  </div>
                )}
                {selectedProductForPicker && (() => {
                  const images = getProductImages(selectedProductForPicker);
                  if (images.length === 0) {
                    return (
                      <div className="text-center py-8 text-xs text-muted-foreground">
                        暂无产品图片
                      </div>
                    );
                  }
                  return (
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                      {images.map((img, idx) => {
                        const alreadyAdded = isImageAlreadyAdded(img.url);
                        const isSelected = pickerSelectedImageUrls.has(img.url);
                        return (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => {
                              if (alreadyAdded) return;
                              togglePickerImage(img.url);
                            }}
                            disabled={alreadyAdded}
                            className={`relative aspect-square rounded-md overflow-hidden border-2 transition-all ${
                              alreadyAdded
                                ? 'border-emerald-500/50 opacity-60 cursor-not-allowed'
                                : isSelected
                                  ? 'border-primary ring-2 ring-primary/20'
                                  : 'border-border hover:border-muted-foreground/50'
                            }`}
                          >
                            <Image
                              src={img.url}
                              alt={`产品图 ${idx + 1}`}
                              className="w-full h-full object-cover"
                              width={120}
                              height={120}
                            />

                            {alreadyAdded && (
                              <div className="absolute top-1 right-1 w-5 h-5 bg-emerald-500 text-white rounded-full flex items-center justify-center">
                                <Check className="w-3 h-3" />
                              </div>
                            )}
                            {!alreadyAdded && isSelected && (
                              <div className="absolute top-1 right-1 w-5 h-5 bg-primary text-primary-foreground rounded-full flex items-center justify-center">
                                <Check className="w-3 h-3" />
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>
            </div>
          </div>
          <div className="flex justify-end gap-2 p-3 border-t border-border bg-muted/20">
            <Button type="button" variant="outline" size="sm" onClick={closeProductPicker}>
              取消
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={confirmProductPicker}
              disabled={!selectedProductForPicker}
            >
              确认添加
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* 人物库选择弹窗 */}
      <Dialog open={characterPickerOpen} onOpenChange={(open) => !open && closeCharacterPicker()}>
        <DialogContent className="max-w-4xl max-h-[85vh] p-0 overflow-hidden flex flex-col">
          <DialogHeader className="p-4 pb-3 border-b border-border">
            <DialogTitle className="text-base font-semibold">从人物库选择参考图</DialogTitle>
          </DialogHeader>
          <div className="flex-1 flex overflow-hidden min-h-0">
            {/* 左侧人物列表 */}
            <div className="w-64 border-r border-border flex flex-col">
              <div className="p-3 border-b border-border">
                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    placeholder="搜索人物名称"
                    value={characterPickerKeyword}
                    onChange={(e) => setCharacterPickerKeyword(e.target.value)}
                    className="pl-8 h-8 text-xs"
                  />
                </div>
              </div>
              <div className="flex-1 overflow-y-auto p-2">
                {pickerCharactersLoading && (
                  <div className="p-4 text-center text-xs text-muted-foreground">
                    <Loader2 className="w-4 h-4 mx-auto mb-2 animate-spin" />
                    加载中...
                  </div>
                )}
                {!pickerCharactersLoading && pickerCharacters.length === 0 && (
                  <div className="p-4 text-center text-xs text-muted-foreground">
                    暂无人物
                  </div>
                )}
                <div className="grid grid-cols-2 gap-2">
                  {pickerCharacters
                    .filter((c: Character) =>
                      characterPickerKeyword
                        ? c.name.toLowerCase().includes(characterPickerKeyword.toLowerCase())
                        : true,
                    )
                    .map((c: Character) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => pickCharacterForPicker(c)}
                      className={`flex flex-col items-center gap-1.5 p-2 rounded-lg border transition-colors ${
                        selectedCharacterForPicker?.id === c.id
                          ? 'border-primary bg-primary/5'
                          : 'border-border hover:bg-muted/30'
                      }`}
                    >
                      <div className="relative w-12 h-12 rounded-full overflow-hidden bg-muted">
                        {c.avatar && (
                          <Image
                            src={c.avatar}
                            alt={c.name}
                            className="w-full h-full object-cover"
                            width={48}
                            height={48}
                          />
                        )}
                      </div>
                      <span className="text-xs font-medium truncate w-full text-center">
                        {c.name}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* 右侧视角选择 */}
            <div className="flex-1 flex flex-col min-w-0">
              <div className="p-3 border-b border-border">
                {selectedCharacterForPicker ? (
                  <div className="text-sm font-medium">
                    {selectedCharacterForPicker.name}
                  </div>
                ) : (
                  <span className="text-xs text-muted-foreground">请选择左侧人物</span>
                )}
              </div>
              <div className="flex-1 overflow-y-auto p-4">
                {!selectedCharacterForPicker && (
                  <div className="h-full flex flex-col items-center justify-center text-xs text-muted-foreground">
                    <User className="w-10 h-10 mb-2 opacity-30" />
                    请选择左侧人物查看视角图
                  </div>
                )}
                {selectedCharacterForPicker && (() => {
                  const imgMap = getCharacterImageMap(selectedCharacterForPicker);
                  const viewsWithImages = CHARACTER_VIEW_KEYS.filter(
                    (v: CharacterViewKey) => !!imgMap[v],
                  );
                  if (viewsWithImages.length === 0) {
                    return (
                      <div className="text-center py-8 text-xs text-muted-foreground">
                        该人物暂无图片
                      </div>
                    );
                  }
                  return (
                    <div className="grid grid-cols-3 sm:grid-cols-5 gap-3">
                      {viewsWithImages.map((view: CharacterViewKey) => {
                        const url = imgMap[view]!;
                        const alreadyAdded = isCharacterViewAlreadyAdded(
                          selectedCharacterForPicker,
                          view,
                        );
                        const isSelected = pickerSelectedViews.has(view);
                        return (
                          <div key={view} className="flex flex-col items-center">
                            <button
                              type="button"
                              onClick={() => {
                                if (alreadyAdded) return;
                                togglePickerView(view);
                              }}
                              disabled={alreadyAdded}
                              className={`relative w-full aspect-[3/4] rounded-lg overflow-hidden border-2 transition-all ${
                                alreadyAdded
                                  ? 'border-emerald-500/50 opacity-60 cursor-not-allowed'
                                  : isSelected
                                    ? 'border-primary ring-2 ring-primary/20'
                                    : 'border-border hover:border-muted-foreground/50'
                              }`}
                            >
                              <Image
                                src={url}
                                alt={CHARACTER_VIEW_LABELS[view]}
                                className="w-full h-full object-cover"
                                width={120}
                                height={160}
                              />
                              {alreadyAdded && (
                                <div className="absolute top-1 right-1 w-5 h-5 bg-emerald-500 text-white rounded-full flex items-center justify-center">
                                  <Check className="w-3 h-3" />
                                </div>
                              )}
                              {!alreadyAdded && isSelected && (
                                <div className="absolute top-1 right-1 w-5 h-5 bg-primary text-primary-foreground rounded-full flex items-center justify-center">
                                  <Check className="w-3 h-3" />
                                </div>
                              )}
                            </button>
                            <span className="mt-1.5 text-xs text-muted-foreground">
                              {CHARACTER_VIEW_LABELS[view]}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>
            </div>
          </div>
          <div className="flex justify-end gap-2 p-3 border-t border-border bg-muted/20">
            <Button type="button" variant="outline" size="sm" onClick={closeCharacterPicker}>
              取消
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={confirmCharacterPicker}
              disabled={!selectedCharacterForPicker || pickerSelectedViews.size === 0}
            >
              确认添加
            </Button>
          </div>
        </DialogContent>
      </Dialog>

    </div>
  );
};

export default HookTestsPage;
