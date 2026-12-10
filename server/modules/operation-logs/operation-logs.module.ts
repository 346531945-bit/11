import { Module, Global } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { OperationLogService } from './operation-log.service';
import { OperationLogsController } from './operation-logs.controller';
import { OperationLogInterceptor } from './operation-log.interceptor';

@Global()
@Module({
  controllers: [OperationLogsController],
  providers: [
    OperationLogService,
    {
      provide: APP_INTERCEPTOR,
      useClass: OperationLogInterceptor,
    },
  ],
  exports: [OperationLogService],
})
export class OperationLogsModule {}
