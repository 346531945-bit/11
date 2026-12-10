import { IsNotEmpty, IsString } from 'class-validator';

export class UploadCoverDto {
  @IsString()
  @IsNotEmpty()
  coverUrl!: string;
}
