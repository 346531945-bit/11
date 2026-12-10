import { IsString, IsOptional, IsArray, IsInt, Min, Max } from 'class-validator';
import { Type } from 'class-transformer';

export class FitListDto {
  @IsOptional()
  @IsString()
  category?: string;

  @IsOptional()
  @IsString()
  mainCategory?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  sellingPoints?: string[];

  @IsOptional()
  @IsString()
  market?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;
}
