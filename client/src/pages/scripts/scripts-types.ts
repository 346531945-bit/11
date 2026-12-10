import type {
  Script,
  ScriptShot,
  MasterStructure,
  Localization,
} from '@shared/api.interface';

export type { Script, ScriptShot, MasterStructure, Localization };
import type { TagColor } from '@client/src/components/ui/Tag';

export interface ScriptFormState {
  code: string;
  source: string;
  category: string;
  market: string;
  duration: string;
  hookType: string;
  quality: string;
  relatedProductCode: string;
  referenceVideo: string;
  referenceVideoUrl: string;
  characterId: string;
  characterName: string;
  masterStructure: MasterStructure;
  localization: Localization;
  beforeAfter: string;
  shots: ScriptShot[];
  fullNarration: string;
  negativePromptsText: string;
  title: string;
  description: string;
  callToAction: string;
  stickerConfig: Record<string, unknown>;
  status: string;
}

export const emptyMasterStructure: MasterStructure = {
  hookType: '',
  overallStructure: '',
  shotCount: '',
  lensLanguage: '',
  transitionStyle: '',
  bgmStyle: '',
  kenBurns: true,
};

export const emptyLocalization: Localization = {
  narrationLanguage: '中文',
  subtitleLanguage: '中文',
  nationality: '中国',
  characterSetting: '',
  sceneStyle: '',
  voiceTimbre: '',
  subtitleStyle: '',
  speechRate: '',
  subtitleAnimation: 'fade',
  highlights: [],
  stickers: [],
};

export const emptyShot: ScriptShot = {
  shotNo: '',
  duration: '',
  shotType: '',
  shotAngle: '',
  transition: '',
  description: '',
  dialogueOriginal: '',
  dialogueChinese: '',
  subtitle: '',
  action: '',
  expression: '',
  soundEffect: '',
};

export const initialFormState: ScriptFormState = {
  code: '',
  source: 'manual',
  category: '',
  market: 'vn',
  duration: '',
  hookType: '',
  quality: '普通',
  relatedProductCode: '',
  referenceVideo: '',
  referenceVideoUrl: '',
  characterId: '',
  characterName: '',
  masterStructure: { ...emptyMasterStructure },
  localization: { ...emptyLocalization },
  beforeAfter: '',
  shots: [],
  fullNarration: '',
  negativePromptsText: '',
  title: '',
  description: '',
  callToAction: '',
  stickerConfig: {},
  status: 'completed',
};

// Hook type 常见取值
export const HOOK_TYPES = [
  '效果展示开场',
  '痛点开场',
  '对比开场',
  '提问开场',
  '场景代入开场',
  '价格开场',
] as const;

// 时长区间选项
export const DURATION_RANGES = [
  { value: '', label: '全部' },
  { value: 'under15', label: '15s以内' },
  { value: '15to30', label: '15-30s' },
  { value: '30to60', label: '30-60s' },
  { value: 'over60', label: '60s以上' },
] as const;

export function parseDurationSeconds(duration: string): number {
  if (!duration) return 0;
  const match = duration.match(/([\d.]+)\s*s/i);
  if (match) return Number(match[1]);
  const numMatch = duration.match(/([\d.]+)/);
  if (numMatch) return Number(numMatch[1]);
  return 0;
}

export function matchesDurationRange(duration: string, range: string): boolean {
  if (!range) return true;
  const sec = parseDurationSeconds(duration);
  switch (range) {
    case 'under15':
      return sec > 0 && sec < 15;
    case '15to30':
      return sec >= 15 && sec <= 30;
    case '30to60':
      return sec > 30 && sec <= 60;
    case 'over60':
      return sec > 60;
    default:
      return true;
  }
}

export function sourceColor(source: string): TagColor {
  const s = source.toLowerCase();
  if (s === 'manual' || source === '人工上传') return 'blue';
  if (s === 'ai' || source === 'AI 生成' || source === 'AI生成') return 'pink';
  if (s === 'ai_fission' || source === 'AI裂变') return 'pink';
  if (s === 'competitor' || source === '爆款拆解' || source === '爆款复刻') return 'yellow';
  if (s === 'creative_tracking' || source === '创意采集') return 'blue';
  return 'gray';
}

export function qualityColor(quality: string): TagColor {
  return quality === '优质' ? 'green' : 'gray';
}

export function statusColor(status: string): TagColor {
  if (status === 'draft') return 'gray';
  if (status === 'generating') return 'yellow';
  if (status === 'completed') return 'green';
  if (status === 'error') return 'red';
  if (status === 'produced') return 'blue';
  return 'gray';
}

export const SCRIPT_STATUS_LABELS: Record<string, string> = {
  draft: '草稿',
  generating: '生成中',
  completed: '已完成',
  error: '失败',
  produced: '已投产',
};

export function formatEmpty(value: string | undefined | null): string {
  if (value === undefined || value === null || value === '') {
    return '-- 待补充 --';
  }
  return value;
}

export function isEmpty(value: string | undefined | null): boolean {
  return value === undefined || value === null || value === '';
}

export const inputClass =
  'w-full bg-background border border-border rounded-md px-3 py-2 text-sm text-foreground focus:border-primary focus:outline-none transition-colors';
export const labelClass = 'block text-sm text-muted-foreground mb-1.5';
export const selectClass = inputClass;
