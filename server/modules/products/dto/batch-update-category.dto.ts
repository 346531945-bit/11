import { IsArray, IsString, ArrayMinSize } from 'class-validator';

export class BatchUpdateProductsCategoryDto {
  @IsArray()
  @IsString({ each: true })
  @ArrayMinSize(1)
  ids!: string[];

  @IsString()
  category!: string;
}
