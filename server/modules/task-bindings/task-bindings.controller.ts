import { Body, Controller, Get, Param, Patch } from '@nestjs/common';
import { Can, NeedLogin } from '@server/selfhosted/platform.module';
import { TaskBindingsService } from './task-bindings.service';
import { UpdateTaskBindingDto } from './dto/update-task-binding.dto';
import type { TaskBinding, TaskBindingHealthCheckResponse } from '@shared/api.interface';

@Controller('api/task-bindings')
export class TaskBindingsController {
  constructor(private readonly taskBindingsService: TaskBindingsService) {}

  @NeedLogin()
  @Can('read', 'ApiConfig')
  @Get()
  async findAll(): Promise<TaskBinding[]> {
    return this.taskBindingsService.findAll();
  }

  @NeedLogin()
  @Can('read', 'ApiConfig')
  @Get('health/check')
  async getHealthCheck(): Promise<TaskBindingHealthCheckResponse> {
    return this.taskBindingsService.getHealthCheck();
  }

  @NeedLogin()
  @Can('read', 'ApiConfig')
  @Get(':taskType')
  async findOne(@Param('taskType') taskType: string): Promise<TaskBinding> {
    return this.taskBindingsService.findByTaskType(taskType);
  }

  @NeedLogin()
  @Can('update', 'ApiConfig')
  @Patch(':taskType')
  async update(
    @Param('taskType') taskType: string,
    @Body() dto: UpdateTaskBindingDto,
  ): Promise<TaskBinding> {
    return this.taskBindingsService.update(taskType, dto);
  }
}
