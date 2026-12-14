import { axiosForBackend } from '@lark-apaas/client-toolkit/utils/getAxiosForBackend';

/** V2 脚本域（P-10 / P-11 / P-12）接口封装，对应后端 /api/v2/scripts 契约 */

export interface ScriptV2Item {
  scriptId: string;
  parentScriptId: string | null;
  rootScriptId: string | null;
  source: string | null;
  status: string;
  qualityScore: number | null;
  title: string;
  categoryCode: string | null;
  sku: string | null;
  refVideoUrl: string | null;
  hookType: string | null;
  shotCount: number | null;
  planDuration: number | null;
  presetCount: number | null;
  scoredAt: string | null;
}

export interface ScriptShotItem {
  shotNo: number;
  sceneId: string | null;
  duration: number;
  shotSize: string | null;
  camera: string | null;
  transition: string | null;
  visualDesc: string | null;
  action: string | null;
  voiceText: string | null;
  refNeed: string | null;
  postIntent: string | null;
  sfx: string | null;
  charCount: number | null;
}

export interface ScriptPresetItem {
  presetId: string;
  countryCode: string | null;
  langCode: string | null;
  charId: string | null;
  charDesc: string | null;
  voiceCode: string | null;
  speed: string | null;
  stressWords: string | null;
  styling: string | null;
  bgmId: string | null;
}

export interface ScriptTranslationItem {
  shotNo: number;
  langCode: string;
  copyType: string;
  confirmStatus: string | null;
  confirmedBy: string | null;
  confirmedAt: string | null;
  translateModel: string | null;
  content: string | null;
}

export interface ScriptV2ListParams {
  page?: number;
  pageSize?: number;
  keyword?: string;
  status?: string;
  categoryCode?: string;
  sku?: string;
}

export interface ScriptV2ListResult {
  items: ScriptV2Item[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ScriptCreatePayload {
  title: string;
  categoryCode?: string;
  sku?: string;
  hookType?: string;
  refVideoUrl?: string;
}

const enc = (id: string) => encodeURIComponent(id);

export async function listScriptsV2(
  params: ScriptV2ListParams,
): Promise<ScriptV2ListResult> {
  const res = await axiosForBackend.get('/api/v2/scripts', { params });
  return res.data;
}

export async function createScriptV2(payload: ScriptCreatePayload): Promise<ScriptV2Item> {
  const res = await axiosForBackend.post('/api/v2/scripts', payload);
  return res.data;
}

export async function getScriptV2(id: string): Promise<ScriptV2Item> {
  const res = await axiosForBackend.get(`/api/v2/scripts/${enc(id)}`);
  return res.data;
}

export async function updateScriptV2(
  id: string,
  patch: Record<string, unknown>,
): Promise<ScriptV2Item> {
  const res = await axiosForBackend.put(`/api/v2/scripts/${enc(id)}`, patch);
  return res.data;
}

export async function scoreScriptV2(
  id: string,
  payload: { qualityScore: number },
): Promise<ScriptV2Item> {
  const res = await axiosForBackend.put(`/api/v2/scripts/${enc(id)}/score`, payload);
  return res.data;
}

export async function updateScriptStatusV2(
  id: string,
  payload: { status: string },
): Promise<ScriptV2Item> {
  const res = await axiosForBackend.put(`/api/v2/scripts/${enc(id)}/status`, payload);
  return res.data;
}

export async function upgradeScriptV2(id: string): Promise<{ scriptId: string } & ScriptV2Item> {
  const res = await axiosForBackend.post(`/api/v2/scripts/${enc(id)}/upgrade`);
  return res.data;
}

export async function forkScriptV2(id: string): Promise<ScriptV2Item> {
  const res = await axiosForBackend.post(`/api/v2/scripts/${enc(id)}/fork`);
  return res.data;
}

export async function getScriptShotsV2(id: string): Promise<ScriptShotItem[]> {
  const res = await axiosForBackend.get(`/api/v2/scripts/${enc(id)}/shots`);
  return res.data.items ?? res.data ?? [];
}

export async function saveScriptShotsV2(
  id: string,
  shots: ScriptShotItem[],
): Promise<ScriptShotItem[]> {
  const res = await axiosForBackend.put(`/api/v2/scripts/${enc(id)}/shots`, { shots });
  return res.data.items ?? res.data ?? [];
}

export async function getScriptPresetsV2(id: string): Promise<ScriptPresetItem[]> {
  const res = await axiosForBackend.get(`/api/v2/scripts/${enc(id)}/presets`);
  return res.data.items ?? res.data ?? [];
}

export async function saveScriptPresetsV2(
  id: string,
  presets: ScriptPresetItem[],
): Promise<ScriptPresetItem[]> {
  const res = await axiosForBackend.put(`/api/v2/scripts/${enc(id)}/presets`, { presets });
  return res.data.items ?? res.data ?? [];
}

export async function getScriptTranslationsV2(id: string): Promise<ScriptTranslationItem[]> {
  const res = await axiosForBackend.get(`/api/v2/scripts/${enc(id)}/translations`);
  return res.data.items ?? res.data ?? [];
}

export async function saveScriptTranslationsV2(
  id: string,
  translations: ScriptTranslationItem[],
): Promise<ScriptTranslationItem[]> {
  const res = await axiosForBackend.put(`/api/v2/scripts/${enc(id)}/translations`, {
    translations,
  });
  return res.data.items ?? res.data ?? [];
}

export async function confirmScriptTranslationsV2(
  id: string,
  payload: {
    shotNo: number;
    langCode: string;
    copyType: string;
    confirmedBy?: string;
  },
): Promise<ScriptTranslationItem[]> {
  const res = await axiosForBackend.post(
    `/api/v2/scripts/${enc(id)}/translations/confirm`,
    payload,
  );
  return res.data.items ?? res.data ?? [];
}

export async function exportScriptV2(id: string): Promise<Record<string, unknown>> {
  const res = await axiosForBackend.get(`/api/v2/scripts/${enc(id)}/export`);
  return res.data;
}

export async function deleteScriptV2(id: string): Promise<void> {
  await axiosForBackend.delete(`/api/v2/scripts/${enc(id)}`);
}
