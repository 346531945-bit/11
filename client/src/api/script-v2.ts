import { axiosForBackend } from '@lark-apaas/client-toolkit/utils/getAxiosForBackend';

/**
 * 脚本域 V2（schema app）接口封装，对应后端 /api/v2/scripts 契约。
 * 口径：一条脚本只服务一个国家；无本地化预设表 / 译文表 / 独立场景库。
 */

/** 脚本主表对象（camelCase，与后端响应一致） */
export interface ScriptV2 {
  scriptId: string;
  parentScriptId: string | null;
  rootScriptId: string | null;
  source: string;
  status: string;
  qualityScore: number;
  title: string;
  categoryCode: string;
  sku: string | null;
  refVideoUrl: string | null;
  countryCode: string;
  langCode: string;
  charId: string | null;
  charDesc: string | null;
  voiceCode: string;
  speed: string;
  stressWords: string | null;
  styling: string;
  bgmId: string;
  hookType: string;
  shotCount: number | null;
  planDuration: number | null;
  scoredAt: string | null;
  createdAt: string;
  isDeleted: boolean;
}

/** 分镜行对象（camelCase） */
export interface ScriptShotV2 {
  scriptId: string;
  shotNo: number;
  sceneName: string;
  sceneDesc: string | null;
  duration: number;
  shotSize: string | null;
  camera: string | null;
  transition: string | null;
  visualDesc: string | null;
  action: string | null;
  voiceTextCn: string;
  voiceTextLocal: string;
  stickerText: string | null;
  refNeed: string | null;
  sfx: string | null;
  postIntent: string | null;
  charCount: number | null;
  isDeleted: boolean;
}

/** 主表 17 个可写字段（新建 / 更新白名单） */
export interface ScriptEditableFields {
  title: string;
  categoryCode: string;
  sku: string | null;
  source: string;
  status: string;
  qualityScore: number;
  refVideoUrl: string | null;
  countryCode: string;
  langCode: string;
  charId: string | null;
  charDesc: string | null;
  voiceCode: string;
  speed: string;
  stressWords: string | null;
  styling: string;
  bgmId: string;
  hookType: string;
}

/** 下拉字典项：兼容后端返回纯字符串或 { value, label } 对象两种形状；人物项附带 countryCode / voiceCode */
export type MetaOption = string | {
  value: string;
  label: string;
  countryCode?: string;
  voiceCode?: string;
};

/** GET /meta 响应 */
export interface ScriptMeta {
  statusOptions: MetaOption[];
  sourceOptions: MetaOption[];
  hookTypeOptions: MetaOption[];
  speedOptions: MetaOption[];
  countries: MetaOption[];
  langs: MetaOption[];
  bgms: MetaOption[];
  chars: MetaOption[];
  categories: MetaOption[];
}

export interface ScriptListParams {
  page?: number;
  pageSize?: number;
  keyword?: string;
  status?: string;
  source?: string;
  countryCode?: string;
  langCode?: string;
  categoryCode?: string;
  sku?: string;
}

