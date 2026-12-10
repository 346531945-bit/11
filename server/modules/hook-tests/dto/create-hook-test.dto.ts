import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';
import { MARKETS, type CreateHookTestRequest } from '@shared/api.interface';

export class CreateHookTestDto implements CreateHookTestRequest {
  @IsString()
  @IsNotEmpty()
  productCode!: string;

  @IsString()
  @IsNotEmpty()
  @IsIn(MARKETS)
  market!: 'cn' | 'vn' | 'th' | 'id' | 'en';

  @IsString()
  @IsNotEmpty()
  hookType!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10)
  variantsCount?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(30)
  clipDuration?: number;

  @IsOptional()
  @IsBoolean()
  autoGenerateImage?: boolean;

  @IsOptional()
  @IsBoolean()
  autoGenerateVideo?: boolean;
}
