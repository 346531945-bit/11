import {
  Controller,
  Post,
  Get,
  Delete,
  Body,
  Param,
  Query,
  Req,
  BadRequestException,
} from '@nestjs/common';
import { Can, NeedLogin } from '@server/selfhosted/platform.module';
import { ConsistencyCheckService } from './consistency-check.service';
import { ListConsistencyChecksDto } from './dto/list-consistency-checks.dto';
import type {
  ConsistencyCheckResult,
  ConsistencyCheckListResponse,
  RunConsistencyCheckRequest,
} from '@shared/api.interface';

@Controller('api/consistency-check')
@NeedLogin()
export class ConsistencyCheckController {
  constructor(private readonly service: ConsistencyCheckService) {}

  @Can('read', 'Consistency')
  @Get()
  async list(
    @Query() query: ListConsistencyChecksDto,
  ): Promise<ConsistencyCheckListResponse> {
    const pageNum = query.page ?? 1;
    const pageSizeNum = query.pageSize ?? 20;
    return this.service.listChecks(pageNum, pageSizeNum);
  }

  @Can('create', 'Consistency')
  @Post('run')
  async runCheck(
    @Req() req: { userContext: { userId: string } },
    @Body() body: RunConsistencyCheckRequest,
  ): Promise<ConsistencyCheckResult> {
    if (!body.scriptId) {
      throw new BadRequestException('脚本ID不能为空');
    }
    const { userId } = req.userContext;
    return this.service.runConsistencyCheck(
      body.scriptId,
      userId,
      body.characterId,
      body.checkLevel ?? 'image',
    );
  }

  @Can('read', 'Consistency')
  @Get('script/:scriptId/latest')
  async getLatest(
    @Param('scriptId') scriptId: string,
  ): Promise<ConsistencyCheckResult | null> {
    return this.service.getLatestCheck(scriptId);
  }

  @Can('read', 'Consistency')
  @Get(':id')
  async getById(@Param('id') id: string): Promise<ConsistencyCheckResult> {
    return this.service.getCheckById(id);
  }

  @Can('delete', 'Consistency')
  @Delete(':id')
  async remove(
    @Param('id') id: string,
    @Req() req: { userContext: { userId: string } },
  ): Promise<{ success: true }> {
    const { userId } = req.userContext;
    return this.service.remove(id, userId);
  }
}
