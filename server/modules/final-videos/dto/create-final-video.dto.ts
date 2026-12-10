import {
  IsString,
  IsOptional,
  IsBoolean,
  IsIn,
  Min,
  Max,
  IsInt,
} from 'class-validator';
import { Type } from 'class-transformer';
import {
  SUBTITLE_ANIMATIONS,
  BGM_TRACK_IDS,
} from '@shared/api.interface';
import type { CreateFinalVideoRequest } from '@shared/api.interface';

const TRANSITION_STYLES = [
  'none', 'fade', 'dissolve', 'zoom', 'push-left',
  'slide-up', 'slide-down', 'blur-fade', 'glitch',
] as const;

const COLOR_PRESETS = ['none', 'vivid', 'warm', 'cool', 'cinema'] as const;

export class CreateFinalVideoDto implements CreateFinalVideoRequest {
  @IsString()
  scriptCode!: string;

  @IsOptional()
  @IsBoolean()
  showChineseSubtitle?: boolean;

  @IsOptional()
  @IsBoolean()
  bgmEnabled?: boolean;

  @IsOptional()
  @IsIn(TRANSITION_STYLES)
  transitionStyle?: string;

  @IsOptional()
  @IsIn(['720p', '1080p'])
  resolution?: string;

  @IsOptional()
  @IsIn(BGM_TRACK_IDS)
  bgmTrackId?: 'upbeat-pop' | 'energetic-electronic' | 'dramatic-cinematic' | 'chill-relaxing' | 'inspiring-piano' | 'tropical-house' | 'lofi-beats' | 'epic-cinematic' | 'punchy-sales' | 'ambient-pad';

  @IsOptional()
  @Type(() => Number)
  @Min(0)
  @Max(100)
  bgmVolume?: number;

  @IsOptional()
  @IsBoolean()
  bgmDucking?: boolean;

  @IsOptional()
  @IsIn(['simple', 'darkbg'])
  subtitleStyle?: 'simple' | 'darkbg';

  @IsOptional()
  @IsIn(['top', 'middle', 'bottom'])
  subtitlePosition?: 'top' | 'middle' | 'bottom';

  @IsOptional()
  @IsIn(SUBTITLE_ANIMATIONS)
  subtitleAnimation?: 'fade' | 'pop' | 'typewriter' | 'wave' | 'slide-up';

  @IsOptional()
  @IsBoolean()
  enableKenBurns?: boolean;

  @IsOptional()
  @IsIn(COLOR_PRESETS)
  colorPreset?: 'none' | 'vivid' | 'warm' | 'cool' | 'cinema';

  @IsOptional()
  @IsBoolean()
  showStickers?: boolean;

  @IsOptional()
  @IsBoolean()
  showProgressBar?: boolean;

  @IsOptional()
  @IsBoolean()
  showBrandWatermark?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(15)
  @Max(30)
  crf?: number;

  @IsOptional()
  @IsString()
  shotOrder?: string;

  @IsOptional()
  @IsString()
  ttsVoiceId?: string;

  @IsOptional()
  @IsIn(['gold', 'red', 'white', 'yellow'])
  subtitleHighlightColor?: 'gold' | 'red' | 'white' | 'yellow';

  @IsOptional()
  @IsIn(['default', 'tiktok-hd'])
  presetName?: 'default' | 'tiktok-hd';
}
