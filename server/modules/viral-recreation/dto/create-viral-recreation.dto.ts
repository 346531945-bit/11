import { IsIn, IsNumber, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { MARKETS } from '@shared/api.interface';

export class CreateViralRecreationDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  videoUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  videoFilePath?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  duration?: number;

  @IsOptional()
  @IsString()
  @IsIn(MARKETS)
  market?: string;
}
