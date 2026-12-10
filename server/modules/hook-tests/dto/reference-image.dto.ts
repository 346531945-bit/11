import {
  IsString,
  IsOptional,
  IsIn,
  IsInt,
  Min,
  IsArray,
  ArrayNotEmpty,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { HOOK_TEST_REF_CATEGORIES, HOOK_TEST_REF_SOURCE_TYPES } from '@shared/api.interface';

export class AddRefImageDto {
  @IsIn(HOOK_TEST_REF_CATEGORIES)
  category!: 'product' | 'character' | 'scene';

  @IsString()
  imageUrl!: string;

  @IsOptional()
  @IsString()
  filePath?: string;

  @IsOptional()
  @IsString()
  bucketId?: string;

  @IsOptional()
  @IsString()
  label?: string;

  @IsOptional()
  @IsString()
  note?: string;

  @IsOptional()
  @IsString()
  source?: string;

  @IsOptional()
  @IsString()
  sourceRef?: string;

  @IsOptional()
  @IsIn(HOOK_TEST_REF_SOURCE_TYPES)
  sourceType?: 'upload' | 'product_library' | 'character_library';

  @IsOptional()
  @IsString()
  sourceRefId?: string;
}

export class AddRefImagesBatchDto {
  @IsArray()
  @ArrayNotEmpty()
  @ValidateNested({ each: true })
  @Type(() => AddRefImageDto)
  items!: AddRefImageDto[];
}

export class UpdateRefImageDto {
  @IsOptional()
  @IsIn(HOOK_TEST_REF_CATEGORIES)
  category?: 'product' | 'character' | 'scene';

  @IsOptional()
  @IsString()
  label?: string;

  @IsOptional()
  @IsString()
  note?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  displayOrder?: number;
}

export class ReorderRefImagesDto {
  @IsArray()
  @ArrayNotEmpty()
  orderedIds!: string[];
}
