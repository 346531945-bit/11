/**
 * System Settings DTO
 */

import { IsString, IsOptional, IsNotEmpty } from 'class-validator';

export class UpdateSystemSettingDto {
  @IsNotEmpty({ message: '配置值不能为空' })
  value!: string | number;

  @IsOptional()
  @IsString()
  description?: string;
}
