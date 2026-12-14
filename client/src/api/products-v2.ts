import { axiosForBackend } from '@lark-apaas/client-toolkit/utils/getAxiosForBackend';
import type { Product } from '@shared/api.interface';

/** V2 规格库（schema app）产品接口，对应 /api/v2/products */

export interface ProductV2Item {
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
  sellingPoints: string[];
  forbidden: string;
  material: string | null;
  specText: string | null;
  functionDesc: string | null;
  sceneText: string | null;
  usageText: string | null;
  styleTags: string[];
  videoScore: number | null;
  hookType: string | null;
  costPrice: number | null;
  imageCount: number | null;
  createdAt: string;
  /** 主图回填：优先 is_main、其次 seq 最小；列表接口返回 */
  mainImageUrl?: string | null;
}

export interface ProductImageItem {
  id: string;
  url: string;
  seq: number;
  usageTag: string | null;
  subTag: string | null;
  isMain: boolean;
}

export interface ProductV2Detail extends ProductV2Item {
  images: ProductImageItem[];
}

/** 新建产品提交体（白名单字段，与 service.create 对齐） */
export interface ProductV2CreatePayload {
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
  material: string | null;
  specText: string | null;
  functionDesc: string | null;
  sceneText: string | null;
  usageText: string | null;
  styleTags: string[];
  videoScore: number | null;
  hookType: string | null;
  costPrice: number | null;
}

export interface ProductCategoryV2 {
  code: string;
  name: string;
  productCount: number;
  /** 启用 / 停用；未返回时按「启用」处理 */
  status?: string;
}

export interface BulkCategoryResult {
  updated: number;
  skus: string[];
  categoryCode: string;
}

export interface ValidateImportItem {
  row: number;
  sku: string;
  action: 'create' | 'update';
  imageCount: number;
}

export interface ValidateImportResult {
  total: number;
  toCreate: number;
  toUpdate: number;
  failed: number;
  errors: Array<{ row: number; sku: string; message: string }>;
  items: ValidateImportItem[];
}

export async function listProductsV2(params: {
  page?: number;
  pageSize?: number;
  keyword?: string;
  categoryCode?: string;
}): Promise<{ items: ProductV2Item[]; total: number }> {
  const res = await axiosForBackend.get('/api/v2/products', { params });
  return res.data;
}

export async function getProductV2(sku: string): Promise<ProductV2Detail> {
  const res = await axiosForBackend.get(`/api/v2/products/${encodeURIComponent(sku)}`);
  return res.data;
}

export async function createProductV2(
  payload: ProductV2CreatePayload,
): Promise<ProductV2Detail> {
  const res = await axiosForBackend.post('/api/v2/products', payload);
  return res.data;
}

export async function updateProductV2(
  sku: string,
  patch: Record<string, unknown>,
): Promise<ProductV2Detail> {
  const res = await axiosForBackend.patch(`/api/v2/products/${encodeURIComponent(sku)}`, patch);
  return res.data;
}

export async function deleteProductV2(sku: string): Promise<{ sku: string; deleted: boolean }> {
  const res = await axiosForBackend.delete(`/api/v2/products/${encodeURIComponent(sku)}`);
  return res.data;
}

export async function listProductCategoriesV2(includeDisabled = false): Promise<ProductCategoryV2[]> {
  const res = await axiosForBackend.get('/api/v2/products/categories', {
    params: { includeDisabled: includeDisabled ? '1' : undefined },
  });
  return res.data;
}

/** 类目管理：新增（app.category，与产品筛选下拉同源） */
export async function createCategoryV2(payload: {
  categoryCode: string;
  categoryName: string;
}): Promise<{ categoryCode: string; categoryName: string; status: string }> {
  const res = await axiosForBackend.post('/api/v2/products/categories', payload);
  return res.data;
}

/** 类目管理：改名 / 启停（status=启用|停用） */
export async function updateCategoryV2(
  code: string,
  patch: { categoryName?: string; status?: '启用' | '停用' },
): Promise<{ categoryCode: string }> {
  const res = await axiosForBackend.patch(`/api/v2/products/categories/${encodeURIComponent(code)}`, patch);
  return res.data;
}

/** 类目管理：软删（仍有产品引用时后端拒绝） */
export async function deleteCategoryV2(code: string): Promise<{ categoryCode: string; deleted: boolean }> {
  const res = await axiosForBackend.delete(`/api/v2/products/categories/${encodeURIComponent(code)}`);
  return res.data;
}

export async function bulkCategoryV2(
  skus: string[],
  categoryCode: string,
): Promise<BulkCategoryResult> {
  const res = await axiosForBackend.patch('/api/v2/products/bulk-category', {
    skus,
    categoryCode,
  });
  return res.data;
}

