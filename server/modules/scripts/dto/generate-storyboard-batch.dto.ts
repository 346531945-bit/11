import { IsArray, IsOptional, IsString } from 'class-validator';

export class GenerateStoryboardBatchDto {
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  shotNos?: string[];

  @IsOptional()
  @IsString()
  productId?: string;

  @IsOptional()
  @IsString()
  productCode?: string;

  @IsOptional()
  @IsString()
  characterId?: string;

  @IsOptional()
  @IsString()
  model?: string;

  @IsOptional()
  @IsString()
  size?: string;

  getResolvedProductCode(): string | undefined {
    return this.productCode || this.productId;
  }
}
