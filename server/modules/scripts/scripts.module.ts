import { Module } from '@nestjs/common';
import { ScriptsController } from './scripts.controller';
import { ScriptsService } from './scripts.service';
import { ScriptsLocalizeService } from './scripts-localize.service';
import { ProductMatcherService } from './product-matcher.service';
import { ScriptCategoryFitService } from './script-category-fit.service';
import { ScriptsFissionService } from './scripts-fission.service';
import { ScriptsPublishService } from './scripts-publish.service';
import { CharactersModule } from '../characters/characters.module';
import { AiServiceModule } from '../ai-service/ai-service.module';
import { ErrorsModule } from '../errors/errors.module';
import { CommonModule } from '../../common/common.module';

@Module({
  imports: [CharactersModule, AiServiceModule, ErrorsModule, CommonModule],
  controllers: [ScriptsController],
  providers: [ScriptsService, ScriptsLocalizeService, ProductMatcherService, ScriptCategoryFitService, ScriptsFissionService, ScriptsPublishService],
  exports: [ScriptsService, ScriptsLocalizeService, ProductMatcherService, ScriptCategoryFitService, ScriptsFissionService, ScriptsPublishService],
})
export class ScriptsModule {}
