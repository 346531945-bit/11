import { IsIn, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { MARKETS } from '@shared/api.interface';

export class GenerateScriptDto {
  @IsString()
  @IsNotEmpty()
  productId!: string;

  @IsOptional()
  @IsString()
  additionalRequirements?: string;

  @IsOptional()
  @IsString()
  characterId?: string;

  @IsOptional()
  @IsString()
  @IsIn(MARKETS)
  market?: 'cn' | 'vn' | 'th' | 'id' | 'en';
}
