import { Inject, Injectable } from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@server/selfhosted/platform.module';
import { and, asc, count, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { product, product_image as productImage, category } from '@server/database/schema_spec';

export interface ProductV2Item {
  sku: string;
  productName: string;
  categoryCode: string;
  description: string;
  audience: string;
  painPoint: string;
  sellingPoints: string[];
  forbidden: string;
  material: string | null;
  videoScore: number;
  visualScore: number;
  costPrice: number | null;
  imageCount: number | null;
  status: string;
  createdAt: string;
}

@Injectable()
export class ProductsV2Service {
  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
  ) {}

  private map(row: typeof product.$inferSelect): ProductV2Item {
    return {
      sku: row.sku,
      productName: row.productName,
      categoryCode: row.categoryCode,
      description: row.description,
      audience: row.audience,
      painPoint: row.painPoint,
      sellingPoints: [row.sp1Core, row.sp2Function, row.sp3Compare, row.sp4Detail, row.sp5Scene].filter(
        (x) => x && x.length > 0,
      ),
      forbidden: row.forbidden,
      material: row.material,
      videoScore: row.videoScore,
      visualScore: row.visualScore,
      costPrice: row.costPrice ? Number(row.costPrice) : null,
      imageCount: row.imageCount,
      status: row.status,
      createdAt: row.createdAt.toISOString(),
    };
  }

  async list(params: {
    page?: number;
    pageSize?: number;
    keyword?: string;
    categoryCode?: string;
  }): Promise<{ items: ProductV2Item[]; total: number; page: number; pageSize: number }> {
    const page = params.page && params.page > 0 ? params.page : 1;
    const pageSize = params.pageSize && params.pageSize > 0 ? Math.min(params.pageSize, 100) : 20;
    const conds = [eq(product.isDeleted, false)];
    if (params.categoryCode) conds.push(eq(product.categoryCode, params.categoryCode));
    if (params.keyword) {
      const kw = `%${params.keyword}%`;
      conds.push(
        or(
          ilike(product.sku, kw),
          ilike(product.productName, kw),
          ilike(product.description, kw),
        )!,
      );
    }
    const where = and(...conds);

    const rows = await this.db
      .select()
      .from(product)
      .where(where)
      .orderBy(asc(product.sku))
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    const [{ value: total }] = await this.db
      .select({ value: count() })
      .from(product)
      .where(where);

    return { items: rows.map((r) => this.map(r)), total: Number(total), page, pageSize };
  }

  async detail(sku: string): Promise<(ProductV2Item & { images: Array<{ id: string; url: string; isMain: boolean }> }) | null> {
    const [row] = await this.db
      .select()
      .from(product)
      .where(and(eq(product.sku, sku), eq(product.isDeleted, false)))
      .limit(1);
    if (!row) return null;
    const imgs = await this.db
      .select()
      .from(productImage)
      .where(and(eq(productImage.sku, sku), eq(productImage.isDeleted, false)))
      .orderBy(asc(productImage.seq));
    return {
      ...this.map(row),
      images: imgs.map((i) => ({ id: i.imageId, url: i.fileUrl, isMain: i.isMain })),
    };
  }

  async categories(): Promise<Array<{ code: string; name: string; productCount: number }>> {
    const cats = await this.db
      .select({ code: category.categoryCode, name: category.categoryName })
      .from(category)
      .where(eq(category.isDeleted, false));

    const counts = await this.db
      .select({ code: product.categoryCode, total: count() })
      .from(product)
      .where(eq(product.isDeleted, false))
      .groupBy(product.categoryCode);

    const map = new Map(counts.map((c) => [c.code, Number(c.total)]));
    return cats
      .map((c) => ({ code: c.code, name: c.name, productCount: map.get(c.code) ?? 0 }))
      .sort((a, b) => b.productCount - a.productCount);
  }
}