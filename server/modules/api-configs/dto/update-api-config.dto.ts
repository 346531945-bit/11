import {
  IsOptional,
  IsString,
  IsIn,
  IsArray,
  IsBoolean,
  IsInt,
  IsNumber,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import {
  API_CONFIG_STATUSES,
  AI_PROVIDERS,
  AUTH_TYPES,
  MODEL_SOURCES,
  MODEL_CAPABILITIES,
} from '@shared/api.interface';

export class UpdateCustomModelDto {
  @IsString()
  modelId!: string;

  @IsOptional()
  @IsString()
  displayName?: string;

  @IsIn(MODEL_CAPABILITIES)
  capability!: string;

  @IsOptional()
  @IsString()
  vendor?: string;

  @IsOptional()
  @IsString()
  billingUnit?: string;

  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsIn(['POINTS', 'CNY', 'USD'])
  currency?: 'POINTS' | 'CNY' | 'USD';

  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  inputPrice?: number;

  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  outputPrice?: number;
}

export class UpdateApiConfigDto {
  @IsOptional()
  @IsString()
  platform?: string;

  @IsOptional()
  @IsString()
  purpose?: string;

  @IsOptional()
  @IsString()
  apiKey?: string;

  @IsOptional()
  @IsIn(AI_PROVIDERS)
  providerType?: 'provider_a' | 'provider_b';

  @IsOptional()
  @IsString()
  baseUrl?: string;

  @IsOptional()
  @IsIn(API_CONFIG_STATUSES)
  status?: 'primary' | 'connected' | 'disconnected' | 'unconfigured';

  @IsOptional()
  @IsString()
  monthlyUsage?: string;

  @IsOptional()
  @IsArray()
  @IsIn(MODEL_CAPABILITIES, { each: true })
  capabilityTypes?: string[];

  @IsOptional()
  @IsIn(AUTH_TYPES)
  authType?: string;

  @IsOptional()
  @IsString()
  authHeaderName?: string;

  @IsOptional()
  @IsString()
  chatEndpoint?: string;

  @IsOptional()
  @IsString()
  imageEndpoint?: string;

  @IsOptional()
  @IsString()
  visionEndpoint?: string;

  @IsOptional()
  @IsString()
  videoEndpoint?: string;

  @IsOptional()
  @IsString()
  ttsEndpoint?: string;

  @IsOptional()
  @IsString()
  asrEndpoint?: string;

  @IsOptional()
  @IsString()
  modelsEndpoint?: string;

  @IsOptional()
  @IsIn(MODEL_SOURCES)
  modelSource?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => UpdateCustomModelDto)
  customModels?: UpdateCustomModelDto[];

  @IsOptional()
  @IsInt()
  @Min(0)
  priority?: number;

  @IsOptional()
  @IsBoolean()
  isEnabled?: boolean;

  @IsOptional()
  @IsString()
  remark?: string;
}
