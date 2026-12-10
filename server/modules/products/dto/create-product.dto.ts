import { Type } from 'class-transformer';
import { IsArray, IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import type { CreateProductRequest } from '@shared/api.interface';

export class CreateProductDto implements CreateProductRequest {
  @IsString()
  code!: string;

  @IsString()
  name!: string;

  @IsOptional()
  @IsString()
  category?: string;

  @IsArray()
  @IsString({ each: true })
  @Type(() => String)
  sellingPoints!: string[];

  @IsString()
  targetAudience!: string;

  @IsOptional()
  @IsString()
  painPoints?: string;

  @IsOptional()
  @IsString()
  uniqueSellingPoint?: string;

  @IsOptional()
  @IsString()
  material?: string;

  @IsOptional()
  @IsString()
  sizeSpec?: string;

  @IsOptional()
  @IsString()
  recommendedScene?: string;

  @IsArray()
  @IsString({ each: true })
  @Type(() => String)
  refImages!: string[];

  // 预留字段，暂未使用
  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  howToUse?: string;

  @IsOptional()
  @IsString()
  hookType?: string;

  @IsOptional()
  @IsString()
  negativeConstraints?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @Type(() => String)
  styleTags?: string[];

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  @Type(() => Number)
  shortVideoScore?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  @Type(() => Number)
  visualImpactScore?: number;

  @IsOptional()
  @Type(() => Number)
  cost?: number;

  @IsOptional()
  @IsString()
  functionDesc?: string;

}
