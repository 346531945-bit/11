import { IsArray, IsString, ArrayMinSize } from 'class-validator';

export class BatchIdsDto {
  @IsArray()
  @IsString({ each: true })
  @ArrayMinSize(1)
  ids!: string[];
}
