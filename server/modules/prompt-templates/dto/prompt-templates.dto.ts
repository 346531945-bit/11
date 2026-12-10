import {
  IsString,
  IsOptional,
  IsBoolean,
  MaxLength,
  IsInt,
  Min,
  Max,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';

export class ListPromptTemplatesQuery {
  @IsOptional()
  @IsString()
  @MaxLength(50)
  scene?: string;

  @IsOptional()
  @IsString()
  @MaxLength(10)
  market?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  category?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  productCode?: string;

  @IsOptional()
  @Transform(({ obj, key }) => (obj[key] === 'true' ? true : obj[key] === 'false' ? false : obj[key]))
  @IsBoolean()
  isEnabled?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  group?: string;
}

export class CreatePromptTemplateDto {
  @IsString()
  @MaxLength(50)
  code!: string;

  @IsString()
  @MaxLength(50)
  scene!: string;

  @IsString()
  @MaxLength(50)
  templateKey!: string;

  @IsString()
  @MaxLength(100)
  name!: string;

  @IsString()
  promptTemplate!: string;

  @IsOptional()
  @IsString()
  negativePrompt?: string;

  @IsOptional()
  @IsString()
  extraNegative?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  category?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  productCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(10)
  market?: string;

  @IsOptional()
  @IsBoolean()
  @Transform(({ obj, key }) => (obj[key] === 'true' ? true : obj[key] === 'false' ? false : obj[key]))
  isEnabled?: boolean;
}

export class UpdatePromptTemplateDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @IsString()
  promptTemplate?: string;

  @IsOptional()
  @IsString()
  negativePrompt?: string;

  @IsOptional()
  @IsString()
  extraNegative?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  category?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  productCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(10)
  market?: string;

  @IsOptional()
  @IsBoolean()
  isEnabled?: boolean;
}

export class PreviewPromptTemplateDto {
  @IsString()
  promptTemplate!: string;

  @IsOptional()
  @IsString()
  productName?: string;

  @IsOptional()
  @IsString()
  characterPrefix?: string;

  @IsOptional()
  @IsString()
  marketStyle?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  material?: string;

  @IsOptional()
  @IsString()
  keyStructure?: string;

  @IsOptional()
  @IsString()
  usageScenario?: string;

  @IsOptional()
  @IsString()
  beforeAfter?: string;

  @IsOptional()
  @IsString()
  uniqueSellingPoint?: string;

  @IsOptional()
  @IsString()
  colorVariants?: string;
}
