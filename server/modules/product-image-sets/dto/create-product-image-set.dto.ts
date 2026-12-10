import { IsIn, IsNotEmpty, IsObject, IsOptional, IsString } from 'class-validator';
import { MARKETS, type CreateProductImageSetRequest } from '@shared/api.interface';

export class CreateProductImageSetDto implements CreateProductImageSetRequest {
  @IsString()
  @IsNotEmpty()
  productCode!: string;

  @IsString()
  @IsNotEmpty()
  @IsIn(MARKETS)
  market!: 'cn' | 'vn' | 'th' | 'id' | 'en';

  @IsOptional()
  @IsString()
  characterId?: string;

  @IsOptional()
  @IsObject()
  modelOverrides?: {
    scriptGeneration?: string;
    imageGeneration?: string;
  };
}
