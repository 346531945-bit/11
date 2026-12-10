/**
 * SystemSettingsController — 系统设置 REST 接口
 */

import {
  Controller,
  Get,
  Put,
  Param,
  Body,
  Req,
  BadRequestException,
} from '@nestjs/common';
import { NeedLogin, Can } from '@server/selfhosted/platform.module';
import type { Request } from 'express';
import { SystemSettingsService } from './system-settings.service';
import { UpdateSystemSettingDto } from './dto/system-settings.dto';
import type {
  SystemSettingsListResponse,
  SystemSettingItem,
} from '@shared/api.interface';

@Controller('api/system-settings')
@NeedLogin()
export class SystemSettingsController {
  constructor(
    private readonly systemSettingsService: SystemSettingsService,
  ) {}

  @Can('read', 'ApiConfig')
  @Get()
  async getSettings(): Promise<SystemSettingsListResponse> {
    const items = await this.systemSettingsService.getAllSettingItems();
    return {
      items: items.map((item) => ({
        key: item.key,
        value: item.value,
        valueType: item.valueType as SystemSettingItem['valueType'],
        description: item.description ?? undefined,
      })),
    };
  }

  @Can('update', 'ApiConfig')
  @Put(':key')
  async updateSetting(
    @Param('key') key: string,
    @Body() dto: UpdateSystemSettingDto,
    @Req() req: Request,
  ): Promise<void> {
    if (!key || key.trim().length === 0) {
      throw new BadRequestException('配置键不能为空');
    }
    if (dto.value === undefined || dto.value === null) {
      throw new BadRequestException('配置值不能为空');
    }

    await this.systemSettingsService.updateSetting(
      key,
      dto.value,
      dto.description,
    );
  }
}
