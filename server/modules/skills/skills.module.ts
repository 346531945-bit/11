import { Module } from '@nestjs/common';
import { SkillsController } from './skills.controller';
import { SkillsService } from './skills.service';
import { AiServiceModule } from '../ai-service/ai-service.module';
import { OperationLogsModule } from '../operation-logs/operation-logs.module';
import { TaskBindingsModule } from '../task-bindings/task-bindings.module';

@Module({
  imports: [AiServiceModule, OperationLogsModule, TaskBindingsModule],
  controllers: [SkillsController],
  providers: [SkillsService],
})
export class SkillsModule {}
