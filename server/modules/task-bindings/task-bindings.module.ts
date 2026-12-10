import { Module } from '@nestjs/common';
import { TaskBindingsController } from './task-bindings.controller';
import { TaskBindingsService } from './task-bindings.service';
import { AiServiceModule } from '../ai-service/ai-service.module';

@Module({
  imports: [AiServiceModule],
  controllers: [TaskBindingsController],
  providers: [TaskBindingsService],
  exports: [TaskBindingsService],
})
export class TaskBindingsModule {}
