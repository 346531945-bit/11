import { IsString, IsInt, Min, IsOptional } from 'class-validator';
import { Type } from 'class-transformer';

export class GenerateTtsDto {
  @IsOptional()
  @IsString()
  scriptId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  shotIndex?: number;

  @IsOptional()
  @IsString()
  language?: string;

  @IsOptional()
  @IsString()
  voice?: string;

  @IsOptional()
  @IsString()
  model?: string;
}
