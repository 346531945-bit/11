import { Module } from '@nestjs/common';
import { PermissionController } from './permission.controller';
import { DbPermissionResolver } from './db-permission-resolver';
import { PermissionService } from './permission.service';

@Module({
  controllers: [PermissionController],
  providers: [DbPermissionResolver, PermissionService],
  exports: [DbPermissionResolver],
})
export class PermissionModule {}
