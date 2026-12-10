import { Type } from 'class-transformer';
import { IsArray, IsOptional, IsString } from 'class-validator';
import type { BatchCreateVideoTasksRequest } from '@shared/api.interface';

export class BatchCreateVideoTasksDto implements BatchCreateVideoTasksRequest {
  @IsArray()
  @IsString({ each: true })
  @Type(() => String)
  scriptIds!: string[];

  @IsOptional()
  @IsString()
  productId?: string;

  @IsOptional()
  @IsString()
  characterId?: string;

  @IsOptional()
  @IsString()
  model?: string;

  @IsOptional()
  @IsString()
  duration?: string;

  @IsOptional()
  @IsString()
  resolution?: string;

  @IsOptional()
  @IsString()
  aspectRatio?: string;
}
