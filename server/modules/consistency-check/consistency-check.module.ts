import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { ConsistencyCheckController } from './consistency-check.controller';
import { ConsistencyCheckService } from './consistency-check.service';
import { AiServiceModule } from '../ai-service/ai-service.module';
import { OperationLogsModule } from '../operation-logs/operation-logs.module';

@Module({
  imports: [AiServiceModule, OperationLogsModule, HttpModule],
  controllers: [ConsistencyCheckController],
  providers: [ConsistencyCheckService],
  exports: [ConsistencyCheckService],
})
export class ConsistencyCheckModule {}
