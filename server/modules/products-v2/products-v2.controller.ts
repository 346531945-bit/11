import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { NeedLogin } from '@server/selfhosted/platform.module';
import { ProductsV2Service } from './products-v2.service';

/**
 * V1.1 规格库（schema app）产品接口。
 * 与老接口 /api/products 并存，用于逐域切换验证。
 */
@Controller('api/v2/products')
export class ProductsV2Controller {
  constructor(private readonly service: ProductsV2Service) {}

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
  categories() {
    return this.service.categories();
  }


  @NeedLogin()
  @Post('import')
  bulkImport(@Body() body: { rows?: Array<Record<string, unknown>> }) {
    return this.service.bulkImport(body?.rows ?? []);
  }

  @NeedLogin()
  @Patch(':sku')
  update(@Param('sku') sku: string, @Body() body: Record<string, unknown>) {
    return this.service.update(sku, body as never);
  }

  @NeedLogin()
  @Get(':sku/images')
  images(@Param('sku') sku: string) {
    return this.service.listImages(sku).then((items) => ({ items, total: items.length }));
  }

  @NeedLogin()
  @Post(':sku/images')
  addImage(@Param('sku') sku: string, @Body() body: { fileUrl?: string }) {
    return this.service.addImage(sku, String(body?.fileUrl ?? ''));
  }

  @NeedLogin()
  @Patch(':sku/images/:imageId')
  updateImage(
    @Param('sku') sku: string,
    @Param('imageId') imageId: string,
    @Body() body: { isMain?: boolean; seq?: number },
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
  detail(@Param('sku') sku: string) {
    return this.service.detail(sku);
  }
}