import { IsBoolean } from 'class-validator';

export class UpdateRecommendDto {
  @IsBoolean()
  isRecommended!: boolean;
}
