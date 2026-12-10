import { IsString, IsOptional } from 'class-validator';
import { MARKETS, isMarket } from '@shared/api.interface';

export class GenerateCharacterDto {
  @IsOptional()
  @IsString()
  productCode?: string;

  @IsOptional()
  @IsString()
  productId?: string;

  @IsOptional()
  @IsString()
  scriptId?: string;

  @IsOptional()
  @IsString()
  model?: string;

  @IsOptional()
  @IsString()
  market?: string;

  getResolvedProductCode(): string {
    return this.productCode || this.productId || '';
  }

  getResolvedMarket(): string {
    return isMarket(this.market) ? this.market : 'vn';
  }
}
