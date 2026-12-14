import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, Headers, NotFoundException, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { NeedLogin } from '@server/selfhosted/platform.module';
import { ProductsV2Service } from './products-v2.service';
import { ProductRefreshService } from './product-refresh.service';

/**
 * V1.1 规格库（schema app）产品接口。
 * 与老接口 /api/products 并存，用于逐域切换验证。
 */
@Controller('api/v2/products')
export class ProductsV2Controller {
  constructor(
    private readonly service: ProductsV2Service,
    private readonly refreshService: ProductRefreshService,
  ) {}

  /** 内部批量接口鉴权：请求头 x-batch-key 与环境变量 BATCH_KEY 比对，不做登录态/权限校验 */
  private assertBatchKey(xBatchKey?: string) {
    const expected = process.env.BATCH_KEY ?? 'qemay-batch-2026';
    if (xBatchKey !== expected) throw new ForbiddenException('无效的批量调用密钥');
  }

  @NeedLogin()
  @Get()
  list(
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('keyword') keyword?: string,
    @Query('categoryCode') categoryCode?: string,
  ) {
    return this.service.list({
      page: page ? Number(page) : undefined,
      pageSize: pageSize ? Number(pageSize) : undefined,
      keyword,
      categoryCode,
    });
  }

  @NeedLogin()
  @Get('categories')
  categories(@Query('includeDisabled') includeDisabled?: string) {
    return this.service.categories(String(includeDisabled ?? '') === '1');
  }

  /** 类目管理：新增 */
  @NeedLogin()
  @Post('categories')
  createCategory(@Body() body: Record<string, unknown>) {
    return this.service.createCategory(body);
  }

  /** 类目管理：改名 / 启停 */
  @NeedLogin()
  @Patch('categories/:code')
  updateCategory(@Param('code') code: string, @Body() body: Record<string, unknown>) {
    return this.service.updateCategory(code, body);
  }

  /** 类目管理：软删（有产品引用时拒绝） */
  @NeedLogin()
  @Delete('categories/:code')
  deleteCategory(@Param('code') code: string) {
    return this.service.deleteCategory(code);
  }

  /** 批量改类目：body = { skus: [...], categoryCode } */
  @NeedLogin()
  @Patch('bulk-category')
  bulkCategory(@Body() body: { skus?: unknown; categoryCode?: unknown }) {
    return this.service.bulkCategory(body?.skus, body?.categoryCode);
  }

  // ====== 内部批量接口：产品信息刷新 / 图片标签回填（x-batch-key 鉴权，不加 @Permissions）======

  /** 刷新单个产品的文本字段；dryRun=true 只返回拟更新内容不落库 */
  @Post('admin/refresh')
  adminRefresh(
    @Headers('x-batch-key') xBatchKey: string | undefined,
    @Body() body: { sku?: unknown; dryRun?: unknown },
  ) {
    this.assertBatchKey(xBatchKey);
    const sku = String(body?.sku ?? '').trim();
    if (!sku) throw new BadRequestException('sku 不能为空');
    return this.refreshService.refreshProduct(sku, body?.dryRun === true);
  }

  /** 给指定 SKU 的产品图批量打 usage_tag / sub_tag */
  @Post('admin/tag-images')
  adminTagImages(
    @Headers('x-batch-key') xBatchKey: string | undefined,
    @Body() body: { sku?: unknown; limit?: unknown },
  ) {
    this.assertBatchKey(xBatchKey);
    const sku = String(body?.sku ?? '').trim();
    if (!sku) throw new BadRequestException('sku 不能为空');
    const limit = typeof body?.limit === 'number' ? body.limit : Number(body?.limit);
    return this.refreshService.tagImages(sku, Number.isFinite(limit) ? limit : undefined);
  }

  /** 列出需刷新的 SKU（function_desc 为空优先） */
  @Get('admin/pending')
  adminPending(@Headers('x-batch-key') xBatchKey: string | undefined) {
    this.assertBatchKey(xBatchKey);
    return this.refreshService.listPending();
  }


  /** B-002 新建产品 */
  @NeedLogin()
  @Post()
  create(@Body() body: Record<string, unknown>) {
    return this.service.create(body as never);
  }

  /** B-006 导入校验（不落库） */
  @NeedLogin()
  @Post('import/validate')
  validateImport(@Body() body: { rows?: Array<Record<string, unknown>> }) {
    return this.service.validateImport(body?.rows ?? []);
  }

  /** B-007 批量导入 */
  @NeedLogin()
  @Post('import')
  bulkImport(@Body() body: { rows?: Array<Record<string, unknown>> }) {
    return this.service.bulkImport(body?.rows ?? []);
  }

  /** B-004 更新产品（契约用 PUT，与 PATCH 等价） */
  @NeedLogin()
  @Put(':sku')
  replace(@Param('sku') sku: string, @Body() body: Record<string, unknown>) {
    return this.service.update(sku, body as never);
  }

  /** B-005 软删除产品 */
  @NeedLogin()
  @Delete(':sku')
  remove(@Param('sku') sku: string) {
    return this.service.softDelete(sku);
  }

  @NeedLogin()
  @Patch(':sku')
  update(@Param('sku') sku: string, @Body() body: Record<string, unknown>) {
    return this.service.update(sku, body as never);
  }

  /** B-010 按图片 ID 删除（不需要货号） */
  @NeedLogin()
  @Delete('images/:imageId')
  deleteImageById(@Param('imageId') imageId: string) {
    return this.service.deleteImageById(imageId);
  }

  @NeedLogin()
  @Get(':sku/images')
  images(@Param('sku') sku: string) {
    return this.service.listImages(sku).then((items) => ({ items, total: items.length }));
  }

  @NeedLogin()
  @Post(':sku/images')
  addImage(
    @Param('sku') sku: string,
    @Body() body: {
      fileUrl?: string;
      usageTag?: string | null;
      subTag?: string | null;
      isMain?: boolean;
      seq?: number;
    },
  ) {
    return this.service.addImage(
      sku,
      String(body?.fileUrl ?? ''),
      body?.usageTag ?? null,
      body?.subTag ?? null,
      body?.isMain,
      body?.seq,
    );
  }

  /** B-009 整单排序：body = { imageIds: [...] } */
  @NeedLogin()
  @Put(':sku/images/order')
  reorder(@Param('sku') sku: string, @Body() body: { imageIds?: string[] }) {
    return this.service.reorderImages(sku, body?.imageIds ?? []);
  }

  @NeedLogin()
  @Patch(':sku/images/:imageId')
  updateImage(
    @Param('sku') sku: string,
    @Param('imageId') imageId: string,
    @Body() body: { isMain?: boolean; seq?: number; usageTag?: string | null; subTag?: string | null },
  ) {
    return this.service.updateImage(sku, imageId, body ?? {});
  }

  @NeedLogin()
  @Delete(':sku/images/:imageId')
  deleteImage(@Param('sku') sku: string, @Param('imageId') imageId: string) {
    return this.service.deleteImage(sku, imageId);
  }

  @NeedLogin()
  @Get(':sku')
  async detail(@Param('sku') sku: string) {
    const d = await this.service.detail(sku);
    if (!d) throw new NotFoundException(`产品不存在或已删除：${sku}`);
    return d;
  }
}