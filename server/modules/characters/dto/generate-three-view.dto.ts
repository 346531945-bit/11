import { IsOptional, IsString } from 'class-validator';

export class GenerateThreeViewDto {
  @IsString()
  description!: string;

  @IsString()
  productCode!: string;

  @IsOptional()
  @IsString()
  model?: string;
}
