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
import { VideoEndpointMapService } from './video-endpoint-map.service';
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
    VideoEndpointMapService,
    AiDiagnosticsService,
    UnifiedAiService,
    VideoProcessingService,
    TtsVoicesService,
  ],
  // 调试端点默认仅在非生产环境注册；生产环境可用 ENABLE_DEBUG_AI=1 临时开启（仍需登录态）
  controllers: [
    TtsController,
    ...(process.env.NODE_ENV !== 'production' || process.env.ENABLE_DEBUG_AI === '1'
      ? [ImageParamsTestController]
      : []),
  ],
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
    VideoEndpointMapService,
    AiDiagnosticsService,
    UnifiedAiService,
    VideoProcessingService,
    TtsVoicesService,
  ],
})
export class AiServiceModule {}
