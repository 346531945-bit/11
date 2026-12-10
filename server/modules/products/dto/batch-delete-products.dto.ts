import { IsArray, IsString, ArrayMinSize } from 'class-validator';

export class BatchDeleteProductsDto {
  @IsArray()
  @IsString({ each: true })
  @ArrayMinSize(1)
  ids!: string[];
}
