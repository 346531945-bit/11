import {
  IsOptional,
  IsString,
  IsInt,
  Min,
  Max,
  IsArray,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { FINAL_VIDEO_STATUSES } from '@shared/api.interface';

export class FinalVideoListQueryDto {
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
  @Transform(({ obj, key, value }) => {
    const raw = obj[key];
    if (raw === '' || raw === undefined || raw === null) return undefined;
    const arr = Array.isArray(value) ? value : [value];
    const filtered = arr.filter((v: unknown) =>
      FINAL_VIDEO_STATUSES.includes(v as (typeof FINAL_VIDEO_STATUSES)[number]),
    );
    return filtered.length > 0 ? filtered : undefined;
  })
  @IsArray()
  @IsString({ each: true })
  status?: string[];

  @IsOptional()
  @Transform(({ obj, key, value }) =>
    obj[key] === '' ? undefined : value,
  )
  @IsString()
  productCode?: string;

  @IsOptional()
  @Transform(({ obj, key, value }) =>
    obj[key] === '' ? undefined : value,
  )
  @IsString()
  scriptCode?: string;

  @IsOptional()
  @Transform(({ obj, key, value }) =>
    obj[key] === '' ? undefined : value,
  )
  @IsString()
  keyword?: string;
}
