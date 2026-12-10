import { Module } from '@nestjs/common';
import { AiServiceModule } from '../ai-service/ai-service.module';
import { VideoStructureAnalyzerService } from './video-structure-analyzer.service';
import { ScriptGeneratorService } from './script-generator.service';

/**
 * 视频分析公共模块
 *
 * 封装视频结构分析与脚本生成的通用链路，供 viral-recreation、creative-tracking
 * 等业务模块复用，避免重复的抽帧 / ASR / 视觉分析 / 脚本生成代码。
 */
@Module({
  imports: [AiServiceModule],
  providers: [VideoStructureAnalyzerService, ScriptGeneratorService],
  exports: [VideoStructureAnalyzerService, ScriptGeneratorService],
})
export class VideoAnalysisModule {}
