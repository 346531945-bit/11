import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';
import { MARKETS } from '@shared/api.interface';
import type { CreateFlowRunRequest } from '@shared/api.interface';

const TRANSITION_STYLES = [
  'none', 'fade', 'dissolve', 'zoom', 'push-left',
  'slide-up', 'slide-down', 'blur-fade', 'glitch',
] as const;

const COLOR_PRESETS = ['none', 'vivid', 'warm', 'cool', 'cinema'] as const;

export class CreateFlowRunDto implements CreateFlowRunRequest {
  @IsUUID()
  scriptId!: string;

  @IsOptional()
  @IsUUID()
  productId?: string;

  @IsOptional()
  @IsUUID()
  characterId?: string;

  @IsOptional()
  @IsString()
  @IsIn(MARKETS)
  market?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  shotNos?: string[];

  @IsOptional()
  @IsString()
  resolution?: string;

  @IsOptional()
  @IsString()
  aspectRatio?: string;

  @IsOptional()
  @IsString()
  duration?: string;

  @IsOptional()
  @IsString()
  stylePrompt?: string;

  @IsOptional()
  @IsBoolean()
  autoGenerateTitle?: boolean;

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
  @IsIn(['simple', 'darkbg'])
  subtitleStyle?: 'simple' | 'darkbg';

  @IsOptional()
  @IsString()
  bgmTrackId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100)
  bgmVolume?: number;

  @IsOptional()
  @IsBoolean()
  bgmDucking?: boolean;

  @IsOptional()
  @IsString()
  subtitleAnimation?: string;

  @IsOptional()
  @IsBoolean()
  enableKenBurns?: boolean;

  @IsOptional()
  @IsIn(COLOR_PRESETS)
  colorPreset?: string;

  @IsOptional()
  @IsBoolean()
  showStickers?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(15)
  @Max(30)
  crf?: number;

  @IsOptional()
  @IsString()
  ttsVoiceId?: string;

  @IsOptional()
  @IsIn(['top', 'middle', 'bottom'])
  subtitlePosition?: 'top' | 'middle' | 'bottom';

  @IsOptional()
  @IsIn(['gold', 'red', 'white', 'yellow'])
  subtitleHighlightColor?: string;

  @IsOptional()
  @IsIn(['default', 'tiktok-hd'])
  presetName?: string;

  @IsOptional()
  @IsBoolean()
  dryRun?: boolean;
}
