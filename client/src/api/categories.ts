import { axiosForBackend } from '@lark-apaas/client-toolkit/utils/getAxiosForBackend';
import type {
  Category,
  ListResponse,
  CreateCategoryRequest,
  UpdateCategoryRequest,
  RecommendCategoryRequest,
  RecommendCategoryResponse,
} from '@shared/api.interface';

export async function getCategories(params?: { keyword?: string }): Promise<ListResponse<Category>> {
  const searchParams = new URLSearchParams();
  if (params?.keyword) searchParams.set('keyword', params.keyword);
  const query = searchParams.toString() ? `?${searchParams.toString()}` : '';
  const response = await axiosForBackend.get(`/api/categories${query}`);
  return response.data;
}

export async function getAllCategories(): Promise<{ items: Category[] }> {
  const response = await axiosForBackend.get('/api/categories/all');
  return response.data;
}

export async function createCategory(data: CreateCategoryRequest): Promise<Category> {
  const response = await axiosForBackend.post('/api/categories', data);
  return response.data;
}

export async function updateCategory(
  id: string,
  data: UpdateCategoryRequest,
): Promise<Category> {
  const response = await axiosForBackend.patch(`/api/categories/${id}`, data);
  return response.data;
}

export async function deleteCategory(id: string): Promise<{ success: true }> {
  const response = await axiosForBackend.delete(`/api/categories/${id}`);
  return response.data;
}

export async function recommendCategory(
  data: RecommendCategoryRequest,
): Promise<RecommendCategoryResponse> {
  const response = await axiosForBackend.post('/api/categories/recommend', data);
  return response.data;
}
