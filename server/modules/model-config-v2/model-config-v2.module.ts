import { Module } from '@nestjs/common';
import { ModelConfigV2Controller } from './model-config-v2.controller';
import { ModelConfigV2Service } from './model-config-v2.service';

@Module({
  controllers: [ModelConfigV2Controller],
  providers: [ModelConfigV2Service],
  exports: [ModelConfigV2Service],
})
export class ModelConfigV2Module {}
