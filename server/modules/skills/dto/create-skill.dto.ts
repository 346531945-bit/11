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
import type { CreateSkillRequest } from '@shared/api.interface';

export class CreateSkillDto implements CreateSkillRequest {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  seqNo!: number;

  @IsString()
  name!: string;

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
