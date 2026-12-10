import { IsOptional, IsString } from 'class-validator';

export class TestTtsDto {
  @IsString()
  model!: string;

  @IsOptional()
  @IsString()
  text?: string;

  @IsOptional()
  @IsString()
  voice?: string;
}
