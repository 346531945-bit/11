import {
  Controller,
  Post,
  Get,
  Delete,
  Patch,
  Body,
  Param,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { NeedLogin, Can } from '@server/selfhosted/platform.module';
import { ProductImageSetsService } from './product-image-sets.service';
import { TemplateDefsService } from './template-defs.service';
import { CreateProductImageSetDto } from './dto/create-product-image-set.dto';
import { QueryProductImageSetDto } from './dto/query-product-image-set.dto';
import { TemplatePreviewDto } from './dto/template-defs.dto';
import { UpdateTemplateDefDto } from './dto/update-template-def.dto';
import type {
  ProductImageSet,
  ProductImageSetItem,
  ProductImageSetListResponse,
  ProductImageTemplateDef,
  ProductTemplateGroup,
  TemplatePreviewResponse,
} from '@shared/api.interface';

@Controller('api/product-image-sets')
@NeedLogin()
export class ProductImageSetsController {
  constructor(
    private readonly productImageSetsService: ProductImageSetsService,
    private readonly templateDefsService: TemplateDefsService,
  ) {}

  // ===== 模板管理接口（静态路由在前，动态路由在后） =====

  @Get('templates/by-product/:productCode')
  async getTemplatesByProduct(
    @Param('productCode') productCode: string,
  ): Promise<ProductTemplateGroup> {
    return this.templateDefsService.listByProductCode(productCode);
  }

  @Get('templates/by-category')
  async getTemplatesByCategory(
    @Query('category') category?: string,
  ): Promise<ProductTemplateGroup> {
    return this.templateDefsService.listByCategory(category ?? null);
  }

  @Get('templates/admin')
  async getAdminTemplates(
    @Query('category') category?: string,
  ): Promise<ProductTemplateGroup> {
    return this.templateDefsService.listAdminByCategory(category ?? null);
  }

  @Post('templates/preview')
  async previewTemplate(
    @Body() dto: TemplatePreviewDto,
  ): Promise<TemplatePreviewResponse> {
    return this.templateDefsService.previewRender(
      dto.productCode,
      dto.templateId,
      dto.market,
      dto.characterId,
    );
  }

  @Patch('templates/:id')
  async updateTemplate(
    @Req() req: { userContext: { userId: string } },
    @Param('id') id: string,
    @Body() dto: UpdateTemplateDefDto,
  ): Promise<ProductImageTemplateDef> {
    const { userId } = req.userContext;
    return this.templateDefsService.update(id, dto, userId);
  }

  @Post('templates/:id/reset')
  async resetTemplate(
    @Req() req: { userContext: { userId: string } },
    @Param('id') id: string,
  ): Promise<ProductImageTemplateDef> {
    const { userId } = req.userContext;
    return this.templateDefsService.resetToDefault(id, userId);
  }

  @Get('templates/:id/preview-prompt')
  async previewPrompt(
    @Param('id') id: string,
  ): Promise<{ prompt: string; templateName: string; templateKey: string }> {
    return this.templateDefsService.previewPromptById(id);
  }

  // ===== 套图 CRUD =====

  @Post()
  async create(
    @Req() req: { userContext: { userId: string } },
    @Body() dto: CreateProductImageSetDto,
  ): Promise<ProductImageSet> {
    const { userId } = req.userContext;
    return this.productImageSetsService.create(
      {
        productCode: dto.productCode,
        market: dto.market,
        characterId: dto.characterId,
        sellingCopyModel: dto.modelOverrides?.scriptGeneration,
        imageModel: dto.modelOverrides?.imageGeneration,
      },
      userId,
    );
  }

  @Get()
  async findAll(
    @Query() query: QueryProductImageSetDto,
  ): Promise<ProductImageSetListResponse> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 10;
    const result = await this.productImageSetsService.findAll(query);
    return {
      items: result.items,
      total: result.total,
      page,
      pageSize,
    };
  }

  @Post(':id/items/:itemId/regenerate')
  async regenerateItem(
    @Req() req: { userContext: { userId: string } },
    @Param('id') id: string,
    @Param('itemId') itemId: string,
  ): Promise<ProductImageSetItem> {
    const { userId } = req.userContext;
    return this.productImageSetsService.regenerateItem(id, itemId, userId);
  }

  @Post(':id/regenerate')
  async regenerateSet(
    @Req() req: { userContext: { userId: string } },
    @Param('id') id: string,
  ): Promise<ProductImageSet> {
    const { userId } = req.userContext;
    return this.productImageSetsService.regenerateSet(id, userId);
  }

  @Get(':id/items/:itemId/download')
  async downloadItem(
    @Param('id') id: string,
    @Param('itemId') itemId: string,
    @Res() res: Response,
  ): Promise<void> {
    const url = await this.productImageSetsService.getItemDownloadUrl(
      id,
      itemId,
    );
    if (url) {
      res.redirect(url);
    } else {
      res.status(404).send('图片尚未生成');
    }
  }

  @Get(':id/download-urls')
  async getDownloadUrls(
    @Param('id') id: string,
  ): Promise<{ items: Array<{ fileName: string; url: string }> }> {
    return this.productImageSetsService.getDownloadUrls(id);
  }

  @Get(':id')
  async findOne(@Param('id') id: string): Promise<ProductImageSet> {
    return this.productImageSetsService.findOne(id);
  }

  @Can('delete', 'ProductImageSet')
  @Delete(':id')
  async remove(
    @Param('id') id: string,
    @Req() req: { userContext: { userId: string } },
  ): Promise<void> {
    const { userId } = req.userContext;
    return this.productImageSetsService.remove(id, userId);
  }
}
