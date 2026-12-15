import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { ModelConfigV2Controller } from './model-config-v2.controller';
import { ModelConfigV2Service } from './model-config-v2.service';

@Module({
  imports: [HttpModule.register({ timeout: 60000, maxRedirects: 3 })],
  controllers: [ModelConfigV2Controller],
  providers: [ModelConfigV2Service],
  exports: [ModelConfigV2Service],
})
export class ModelConfigV2Module {}
