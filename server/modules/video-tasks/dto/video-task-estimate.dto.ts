import { IsString } from 'class-validator';
import type { VideoTaskEstimateRequest } from '@shared/api.interface';

export class VideoTaskEstimateDto implements VideoTaskEstimateRequest {
  @IsString()
  model!: string;

  @IsString()
  duration!: string;

  @IsString()
  resolution!: string;

  @IsString()
  aspectRatio!: string;
}
