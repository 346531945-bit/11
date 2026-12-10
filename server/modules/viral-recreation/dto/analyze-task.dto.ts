import { IsObject, IsOptional, IsString } from 'class-validator';

export class AnalyzeTaskDto {
  @IsOptional()
  @IsObject()
  modelOverrides?: {
    asr?: string;
    videoUnderstanding?: string;
    scriptGeneration?: string;
  };
}
