import {
  IsArray,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  Min,
} from 'class-validator';
import { Type, Transform } from 'class-transformer';
import {
  CREATIVE_ANALYSIS_STATUSES,
  CREATOR_PLATFORMS,
  CREATIVE_SCRIPT_STATUSES,
  type CreativeAnalysisStatus,
  type CreativeScriptStatus,
  type CreatorPlatform,
  type ImportVideosDto,
  type BatchAnalyzeDto,
  type CreativeVideoListQuery,
} from '@shared/api.interface';

export class CreativeVideoListQueryDto implements CreativeVideoListQuery {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;

  @IsOptional()
  @IsString()
  creatorId?: string;

  @IsOptional()
  @Transform(({ obj, key, value }) => (obj[key] === '' ? undefined : value))
  @Type(() => String)
  @IsIn(CREATIVE_ANALYSIS_STATUSES)
  analysisStatus?: CreativeAnalysisStatus;

  @IsOptional()
  @Transform(({ obj, key, value }) => (obj[key] === '' ? undefined : value))
  @Type(() => String)
  @IsIn(CREATIVE_SCRIPT_STATUSES)
  scriptStatus?: CreativeScriptStatus;

  @IsOptional()
  @IsString()
  batchDate?: string;

  @IsOptional()
  @IsString()
  keyword?: string;
}

export class ImportVideosBodyDto implements ImportVideosDto {
  @IsArray()
  @IsUrl({}, { each: true, message: '每个 url 必须是合法链接' })
  urls!: string[];

  @IsOptional()
  @IsString()
  creatorId?: string;

  @IsOptional()
  @IsIn(CREATOR_PLATFORMS)
  @Type(() => String)
  platform?: CreatorPlatform;
}

export class BatchAnalyzeBodyDto implements BatchAnalyzeDto {
  @IsArray()
  @IsString({ each: true })
  ids!: string[];

  @IsOptional()
  @IsObject()
  modelOverrides?: {
    asr?: string;
    videoUnderstanding?: string;
    scriptGeneration?: string;
  };
}

export class RunListQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;
}
