import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import {
  CREATOR_ACCOUNT_TYPES,
  CREATOR_PLATFORMS,
  type CreatorAccountType,
  type CreatorPlatform,
  type CreateCreatorDto,
  type UpdateCreatorDto,
} from '@shared/api.interface';

export class CreatorListQueryDto {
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
  @Transform(({ obj, key, value }) => (obj[key] === '' ? undefined : value))
  @Type(() => String)
  @IsIn(CREATOR_PLATFORMS)
  platform?: CreatorPlatform;

  @IsOptional()
  @Transform(({ obj, key }) => {
    const v = obj[key];
    if (v === 'true') return true;
    if (v === 'false') return false;
    return v;
  })
  @IsBoolean()
  isEnabled?: boolean;

  @IsOptional()
  @IsString()
  keyword?: string;
}

export class CreateCreatorBodyDto implements CreateCreatorDto {
  @IsString()
  name!: string;

  @IsIn(CREATOR_PLATFORMS)
  @Type(() => String)
  platform!: CreatorPlatform;

  @IsString()
  @IsUrl({}, { message: 'profileUrl 必须是合法 URL' })
  profileUrl!: string;

  @IsIn(CREATOR_ACCOUNT_TYPES)
  @Type(() => String)
  accountType!: CreatorAccountType;

  @IsOptional()
  @IsString()
  contentFocus?: string;

  @IsOptional()
  @IsBoolean()
  isEnabled?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  priority?: number;

  @IsOptional()
  @IsString()
  remark?: string;
}

export class UpdateCreatorBodyDto implements UpdateCreatorDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsIn(CREATOR_PLATFORMS)
  @Type(() => String)
  platform?: CreatorPlatform;

  @IsOptional()
  @IsString()
  @IsUrl({}, { message: 'profileUrl 必须是合法 URL' })
  profileUrl?: string;

  @IsOptional()
  @IsIn(CREATOR_ACCOUNT_TYPES)
  @Type(() => String)
  accountType?: CreatorAccountType;

  @IsOptional()
  @IsString()
  contentFocus?: string;

  @IsOptional()
  @IsBoolean()
  isEnabled?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  priority?: number;

  @IsOptional()
  @IsString()
  remark?: string;
}

export class ToggleCreatorDto {
  @IsBoolean()
  isEnabled!: boolean;
}

export class BatchUpsertCreatorItemDto implements CreateCreatorDto {
  @IsString()
  name!: string;

  @IsIn(CREATOR_PLATFORMS)
  @Type(() => String)
  platform!: CreatorPlatform;

  @IsString()
  @IsUrl({}, { message: 'profileUrl 必须是合法 URL' })
  profileUrl!: string;

  @IsIn(CREATOR_ACCOUNT_TYPES)
  @Type(() => String)
  accountType!: CreatorAccountType;

  @IsOptional()
  @IsString()
  contentFocus?: string;

  @IsOptional()
  @IsBoolean()
  isEnabled?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  priority?: number;

  @IsOptional()
  @IsString()
  remark?: string;
}

export class BatchUpsertCreatorsBodyDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BatchUpsertCreatorItemDto)
  items!: BatchUpsertCreatorItemDto[];
}
