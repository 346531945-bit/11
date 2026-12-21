import type { TagColor } from '@client/src/components/ui/Tag';
import type { MetaOption } from '@client/src/api/script-v2';

/** 状态固定取值（与后端契约一致） */
export const SCRIPT_V2_STATUSES = ['草稿', '生成中', '已完成', '失败', '已投产'] as const;

/** 来源固定取值 */
export const SCRIPT_V2_SOURCES = ['人工', 'AI生成', 'AI重生', '爆款复刻', '裂变', '创意采集'] as const;

/** 语速固定取值 */
export const SPEED_OPTIONS = ['0.9', '1.0', '1.1'] as const;

/** 钩子类型 10 个固定取值（前 6 个沿用旧系统，后 4 个新增） */
export const HOOK_TYPE_VALUES = [
  '效果展示开场',
  '痛点开场',
  '对比开场',
  '提问开场',
  '场景代入开场',
  '价格开场',
  '反常识开场',
  '数字开场',
  '悬念开场',
  '真人出镜开场',
] as const;

export const STATUS_TAG_COLOR: Record<string, TagColor> = {
  草稿: 'gray',
  生成中: 'yellow',
  已完成: 'green',
  失败: 'red',
  已投产: 'blue',
};

/** 归一化下拉字典项：兼容纯字符串与 { value, label } 两种后端形状 */
export function optionValue(opt: MetaOption): string {
  return typeof opt === 'string' ? opt : opt.value;
}

export function optionLabel(opt: MetaOption): string {
  return typeof opt === 'string' ? opt : opt.label || opt.value;
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '--';
  return value.replace('T', ' ').slice(0, 16);
}

export function formatNumber(value: number | null | undefined, fallback = '--'): string {
  if (value === null || value === undefined) return fallback;
  return String(value);
}

/** 贴纸关键词校验：为空放行；非空必须是单个关键词，不含空格 / 逗号 / 顿号 / 斜杠，长度 ≤ 20 */
export function validateStickerText(text: string | null | undefined): string | null {
  const value = (text ?? '').trim();
  if (value === '') return null;
  if (value.length > 20) return '贴纸关键词长度不能超过 20 个字符';
  if (/[\s,，、/／]/.test(value)) return '贴纸关键词只能填单个关键词，不能含空格、逗号、顿号或斜杠';
  return null;
}

/** 质量分校验：1–10 整数 */
export function validateQualityScore(score: number | null | undefined): string | null {
  if (score === null || score === undefined || Number.isNaN(score)) return '质量分为必填';
  if (!Number.isInteger(score) || score < 1 || score > 10) return '质量分必须是 1–10 的整数';
  return null;
}
