import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsOptional, ValidateNested } from 'class-validator';
import { CreateProductDto } from './create-product.dto';

export class ImportBatchWithTransferDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateProductDto)
  products!: CreateProductDto[];

  @IsOptional()
  @IsBoolean()
  autoExtract?: boolean;
}
