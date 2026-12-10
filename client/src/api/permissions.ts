import { axiosForBackend } from '@lark-apaas/client-toolkit/utils/getAxiosForBackend';
import type {
  AuthzPermission,
  AuthzRolePermission,
  BatchUpdateRoleMappingsRequest,
} from '@shared/api.interface';

export async function listPermissions(): Promise<AuthzPermission[]> {
  const res = await axiosForBackend.get('/api/permissions');
  return res.data;
}

export async function listRoleMappings(): Promise<AuthzRolePermission[]> {
  const res = await axiosForBackend.get('/api/permissions/role-mappings');
  return res.data;
}

export async function batchUpdateRoleMappings(
  data: BatchUpdateRoleMappingsRequest,
): Promise<void> {
  await axiosForBackend.post('/api/permissions/role-mappings/batch', data);
}
