import { Type } from 'class-transformer';
import {
  IsInt,
  IsIn,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';
import { ERROR_TYPES } from '@shared/api.interface';

export class UpdateErrorDto {
  @IsOptional()
  @IsString()
  code?: string;

  @IsOptional()
  @IsString()
  @IsIn(ERROR_TYPES)
  type?: 'product_structure' | 'character_deformity' | 'scene_mismatch' | 'action_unreasonable';

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  relatedProduct?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  occurrenceCount?: number;

  @IsOptional()
  @IsString()
  scope?: string;

  @IsOptional()
  resolved?: boolean;

  @IsOptional()
  @IsString()
  resolvedNote?: string;
}
