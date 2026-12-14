import { Module } from '@nestjs/common';
import { CharactersV2Controller } from './characters-v2.controller';
import { CharactersV2Service } from './characters-v2.service';

@Module({
  controllers: [CharactersV2Controller],
  providers: [CharactersV2Service],
  exports: [CharactersV2Service],
})
export class CharactersV2Module {}
