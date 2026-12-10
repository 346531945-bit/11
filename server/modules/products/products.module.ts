import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { ProductsController } from './products.controller';
import { ProductsService } from './products.service';
import { AiServiceModule } from '../ai-service/ai-service.module';
import { CategoriesModule } from '../categories/categories.module';
import { CommonModule } from '@server/common/common.module';

@Module({
  imports: [AiServiceModule, CategoriesModule, CommonModule, HttpModule],
  controllers: [ProductsController],
  providers: [ProductsService],
})
export class ProductsModule {}
