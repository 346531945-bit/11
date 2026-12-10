import {
  Injectable,
  Inject,
  BadRequestException,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@server/selfhosted/platform.module';
import { eq, count, sql, ilike } from 'drizzle-orm';
import { buildIlikePattern } from '@server/common/utils/escape-like';
import { categories, products } from '@server/database/schema';
import type {
  Category,
  ListResponse,
  RecommendCategoryRequest,
  RecommendCategoryResponse,
  RecommendCategoryMatch,
} from '@shared/api.interface';
import { OperationLogService } from '../operation-logs/operation-log.service';
import { CreateCategoryDto, UpdateCategoryDto } from './dto/categories.dto';

@Injectable()
export class CategoriesService {
  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly operationLogService: OperationLogService,
  ) {}

  async list(keyword?: string): Promise<ListResponse<Category>> {
    const where = keyword ? ilike(categories.name, buildIlikePattern(keyword)) : undefined;

    const [itemsRaw, totalResult, productCounts] = await Promise.all([
      this.db
        .select({
          id: categories.id,
          name: categories.name,
          isBuiltin: categories.isBuiltin,
          description: categories.description,
          keywords: categories.keywords,
          createdAt: categories.createdAt,
          updatedAt: categories.updatedAt,
        })
        .from(categories)
        .where(where)
        .orderBy(categories.isBuiltin, categories.name),
      this.db
        .select({ count: count() })
        .from(categories)
        .where(where),
      this.db
        .select({
          category: products.category,
          count: count(),
        })
        .from(products)
        .groupBy(products.category),
    ]);

    const productCountMap: Record<string, number> = {};
    for (const c of productCounts) {
      productCountMap[c.category] = Number(c.count);
    }

    const items: Category[] = itemsRaw.map((row) => ({
      id: row.id,
      name: row.name,
      isBuiltin: row.isBuiltin,
      description: row.description ?? '',
      keywords: row.keywords ?? [],
      productCount: productCountMap[row.name] ?? 0,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }));

    return { items, total: Number(totalResult[0]?.count ?? 0) };
  }

  async findAll(): Promise<Category[]> {
    const rows = await this.db
      .select({
        id: categories.id,
        name: categories.name,
        isBuiltin: categories.isBuiltin,
        description: categories.description,
        keywords: categories.keywords,
        createdAt: categories.createdAt,
        updatedAt: categories.updatedAt,
      })
      .from(categories)
      .orderBy(categories.isBuiltin, categories.name);

    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      isBuiltin: row.isBuiltin,
      description: row.description ?? '',
      keywords: row.keywords ?? [],
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }));
  }

  async create(dto: CreateCategoryDto, operatorId: string): Promise<Category> {
    const name = dto.name.trim();
    if (!name) throw new BadRequestException('类目名称不能为空');

    const existing = await this.db
      .select({ id: categories.id })
      .from(categories)
      .where(eq(categories.name, name))
      .limit(1);

    if (existing.length > 0) {
      throw new ConflictException('该类目名称已存在');
    }

    const rows = await this.db
      .insert(categories)
      .values({
        name,
        isBuiltin: false,
        description: dto.description ?? '',
        keywords: dto.keywords ?? [],
      })
      .returning({
        id: categories.id,
        name: categories.name,
        isBuiltin: categories.isBuiltin,
        description: categories.description,
        keywords: categories.keywords,
        createdAt: categories.createdAt,
        updatedAt: categories.updatedAt,
      });

    const row = rows[0];
    const created: Category = {
      id: row.id,
      name: row.name,
      isBuiltin: row.isBuiltin,
      description: row.description ?? '',
      keywords: row.keywords ?? [],
      productCount: 0,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };

    void this.operationLogService.create({
      module: '类目管理',
      action: '新增',
      targetType: '类目',
      targetCode: created.name,
      targetName: created.name,
      detail: `新增类目「${created.name}」`,
      status: 'success',
      operatorId,
    });
    return created;
  }

  async update(id: string, dto: UpdateCategoryDto, operatorId: string): Promise<Category> {
    const name = dto.name.trim();
    if (!name) throw new BadRequestException('类目名称不能为空');

    const existingRows = await this.db
      .select({ id: categories.id, isBuiltin: categories.isBuiltin, name: categories.name })
      .from(categories)
      .where(eq(categories.id, id))
      .limit(1);

    if (existingRows.length === 0) {
      throw new NotFoundException('类目不存在');
    }

    const existing = existingRows[0];
    if (existing.isBuiltin && existing.name === '其他') {
      throw new BadRequestException('内置兜底类目「其他」不允许修改名称');
    }

    const duplicateRows = await this.db
      .select({ id: categories.id })
      .from(categories)
      .where(sql`${categories.name} = ${name} AND ${categories.id} != ${id}`)
      .limit(1);

    if (duplicateRows.length > 0) {
      throw new ConflictException('该类目名称已存在');
    }

    const oldName = existing.name;

    const patch: Partial<typeof categories.$inferInsert> = { name, updatedAt: new Date() };
    if (dto.description !== undefined) patch.description = dto.description;
    if (dto.keywords !== undefined) patch.keywords = dto.keywords;

    const updated = await this.db
      .update(categories)
      .set(patch)
      .where(eq(categories.id, id))
      .returning({
        id: categories.id,
        name: categories.name,
        isBuiltin: categories.isBuiltin,
        description: categories.description,
        keywords: categories.keywords,
        createdAt: categories.createdAt,
        updatedAt: categories.updatedAt,
      });

    if (updated.length === 0) {
      throw new NotFoundException('类目不存在');
    }

    if (oldName !== name) {
      await this.db
        .update(products)
        .set({ category: name, updatedAt: sql`${products.updatedAt}` })
        .where(eq(products.category, oldName));
    }

    const row = updated[0];

    if (oldName !== name) {
      void this.operationLogService.create({
        module: '类目管理',
        action: '编辑',
        targetType: '类目',
        targetCode: name,
        targetName: name,
        detail: `将类目「${oldName}」改名为「${name}」`,
        status: 'success',
        operatorId,
      });
    }

    return {
      id: row.id,
      name: row.name,
      isBuiltin: row.isBuiltin,
      description: row.description ?? '',
      keywords: row.keywords ?? [],
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async recommendCategory(
    req: RecommendCategoryRequest,
  ): Promise<RecommendCategoryResponse> {
    const allCategories = await this.findAll();

    const searchText = [req.name, req.description, ...(req.sellingPoints ?? [])]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();

    // 优先级顺序（命中数相同时按此顺序排，数字越小优先级越高）
    const priorityOrder: string[] = [
      '连体塑身衣',
      '分体塑身衣',
      '收腹带',
      '塑身裤',
      '收腹内裤',
      '塑身衣',
    ];

    const matches: RecommendCategoryMatch[] = [];

    for (const cat of allCategories) {
      const hitKeywords: string[] = [];
      for (const kw of cat.keywords) {
        if (!kw) continue;
        if (searchText.includes(kw.toLowerCase())) {
          hitKeywords.push(kw);
        }
      }
      if (hitKeywords.length > 0) {
        matches.push({
          categoryId: cat.id,
          categoryName: cat.name,
          hitKeywords,
          score: hitKeywords.length,
        });
      }
    }

    // 按命中数降序，命中数相同按优先级顺序升序
    matches.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const aPriority = priorityOrder.indexOf(a.categoryName);
      const bPriority = priorityOrder.indexOf(b.categoryName);
      if (aPriority === -1 && bPriority === -1) return 0;
      if (aPriority === -1) return 1;
      if (bPriority === -1) return -1;
      return aPriority - bPriority;
    });

    let recommended: Category;
    if (matches.length > 0) {
      const topMatch = matches[0];
      const topCat = allCategories.find((c) => c.id === topMatch.categoryId);
      if (topCat) {
        recommended = topCat;
      } else {
        recommended = this.getFallbackCategory(allCategories);
      }
    } else {
      recommended = this.getFallbackCategory(allCategories);
    }

    return { recommended, matches };
  }

  private getFallbackCategory(allCategories: Category[]): Category {
    const fallback = allCategories.find((c) => c.name === '塑身衣');
    if (fallback) return fallback;
    // 极端兜底：返回第一个内置类目或任意一个
    const builtin = allCategories.find((c) => c.isBuiltin);
    if (builtin) return builtin;
    return allCategories[0];
  }

  async remove(id: string, operatorId: string): Promise<{ success: true }> {
    const rows = await this.db
      .select({ id: categories.id, name: categories.name, isBuiltin: categories.isBuiltin })
      .from(categories)
      .where(eq(categories.id, id))
      .limit(1);

    if (rows.length === 0) {
      throw new NotFoundException('类目不存在');
    }

    const category = rows[0];

    if (category.isBuiltin) {
      throw new BadRequestException(`内置类目「${category.name}」不允许删除`);
    }

    const productCountResult = await this.db
      .select({ count: count() })
      .from(products)
      .where(eq(products.category, category.name));

    const productCount = Number(productCountResult[0]?.count ?? 0);
    if (productCount > 0) {
      throw new ConflictException(
        `该类目下还有 ${productCount} 个产品，请先将产品移至其他类目后再删除`,
      );
    }

    await this.db.delete(categories).where(eq(categories.id, id));

    void this.operationLogService.create({
      module: '类目管理',
      action: '删除',
      targetType: '类目',
      targetCode: category.name,
      targetName: category.name,
      detail: `删除类目「${category.name}」`,
      status: 'success',
      operatorId,
    });
    return { success: true };
  }
}
