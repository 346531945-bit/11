import { Type } from 'class-transformer';
import { IsArray, IsOptional, IsString, IsObject } from 'class-validator';
import type { BatchGenerateScriptRequest } from '@shared/api.interface';

export class BatchGenerateScriptDto {
  @IsArray()
  @IsString({ each: true })
  @Type(() => String)
  productIds!: string[];

  @IsOptional()
  @IsString()
  referenceVideoUrl?: string;

  @IsOptional()
  @IsObject()
  analysisStructure?: Record<string, unknown>;
}
