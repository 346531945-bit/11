import { Type } from 'class-transformer';
import { IsArray, IsString } from 'class-validator';
import type { ProductAiExtractRequest } from '@shared/api.interface';

export class AiExtractDto implements ProductAiExtractRequest {
  @IsArray()
  @IsString({ each: true })
  @Type(() => String)
  refImages!: string[];
}
