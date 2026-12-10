import { Type } from 'class-transformer';
import {
  IsInt,
  IsIn,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import {
  PRODUCT_IMAGE_SET_STATUSES,
  MARKETS,
} from '@shared/api.interface';

export class QueryProductImageSetDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  pageSize?: number;

  @IsOptional()
  @IsString()
  @IsIn(PRODUCT_IMAGE_SET_STATUSES)
  status?: 'queued' | 'generating' | 'succeeded' | 'failed';

  @IsOptional()
  @IsString()
  productCode?: string;

  @IsOptional()
  @IsString()
  @IsIn(MARKETS)
  market?: 'cn' | 'vn' | 'th' | 'id' | 'en';
}
