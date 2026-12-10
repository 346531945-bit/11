import { Controller, Get, Post, Patch, Delete, Param, Body, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { NeedLogin, Can } from '@server/selfhosted/platform.module';
import { CategoriesService } from './categories.service';
import { CreateCategoryDto, UpdateCategoryDto, CategoryQueryDto, RecommendCategoryDto } from './dto/categories.dto';
import type {
  Category,
  ListResponse,
  RecommendCategoryResponse,
} from '@shared/api.interface';

@Controller('api/categories')
export class CategoriesController {
  constructor(private readonly categoriesService: CategoriesService) {}

  @NeedLogin()
  @Can('read', 'Product')
  @Get()
  async findAll(@Query() query: CategoryQueryDto): Promise<ListResponse<Category>> {
    return this.categoriesService.list(query.keyword);
  }

  @NeedLogin()
  @Can('read', 'Product')
  @Get('all')
  async all(): Promise<{ items: Category[] }> {
    const items = await this.categoriesService.findAll();
    return { items };
  }

  @NeedLogin()
  @Can('read', 'Product')
  @Post('recommend')
  async recommend(
    @Body() dto: RecommendCategoryDto,
  ): Promise<RecommendCategoryResponse> {
    return this.categoriesService.recommendCategory(dto);
  }

  @NeedLogin()
  @Can('create', 'Product')
  @Post()
  async create(@Req() req: Request, @Body() dto: CreateCategoryDto): Promise<Category> {
    const { userId } = req.userContext;
    return this.categoriesService.create(dto, userId);
  }

  @NeedLogin()
  @Can('update', 'Product')
  @Patch(':id')
  async update(@Req() req: Request, @Param('id') id: string, @Body() dto: UpdateCategoryDto): Promise<Category> {
    const { userId } = req.userContext;
    return this.categoriesService.update(id, dto, userId);
  }

  @NeedLogin()
  @Can('delete', 'Product')
  @Delete(':id')
  async remove(@Req() req: Request, @Param('id') id: string): Promise<{ success: true }> {
    const { userId } = req.userContext;
    return this.categoriesService.remove(id, userId);
  }
}
