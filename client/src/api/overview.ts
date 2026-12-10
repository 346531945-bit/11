import { axiosForBackend } from '@lark-apaas/client-toolkit/utils/getAxiosForBackend';
import type {
  OverviewStats,
  OverviewRecentTask,
  OverviewProviderStatus,
  OverviewTrendsResponse,
  OverviewSummaryResponse,
} from '@shared/api.interface';

export async function getOverviewStats(): Promise<OverviewStats> {
  const response = await axiosForBackend.get('/api/overview/stats');
  return response.data;
}

export async function getOverviewRecentTasks(): Promise<{
  items: OverviewRecentTask[];
}> {
  const response = await axiosForBackend.get('/api/overview/recent-tasks');
  return response.data;
}

export async function getOverviewProviders(): Promise<{
  items: OverviewProviderStatus[];
}> {
  const response = await axiosForBackend.get('/api/overview/providers');
  return response.data;
}

export async function getOverviewTrends(days: number = 7): Promise<OverviewTrendsResponse> {
  const response = await axiosForBackend.get('/api/overview/trends', {
    params: { days },
  });
  return response.data;
}

export async function getOverviewSummary(days: number = 7): Promise<OverviewSummaryResponse> {
  const response = await axiosForBackend.get('/api/overview/summary', {
    params: { days },
  });
  return response.data;
}
