import { IsIn, IsOptional, IsString } from 'class-validator';
import type { RegenerateViewRequest } from '@shared/api.interface';

const VIEWS = ['front', 'side', 'back'] as const;

export class RegenerateViewDto implements RegenerateViewRequest {
  @IsString()
  @IsIn(VIEWS)
  view!: 'front' | 'side' | 'back';

  @IsOptional()
  @IsString()
  model?: string;
}
