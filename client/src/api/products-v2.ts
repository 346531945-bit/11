import { axiosForBackend } from '@lark-apaas/client-toolkit/utils/getAxiosForBackend';

/** V1.1 规格库（schema app）产品接口 */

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
  images: Array<{
    id: string;
    url: string;
    seq: number;
    usageTag: string | null;
    subTag: string | null;
    isMain: boolean;
  }>;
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

export async function updateProductV2(
  sku: string,
  patch: Record<string, unknown>,
): Promise<ProductV2Detail> {
  const res = await axiosForBackend.patch(`/api/v2/products/${encodeURIComponent(sku)}`, patch);
  return res.data;
}

export async function listProductImages(sku: string): Promise<ProductImageItem[]> {
  const res = await axiosForBackend.get(`/api/v2/products/${encodeURIComponent(sku)}/images`);
  return res.data.items ?? [];
}

export async function addProductImage(
  sku: string,
  fileUrl: string,
  usageTag?: string | null,
  subTag?: string | null,
): Promise<ProductImageItem[]> {
  const res = await axiosForBackend.post(`/api/v2/products/${encodeURIComponent(sku)}/images`, {
    fileUrl,
    usageTag: usageTag ?? null,
    subTag: subTag ?? null,
  });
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
