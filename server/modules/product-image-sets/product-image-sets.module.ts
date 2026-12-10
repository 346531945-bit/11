import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { AiServiceModule } from '../ai-service/ai-service.module';
import { CostStatsModule } from '../cost-stats/cost-stats.module';
import { PromptTemplatesModule } from '../prompt-templates/prompt-templates.module';
import { CommonModule } from '@server/common/common.module';
import { ProductImageSetsController } from './product-image-sets.controller';
import { ProductImageSetsService } from './product-image-sets.service';
import { TemplateDefsService } from './template-defs.service';

@Module({
  imports: [
    AiServiceModule,
    CostStatsModule,
    PromptTemplatesModule,
    CommonModule,
    HttpModule.register({
      timeout: 60000,
      maxRedirects: 3,
    }),
  ],
  controllers: [ProductImageSetsController],
  providers: [ProductImageSetsService, TemplateDefsService],
})
export class ProductImageSetsModule {}
