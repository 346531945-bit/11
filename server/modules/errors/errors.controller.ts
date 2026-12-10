import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { Can, NeedLogin } from '@server/selfhosted/platform.module';
import { ErrorsService } from './errors.service';
import { CreateErrorDto } from './dto/create-error.dto';
import { UpdateErrorDto } from './dto/update-error.dto';
import type { ErrorRecord, ErrorProviderOption, ListResponse, ResolveErrorRequest } from '@shared/api.interface';
import type { Request } from 'express';

@Controller('api/errors')
export class ErrorsController {
  constructor(private readonly errorsService: ErrorsService) {}

  @NeedLogin()
  @Can('read', 'Error')
  @Get()
  async findAll(
    @Req() req: Request,
    @Query('type') type?: string,
    @Query('providerName') providerName?: string,
    @Query('taskType') taskType?: string,
    @Query('resolved') resolved?: string,
    @Query('days') days?: string,
  ): Promise<ListResponse<ErrorRecord>> {
    const daysNum = days ? Number(days) : undefined;
    const resolvedBool = resolved === 'true' ? true : resolved === 'false' ? false : undefined;
    const { userId } = req.userContext;
    return this.errorsService.list({ type, providerName, taskType, resolved: resolvedBool, days: daysNum, userId });
  }

  @NeedLogin()
  @Can('read', 'Error')
  @Get('stats/summary')
  async getStats(@Req() req: Request): Promise<{
    totalErrors: number;
    newThisWeek: number;
    modelsInAvoidance: number;
    totalOccurrences: number;
  }> {
    const { userId } = req.userContext;
    return this.errorsService.getStats(userId);
  }

  @NeedLogin()
  @Can('read', 'Error')
  @Get('providers/list')
  async getProviderOptions(@Req() req: Request): Promise<ErrorProviderOption[]> {
    const { userId } = req.userContext;
    return this.errorsService.getProviderOptions(userId);
  }

  @NeedLogin()
  @Can('read', 'Error')
  @Get('unresolved')
  async getUnresolved(
    @Req() req: Request,
    @Query('taskType') taskType?: string,
    @Query('type') type?: string,
    @Query('providerName') providerName?: string,
    @Query('lookbackHours') lookbackHours?: string,
    @Query('days') days?: string,
  ): Promise<ErrorRecord[]> {
    const hours = lookbackHours ? Number(lookbackHours) : undefined;
    const daysNum = days ? Number(days) : undefined;
    return this.errorsService.getUnresolvedErrors({
      taskType,
      type,
      providerName,
      lookbackHours: hours,
      days: daysNum,
      userId: req.userContext.userId,
    });
  }

  @NeedLogin()
  @Can('read', 'Error')
  @Get(':id')
  async findOne(@Req() req: Request, @Param('id') id: string): Promise<ErrorRecord> {
    const { userId } = req.userContext;
    return this.errorsService.findOne(id, userId);
  }

  @NeedLogin()
  @Can('create', 'Error')
  @Post()
  async create(
    @Req() req: Request,
    @Body() dto: CreateErrorDto,
  ): Promise<ErrorRecord> {
    const { userId } = req.userContext;
    return this.errorsService.create(dto, userId);
  }

  @NeedLogin()
  @Can('update', 'Error')
  @Patch(':id')
  async update(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() dto: UpdateErrorDto,
  ): Promise<ErrorRecord> {
    const { userId } = req.userContext;
    return this.errorsService.update(id, dto, userId);
  }

  @NeedLogin()
  @Can('delete', 'Error')
  @Delete(':id')
  async remove(@Req() req: Request, @Param('id') id: string): Promise<{ success: true }> {
    const { userId } = req.userContext;
    return this.errorsService.remove(id, userId);
  }

  @NeedLogin()
  @Can('update', 'Error')
  @Patch(':id/resolve')
  async resolve(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() body: ResolveErrorRequest,
  ): Promise<ErrorRecord> {
    const { userId } = req.userContext;
    return this.errorsService.resolve(id, body.resolvedNote, userId);
  }
}
