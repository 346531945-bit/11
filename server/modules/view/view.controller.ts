import { Controller, Get, NotFoundException, Render, Req } from '@nestjs/common';
import type { Request } from 'express';

@Controller()
export class ViewController {

  @Get(['/', '*'])
  @Render('index')
  async render(@Req() req: Request): Promise<Record<string, string>>  {
    // 兜底路由不能吞掉不存在的 API：/api/* 一律返回 404 JSON，
    // 否则被删掉的接口（如脚本域的 presets / translations）会假 200 返回 index.html。
    if (req.path.startsWith('/api/')) {
      throw new NotFoundException(`接口不存在：${req.method} ${req.path}`);
    }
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