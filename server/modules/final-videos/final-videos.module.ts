import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { FinalVideosController } from './final-videos.controller';
import { FinalVideosCrudService } from './final-videos-crud.service';
import { FinalVideosRendererService } from './final-videos-renderer.service';
import { FinalVideosCoverService } from './final-videos-cover.service';
import { FinalVideosFrameExtractorService } from './final-videos-frame-extractor.service';
import { OperationLogsModule } from '../operation-logs/operation-logs.module';
import { AiServiceModule } from '../ai-service/ai-service.module';
import { ConsistencyCheckModule } from '../consistency-check/consistency-check.module';

@Module({
  imports: [OperationLogsModule, HttpModule, AiServiceModule, ConsistencyCheckModule],
  controllers: [FinalVideosController],
  providers: [FinalVideosCrudService, FinalVideosRendererService, FinalVideosCoverService, FinalVideosFrameExtractorService],
  exports: [FinalVideosCrudService, FinalVideosRendererService, FinalVideosCoverService, FinalVideosFrameExtractorService],
})
export class FinalVideosModule {}
