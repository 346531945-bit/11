import { axiosForBackend } from '@lark-apaas/client-toolkit/utils/getAxiosForBackend';
import type {
  BatchOperationResponse,
  Product,
  ListResponse,
  ProductAiExtractResponse,
} from '@shared/api.interface';

export async function getProducts(params?: {
  category?: string;
  keyword?: string;
  page?: number;
  pageSize?: number;
}): Promise<ListResponse<Product>> {
  const searchParams = new URLSearchParams();
  if (params?.category) searchParams.set('category', params.category);
  if (params?.keyword) searchParams.set('keyword', params.keyword);
  if (params?.page) searchParams.set('page', String(params.page));
  if (params?.pageSize) searchParams.set('pageSize', String(params.pageSize));
  const qs = searchParams.toString() ? `?${searchParams.toString()}` : '';
  const response = await axiosForBackend.get(`/api/products${qs}`);
  return response.data;
}

export async function getProduct(id: string): Promise<Product> {
  const response = await axiosForBackend.get(`/api/products/${id}`);
  return response.data;
}

export async function createProduct(data: {
  code: string;
  name: string;
  category: string;
  sellingPoints: string[];
  targetAudience: string;
  painPoints?: string;
  uniqueSellingPoint?: string;
  material?: string;
  sizeSpec?: string;
  recommendedScene?: string;
  description?: string;
  refImages: string[];
  howToUse?: string;
  hookType?: string;
  negativeConstraints?: string;
  styleTags?: string[];
  shortVideoScore?: number;
  visualImpactScore?: number;
  cost?: number;
  functionDesc?: string;
}): Promise<Product> {
  const response = await axiosForBackend.post('/api/products', data);
  return response.data;
}

export async function updateProduct(
  id: string,
  data: Partial<{
    code: string;
    name: string;
    category: string;
    sellingPoints: string[];
    targetAudience: string;
    painPoints: string;
    uniqueSellingPoint: string;
    material: string;
    sizeSpec: string;
    recommendedScene: string;
    description: string;
    refImages: string[];
    howToUse: string;
    hookType: string;
    negativeConstraints: string;
    styleTags: string[];
    shortVideoScore: number;
    visualImpactScore: number;
    cost: number;
    functionDesc: string;
  }>,
): Promise<Product> {
  const response = await axiosForBackend.patch(`/api/products/${id}`, data);
  return response.data;
}

export async function deleteProduct(id: string): Promise<{ success: true }> {
  const response = await axiosForBackend.delete(`/api/products/${id}`);
  return response.data;
}

export async function aiExtractProduct(
  refImages: string[],
): Promise<ProductAiExtractResponse> {
  const response = await axiosForBackend.post('/api/products/ai-extract', { refImages });
  return response.data;
}

export async function batchCreateProducts(products: Array<{
  code: string;
  name: string;
  category: string;
  sellingPoints: string[];
  targetAudience: string;
  painPoints?: string;
  uniqueSellingPoint?: string;
  material?: string;
  sizeSpec?: string;
  recommendedScene?: string;
  description?: string;
  refImages: string[];
}>): Promise<{
  successCount: number;
  failCount: number;
  items: Product[];
  errors: Array<{ index: number; code?: string; message: string }>;
}> {
  const response = await axiosForBackend.post('/api/products/batch', { products });
  return response.data;
}

export async function batchDeleteProducts(ids: string[]): Promise<BatchOperationResponse> {
  const response = await axiosForBackend.post('/api/products/batch-delete', { ids });
  return response.data;
}

export async function batchUpdateProductsCategory(
  ids: string[],
  category: string,
): Promise<BatchOperationResponse> {
  const response = await axiosForBackend.post('/api/products/batch-update-category', { ids, category });
  return response.data;
}
