import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';
import {
  FISSION_VARIANT_DIMENSIONS,
  MARKETS,
} from '@shared/api.interface';

export class FissionScriptDto {
  @IsArray()
  @IsString({ each: true })
  @IsUUID('4', { each: true })
  @Type(() => String)
  scriptIds!: string[];

  @IsString()
  @IsNotEmpty()
  targetCategory!: string;

  @IsInt()
  @Min(1)
  @Max(5)
  @Type(() => Number)
  variantsPerScript: number = 1;

  @IsOptional()
  @IsString()
  @IsIn(MARKETS)
  market?: string;

  @IsOptional()
  @IsString()
  targetProductCode?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @IsIn(FISSION_VARIANT_DIMENSIONS, { each: true })
  @Type(() => String)
  variantDimensions?: string[];

  @IsOptional()
  @IsBoolean()
  @Type(() => Boolean)
  dryRun: boolean = false;
}
