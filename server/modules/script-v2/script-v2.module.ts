import { Module } from '@nestjs/common';
import { ScriptV2Controller } from './script-v2.controller';
import { ScriptV2Service } from './script-v2.service';

@Module({
  controllers: [ScriptV2Controller],
  providers: [ScriptV2Service],
  exports: [ScriptV2Service],
})
export class ScriptV2Module {}
