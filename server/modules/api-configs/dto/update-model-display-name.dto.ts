import { IsOptional, IsString, MaxLength } from 'class-validator';

export class UpdateModelDisplayNameDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  displayName?: string | null;
}
