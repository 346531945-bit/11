import { Type } from 'class-transformer';
import { IsArray, IsIn, IsOptional, IsString } from 'class-validator';
import { MARKETS } from '@shared/api.interface';
import type { BatchGenerateScriptsRequest } from '@shared/api.interface';

export class BatchGenerateScriptsDto implements BatchGenerateScriptsRequest {
  @IsArray()
  @IsString({ each: true })
  @Type(() => String)
  productIds!: string[];

  @IsOptional()
  @IsString()
  additionalRequirements?: string;

  @IsOptional()
  @IsString()
  characterId?: string;

  @IsOptional()
  @IsString()
  @IsIn(MARKETS)
  market?: 'cn' | 'vn' | 'th' | 'id' | 'en';
}
