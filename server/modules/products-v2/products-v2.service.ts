import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@server/selfhosted/platform.module';
import { and, asc, count, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { randomUUID } from 'crypto';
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
  salePrice: number | null;
  grossMargin: number | null;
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
      salePrice: row.salePrice ? Number(row.salePrice) : null,
      grossMargin: row.grossMargin ? Number(row.grossMargin) : null,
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


  /** 更新产品基础信息（只允许白名单字段） */
  async update(
    sku: string,
    patch: Partial<{
      productName: string;
      categoryCode: string;
      description: string;
      audience: string;
      painPoint: string;
      sp1Core: string;
      sp2Function: string;
      sp3Compare: string;
      sp4Detail: string;
      sp5Scene: string;
      forbidden: string;
      material: string;
      videoScore: number;
      visualScore: number;
      costPrice: number | null;
      salePrice: number | null;
      status: string;
    }>,
  ) {
    const [row] = await this.db
      .select({ sku: product.sku })
      .from(product)
      .where(and(eq(product.sku, sku), eq(product.isDeleted, false)))
      .limit(1);
    if (!row) throw new NotFoundException(`产品不存在：${sku}`);

    const textFields = [
      'productName','categoryCode','description','audience','painPoint',
      'sp1Core','sp2Function','sp3Compare','sp4Detail','sp5Scene','forbidden','material','status',
    ] as const;
    const update: Record<string, unknown> = {};
    for (const f of textFields) {
      const v = patch[f];
      if (v !== undefined) {
        if (typeof v !== 'string') throw new BadRequestException(`${f} 必须是字符串`);
        update[f] = v;
      }
    }
    for (const f of ['videoScore', 'visualScore'] as const) {
      const v = patch[f];
      if (v !== undefined) {
        const n = Number(v);
        if (!Number.isFinite(n) || n < 0 || n > 10) throw new BadRequestException(`${f} 需在 0-10 之间`);
        update[f] = Math.round(n);
      }
    }
    for (const f of ['costPrice', 'salePrice'] as const) {
      const v = patch[f];
      if (v === undefined) continue;
      update[f] = v === null || (v as unknown) === '' ? null : String(Number(v));
    }
    if (patch.costPrice !== undefined || patch.salePrice !== undefined) {
      const cost = patch.costPrice !== undefined ? Number(patch.costPrice) : Number(
        (await this.db.select({ c: product.costPrice }).from(product).where(eq(product.sku, sku)).limit(1))[0]?.c ?? 0,
      );
      const sale = patch.salePrice !== undefined ? Number(patch.salePrice) : Number(
        (await this.db.select({ p: product.salePrice }).from(product).where(eq(product.sku, sku)).limit(1))[0]?.p ?? 0,
      );
      if (Number.isFinite(cost) && Number.isFinite(sale) && sale > 0) {
        update.grossProfit = String((sale - cost).toFixed(3));
        update.grossMargin = String((((sale - cost) / sale) * 100).toFixed(2));
      }
    }
    if (Object.keys(update).length === 0) throw new BadRequestException('没有可更新的字段');
    await this.db.update(product).set(update).where(eq(product.sku, sku));
    return this.detail(sku);
  }

  /** 产品图列表 */
  async listImages(sku: string) {
    const rows = await this.db
      .select()
      .from(productImage)
      .where(and(eq(productImage.sku, sku), eq(productImage.isDeleted, false)))
      .orderBy(asc(productImage.seq));
    return rows.map((r) => ({
      id: r.imageId,
      url: r.fileUrl,
      seq: r.seq,
      isMain: r.isMain,
    }));
  }

  /** 追加一张产品图（按 URL） */
  async addImage(sku: string, fileUrl: string) {
    if (!fileUrl || !fileUrl.trim()) throw new BadRequestException('图片地址不能为空');
    const [{ maxSeq }] = await this.db
      .select({ maxSeq: sql<number>`coalesce(max(${productImage.seq}),0)::int` })
      .from(productImage)
      .where(and(eq(productImage.sku, sku), eq(productImage.isDeleted, false)));
    const hasMain = await this.db
      .select({ n: count() })
      .from(productImage)
      .where(and(eq(productImage.sku, sku), eq(productImage.isMain, true), eq(productImage.isDeleted, false)));
    const imageId = randomUUID();
    await this.db.insert(productImage).values({
      imageId,
      sku,
      seq: Number(maxSeq) + 1,
      fileUrl: fileUrl.trim(),
      isMain: Number(hasMain[0]?.n ?? 0) === 0,
      createdAt: new Date(),
      isDeleted: false,
    });
    await this.syncImageCount(sku);
    return this.listImages(sku);
  }

  /** 更新单张图（主图标记 / 排序） */
  async updateImage(sku: string, imageId: string, patch: { isMain?: boolean; seq?: number }) {
    const [row] = await this.db
      .select()
      .from(productImage)
      .where(and(eq(productImage.imageId, imageId), eq(productImage.sku, sku), eq(productImage.isDeleted, false)))
      .limit(1);
    if (!row) throw new NotFoundException(`图片不存在：${imageId}`);

    if (patch.isMain === true) {
      await this.db
        .update(productImage)
        .set({ isMain: false })
        .where(and(eq(productImage.sku, sku), eq(productImage.isDeleted, false)));
    }
    const update: Record<string, unknown> = {};
    if (patch.isMain !== undefined) update.isMain = Boolean(patch.isMain);
    if (patch.seq !== undefined) update.seq = Math.max(1, Number(patch.seq));
    if (Object.keys(update).length === 0) throw new BadRequestException('没有可更新的字段');
    await this.db.update(productImage).set(update).where(eq(productImage.imageId, imageId));
    return this.listImages(sku);
  }

  /** 删除（软删）一张产品图 */
  async deleteImage(sku: string, imageId: string) {
    const [row] = await this.db
      .select()
      .from(productImage)
      .where(and(eq(productImage.imageId, imageId), eq(productImage.sku, sku), eq(productImage.isDeleted, false)))
      .limit(1);
    if (!row) throw new NotFoundException(`图片不存在：${imageId}`);
    await this.db.update(productImage).set({ isDeleted: true, isMain: false }).where(eq(productImage.imageId, imageId));
    await this.syncImageCount(sku);
    return this.listImages(sku);
  }

  private async syncImageCount(sku: string) {
    const [{ n }] = await this.db
      .select({ n: count() })
      .from(productImage)
      .where(and(eq(productImage.sku, sku), eq(productImage.isDeleted, false)));
    await this.db.update(product).set({ imageCount: Number(n) }).where(eq(product.sku, sku));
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