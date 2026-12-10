import { Module } from '@nestjs/common';
import { PlatformModule } from '@lark-apaas/fullstack-nestjs-core';
import { HealthController } from './health.controller';

@Module({
  imports: [PlatformModule],
  controllers: [HealthController],
})
export class HealthModule {}
