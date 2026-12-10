import { Controller, Get, Render, Req } from '@nestjs/common';
import type { Request } from 'express';

@Controller()
export class ViewController {

  @Get(['/', '*'])
  @Render('index')
  async render(@Req() req: Request): Promise<Record<string, string>>  {
    // you can add custom render params here
    const platformData: any = (req as any).__platform_data__ ?? {};
    return {
      // don't delete this line, it's used by client to get platform info
      __platform__: JSON.stringify(platformData),
      // 自托管模式：补齐平台原本注入的模板变量
      appId: platformData.appId ?? '',
      userId: platformData.userId ?? '',
      userName: platformData.userName ?? '',
      tenantId: platformData.tenantId ?? '',
      csrfToken: '',
      environment: platformData.environment ?? 'production',
      basename: platformData.basename ?? '',
      appName: platformData.appName ?? '',
      appDescription: platformData.appDescription ?? '',
      appAvatar: platformData.appAvatar ?? '',
    };
  }
}