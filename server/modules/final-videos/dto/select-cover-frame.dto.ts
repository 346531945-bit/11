import { IsNotEmpty, IsString, IsUUID } from 'class-validator';

export class SelectCoverFrameDto {
  @IsString()
  @IsUUID()
  @IsNotEmpty()
  frameId!: string;
}
