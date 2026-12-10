import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { CharactersController } from './characters.controller';
import { CharactersService } from './characters.service';
import { AiServiceModule } from '../ai-service/ai-service.module';
import { CommonModule } from '../../common/common.module';

@Module({
  imports: [AiServiceModule, HttpModule, CommonModule],
  controllers: [CharactersController],
  providers: [CharactersService],
  exports: [CharactersService],
})
export class CharactersModule {}
