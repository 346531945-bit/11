import { Controller, Get, Param, Query } from '@nestjs/common';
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
  @Get(':sku')
  detail(@Param('sku') sku: string) {
    return this.service.detail(sku);
  }
}