import { Type } from 'class-transformer';
import {
  IsInt,
  IsIn,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';
import { ERROR_TYPES } from '@shared/api.interface';

export class CreateErrorDto {
  @IsString()
  code!: string;

  @IsString()
  @Type(() => String)
  @IsIn(ERROR_TYPES)
  type!: typeof ERROR_TYPES[number];

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  relatedProduct?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  occurrenceCount?: number;

  @IsOptional()
  @IsString()
  scope?: string;

  @IsOptional()
  @IsString()
  taskType?: string;

  @IsOptional()
  @IsString()
  providerName?: string;

  @IsOptional()
  @IsString()
  modelName?: string;

  @IsOptional()
  @IsString()
  stage?: string;

  @IsOptional()
  @IsString()
  errorCode?: string;

  @IsOptional()
  @IsString()
  requestSnapshot?: string;
}
