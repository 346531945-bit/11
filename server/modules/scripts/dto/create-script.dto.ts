import { IsArray, IsIn, IsNotEmpty, IsObject, IsOptional, IsString } from 'class-validator';
import { Type } from 'class-transformer';
import {
  MARKETS,
  SCRIPT_SOURCES,
  SCRIPT_QUALITIES,
  type MasterStructure,
  type Localization,
  type ScriptShot,
} from '@shared/api.interface';

export class CreateScriptDto {
  @IsOptional()
  @IsString()
  code?: string;

  @IsString()
  @IsNotEmpty()
  @IsIn(SCRIPT_SOURCES)
  source!: 'manual' | 'ai' | 'competitor';

  @IsString()
  @IsNotEmpty()
  category!: string;

  @IsString()
  @IsNotEmpty()
  @IsIn(MARKETS)
  market!: 'cn' | 'vn' | 'th' | 'id' | 'en';

  @IsOptional()
  @IsString()
  duration?: string;

  @IsOptional()
  @IsString()
  hookType?: string;

  @IsOptional()
  @IsString()
  @IsIn(SCRIPT_QUALITIES)
  quality?: '普通' | '优质';

  @IsOptional()
  @IsObject()
  @Type(() => Object)
  masterStructure?: MasterStructure;

  @IsOptional()
  @IsObject()
  @Type(() => Object)
  localization?: Localization;

  @IsOptional()
  @IsString()
  beforeAfter?: string;

  @IsOptional()
  @IsArray()
  @IsObject({ each: true })
  @Type(() => Object)
  shots?: ScriptShot[];

  @IsOptional()
  @IsString()
  fullNarration?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  negativePrompts?: string[];

  @IsOptional()
  @IsString()
  characterId?: string;

  @IsOptional()
  @IsString()
  characterName?: string;

  @IsOptional()
  @IsString()
  relatedProductCode?: string;

  @IsOptional()
  @IsString()
  referenceVideo?: string;

  @IsOptional()
  @IsString()
  referenceVideoUrl?: string;

  @IsOptional()
  @IsString()
  title?: string;

  // 预留字段，暂未使用
  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  callToAction?: string;

  @IsOptional()
  @IsObject()
  @Type(() => Object)
  stickerConfig?: Record<string, unknown>;

  @IsOptional()
  @IsString()
  status?: string;
}
