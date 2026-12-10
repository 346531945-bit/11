import { Module } from '@nestjs/common';
import { ProductsV2Controller } from './products-v2.controller';
import { ProductsV2Service } from './products-v2.service';

@Module({
  controllers: [ProductsV2Controller],
  providers: [ProductsV2Service],
  exports: [ProductsV2Service],
})
export class ProductsV2Module {}