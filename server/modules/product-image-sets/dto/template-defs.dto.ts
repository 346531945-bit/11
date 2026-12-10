import { IsNotEmpty, IsOptional, IsString } from 'class-validator';
import type { TemplatePreviewRequest } from '@shared/api.interface';

export class TemplatePreviewDto implements TemplatePreviewRequest {
  @IsString()
  @IsNotEmpty()
  productCode!: string;

  @IsString()
  @IsNotEmpty()
  templateId!: string;

  @IsOptional()
  @IsString()
  market?: string;

  @IsOptional()
  @IsString()
  characterId?: string;
}
