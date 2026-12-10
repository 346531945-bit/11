import { IsString, IsOptional } from 'class-validator';

export class MatchScriptDto {
  @IsString()
  productCode!: string;

  @IsOptional()
  @IsString()
  market?: string;

  @IsOptional()
  @IsString()
  characterId?: string;
}
