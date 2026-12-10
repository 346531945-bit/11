import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { ProviderBService } from './providers/provider-b.service';
import { ProviderAService } from './providers/provider-a.service';
import { AiRouterService } from './ai-router.service';
import { ModelRegistryService } from './model-registry.service';
import { UnifiedAiService } from './unified-ai.service';
import { VideoProcessingService } from './video-processing.service';
import { AiCacheService } from './ai-cache.service';
import { AiFallbackService } from './ai-fallback.service';
import { AiTextService } from './ai-text.service';
import { AiImageService } from './ai-image.service';
import { AiAudioService } from './ai-audio.service';
import { AiVideoService } from './ai-video.service';
import { AiDiagnosticsService } from './ai-diagnostics.service';
import { TtsVoicesService } from './tts-voices.service';
import { TtsController } from './tts.controller';
import { ImageParamsTestController } from './image-params-test.controller';
import { ErrorsModule } from '../errors/errors.module';
import { CostStatsModule } from '../cost-stats/cost-stats.module';
import { OperationLogsModule } from '../operation-logs/operation-logs.module';

@Module({
  imports: [
    HttpModule.register({
      timeout: 120000,
      maxRedirects: 3,
    }),
    ErrorsModule,
    CostStatsModule,
    OperationLogsModule,
  ],
  providers: [
    ProviderBService,
    ProviderAService,
    AiRouterService,
    ModelRegistryService,
    AiCacheService,
    AiFallbackService,
    AiTextService,
    AiImageService,
    AiAudioService,
    AiVideoService,
    AiDiagnosticsService,
    UnifiedAiService,
    VideoProcessingService,
    TtsVoicesService,
  ],
  controllers: [TtsController, ImageParamsTestController],
  exports: [
    ProviderBService,
    ProviderAService,
    AiRouterService,
    ModelRegistryService,
    AiCacheService,
    AiFallbackService,
    AiTextService,
    AiImageService,
    AiAudioService,
    AiVideoService,
    AiDiagnosticsService,
    UnifiedAiService,
    VideoProcessingService,
    TtsVoicesService,
  ],
})
export class AiServiceModule {}
