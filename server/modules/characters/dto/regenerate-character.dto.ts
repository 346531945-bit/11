import { IsOptional, IsString } from 'class-validator';

export class RegenerateCharacterDto {
  @IsOptional()
  @IsString()
  model?: string;
}
