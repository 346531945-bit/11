import { Controller, Get, Query, Req } from '@nestjs/common';
import { Can, NeedLogin } from '@server/selfhosted/platform.module';
import type { Request } from 'express';
import { OperationLogService } from './operation-log.service';
import type { OperationLog, OperationLogListQuery, ListResponse } from '@shared/api.interface';
import { OperationLogQueryDto } from './dto/operation-log.dto';

@Controller('api/operation-logs')
export class OperationLogsController {
  constructor(private readonly operationLogService: OperationLogService) {}

  @NeedLogin()
  @Can('read', 'OperationLog')
  @Get()
  async findAll(
    @Query() query: OperationLogQueryDto,
    @Req() req: Request,
  ): Promise<ListResponse<OperationLog>> {
    const params: OperationLogListQuery = {
      page: query.page,
      pageSize: query.pageSize,
      module: query.module || undefined,
      action: query.action || undefined,
      status: query.status || undefined,
      keyword: query.keyword || undefined,
      startDate: query.startDate || undefined,
      endDate: query.endDate || undefined,
    };
    return this.operationLogService.list(params, req.userContext?.userId);
  }
}
