import { Type } from 'class-transformer';
import { IsArray, IsOptional, IsString, IsObject } from 'class-validator';

export class BatchFromVideoDto {
  @IsArray()
  @IsString({ each: true })
  @Type(() => String)
  productIds!: string[];

  @IsObject()
  analysisStructure!: Record<string, unknown>;

  @IsOptional()
  @IsString()
  referenceVideoUrl?: string;
}
