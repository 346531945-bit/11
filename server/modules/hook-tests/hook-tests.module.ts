import { Module } from '@nestjs/common';
import { HookTestsController } from './hook-tests.controller';
import { HookTestsService } from './hook-tests.service';
import { AiServiceModule } from '../ai-service/ai-service.module';
import { OperationLogsModule } from '../operation-logs/operation-logs.module';
import { VideoTasksModule } from '../video-tasks/video-tasks.module';
import { CommonModule } from '../../common/common.module';

@Module({
  imports: [AiServiceModule, OperationLogsModule, VideoTasksModule, CommonModule],
  controllers: [HookTestsController],
  providers: [HookTestsService],
  exports: [HookTestsService],
})
export class HookTestsModule {}
