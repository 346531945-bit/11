import {
  SCRIPT_SOURCE_LABELS,
  SCRIPT_QUALITY_LABELS,
  MARKET_LANGUAGES,
  MARKETS,
  MARKET_TTS_LANGUAGES,
  resolveMarket,
} from '@shared/api.interface';
import type { TagColor } from '@client/src/components/ui/Tag';

export function marketToLanguage(market: string): string {
  return MARKET_TTS_LANGUAGES[resolveMarket(market)];
}

// 从 MARKET_LANGUAGES 派生语言选项，确保与市场一一对应
export const LANGUAGE_OPTIONS = MARKETS.map((m) => ({
  value: MARKET_TTS_LANGUAGES[m],
  label: MARKET_LANGUAGES[m],
}));

export function isValidImageUrl(url: string): boolean {
  if (!url || !url.trim()) return false;
  return /^(https?:\/\/|data:image\/|\/)\S+$/i.test(url.trim());
}

export function sourceColor(source: string): TagColor {
  const s = source.toLowerCase();
  if (s === 'manual' || source === '人工上传') return 'blue';
  if (s === 'ai' || source === 'AI生成') return 'pink';
  if (s === 'competitor' || source === '爆款拆解' || source === '爆款复刻') return 'yellow';
  return 'gray';
}

export function qualityColor(quality: string): TagColor {
  return quality === '优质' || quality === 'premium' ? 'green' : 'gray';
}

export function sourceLabel(source: string): string {
  if (typeof source === 'string' && source in SCRIPT_SOURCE_LABELS) {
    return SCRIPT_SOURCE_LABELS[source as keyof typeof SCRIPT_SOURCE_LABELS];
  }
  return source || '—';
}

export function qualityLabel(quality: string): string {
  if (typeof quality === 'string' && quality in SCRIPT_QUALITY_LABELS) {
    return SCRIPT_QUALITY_LABELS[quality as keyof typeof SCRIPT_QUALITY_LABELS];
  }
  return quality || '—';
}

export function getProductThumbnails(refImages: string[] | undefined): string[] {
  if (!refImages) return [];
  return refImages.filter(Boolean).slice(0, 3);
}
