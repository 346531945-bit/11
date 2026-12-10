import { IsOptional, IsString, IsBoolean, IsArray, ValidateNested, IsInt, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class UpdateFallbackProviderDto {
  @IsString()
  providerId!: string;

  @IsString()
  model!: string;

  @IsInt()
  @Min(0)
  priority!: number;
}

export class UpdateTaskBindingDto {
  @IsOptional()
  @IsString()
  primaryProviderId?: string;

  @IsOptional()
  @IsString()
  primaryModel?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => UpdateFallbackProviderDto)
  fallbackProviders?: UpdateFallbackProviderDto[];

  @IsOptional()
  @IsBoolean()
  isEnabled?: boolean;
}
