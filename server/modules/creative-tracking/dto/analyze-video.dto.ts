import { IsObject, IsOptional } from 'class-validator';

export class AnalyzeVideoBodyDto {
  @IsOptional()
  @IsObject()
  modelOverrides?: {
    asr?: string;
    videoUnderstanding?: string;
    scriptGeneration?: string;
  };
}
