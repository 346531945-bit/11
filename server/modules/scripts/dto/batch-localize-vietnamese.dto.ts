import { IsArray, IsOptional, IsString } from 'class-validator';

export class BatchLocalizeVietnameseDto {
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  scriptIds?: string[];

  @IsOptional()
  @IsString()
  market?: string;
}
