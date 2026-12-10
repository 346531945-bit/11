import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Query,
  Body,
  Req,
  HttpCode,
  HttpStatus,
  BadRequestException,
} from '@nestjs/common';
import { NeedLogin } from '@server/selfhosted/platform.module';
import type { Request } from 'express';
import { PromptTemplatesService } from './prompt-templates.service';
import {
  ListPromptTemplatesQuery,
  CreatePromptTemplateDto,
  UpdatePromptTemplateDto,
  PreviewPromptTemplateDto,
} from './dto/prompt-templates.dto';

@Controller('api/prompt-templates')
@NeedLogin()
export class PromptTemplatesController {
  constructor(
    private readonly promptTemplatesService: PromptTemplatesService,
  ) {}

  @Get()
  async list(@Query() query: ListPromptTemplatesQuery) {
    return this.promptTemplatesService.listByScene(query.scene ?? '', {
      market: query.market,
      category: query.category,
      productCode: query.productCode,
      isEnabled: query.isEnabled,
    });
  }

  @Get(':id')
  async getById(@Param('id') id: string) {
    return this.promptTemplatesService.findById(id);
  }

  @Post()
  async create(@Body() dto: CreatePromptTemplateDto, @Req() req: Request) {
    if (!dto.scene) {
      throw new BadRequestException('scene 必填');
    }
    if (!dto.templateKey) {
      throw new BadRequestException('templateKey 必填');
    }
    return this.promptTemplatesService.create({
      ...dto,
      market: dto.market ?? null,
      category: dto.category ?? null,
      productCode: dto.productCode ?? null,
    });
  }

  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdatePromptTemplateDto,
  ) {
    return this.promptTemplatesService.update(id, {
      ...dto,
      market: dto.market ?? undefined,
      category: dto.category ?? undefined,
      productCode: dto.productCode ?? undefined,
    });
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id') id: string) {
    await this.promptTemplatesService.remove(id);
  }

  @Post(':id/reset')
  async reset(@Param('id') id: string) {
    return this.promptTemplatesService.resetToBuiltin(id);
  }

  @Post('preview')
  async preview(@Body() dto: PreviewPromptTemplateDto) {
    const variables: Record<string, string> = {};
    const varKeys = [
      'productName',
      'characterPrefix',
      'marketStyle',
      'description',
      'material',
      'keyStructure',
      'usageScenario',
      'beforeAfter',
      'uniqueSellingPoint',
      'colorVariants',
    ];
    const dtoObj = dto as unknown as Record<string, string | undefined>;
    for (const k of varKeys) {
      const v = dtoObj[k];
      if (v !== undefined) variables[k] = v;
    }
    const preview = await this.promptTemplatesService.preview(dto.promptTemplate, variables);
    return { preview };
  }
}
