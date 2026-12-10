import { products } from '@server/database/schema';
import type { Product } from '@shared/api.interface';

export type ProductRow = typeof products.$inferSelect;

export function transformProductRow(row: ProductRow): Product {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    category: row.category,
    sellingPoints: row.sellingPoints as string[],
    targetAudience: row.targetAudience,
    painPoints: row.painPoints,
    uniqueSellingPoint: row.uniqueSellingPoint,
    material: row.material,
    sizeSpec: row.sizeSpec,
    recommendedScene: row.recommendedScene ?? '',
    howToUse: row.howToUse,
    hookType: row.hookType,
    negativeConstraints: row.negativeConstraints,
    refImages: row.refImages as string[],
    styleTags: (row.styleTags as string[] | null) ?? [],
    shortVideoScore: row.shortVideoScore ?? 3,
    visualImpactScore: row.visualImpactScore ?? 3,
    description: row.description,
    extractStatus: ((row as { extractStatus?: string }).extractStatus ?? 'success') as Product['extractStatus'],
    extractErrorMsg: (row as { extractErrorMsg?: string }).extractErrorMsg ?? '',
    cost: row.cost != null ? Number(row.cost) : 0,
    functionDesc: row.functionDesc ?? '',
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export type { Product as ProductDto };
