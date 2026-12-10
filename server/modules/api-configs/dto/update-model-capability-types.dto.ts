import { Type } from 'class-transformer';
import { IsArray, IsIn } from 'class-validator';
import { MODEL_CAPABILITIES } from '@shared/api.interface';
import type { ModelCapability } from '@shared/api.interface';

export class UpdateModelCapabilityTypesDto {
  @IsArray()
  @Type(() => String)
  @IsIn(MODEL_CAPABILITIES, { each: true })
  capabilityTypes!: ModelCapability[];
}
