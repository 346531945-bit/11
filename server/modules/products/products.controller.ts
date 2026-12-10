import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { NeedLogin, Can } from '@server/selfhosted/platform.module';
import { ProductsService } from './products.service';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { AiExtractDto } from './dto/ai-extract.dto';
import { BatchDeleteProductsDto } from './dto/batch-delete-products.dto';
import { BatchUpdateProductsCategoryDto } from './dto/batch-update-category.dto';
import { BatchReExtractDto } from './dto/batch-re-extract.dto';
import { CreateBatchProductsDto } from './dto/create-batch-products.dto';
import { ImportFromUrlDto } from './dto/import-from-url.dto';
import { ImportBatchWithTransferDto } from './dto/import-batch-with-transfer.dto';
import { ListProductsDto } from './dto/list-products.dto';
import type {
  BatchOperationResponse,
  BulkImportResult,
  ListResponse,
  Product,
  ProductAiExtractResponse,
} from '@shared/api.interface';

@Controller('api/products')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @NeedLogin()
  @Can('read', 'Product')
  @Get()
  async findAll(
    @Req() req: Request,
    @Query() query: ListProductsDto,
  ): Promise<ListResponse<Product>> {
    const { userId } = req.userContext;
    return this.productsService.findAll({ ...query, userId });
  }

  @NeedLogin()
  @Can('create', 'Product')
  @Post()
  async create(
    @Req() req: Request,
    @Body() dto: CreateProductDto,
  ): Promise<Product> {
    const { userId } = req.userContext;
    return this.productsService.create(dto, userId);
  }

  @NeedLogin()
  @Can('create', 'Product')
  @Post('ai-extract')
  async aiExtract(
    @Req() req: Request,
    @Body() dto: AiExtractDto,
  ): Promise<ProductAiExtractResponse> {
    const { userId } = req.userContext;
    return this.productsService.aiExtract(dto.refImages, userId);
  }

  @NeedLogin()
  @Can('create', 'Product')
  @Post('batch')
  async batchCreate(
    @Req() req: Request,
    @Body() dto: CreateBatchProductsDto,
  ): Promise<{
    successCount: number;
    failCount: number;
    items: Product[];
    errors: Array<{ index: number; code?: string; message: string }>;
  }> {
    const { userId } = req.userContext;
    return this.productsService.batchCreate(dto.products, userId);
  }

  @NeedLogin()
  @Can('create', 'Product')
  @Post('import-from-url')
  async importFromUrl(
    @Req() req: Request,
    @Body() dto: ImportFromUrlDto,
  ): Promise<BulkImportResult> {
    const { userId } = req.userContext;
    return this.productsService.importFromZipUrl({
      zipUrl: dto.zipUrl,
      autoExtract: dto.autoExtract,
      operatorId: userId,
    });
  }

  @NeedLogin()
  @Can('create', 'Product')
  @Post('import-batch-with-transfer')
  async importBatchWithTransfer(
    @Req() req: Request,
    @Body() dto: ImportBatchWithTransferDto,
  ): Promise<BulkImportResult> {
    const { userId } = req.userContext;
    return this.productsService.importBatchWithTransfer({
      products: dto.products,
      autoExtract: dto.autoExtract,
      operatorId: userId,
    });
  }

  @NeedLogin()
  @Can('delete', 'Product')
  @Post('batch-delete')
  async batchRemove(
    @Req() req: Request,
    @Body() dto: BatchDeleteProductsDto,
  ): Promise<BatchOperationResponse> {
    const { userId } = req.userContext;
    return this.productsService.batchRemove(dto.ids, userId);
  }

  @NeedLogin()
  @Can('update', 'Product')
  @Post('batch-update-category')
  async batchUpdateCategory(
    @Req() req: Request,
    @Body() dto: BatchUpdateProductsCategoryDto,
  ): Promise<BatchOperationResponse> {
    const { userId } = req.userContext;
    return this.productsService.batchUpdateCategory(dto.ids, dto.category, userId);
  }

  @NeedLogin()
  @Can('update', 'Product')
  @Post('batch-re-extract')
  async batchReExtract(
    @Req() req: Request,
    @Body() dto: BatchReExtractDto,
  ): Promise<BatchOperationResponse> {
    const { userId } = req.userContext;
    return this.productsService.batchReExtract(dto.ids, userId);
  }

  @NeedLogin()
  @Can('update', 'Product')
  @Post('batch-re-extract-async')
  async batchReExtractAsync(
    @Req() req: Request,
    @Body() dto: BatchReExtractDto,
  ): Promise<{ accepted: boolean; total: number }> {
    const { userId } = req.userContext;
    void this.productsService.batchReExtract(dto.ids, userId);
    return { accepted: true, total: dto.ids.length };
  }

  @NeedLogin()
  @Can('read', 'Product')
  @Get('code/:code')
  async findByCode(
    @Req() req: Request,
    @Param('code') code: string,
  ): Promise<Product> {
    const { userId } = req.userContext;
    return this.productsService.findByCode(code, userId);
  }

  @NeedLogin()
  @Can('read', 'Product')
  @Get(':id')
  async findOne(
    @Req() req: Request,
    @Param('id') id: string,
  ): Promise<Product> {
    const { userId } = req.userContext;
    return this.productsService.findOne(id, userId);
  }

  @NeedLogin()
  @Can('update', 'Product')
  @Patch(':id')
  async update(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() dto: UpdateProductDto,
  ): Promise<Product> {
    const { userId } = req.userContext;
    return this.productsService.update(id, dto, userId);
  }

  @NeedLogin()
  @Can('delete', 'Product')
  @Delete(':id')
  async remove(@Req() req: Request, @Param('id') id: string): Promise<{ success: true }> {
    const { userId } = req.userContext;
    return this.productsService.remove(id, userId);
  }
}
