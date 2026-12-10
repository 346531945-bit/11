import { Module } from '@nestjs/common';
import { AiServiceModule } from '../ai-service/ai-service.module';
import { ScriptsModule } from '../scripts/scripts.module';
import { VideoAnalysisModule } from '../video-analysis/video-analysis.module';
import { CreativeTrackingController } from './creative-tracking.controller';
import { CreativeTrackingService } from './creative-tracking.service';

@Module({
  imports: [AiServiceModule, ScriptsModule, VideoAnalysisModule],
  controllers: [CreativeTrackingController],
  providers: [CreativeTrackingService],
})
export class CreativeTrackingModule {}
