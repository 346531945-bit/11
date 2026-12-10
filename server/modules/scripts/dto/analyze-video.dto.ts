import { IsOptional, IsString } from 'class-validator';

export class AnalyzeVideoDto {
  @IsOptional()
  @IsString()
  videoUrl?: string;

  @IsOptional()
  @IsString()
  videoFilePath?: string;
}
