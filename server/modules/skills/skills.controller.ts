import {
  BadRequestException,
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  Req,
  Query,
} from '@nestjs/common';
import type { Request } from 'express';
import { Can, NeedLogin } from '@server/selfhosted/platform.module';
import { SkillsService } from './skills.service';
import { CreateSkillDto } from './dto/create-skill.dto';
import { UpdateSkillDto } from './dto/update-skill.dto';
import { SkillListQueryDto } from './dto/skill-list-query.dto';
import type { Skill, SkillListResponse, ModelRegistryItem, ModelGroupInfo, TaskBinding } from '@shared/api.interface';

@Controller('api/skills')
export class SkillsController {
  constructor(private readonly skillsService: SkillsService) {}

  @NeedLogin()
  @Can('read', 'Skill')
  @Get()
  async findAll(@Query() query: SkillListQueryDto): Promise<SkillListResponse> {
    return this.skillsService.findAll(query.page, query.pageSize);
  }

  @NeedLogin()
  @Can('read', 'Skill')
  @Get('models')
  async getModels(@Query('taskType') taskType: string): Promise<ModelRegistryItem[]> {
    if (!taskType) {
      throw new BadRequestException('缺少 taskType 参数');
    }
    return this.skillsService.refreshModels(taskType);
  }

  @NeedLogin()
  @Can('read', 'Skill')
  @Get('model-catalog')
  async getModelCatalog(): Promise<ModelGroupInfo[]> {
    return this.skillsService.getModelCatalog();
  }

  @NeedLogin()
  @Can('read', 'Skill')
  @Get('task-bindings')
  async getTaskBindings(): Promise<TaskBinding[]> {
    return this.skillsService.getTaskBindings();
  }

  @NeedLogin()
  @Can('read', 'Skill')
  @Get(':id')
  async findOne(@Param('id') id: string): Promise<Skill> {
    return this.skillsService.findOne(id);
  }

  @NeedLogin()
  @Can('create', 'Skill')
  @Post()
  async create(
    @Req() req: Request,
    @Body() dto: CreateSkillDto,
  ): Promise<Skill> {
    const { userId } = req.userContext;
    return this.skillsService.create(dto, userId);
  }

  @NeedLogin()
  @Can('update', 'Skill')
  @Patch(':id')
  async update(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() dto: UpdateSkillDto,
  ): Promise<Skill> {
    const { userId } = req.userContext;
    return this.skillsService.update(id, dto, userId);
  }

  @NeedLogin()
  @Can('delete', 'Skill')
  @Delete(':id')
  async remove(@Req() req: Request, @Param('id') id: string): Promise<{ success: true }> {
    const { userId } = req.userContext;
    return this.skillsService.remove(id, userId);
  }
}