export async function validateImportV2(
  rows: Array<Record<string, string>>,
): Promise<ValidateImportResult> {
  const res = await axiosForBackend.post('/api/v2/products/import/validate', { rows });
  return res.data;
}

export async function listProductImages(sku: string): Promise<ProductImageItem[]> {
  const res = await axiosForBackend.get(`/api/v2/products/${encodeURIComponent(sku)}/images`);
  return res.data.items ?? [];
}

export interface AddProductImageOptions {
  usageTag?: string | null;
  subTag?: string | null;
  isMain?: boolean;
  seq?: number;
}

export async function addProductImage(
  sku: string,
  fileUrl: string,
  options?: AddProductImageOptions,
): Promise<ProductImageItem[]> {
  const res = await axiosForBackend.post(
    `/api/v2/products/${encodeURIComponent(sku)}/images`,
    {
      fileUrl,
      usageTag: options?.usageTag ?? null,
      subTag: options?.subTag ?? null,
      isMain: options?.isMain,
      seq: options?.seq,
    },
  );
  return res.data;
}

export async function updateProductImage(
  sku: string,
  imageId: string,
  patch: { isMain?: boolean; seq?: number; usageTag?: string | null; subTag?: string | null },
): Promise<ProductImageItem[]> {
  const res = await axiosForBackend.patch(
    `/api/v2/products/${encodeURIComponent(sku)}/images/${imageId}`,
    patch,
  );
  return res.data;
}

export async function deleteProductImage(sku: string, imageId: string): Promise<ProductImageItem[]> {
  const res = await axiosForBackend.delete(
    `/api/v2/products/${encodeURIComponent(sku)}/images/${imageId}`,
  );
  return res.data;
}

/** 整单排序：按 imageIds 顺序写回 seq */
export async function reorderProductImages(
  sku: string,
  imageIds: string[],
): Promise<ProductImageItem[]> {
  const res = await axiosForBackend.put(
    `/api/v2/products/${encodeURIComponent(sku)}/images/order`,
    { imageIds },
  );
  return res.data;
}

export interface ImportResult {
  created: number;
  updated: number;
  failed: number;
  errors: Array<{ row: number; sku: string; message: string }>;
}

export async function importProductsV2(
  rows: Array<Record<string, string>>,
): Promise<ImportResult> {
  const res = await axiosForBackend.post('/api/v2/products/import', { rows });
  return res.data;
}

/**
 * 兼容旧 Product 结构的映射：供 flow / hook-tests / product-image-sets 等只读引用页
 * 继续使用既有 Product 类型，无需改动下游组件。
 * 图片优先级：显式传入的参考图 > 列表回填的 mainImageUrl。
 */
function toLegacyProduct(item: ProductV2Item, refImages: string[] = []): Product {
  const images = refImages.length > 0 ? refImages : item.mainImageUrl ? [item.mainImageUrl] : [];
  return {
    id: item.sku,
    code: item.sku,
    name: item.productName,
    category: item.categoryCode,
    sellingPoints: item.sellingPoints ?? [],
    targetAudience: item.audience ?? '',
    painPoints: item.painPoint ?? '',
    uniqueSellingPoint: item.sp1Core ?? '',
    material: item.material ?? '',
    sizeSpec: item.specText ?? '',
    recommendedScene: item.sceneText ?? '',
    howToUse: item.usageText ?? '',
    hookType: item.hookType ?? '',
    negativeConstraints: item.forbidden ?? '',
    refImages: images,
    styleTags: item.styleTags ?? [],
    shortVideoScore: item.videoScore ?? 0,
    visualImpactScore: 0,
    cost: item.costPrice ?? 0,
    functionDesc: item.functionDesc ?? '',
    extractStatus: 'success',
    extractErrorMsg: '',
    description: item.description ?? '',
    createdAt: item.createdAt,
    updatedAt: item.createdAt,
  };
}

/** 选择器适配：返回旧 Product 兼容结构（列表图片回填自 mainImageUrl） */
export async function listProductsForPicker(params: {
  keyword?: string;
  page?: number;
  pageSize?: number;
}): Promise<{ items: Product[]; total: number }> {
  const res = await listProductsV2(params);
  return { items: res.items.map((item) => toLegacyProduct(item)), total: res.total };
}

/** 选择器适配：按货号取详情并映射为旧 Product（含参考图） */
export async function getProductForPicker(sku: string): Promise<Product> {
  const detail = await getProductV2(sku);
  const detailImages = detail.images.map((img) => img.url);
  return toLegacyProduct(detail, detailImages);
}
