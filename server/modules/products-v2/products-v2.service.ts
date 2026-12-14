import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@server/selfhosted/platform.module';
import { and, asc, count, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import { randomUUID } from 'crypto';
import { product, product_image as productImage, category } from '@server/database/schema_spec';

export interface ProductV2Item {
  sku: string;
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
  sellingPoints: string[];
  forbidden: string;
  material: string | null;
  specText: string | null;
  functionDesc: string | null;
  sceneText: string | null;
  usageText: string | null;
  styleTags: string[];
  videoScore: number | null;
  hookType: string | null;
  costPrice: number | null;
  imageCount: number | null;
  /** 列表专用：主图地址（优先 is_main，其次 seq 最小） */
  mainImageUrl?: string | null;
  createdAt: string;
}

/** 评分口径：1–10（2026-12-14 由 1–5 改 10 分制），空值允许；非法值直接报错，不做静默兜底 */
function toScore(v: unknown): number | null {
  if (v === undefined || v === null || String(v).trim() === '') return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 1 || n > 10) throw new BadRequestException('短视频潜力评分需在 1-10 之间');
  return Math.round(n);
}

/** 风格标签：数组或「、,;／」分隔的字符串，去空去重 */
function toStringArray(v: unknown): string[] {
  if (v === undefined || v === null) return [];
  const raw = Array.isArray(v) ? v.map((x) => String(x)) : String(v).split(/[、,;，；|/]+/);
  return Array.from(new Set(raw.map((x) => x.trim()).filter((x) => x.length > 0)));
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
      sp1Core: row.sp1Core,
      sp2Function: row.sp2Function,
      sp3Compare: row.sp3Compare,
      sp4Detail: row.sp4Detail,
      sp5Scene: row.sp5Scene,
      sellingPoints: [row.sp1Core, row.sp2Function, row.sp3Compare, row.sp4Detail, row.sp5Scene].filter(
        (x) => x && x.length > 0,
      ),
      forbidden: row.forbidden,
      material: row.material,
      specText: row.specText,
      functionDesc: row.functionDesc,
      sceneText: row.sceneText,
      usageText: row.usageText,
      styleTags: row.styleTags ?? [],
      videoScore: row.videoScore,
      hookType: row.hookType,
      costPrice: row.costPrice ? Number(row.costPrice) : null,
      imageCount: row.imageCount,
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

    // 列表带主图（列表页/选择器缩略图用）：优先 is_main，其次 seq 最小
    const skus = rows.map((r) => r.sku);
    const mainMap = new Map<string, string>();
    if (skus.length > 0) {
      const imgs = await this.db
        .select({
          sku: productImage.sku,
          url: productImage.fileUrl,
          isMain: productImage.isMain,
          seq: productImage.seq,
        })
        .from(productImage)
        .where(and(inArray(productImage.sku, skus), eq(productImage.isDeleted, false)))
        .orderBy(asc(productImage.seq));
      const mainFirst = [...imgs].sort((a, b) => Number(b.isMain) - Number(a.isMain) || a.seq - b.seq);
      for (const img of mainFirst) {
        if (!mainMap.has(img.sku)) mainMap.set(img.sku, img.url);
      }
    }

    const items = rows.map((r) => ({ ...this.map(r), mainImageUrl: mainMap.get(r.sku) ?? null }));
    return { items, total: Number(total), page, pageSize };
  }

  async detail(
    sku: string,
  ): Promise<
    | (ProductV2Item & {
        images: Array<{ id: string; url: string; seq: number; usageTag: string | null; subTag: string | null; isMain: boolean }>;
      })
    | null
  > {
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
      images: imgs.map((i) => ({
        id: i.imageId,
        url: i.fileUrl,
        seq: i.seq,
        usageTag: i.usageTag,
        subTag: i.subTag,
        isMain: i.isMain,
      })),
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
      specText: string;
      functionDesc: string;
      sceneText: string;
      usageText: string;
      styleTags: string[];
      videoScore: number | null;
      hookType: string;
      costPrice: number | null;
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
      'sp1Core','sp2Function','sp3Compare','sp4Detail','sp5Scene','forbidden','material',
      'specText','functionDesc','sceneText','usageText','hookType',
    ] as const;
    const update: Record<string, unknown> = {};
    for (const f of textFields) {
      const v = patch[f];
      if (v !== undefined) {
        if (typeof v !== 'string') throw new BadRequestException(`${f} 必须是字符串`);
        update[f] = v;
      }
    }
    if (patch.styleTags !== undefined) {
      const v = patch.styleTags;
      if (!Array.isArray(v)) throw new BadRequestException('styleTags 必须是数组');
      update.styleTags = v.map((t) => String(t).trim()).filter((t) => t.length > 0);
    }
    if (patch.videoScore !== undefined) {
      const v = patch.videoScore;
      if (v === null || (v as unknown) === '') update.videoScore = null;
      else {
        const n = Number(v);
        if (!Number.isFinite(n) || n < 1 || n > 10) throw new BadRequestException('短视频潜力评分需在 1-10 之间');
        update.videoScore = Math.round(n);
      }
    }
    if (patch.costPrice !== undefined) {
      const v = patch.costPrice;
      update.costPrice = v === null || (v as unknown) === '' ? null : String(Number(v));
    }
    if (Object.keys(update).length === 0) throw new BadRequestException('没有可更新的字段');
    await this.db.update(product).set(update).where(eq(product.sku, sku));
    return this.detail(sku);
  }

  /** B-002 新建产品 */
  async create(body: Record<string, unknown>) {
    const sku = String(body?.sku ?? '').trim();
    if (!sku) throw new BadRequestException('货号不能为空');
    const [exist] = await this.db
      .select({ sku: product.sku })
      .from(product)
      .where(eq(product.sku, sku))
      .limit(1);
    if (exist) throw new BadRequestException(`货号已存在：${sku}`);
    const str = (k: string) => (body?.[k] === undefined || body?.[k] === null ? '' : String(body[k]).trim());
    await this.db.insert(product).values({
      sku,
      productName: str('productName') || sku,
      categoryCode: str('categoryCode') || '未分类',
      description: str('description'),
      audience: str('audience'),
      painPoint: str('painPoint'),
      sp1Core: str('sp1Core'),
      sp2Function: str('sp2Function'),
      sp3Compare: str('sp3Compare'),
      sp4Detail: str('sp4Detail'),
      sp5Scene: str('sp5Scene'),
      forbidden: str('forbidden'),
      material: str('material') || null,
      specText: str('specText') || null,
      functionDesc: str('functionDesc') || null,
      sceneText: str('sceneText') || null,
      usageText: str('usageText') || null,
      styleTags: toStringArray(body?.styleTags),
      videoScore: toScore(body?.videoScore),
      hookType: str('hookType') || null,
      costPrice: body?.costPrice !== undefined && body?.costPrice !== null && String(body.costPrice) !== ''
        ? String(Number(body.costPrice))
        : null,
      imageCount: 0,
      createdAt: new Date(),
      isDeleted: false,
    });
    return this.detail(sku);
  }

  /** B-005 软删除产品（连带图片） */
  async softDelete(sku: string) {
    const [row] = await this.db
      .select({ sku: product.sku })
      .from(product)
      .where(and(eq(product.sku, sku), eq(product.isDeleted, false)))
      .limit(1);
    if (!row) throw new NotFoundException(`产品不存在：${sku}`);
    await this.db.update(product).set({ isDeleted: true }).where(eq(product.sku, sku));
    await this.db.update(productImage).set({ isDeleted: true }).where(eq(productImage.sku, sku));
    return { sku, deleted: true };
  }

  /** B-006 导入校验：只校验不落库 */
  async validateImport(rows: Array<Record<string, unknown>>) {
    if (!Array.isArray(rows) || rows.length === 0) throw new BadRequestException('没有可校验的行');
    const errors: Array<{ row: number; sku: string; message: string }> = [];
    const seen = new Set<string>();
    const items: Array<{ row: number; sku: string; action: string; imageCount: number }> = [];
    for (let i = 0; i < rows.length; i += 1) {
      const r = rows[i];
      const sku = String(r?.sku ?? r?.['货号'] ?? '').trim();
      if (!sku) {
        errors.push({ row: i + 1, sku: '', message: '缺少货号' });
        continue;
      }
      if (seen.has(sku)) {
        errors.push({ row: i + 1, sku, message: '同一文件内货号重复' });
        continue;
      }
      seen.add(sku);
      const [exist] = await this.db
        .select({ sku: product.sku })
        .from(product)
        .where(eq(product.sku, sku))
        .limit(1);
      const rawImages = String(r?.images ?? r?.['图片'] ?? '');
      const imageCount = rawImages
        ? rawImages.split(/[\n,;，；|]+/).filter((u) => u.trim().length > 0).length
        : 0;
      items.push({ row: i + 1, sku, action: exist ? 'update' : 'create', imageCount });
    }
    return {
      total: rows.length,
      toCreate: items.filter((i) => i.action === 'create').length,
      toUpdate: items.filter((i) => i.action === 'update').length,
      failed: errors.length,
      errors: errors.slice(0, 50),
      items: items.slice(0, 200),
    };
  }

  /** B-009 图片整单排序 */
  async reorderImages(sku: string, imageIds: string[]) {
    if (!Array.isArray(imageIds) || imageIds.length === 0) throw new BadRequestException('imageIds 不能为空');
    const own = await this.db
      .select({ id: productImage.imageId })
      .from(productImage)
      .where(and(eq(productImage.sku, sku), eq(productImage.isDeleted, false)));
    const allowed = new Set(own.map((o) => o.id));
    for (const [idx, id] of imageIds.entries()) {
      if (!allowed.has(id)) throw new BadRequestException(`图片不属于该货号：${id}`);
      await this.db.update(productImage).set({ seq: idx + 1 }).where(eq(productImage.imageId, id));
    }
    return this.listImages(sku);
  }

  /** 批量导入（按 sku upsert；images 字段用逗号/换行分隔的图片地址） */
  async bulkImport(rows: Array<Record<string, unknown>>) {
    if (!Array.isArray(rows) || rows.length === 0) throw new BadRequestException('没有可导入的行');
    if (rows.length > 500) throw new BadRequestException('单次最多导入 500 行');
    let created = 0;
    let updated = 0;
    const errors: Array<{ row: number; sku: string; message: string }> = [];

    const pick = (r: Record<string, unknown>, keys: string[]): string => {
      for (const k of keys) {
        const v = r[k];
        if (v !== undefined && v !== null && String(v).trim() !== '') return String(v).trim();
      }
      return '';
    };

    for (let i = 0; i < rows.length; i += 1) {
      const r = rows[i];
      const sku = pick(r, ['sku', '货号', 'SKU']);
      if (!sku) {
        errors.push({ row: i + 1, sku: '', message: '缺少货号' });
        continue;
      }
      try {
        const values = {
          productName: pick(r, ['productName', '产品名称', '名称']),
          categoryCode: pick(r, ['categoryCode', '类目', '类目编码']),
          description: pick(r, ['description', '产品描述', '描述']),
          audience: pick(r, ['audience', '人群']),
          painPoint: pick(r, ['painPoint', '痛点']),
          sp1Core: pick(r, ['sp1Core', 'S1', '核心卖点']),
          sp2Function: pick(r, ['sp2Function', 'S2', '功能卖点']),
          sp3Compare: pick(r, ['sp3Compare', 'S3', '对比卖点']),
          sp4Detail: pick(r, ['sp4Detail', 'S4', '细节卖点']),
          sp5Scene: pick(r, ['sp5Scene', 'S5', '场景卖点']),
          forbidden: pick(r, ['forbidden', '禁用词', '禁忌事项']),
          material: pick(r, ['material', '材质']),
          specText: pick(r, ['specText', '尺寸规格', '尺寸/规格/重量', '尺寸']),
          functionDesc: pick(r, ['functionDesc', '功能']),
          sceneText: pick(r, ['sceneText', '推荐场景']),
          usageText: pick(r, ['usageText', '使用方法']),
          hookType: pick(r, ['hookType', '钩子类型']),
        };
        const styleTags = pick(r, ['styleTags', '风格标签'])
          .split(/[、,;，；|/]+/)
          .map((t) => t.trim())
          .filter((t) => t.length > 0);
        const scoreRaw = pick(r, ['videoScore', '短视频潜力评分', '潜力评分']);
        const videoScore = scoreRaw === '' ? null : toScore(scoreRaw);
        const costRaw = pick(r, ['costPrice', '成本', '成本价']);
        const costPrice = costRaw === '' ? null : String(Number(costRaw));
        const [exist] = await this.db
          .select({ sku: product.sku })
          .from(product)
          .where(eq(product.sku, sku))
          .limit(1);

        if (exist) {
          const update: Record<string, unknown> = {};
          for (const [k, v] of Object.entries(values)) if (v !== '') update[k] = v;
          if (styleTags.length > 0) update.styleTags = styleTags;
          if (videoScore !== null) update.videoScore = videoScore;
          if (costPrice !== null) update.costPrice = costPrice;
          if (Object.keys(update).length > 0) {
            await this.db.update(product).set(update).where(eq(product.sku, sku));
          }
          updated += 1;
        } else {
          await this.db.insert(product).values({
            sku,
            productName: values.productName || sku,
            categoryCode: values.categoryCode || '未分类',
            description: values.description,
            audience: values.audience,
            painPoint: values.painPoint,
            sp1Core: values.sp1Core,
            sp2Function: values.sp2Function,
            sp3Compare: values.sp3Compare,
            sp4Detail: values.sp4Detail,
            sp5Scene: values.sp5Scene,
            forbidden: values.forbidden,
            material: values.material || null,
            specText: values.specText || null,
            functionDesc: values.functionDesc || null,
            sceneText: values.sceneText || null,
            usageText: values.usageText || null,
            styleTags,
            videoScore,
            hookType: values.hookType || null,
            costPrice,
            imageCount: 0,
            createdAt: new Date(),
            isDeleted: false,
          });
          created += 1;
        }

        const rawImages = pick(r, ['images', '图片', '产品图']);
        if (rawImages) {
          // 单张图写法：url 或 url#用途标签 或 url#用途标签#二级标签
          const urls = rawImages
            .split(/[\n,;，；|]+/)
            .map((u) => u.trim())
            .filter((u) => u.length > 0)
            .map((item) => {
              const parts = item.split('#').map((x) => x.trim());
              return { url: parts[0], usageTag: parts[1] || null, subTag: parts[2] || null };
            })
            .filter((x) => x.url.length > 0);
          const [{ maxSeq }] = await this.db
            .select({ maxSeq: sql<number>`coalesce(max(${productImage.seq}),0)::int` })
            .from(productImage)
            .where(eq(productImage.sku, sku));
          let seq = Number(maxSeq);
          const has = await this.db
            .select({ n: count() })
            .from(productImage)
            .where(and(eq(productImage.sku, sku), eq(productImage.isDeleted, false)));
          let hasMain = Number(has[0]?.n ?? 0) > 0;
          for (const item of urls) {
            seq += 1;
            await this.db.insert(productImage).values({
              imageId: randomUUID(),
              sku,
              seq,
              fileUrl: item.url,
              usageTag: item.usageTag,
              subTag: item.subTag,
              isMain: !hasMain,
              createdAt: new Date(),
              isDeleted: false,
            });
            hasMain = true;
          }
          await this.syncImageCount(sku);
        }
      } catch (err) {
        errors.push({ row: i + 1, sku, message: err instanceof Error ? err.message : String(err) });
      }
    }
    return { created, updated, failed: errors.length, errors: errors.slice(0, 50) };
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
      usageTag: r.usageTag,
      subTag: r.subTag,
      isMain: r.isMain,
    }));
  }

  /** 追加一张产品图（按 URL，可带用途标签 / 二级标签 / 主图标记 / 排序号） */
  async addImage(
    sku: string,
    fileUrl: string,
    usageTag?: string | null,
    subTag?: string | null,
    isMain?: boolean,
    seq?: number,
  ) {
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
    const wantMain = isMain === undefined ? Number(hasMain[0]?.n ?? 0) === 0 : Boolean(isMain);
    if (wantMain) {
      await this.db
        .update(productImage)
        .set({ isMain: false })
        .where(and(eq(productImage.sku, sku), eq(productImage.isDeleted, false)));
    }
    const seqValue = seq !== undefined && Number.isFinite(Number(seq)) && Number(seq) > 0
      ? Math.round(Number(seq))
      : Number(maxSeq) + 1;
    await this.db.insert(productImage).values({
      imageId,
      sku,
      seq: seqValue,
      fileUrl: fileUrl.trim(),
      usageTag: usageTag ? String(usageTag).trim() || null : null,
      subTag: subTag ? String(subTag).trim() || null : null,
      isMain: wantMain,
      createdAt: new Date(),
      isDeleted: false,
    });
    await this.syncImageCount(sku);
    return this.listImages(sku);
  }

  /** 更新单张图（主图标记 / 排序） */
  async updateImage(
    sku: string,
    imageId: string,
    patch: { isMain?: boolean; seq?: number; usageTag?: string | null; subTag?: string | null },
  ) {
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
    if (patch.usageTag !== undefined) update.usageTag = patch.usageTag === null ? null : String(patch.usageTag).trim() || null;
    if (patch.subTag !== undefined) update.subTag = patch.subTag === null ? null : String(patch.subTag).trim() || null;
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

  /** B-010 按图片 ID 删除 */
  async deleteImageById(imageId: string) {
    const [row] = await this.db
      .select()
      .from(productImage)
      .where(and(eq(productImage.imageId, imageId), eq(productImage.isDeleted, false)))
      .limit(1);
    if (!row) throw new NotFoundException(`图片不存在：${imageId}`);
    await this.db.update(productImage).set({ isDeleted: true, isMain: false }).where(eq(productImage.imageId, imageId));
    await this.syncImageCount(row.sku);
    return this.listImages(row.sku);
  }

  private async syncImageCount(sku: string) {
    const [{ n }] = await this.db
      .select({ n: count() })
      .from(productImage)
      .where(and(eq(productImage.sku, sku), eq(productImage.isDeleted, false)));
    await this.db.update(product).set({ imageCount: Number(n) }).where(eq(product.sku, sku));
  }

  /** 类目管理：新增（app.category，1 套类目，v2 产品筛选与类目管理同源） */
  async createCategory(body: Record<string, unknown>) {
    const categoryCode = String(body?.categoryCode ?? '').trim();
    const categoryName = String(body?.categoryName ?? '').trim();
    if (!categoryCode) throw new BadRequestException('类目编码不能为空');
    if (!categoryName) throw new BadRequestException('类目名称不能为空');
    const [exist] = await this.db
      .select({ code: category.categoryCode })
      .from(category)
      .where(eq(category.categoryCode, categoryCode))
      .limit(1);
    if (exist) throw new BadRequestException(`类目编码已存在：${categoryCode}`);
    await this.db.insert(category).values({
      categoryCode,
      categoryName,
      status: '启用',
      isDeleted: false,
    });
    return { categoryCode, categoryName, status: '启用' };
  }

  /** 类目管理：改名 / 启停（status=启用|停用） */
  async updateCategory(code: string, body: Record<string, unknown>) {
    const [row] = await this.db
      .select({ code: category.categoryCode, name: category.categoryName, status: category.status })
      .from(category)
      .where(and(eq(category.categoryCode, code), eq(category.isDeleted, false)))
      .limit(1);
    if (!row) throw new NotFoundException(`类目不存在：${code}`);
    const patch: { categoryName?: string; status?: string } = {};
    if (body?.categoryName !== undefined) {
      const name = String(body.categoryName).trim();
      if (!name) throw new BadRequestException('类目名称不能为空');
      patch.categoryName = name;
    }
    if (body?.status !== undefined) {
      const status = String(body.status).trim();
      if (status !== '启用' && status !== '停用') throw new BadRequestException('状态只能是 启用 / 停用');
      patch.status = status;
    }
    if (Object.keys(patch).length === 0) throw new BadRequestException('没有可更新的字段');
    await this.db.update(category).set(patch).where(eq(category.categoryCode, code));
    return { categoryCode: code, ...patch };
  }

  /** 类目管理：软删（仍有产品引用时拒绝，避免产品挂在空类目上） */
  async deleteCategory(code: string) {
    const [row] = await this.db
      .select({ code: category.categoryCode })
      .from(category)
      .where(and(eq(category.categoryCode, code), eq(category.isDeleted, false)))
      .limit(1);
    if (!row) throw new NotFoundException(`类目不存在：${code}`);
    const [used] = await this.db
      .select({ n: count() })
      .from(product)
      .where(and(eq(product.categoryCode, code), eq(product.isDeleted, false)));
    if (Number(used?.n ?? 0) > 0) {
      throw new BadRequestException(`该类目下还有 ${Number(used.n)} 个产品，不能删除；请先批量改类目`);
    }
    await this.db.update(category).set({ isDeleted: true }).where(eq(category.categoryCode, code));
    return { categoryCode: code, deleted: true };
  }

  /** 批量改类目：body = { skus: [...], categoryCode } */
  async bulkCategory(skusRaw: unknown, categoryCodeRaw: unknown) {
    const skus = Array.isArray(skusRaw) ? skusRaw.map((x) => String(x).trim()).filter((x) => x.length > 0) : [];
    if (skus.length === 0) throw new BadRequestException('skus 不能为空');
    const categoryCode = String(categoryCodeRaw ?? '').trim();
    if (!categoryCode) throw new BadRequestException('categoryCode 不能为空');
    const [cat] = await this.db
      .select({ code: category.categoryCode })
      .from(category)
      .where(and(eq(category.categoryCode, categoryCode), eq(category.isDeleted, false)))
      .limit(1);
    if (!cat) throw new BadRequestException(`类目不存在或已停用：${categoryCode}`);

    const rows = await this.db
      .update(product)
      .set({ categoryCode })
      .where(and(inArray(product.sku, skus), eq(product.isDeleted, false)))
      .returning({ sku: product.sku });
    return { updated: rows.length, skus: rows.map((r) => r.sku), categoryCode };
  }

  async categories(includeDisabled = false): Promise<Array<{ code: string; name: string; status: string; productCount: number }>> {
    const conds = [eq(category.isDeleted, false)];
    if (!includeDisabled) conds.push(eq(category.status, '启用'));
    const cats = await this.db
      .select({ code: category.categoryCode, name: category.categoryName, status: category.status })
      .from(category)
      .where(and(...conds));

    const counts = await this.db
      .select({ code: product.categoryCode, total: count() })
      .from(product)
      .where(eq(product.isDeleted, false))
      .groupBy(product.categoryCode);

    const map = new Map(counts.map((c) => [c.code, Number(c.total)]));
    return cats
      .map((c) => ({ code: c.code, name: c.name, status: c.status, productCount: map.get(c.code) ?? 0 }))
      .sort((a, b) => b.productCount - a.productCount);
  }
}