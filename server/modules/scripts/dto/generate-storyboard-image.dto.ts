import { IsString, IsInt, Min, IsOptional } from 'class-validator';
import { Type } from 'class-transformer';

export class GenerateStoryboardImageDto {
  @Type(() => Number)
  @IsInt()
  @Min(0)
  shotIndex!: number;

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
