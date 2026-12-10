import { axiosForBackend } from '@lark-apaas/client-toolkit/utils/getAxiosForBackend';
import type {
  CostOverviewResponse,
  CostTrendResponse,
  VideoTaskCostListResponse,
  ProviderCostDetailResponse,
  CostRange,
  CostBudget,
  UpsertBudgetRequest,
  BudgetStatusResponse,
  RefCostBreakdownResponse,
  ProductCostBreakdownResponse,
} from '@shared/api.interface';

interface QueryParams {
  range?: CostRange;
  startDate?: string;
  endDate?: string;
  granularity?: 'day' | 'hour';
  page?: number;
  pageSize?: number;
  provider?: string;
  status?: string;
  recordType?: 'all' | 'estimated' | 'actual';
}

function buildParams(params: QueryParams): Record<string, string> {
  const result: Record<string, string> = {};
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== '') result[k] = String(v);
  });
  return result;
}

export async function getCostOverview(
  params: QueryParams,
): Promise<CostOverviewResponse> {
  const res = await axiosForBackend.get('/api/cost-stats/overview', {
    params: buildParams(params),
  });
  return res.data;
}

export async function getCostTrend(
  params: QueryParams,
): Promise<CostTrendResponse> {
  const res = await axiosForBackend.get('/api/cost-stats/trend', {
    params: buildParams(params),
  });
  return res.data;
}

export async function getVideoTaskCostList(
  params: QueryParams,
): Promise<VideoTaskCostListResponse> {
  const res = await axiosForBackend.get('/api/cost-stats/video-tasks', {
    params: buildParams(params),
  });
  return res.data;
}

export async function getProviderCostDetail(
  params: QueryParams,
): Promise<ProviderCostDetailResponse> {
  const res = await axiosForBackend.get('/api/cost-stats/by-provider', {
    params: buildParams(params),
  });
  return res.data;
}

export async function getRefBreakdown(
  params: QueryParams,
): Promise<RefCostBreakdownResponse> {
  const res = await axiosForBackend.get('/api/cost-stats/ref-breakdown', {
    params: buildParams(params),
  });
  return res.data;
}

export async function getProductBreakdown(
  params: QueryParams,
): Promise<ProductCostBreakdownResponse> {
  const res = await axiosForBackend.get('/api/cost-stats/product-breakdown', {
    params: buildParams(params),
  });
  return res.data;
}

// ===== 预算管理 =====

export async function getBudget(
  month?: string,
): Promise<CostBudget | null> {
  const res = await axiosForBackend.get('/api/cost-stats/budget', {
    params: month ? { month } : {},
  });
  return res.data;
}

export async function upsertBudget(
  body: UpsertBudgetRequest,
): Promise<CostBudget> {
  const res = await axiosForBackend.post('/api/cost-stats/budget', body);
  return res.data;
}

export async function getBudgetStatus(
  month?: string,
): Promise<BudgetStatusResponse> {
  const res = await axiosForBackend.get('/api/cost-stats/budget/status', {
    params: month ? { month } : {},
  });
  return res.data;
}
