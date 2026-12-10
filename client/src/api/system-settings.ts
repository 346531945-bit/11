import { axiosForBackend } from '@lark-apaas/client-toolkit/utils/getAxiosForBackend';
import type {
  SystemSettingsListResponse,
  UpdateSystemSettingRequest,
} from '@shared/api.interface';

export async function getSettings(): Promise<SystemSettingsListResponse> {
  const res = await axiosForBackend.get('/api/system-settings');
  return res.data;
}

export async function updateSetting(
  key: string,
  value: string | number,
  description?: string,
): Promise<void> {
  const body: UpdateSystemSettingRequest = { value };
  if (description !== undefined) {
    body.description = description;
  }
  await axiosForBackend.put(`/api/system-settings/${key}`, body);
}
