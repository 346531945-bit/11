import { IsString, IsNotEmpty } from 'class-validator';
import type { HookTestRetryRequest } from '@shared/api.interface';

export class RetryStepDto implements HookTestRetryRequest {
  @IsString()
  @IsNotEmpty()
  stepId!: string;
}
