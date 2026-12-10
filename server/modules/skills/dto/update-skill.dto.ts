import { Type } from 'class-transformer';
import {
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';
import { SKILL_STATUSES } from '@shared/api.interface';
import type { UpdateSkillRequest } from '@shared/api.interface';

export class UpdateSkillDto implements UpdateSkillRequest {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  seqNo?: number;

  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  stage?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  selectedModel?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @Type(() => String)
  modelOptions?: string[];

  @IsOptional()
  @IsString()
  @IsIn(SKILL_STATUSES)
  status?: 'connected' | 'pending' | 'builtin';
}
