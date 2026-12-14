import { axiosForBackend } from '@lark-apaas/client-toolkit/utils/getAxiosForBackend';
import type { Character } from '@shared/api.interface';

/**
 * V2 人物库（schema app.char），对应 /api/v2/characters。
 * 与旧 /api/characters（public.characters，字段 country / three_view_image_url 那套）彻底分开。
 */

export interface CharV2Item {
  charId: string;
  displayName: string | null;
  countryCode: string;
  /** 三视图原始值（逗号分隔或 JSON 数组字符串） */
  viewsUrl: string;
  /** 解析后的多图列表 */
  views: string[];
  voiceCode: string | null;
  createdAt: string;
}

export interface CharV2MetaCountry {
  value: string;
  label: string;
  voiceCode: string | null;
}

export interface CharV2Meta {
  countries: CharV2MetaCountry[];
  voices: string[];
}

export interface CharV2CreatePayload {
  charId?: string;
  displayName: string;
  countryCode: string;
  /** 三视图：字符串（逗号 / 换行 / 分号）或数组，后端统一存逗号分隔 */
  viewsUrl: string | string[];
  voiceCode: string;
}

export interface CharV2UpdatePayload {
  displayName?: string;
  countryCode?: string;
  viewsUrl?: string | string[];
  voiceCode?: string;
}

/** 前端生成人物编号：CHR- + 时间戳后 6 位（不用中文） */
export function generateCharId(): string {
  const stamp = String(Date.now()).slice(-6);
  return `CHR-${stamp}`;
}

/** 1. 列表（国家筛选 + 关键词 + 分页） */
export async function listCharactersV2(params: {
  page?: number;
  pageSize?: number;
  countryCode?: string;
  keyword?: string;
}): Promise<{ items: CharV2Item[]; total: number; page: number; pageSize: number }> {
  const res = await axiosForBackend.get('/api/v2/characters', { params });
  return res.data;
}

/** 2. 表单字典：国家下拉 + 音色候选 */
export async function getCharacterMetaV2(): Promise<CharV2Meta> {
  const res = await axiosForBackend.get('/api/v2/characters/meta');
  return res.data;
}

/** 3. 新建 */
export async function createCharacterV2(payload: CharV2CreatePayload): Promise<CharV2Item> {
  const res = await axiosForBackend.post('/api/v2/characters', payload);
  return res.data;
}

/** 4. 详情（不存在或已软删 → 404） */
export async function getCharacterV2(charId: string): Promise<CharV2Item> {
  const res = await axiosForBackend.get(`/api/v2/characters/${encodeURIComponent(charId)}`);
  return res.data;
}

/** 5. 更新（局部） */
export async function updateCharacterV2(
  charId: string,
  patch: CharV2UpdatePayload,
): Promise<CharV2Item> {
  const res = await axiosForBackend.patch(
    `/api/v2/characters/${encodeURIComponent(charId)}`,
    patch,
  );
  return res.data;
}

/** 6. 软删（仍被脚本引用时后端拒绝，message 原样返回） */
export async function deleteCharacterV2(charId: string): Promise<{ charId: string; deleted: boolean }> {
  const res = await axiosForBackend.delete(`/api/v2/characters/${encodeURIComponent(charId)}`);
  return res.data;
}

/**
 * 选择器适配：v2 item → 旧页面已在用的 Character 兼容形状。
 * id ← charId；name ← displayName || charId；country ← countryCode；
 * avatar ← views[0]；threeViewImageUrl / three_view_image_url ← viewsUrl；
 * views ← views；voiceCode ← voiceCode。
 */
function toLegacyCharacter(
  item: CharV2Item,
): Character & { views: string[]; voiceCode: string | null; three_view_image_url: string } {
  const views = item.views ?? [];
  const avatar = views[0] ?? '';
  const threeView = item.viewsUrl || avatar;
  return {
    id: item.charId,
    code: item.charId,
    name: item.displayName || item.charId,
    description: '',
    modelInfo: '',
    country: item.countryCode,
    featureDescription: '',
    avatar,
    source: 'manual',
    uploadSource: 'user_upload',
    uploadedImages: avatar ? { three_view: { url: avatar } } : {},
    relatedProductCode: '',
    relatedScriptCode: '',
    frontImageUrl: '',
    sideImageUrl: '',
    backImageUrl: '',
    threeViewImageUrl: threeView,
    generationModel: '',
    generationPrompt: '',
    generationError: '',
    generationStatus: undefined,
    isRecommended: false,
    characterProfile: {},
    createdAt: item.createdAt,
    updatedAt: item.createdAt,
    market: item.countryCode,
    styleTags: [],
    vibe: '',
    views,
    voiceCode: item.voiceCode,
    three_view_image_url: threeView,
  };
}

/** 选择器适配：返回旧 Character 兼容结构，供 flow / hook-tests / scripts 只读引用页复用 */
export async function listCharactersForPicker(
  countryCode?: string,
): Promise<{ items: Character[]; total: number }> {
  const res = await listCharactersV2({ pageSize: 200, countryCode });
  return { items: res.items.map(toLegacyCharacter), total: res.total };
}
