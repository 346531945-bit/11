import { axiosForBackend } from '@lark-apaas/client-toolkit/utils/getAxiosForBackend';
import type { ListResponse } from '@shared/api.interface';
import type {
  ProductImageTemplateDef,
  ProductTemplateGroup,
  TemplatePreviewRequest,
  TemplatePreviewResponse,
} from '@shared/api.interface';

export interface ProductImageSetItem {
  id: string;
  setId: string;
  templateKey: ProductImageTemplate;
  templateName: string;
  prompt: string;
  negativePrompt?: string;
  status: ProductImageSetStatus;
  resultUrl?: string;
  thumbnailUrl?: string;
  filePath?: string;
  thumbFilePath?: string;
  providerName?: string;
  modelName?: string;
  pointsCharged: number;
  errorMessage?: string;
  latencyMs?: number;
  createdAt: string;
  completedAt?: string;
  sellingTextVi?: string;
  sellingTextZh?: string;
  stickerPosition?: string;
  compositeResultUrl?: string;
  compositeFilePath?: string;
  retryCount: number;
  characterDescription?: string;
  referenceImageUrls?: string[];
}

export interface ProductImageSet {
  id: string;
  setNo: string;
  productCode: string;
  productName: string;
  market: string;
  characterId?: string;
  characterName?: string;
  status: ProductImageSetStatus;
  totalImages: number;
  completedImages: number;
  estimatedPoints: number;
  actualPoints: number;
  errorMessage?: string;
  items: ProductImageSetItem[];
  createdAt: string;
  completedAt?: string;
  characterDescription?: string;
  characterReferenceImages?: string[];
  retryCount: number;
  sellingCopyGenerated: boolean;
}

export type ProductImageSetStatus =
  | 'queued'
  | 'generating'
  | 'succeeded'
  | 'failed';

export type ProductImageTemplate =
  | 'main_hero'
  | 'material_detail'
  | 'daily_outfit'
  | 'before_after'
  | 'selling_point';

export const PRODUCT_IMAGE_STATUS_LABELS: Record<ProductImageSetStatus, string> = {
  queued: '排队中',
  generating: '生成中',
  succeeded: '已完成',
  failed: '失败',
};

export const PRODUCT_IMAGE_TEMPLATE_LABELS: Record<ProductImageTemplate, string> = {
  main_hero: '主图首图',
  material_detail: '材质细节特写',
  daily_outfit: '日常穿搭场景',
  before_after: '前后对比图',
  selling_point: '卖点功能图',
};

export const PRODUCT_IMAGE_TEMPLATE_DESCRIPTIONS: Record<ProductImageTemplate, string> = {
  main_hero: '模特上身整体效果，封面钩子',
  material_detail: '面料纹理、缝线、结构近景',
  daily_outfit: '隐形无痕、生活化展示',
  before_after: '穿前赘肉 vs 穿后曲线',
  selling_point: '核心卖点场景化呈现',
};

export interface CreateProductImageSetBody {
  productCode: string;
  market: string;
  characterId?: string;
  modelOverrides?: {
    imageGeneration?: string;
    scriptGeneration?: string;
  };
}

export const getProductImageSets = (params?: {
  page?: number;
  pageSize?: number;
  status?: string;
  productCode?: string;
  market?: string;
}): Promise<ListResponse<ProductImageSet> & { page: number; pageSize: number }> => {
  const sp = new URLSearchParams();
  if (params?.page) sp.set('page', String(params.page));
  if (params?.pageSize) sp.set('pageSize', String(params.pageSize));
  if (params?.status) sp.set('status', params.status);
  if (params?.productCode) sp.set('productCode', params.productCode);
  if (params?.market) sp.set('market', params.market);
  const qs = sp.toString() ? `?${sp.toString()}` : '';
  return axiosForBackend.get(`/api/product-image-sets${qs}`).then((r) => r.data);
};

export const getProductImageSet = (id: string): Promise<ProductImageSet> =>
  axiosForBackend.get(`/api/product-image-sets/${id}`).then((r) => r.data);

export const createProductImageSet = (
  body: CreateProductImageSetBody,
): Promise<ProductImageSet> =>
  axiosForBackend.post('/api/product-image-sets', body).then((r) => r.data);

export const regenerateImageSetItem = (
  setId: string,
  itemId: string,
): Promise<ProductImageSetItem> =>
  axiosForBackend
    .post(`/api/product-image-sets/${setId}/items/${itemId}/regenerate`)
    .then((r) => r.data);

export const regenerateProductImageSet = (setId: string): Promise<ProductImageSet> =>
  axiosForBackend
    .post(`/api/product-image-sets/${setId}/regenerate`)
    .then((r) => r.data);

export const deleteProductImageSet = (id: string): Promise<void> =>
  axiosForBackend.delete(`/api/product-image-sets/${id}`).then((r) => r.data);

// ===== 模板相关 =====

export const getTemplatesByCategory = (
  category: string,
): Promise<ProductTemplateGroup> =>
  axiosForBackend
    .get(`/api/product-image-sets/templates/by-category?category=${encodeURIComponent(category)}`)
    .then((r) => r.data);

export const getTemplatesByProduct = (
  productCode: string,
): Promise<ProductTemplateGroup> =>
  axiosForBackend
    .get(`/api/product-image-sets/templates/by-product/${encodeURIComponent(productCode)}`)
    .then((r) => r.data);

export const previewTemplate = (
  body: TemplatePreviewRequest,
): Promise<TemplatePreviewResponse> =>
  axiosForBackend
    .post('/api/product-image-sets/templates/preview', body)
    .then((r) => r.data);

// ===== 管理员模板管理 =====

export const getAdminTemplates = (category: string): Promise<ProductTemplateGroup> =>
  axiosForBackend
    .get(`/api/product-image-sets/templates/admin?category=${encodeURIComponent(category)}`)
    .then((r) => r.data);

export const updateTemplateDef = (
  id: string,
  patch: Partial<ProductImageTemplateDef>,
): Promise<ProductImageTemplateDef> =>
  axiosForBackend
    .patch(`/api/product-image-sets/templates/${id}`, patch)
    .then((r) => r.data);

export const resetTemplateDef = (id: string): Promise<ProductImageTemplateDef> =>
  axiosForBackend
    .post(`/api/product-image-sets/templates/${id}/reset`)
    .then((r) => r.data);

export const previewTemplatePrompt = (id: string): Promise<{
  prompt: string;
  templateName: string;
  templateKey: string;
}> =>
  axiosForBackend
    .get(`/api/product-image-sets/templates/${id}/preview-prompt`)
    .then((r) => r.data);
