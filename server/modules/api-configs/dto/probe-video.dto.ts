import { IsString } from 'class-validator';

export class ProbeVideoDto {
  @IsString()
  model!: string;
}
