import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
} from 'class-validator';
import { Type } from 'class-transformer';
import { MARKETS } from '@shared/api.interface';
import type { GeneratePublishCopyRequest } from '@shared/api.interface';

export class GeneratePublishCopyDto implements GeneratePublishCopyRequest {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @Type(() => String)
  scriptIds!: string[];

  @IsOptional()
  @IsString()
  @IsIn(MARKETS)
  market?: string;
}