export interface ScriptListResult {
  items: ScriptV2[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ScriptExportResult {
  script: ScriptV2;
  shots: ScriptShotV2[];
  exportedAt: string;
}

const enc = (id: string): string => encodeURIComponent(id);

/** 1. 列表（筛选 + 分页） */
export async function listScriptsV2(params: ScriptListParams): Promise<ScriptListResult> {
  const res = await axiosForBackend.get('/api/v2/scripts', { params });
  return res.data;
}

/** 2. 下拉字典 */
export async function getScriptMetaV2(): Promise<ScriptMeta> {
  const res = await axiosForBackend.get('/api/v2/scripts/meta');
  return res.data;
}

/** 3. 新建（必填：title/categoryCode/countryCode/langCode/voiceCode/styling/bgmId/hookType） */
export async function createScriptV2(
  payload: Partial<ScriptEditableFields>,
): Promise<ScriptV2> {
  const res = await axiosForBackend.post('/api/v2/scripts', payload);
  return res.data;
}

/** 4. 详情 */
export async function getScriptV2(id: string): Promise<ScriptV2> {
  const res = await axiosForBackend.get(`/api/v2/scripts/${enc(id)}`);
  return res.data;
}

/** 5. 更新主表（白名单 17 字段） */
export async function updateScriptV2(
  id: string,
  payload: Partial<ScriptEditableFields>,
): Promise<ScriptV2> {
  const res = await axiosForBackend.put(`/api/v2/scripts/${enc(id)}`, payload);
  return res.data;
}

/** 6. 打分（1–10） */
export async function scoreScriptV2(
  id: string,
  payload: { qualityScore: number },
): Promise<ScriptV2> {
  const res = await axiosForBackend.put(`/api/v2/scripts/${enc(id)}/score`, payload);
  return res.data;
}

/** 7. 改状态 */
export async function updateScriptStatusV2(
  id: string,
  payload: { status: string },
): Promise<ScriptV2> {
  const res = await axiosForBackend.put(`/api/v2/scripts/${enc(id)}/status`, payload);
  return res.data;
}

/** 8. 升版（-v2、-v3…） */
export async function upgradeScriptV2(
  id: string,
  payload: { title?: string },
): Promise<ScriptV2> {
  const res = await axiosForBackend.post(`/api/v2/scripts/${enc(id)}/upgrade`, payload);
  return res.data;
}

/** 9. 裂变（-f1、-f2…） */
export async function forkScriptV2(id: string, payload: { title?: string }): Promise<ScriptV2> {
  const res = await axiosForBackend.post(`/api/v2/scripts/${enc(id)}/fork`, payload);
  return res.data;
}

/** 10. 分镜列表 */
export async function getScriptShotsV2(id: string): Promise<{ items: ScriptShotV2[]; total: number }> {
  const url = `/api/v2/scripts/${enc(id)}/shots`;
  try {
    const res = await axiosForBackend.get(url, { withCredentials: true });
    return res.data?.items ?? res.data ?? { items: [], total: 0 };
  } catch (err) {
    // 一次重试：偶发网络/会话抖动时避免直接空表
    const res = await axiosForBackend.get(url, { withCredentials: true });
    void err;
    return res.data?.items ?? res.data ?? { items: [], total: 0 };
  }
}

/** 分镜整表保存载荷（系统列 script_id / char_count / is_deleted 由后端维护，不回传） */
export interface ScriptShotPayload {
  shotNo: number;
  sceneName: string;
  sceneDesc: string | null;
  duration: number;
  shotSize: string | null;
  camera: string | null;
  transition: string | null;
  visualDesc: string | null;
  action: string | null;
  voiceTextCn: string;
  voiceTextLocal: string;
  stickerText: string | null;
  refNeed: string | null;
  sfx: string | null;
  postIntent: string | null;
}

/** 11. 分镜整表保存 */
export async function saveScriptShotsV2(
  id: string,
  shots: ScriptShotPayload[],
): Promise<{ items: ScriptShotV2[]; total: number }> {
  const res = await axiosForBackend.put(`/api/v2/scripts/${enc(id)}/shots`, { shots });
  return res.data.items ?? res.data ?? { items: [], total: 0 };
}

/** 12. 导出 JSON */
export async function exportScriptV2(id: string): Promise<ScriptExportResult> {
  const res = await axiosForBackend.get(`/api/v2/scripts/${enc(id)}/export`);
  return res.data;
}

/** 13. 软删除（连带分镜） */
export async function deleteScriptV2(id: string): Promise<{ scriptId: string; deleted: boolean }> {
  const res = await axiosForBackend.delete(`/api/v2/scripts/${enc(id)}`);
  return res.data;
}

/** 模板表格条目 */
export interface TemplateItem {
  label: string;
  field?: string;
  rule: string;
  good?: string;
  bad?: string;
}

/** 模板段落：有 columns + items 渲染表格，否则渲染 bullets 清单 */
export interface TemplateSection {
  key: string;
  title: string;
  intro?: string;
  columns?: string[];
  items: TemplateItem[];
  bullets?: string[];
}

/** GET /api/v2/scripts/template 响应 */
export interface ScriptTemplate {
  version: string;
  title: string;
  subtitle: string;
  sections: TemplateSection[];
  defaults: Record<string, string | number>;
  promptText: string;
  docxFileName: string;
}

/** 14. 脚本模板（四段式，只读） */
export async function getScriptTemplateV2(): Promise<ScriptTemplate> {
  const res = await axiosForBackend.get('/api/v2/scripts/template');
  return res.data;
}

/** 15. 模板 docx（二进制 blob，前端按 docxFileName 落盘） */
export async function downloadScriptTemplateDocx(): Promise<Blob> {
  const res = await axiosForBackend.get('/api/v2/scripts/template.docx', {
    responseType: 'blob',
  });
  return res.data;
}
