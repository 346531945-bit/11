import type { TagColor } from '@client/src/components/ui/Tag';

/** 脚本域 V2 状态枚举（固定中文取值，前端与后端契约一致） */
export const SCRIPT_V2_STATUSES = ['草稿', '生成中', '已完成', '失败', '已投产'] as const;

export const STATUS_TAG_COLOR: Record<string, TagColor> = {
  草稿: 'gray',
  生成中: 'yellow',
  已完成: 'green',
  失败: 'red',
  已投产: 'blue',
};

/** 钩子类型 10 个固定取值 */
export const HOOK_TYPE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'pain_point', label: '痛点开场' },
  { value: 'suspense', label: '悬念开场' },
  { value: 'before_after', label: '前后对比' },
  { value: 'result_first', label: '结果前置' },
  { value: 'creative', label: '创意开场' },
  { value: 'identity', label: '身份代入' },
  { value: 'counter_intuitive', label: '反常识开场' },
  { value: 'scenario', label: '场景代入' },
  { value: 'number_list', label: '数字清单' },
  { value: 'process', label: '流程展示' },
];

export function hookTypeLabel(value: string | null | undefined): string {
  if (!value) return '--';
  const hit = HOOK_TYPE_OPTIONS.find((o) => o.value === value);
  return hit ? hit.label : value;
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '--';
  return value.replace('T', ' ').slice(0, 16);
}

export function formatNumber(value: number | null | undefined, fallback = '--'): string {
  if (value === null || value === undefined) return fallback;
  return String(value);
}
