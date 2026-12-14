import { Module } from '@nestjs/common';
import { AiServiceModule } from '../ai-service/ai-service.module';
import { ScriptV2Controller } from './script-v2.controller';
import { ScriptV2Service } from './script-v2.service';
import { LegacyRegenService } from './legacy-regen.service';

@Module({
  imports: [AiServiceModule],
  controllers: [ScriptV2Controller],
  providers: [ScriptV2Service, LegacyRegenService],
  exports: [ScriptV2Service, LegacyRegenService],
})
export class ScriptV2Module {}
