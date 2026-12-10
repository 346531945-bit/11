export interface FinalVideoShotMaterial {
  shotNo: string;
  videoTaskId: string;
  videoUrl: string;
  audioUrl: string;
  subtitle: string;
  subtitleChinese?: string;
  duration: string;
  audioDuration: number;
  status: string;
  highlights?: string[];
  stickers?: StickerConfig[];
}

export type SubtitleAnimation = 'fade' | 'pop' | 'typewriter' | 'wave' | 'slide-up';

export type SubtitlePosition = 'top' | 'middle' | 'bottom';

export type SubtitleHighlightColor = 'gold' | 'red' | 'white' | 'yellow';

export type SubtitleLanguage = 'vn' | 'th' | 'id' | 'en' | 'zh';

export type ColorPreset = 'none' | 'vivid' | 'warm' | 'cool' | 'cinema';

export type TransitionStyle =
  | 'none'
  | 'fade'
  | 'dissolve'
  | 'zoom'
  | 'push-left'
  | 'slide-up'
  | 'slide-down'
  | 'blur-fade'
  | 'glitch';

export type StickerType =
  | 'price'
  | 'badge'
  | 'bubble'
  | 'arrow'
  | 'highlight-circle'
  | 'countdown-number'
  | 'icon-check'
  | 'icon-star'
  | 'icon-fire'
  | 'progress-percent';
export type StickerPosition =
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right'
  | 'center';

export interface StickerConfig {
  type: StickerType;
  text: string;
  position: StickerPosition;
  startFrame?: number;
  durationFrames?: number;
  color?: string;
  bgColor?: string;
}

export interface VideoConfig {
  shots: FinalVideoShotMaterial[];
  showChineseSubtitle: boolean;
  width: number;
  height: number;
  fps: number;
  hasIntro: boolean;
  hasOutro: boolean;
  brandName: string;
  bgmEnabled: boolean;
  bgmTrackId?: string;
  bgmVolume: number;
  bgmDucking: boolean;
  transitionStyle: TransitionStyle;
  subtitleAnimation: SubtitleAnimation;
  subtitleStyle?: 'simple' | 'darkbg';
  subtitlePosition?: SubtitlePosition;
  subtitleHighlightColor?: SubtitleHighlightColor;
  subtitleLanguage?: SubtitleLanguage;
  enableKenBurns: boolean;
  colorPreset: ColorPreset;
  stickers: StickerConfig[];
  showProgressBar: boolean;
  showBrandWatermark: boolean;
  crf: number;
  ttsVoiceId?: string;
  callToAction?: string;
}
