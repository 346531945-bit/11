import {
  IsArray,
  IsBoolean,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';

export class UpdateTemplateDefDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  promptTemplate?: string;

  @IsOptional()
  @IsString()
  negativePrompt?: string;

  @IsOptional()
  @IsObject()
  textPolicy?: Record<string, unknown>;

  @IsOptional()
  @IsArray()
  @IsObject({ each: true })
  @Type(() => Object)
  sellingPoints?: Array<{ label: string; value: string }>;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  designPrincipleRefs?: string[];

  @IsOptional()
  @IsArray()
  @IsObject({ each: true })
  @Type(() => Object)
  abVariants?: Array<{
    key: string;
    titleSubtitle: string;
    sellingPoints: unknown;
  }>;

  @IsOptional()
  @IsNumber()
  @Min(0)
  sortOrder?: number;

  @IsOptional()
  @IsBoolean()
  isEnabled?: boolean;

  @IsOptional()
  @IsNumber()
  @Min(1)
  version?: number;

  @IsOptional()
  @IsString()
  sampleImageUrl?: string;

  @IsOptional()
  @IsArray()
  @IsObject({ each: true })
  @Type(() => Object)
  textZones?: Array<Record<string, unknown>>;
}
