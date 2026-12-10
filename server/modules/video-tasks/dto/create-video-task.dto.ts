import {
  IsArray,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { MARKETS, AI_TASK_TYPES, VIDEO_TASK_SOURCES, type CreateVideoTaskRequest, type ReferenceImageItem } from '@shared/api.interface';

export class ReferenceImageMetaDto implements ReferenceImageItem {
  @IsString()
  fileId!: string;

  @IsString()
  localUrl!: string;

  @IsOptional()
  @IsString()
  category?: 'product' | 'character' | 'scene' | 'style';

  @IsOptional()
  @IsString()
  label?: string;

  @IsOptional()
  @IsString()
  note?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  refIndex?: number;

  @IsOptional()
  @IsString()
  sourceType?: string;

  @IsOptional()
  @IsString()
  sourceRefId?: string;
}

export class CreateVideoTaskDto implements CreateVideoTaskRequest {
  @IsOptional()
  @IsUUID()
  productId?: string;

  @IsOptional()
  @IsUUID()
  scriptId?: string;

  @IsOptional()
  @IsUUID()
  characterId?: string;

  @IsOptional()
  @IsString()
  @IsIn(VIDEO_TASK_SOURCES)
  source?: 'production' | 'hook_test' | 'zhiying_playground';

  @IsString()
  model!: string;

  @IsString()
  duration!: string;

  @IsString()
  resolution!: string;

  @IsString()
  aspectRatio!: string;

  @IsOptional()
  @IsString()
  prompt?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  referenceImages?: string[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReferenceImageMetaDto)
  referenceImageMeta?: ReferenceImageItem[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  referenceVideos?: string[];

  @IsOptional()
  @IsString()
  shotNo?: string;

  @IsOptional()
  @IsString()
  storyboardImageUrl?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10)
  count?: number;

  @IsOptional()
  @IsString()
  @IsIn(MARKETS)
  market?: 'cn' | 'vn' | 'th' | 'id' | 'en';

  @IsOptional()
  @Type(() => String)
  @IsString()
  @IsIn(AI_TASK_TYPES)
  aiTaskType?: typeof AI_TASK_TYPES[number];

  @IsOptional()
  @IsString()
  providerConfigId?: string;
}
