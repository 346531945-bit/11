import { IsOptional, IsString } from 'class-validator';

export class StartViralRecreationDto {
  @IsOptional()
  @IsString()
  videoUrl?: string;

  @IsOptional()
  @IsString()
  videoFilePath?: string;
}
