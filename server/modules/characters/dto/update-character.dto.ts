import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsIn, IsObject, IsOptional, IsString } from 'class-validator';
import { MARKETS, COUNTRIES } from '@shared/api.interface';
import type { CharacterProfile, UpdateCharacterRequest } from '@shared/api.interface';

export class UpdateCharacterDto implements UpdateCharacterRequest {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  code?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  modelInfo?: string;

  @IsOptional()
  @IsString()
  @IsIn(COUNTRIES)
  country?: 'vn' | 'th' | 'id' | 'cn' | 'en';

  @IsOptional()
  @IsString()
  avatar?: string;

  @IsOptional()
  @IsString()
  source?: string;

  @IsOptional()
  @IsString()
  relatedProductCode?: string;

  @IsOptional()
  @IsString()
  relatedScriptCode?: string;

  @IsOptional()
  @IsBoolean()
  isRecommended?: boolean;

  @IsOptional()
  @IsString()
  featureDescription?: string;

  @IsOptional()
  @IsString()
  @IsIn(MARKETS)
  market?: 'cn' | 'vn' | 'th' | 'id' | 'en';

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @Type(() => String)
  styleTags?: string[];

  @IsOptional()
  @IsString()
  vibe?: string;

  @IsOptional()
  @IsObject()
  characterProfile?: CharacterProfile;

  @IsOptional()
  @IsIn(['ai_generated', 'user_upload', 'mixed'] as const)
  uploadSource?: 'ai_generated' | 'user_upload' | 'mixed';

  @IsOptional()
  @IsObject()
  uploadedImages?: Record<string, unknown>;

  @IsOptional()
  @IsString()
  frontImageUrl?: string;

  @IsOptional()
  @IsString()
  sideImageUrl?: string;

  @IsOptional()
  @IsString()
  backImageUrl?: string;

  @IsOptional()
  @IsString()
  threeViewImageUrl?: string;
}
