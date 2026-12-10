import { Module } from '@nestjs/common';
import { SelfAuthController } from './self-auth';
import { PlatformCompatController } from './platform-compat';

/**
 * 自托管登录模块：/api/auth/login、/api/auth/logout、/api/auth/me
 * 以及平台兼容接口（前端权限校验）
 */
@Module({
  controllers: [SelfAuthController, PlatformCompatController],
})
export class SelfHostedAuthModule {}
