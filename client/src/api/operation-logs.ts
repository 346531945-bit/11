import { axiosForBackend } from '@lark-apaas/client-toolkit/utils/getAxiosForBackend';
import type {
  OperationLog,
  OperationLogListQuery,
  ListResponse,
} from '@shared/api.interface';

export const getOperationLogs = (
  params: OperationLogListQuery,
): Promise<ListResponse<OperationLog>> =>
  axiosForBackend
    .get('/api/operation-logs', { params })
    .then((r) => r.data);
