import { Module } from '@nestjs/common';
import { ViralRecreationController } from './viral-recreation.controller';
import { ViralRecreationService } from './viral-recreation.service';
import { AiServiceModule } from '../ai-service/ai-service.module';
import { OperationLogsModule } from '../operation-logs/operation-logs.module';
import { ScriptsModule } from '../scripts/scripts.module';
import { VideoTasksModule } from '../video-tasks/video-tasks.module';
import { VideoAnalysisModule } from '../video-analysis/video-analysis.module';

@Module({
  imports: [AiServiceModule, OperationLogsModule, ScriptsModule, VideoTasksModule, VideoAnalysisModule],
  controllers: [ViralRecreationController],
  providers: [ViralRecreationService],
})
export class ViralRecreationModule {}
