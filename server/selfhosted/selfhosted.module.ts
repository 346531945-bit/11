import { Module } from '@nestjs/common';
import { SelfAuthController } from './self-auth';

/**
 * 自托管登录模块：/api/auth/login、/api/auth/logout、/api/auth/me
 */
@Module({
  controllers: [SelfAuthController],
})
export class SelfHostedAuthModule {}
