import { Module } from '@nestjs/common';
import { ProductsV2Controller } from './products-v2.controller';
import { ProductsV2Service } from './products-v2.service';
import { ProductRefreshService } from './product-refresh.service';
import { AiServiceModule } from '../ai-service/ai-service.module';

@Module({
  imports: [AiServiceModule],
  controllers: [ProductsV2Controller],
  providers: [ProductsV2Service, ProductRefreshService],
  exports: [ProductsV2Service],
})
export class ProductsV2Module {}
