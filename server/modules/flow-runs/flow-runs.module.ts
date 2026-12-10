import { Module } from '@nestjs/common';
import { FlowRunsController } from './flow-runs.controller';
import { FlowRunsService } from './flow-runs.service';
import { VideoTasksModule } from '../video-tasks/video-tasks.module';
import { CommonModule } from '../../common/common.module';

@Module({
  imports: [VideoTasksModule, CommonModule],
  controllers: [FlowRunsController],
  providers: [FlowRunsService],
  exports: [FlowRunsService],
})
export class FlowRunsModule {}
