import { Global, Module } from '@nestjs/common';
import { TaskSchedulerService } from './task-scheduler.service';

@Global()
@Module({
  providers: [TaskSchedulerService],
  exports: [TaskSchedulerService],
})
export class TaskSchedulerModule {}
