import { IsIn, IsOptional, IsString } from 'class-validator';
import { MARKETS } from '@shared/api.interface';

export class GenerateScriptDto {
  @IsString()
  productId!: string;

  @IsOptional()
  @IsString()
  @IsIn(MARKETS)
  market?: string;
}
