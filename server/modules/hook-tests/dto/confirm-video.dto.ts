import { IsArray, IsString, ArrayMinSize } from 'class-validator';
import type { ConfirmHookVideoRequest } from '@shared/api.interface';

export class ConfirmVideoDto implements ConfirmHookVideoRequest {
  @IsArray()
  @IsString({ each: true })
  @ArrayMinSize(1)
  variantIds!: string[];
}
