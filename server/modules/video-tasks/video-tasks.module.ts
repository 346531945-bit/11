import { Module } from '@nestjs/common';
import { VideoTasksController } from './video-tasks.controller';
import { VideoTasksService } from './video-tasks.service';
import { VideoTaskSseManager } from './video-task.sse';
import { AiServiceModule } from '../ai-service/ai-service.module';
import { OperationLogsModule } from '../operation-logs/operation-logs.module';
import { CostStatsModule } from '../cost-stats/cost-stats.module';
import { ConsistencyCheckModule } from '../consistency-check/consistency-check.module';
import { CommonModule } from '../../common/common.module';

@Module({
  imports: [
    AiServiceModule,
    OperationLogsModule,
    CostStatsModule,
    ConsistencyCheckModule,
    CommonModule,
  ],
  controllers: [VideoTasksController],
  providers: [VideoTasksService, VideoTaskSseManager],
  exports: [VideoTasksService, VideoTaskSseManager],
})
export class VideoTasksModule {}
