import { IsOptional, IsString, IsIn } from 'class-validator';
import { MODEL_CAPABILITIES } from '@shared/api.interface';

export class TestConnectionDto {
  @IsOptional()
  @IsString()
  @IsIn(MODEL_CAPABILITIES)
  capability?: string;

  @IsOptional()
  @IsString()
  model?: string;
}
