import { Injectable, Logger, Inject, NotFoundException, BadRequestException } from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@server/selfhosted/platform.module';
import { sql, eq, and, type SQL } from 'drizzle-orm';
import {
  BUILTIN_PROMPT_TEMPLATES,
  GLOBAL_NEGATIVE_PROMPT,
  PROMPT_PLACEHOLDERS,
  type PromptPlaceholder,
} from './builtin-templates';

export interface PromptTemplateEntity {
  id: string;
  code: string;
  scene: string;
  templateKey: string;
  name: string;
  promptTemplate: string;
  negativePrompt: string;
  extraNegative: string;
  category: string | null;
  productCode: string | null;
  market: string | null;
  isEnabled: boolean;
  isBuiltin: boolean;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface ResolvedPromptTemplate {
  templateKey: string;
  name: string;
  prompt: string;
  negativePrompt: string;
  isCustom: boolean;
  source: 'product' | 'category' | 'global' | 'builtin';
}

@Injectable()
export class PromptTemplatesService {
  private readonly logger = new Logger(PromptTemplatesService.name);

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
  ) {}

  async listByScene(
    scene: string,
    opts?: {
      market?: string;
      category?: string | null;
      productCode?: string | null;
      isEnabled?: boolean;
    },
  ): Promise<PromptTemplateEntity[]> {
    const conditions = [sql`scene = ${scene}`];
    const { market, category, productCode, isEnabled } = opts ?? {};
    if (market !== undefined) {
      if (market === null || market === '') {
        conditions.push(sql`market IS NULL`);
      } else {
        conditions.push(sql`market = ${market}`);
      }
    }
    if (category !== undefined) {
      if (category === null || category === '') {
        conditions.push(sql`category IS NULL`);
      } else {
        conditions.push(sql`category = ${category}`);
      }
    }
    if (productCode !== undefined) {
      if (productCode === null || productCode === '') {
        conditions.push(sql`product_code IS NULL`);
      } else {
        conditions.push(sql`product_code = ${productCode}`);
      }
    }
    if (isEnabled !== undefined) {
      conditions.push(sql`is_enabled = ${isEnabled}`);
    }
    const rows = await this.db.execute(sql`
      SELECT id, code, scene, template_key as "templateKey", name,
             prompt_template as "promptTemplate",
             negative_prompt as "negativePrompt",
             extra_negative as "extraNegative",
             category, product_code as "productCode",
             market, is_enabled as "isEnabled",
             is_builtin as "isBuiltin", version,
             _created_at as "createdAt", _updated_at as "updatedAt"
      FROM prompt_templates
      WHERE ${sql.join(conditions, sql` AND `)}
      ORDER BY product_code NULLS FIRST, category NULLS FIRST, market NULLS FIRST, template_key
    `);
    return rows as unknown as PromptTemplateEntity[];
  }

  async findById(id: string): Promise<PromptTemplateEntity> {
    const rows = await this.db.execute(sql`
      SELECT id, code, scene, template_key as "templateKey", name,
             prompt_template as "promptTemplate",
             negative_prompt as "negativePrompt",
             extra_negative as "extraNegative",
             category, product_code as "productCode",
             market, is_enabled as "isEnabled",
             is_builtin as "isBuiltin", version,
             _created_at as "createdAt", _updated_at as "updatedAt"
      FROM prompt_templates
      WHERE id = ${id}::uuid
    `);
    const arr = rows as unknown as PromptTemplateEntity[];
    if (arr.length === 0) throw new NotFoundException('模板不存在');
    return arr[0];
  }

  async create(dto: {
    code: string;
    scene: string;
    templateKey: string;
    name: string;
    promptTemplate: string;
    negativePrompt?: string;
    extraNegative?: string;
    category?: string | null;
    productCode?: string | null;
    market?: string | null;
    isEnabled?: boolean;
  }): Promise<PromptTemplateEntity> {
    const rows = await this.db.execute(sql`
      INSERT INTO prompt_templates (code, scene, template_key, name, prompt_template, negative_prompt, extra_negative, category, product_code, market, is_enabled)
      VALUES (${dto.code}, ${dto.scene}, ${dto.templateKey}, ${dto.name}, ${dto.promptTemplate}, ${dto.negativePrompt ?? ''}, ${dto.extraNegative ?? ''}, ${dto.category ?? null}, ${dto.productCode ?? null}, ${dto.market ?? null}, ${dto.isEnabled ?? true})
      RETURNING id, code, scene, template_key as "templateKey", name,
                prompt_template as "promptTemplate",
                negative_prompt as "negativePrompt",
                extra_negative as "extraNegative",
                category, product_code as "productCode",
                market, is_enabled as "isEnabled",
                is_builtin as "isBuiltin", version,
                _created_at as "createdAt", _updated_at as "updatedAt"
    `);
    return (rows as unknown as PromptTemplateEntity[])[0];
  }

  async update(id: string, dto: {
    name?: string;
    promptTemplate?: string;
    negativePrompt?: string;
    extraNegative?: string;
    isEnabled?: boolean;
    category?: string | null;
    productCode?: string | null;
    market?: string | null;
  }): Promise<PromptTemplateEntity> {
    const sets: SQL[] = [];
    if (dto.name !== undefined) sets.push(sql`name = ${dto.name}`);
    if (dto.promptTemplate !== undefined) sets.push(sql`prompt_template = ${dto.promptTemplate}`);
    if (dto.negativePrompt !== undefined) sets.push(sql`negative_prompt = ${dto.negativePrompt}`);
    if (dto.extraNegative !== undefined) sets.push(sql`extra_negative = ${dto.extraNegative}`);
    if (dto.isEnabled !== undefined) sets.push(sql`is_enabled = ${dto.isEnabled}`);
    if (dto.category !== undefined) {
      sets.push(dto.category === null || dto.category === ''
        ? sql`category = NULL`
        : sql`category = ${dto.category}`);
    }
    if (dto.productCode !== undefined) {
      sets.push(dto.productCode === null || dto.productCode === ''
        ? sql`product_code = NULL`
        : sql`product_code = ${dto.productCode}`);
    }
    if (dto.market !== undefined) {
      sets.push(dto.market === null || dto.market === ''
        ? sql`market = NULL`
        : sql`market = ${dto.market}`);
    }
    if (sets.length === 0) throw new BadRequestException('未提供可更新字段');
    sets.push(sql`version = version + 1`);
    sets.push(sql`_updated_at = CURRENT_TIMESTAMP`);

    const rows = await this.db.execute(sql`
      UPDATE prompt_templates
      SET ${sql.join(sets, sql`, `)}
      WHERE id = ${id}::uuid
      RETURNING id, code, scene, template_key as "templateKey", name,
                prompt_template as "promptTemplate",
                negative_prompt as "negativePrompt",
                extra_negative as "extraNegative",
                category, product_code as "productCode",
                market, is_enabled as "isEnabled",
                is_builtin as "isBuiltin", version,
                _created_at as "createdAt", _updated_at as "updatedAt"
    `);
    const arr = rows as unknown as PromptTemplateEntity[];
    if (arr.length === 0) throw new NotFoundException('模板不存在');
    return arr[0];
  }

  async remove(id: string): Promise<void> {
    const rows = await this.db.execute(sql`
      DELETE FROM prompt_templates WHERE id = ${id}::uuid
      RETURNING id
    `);
    if ((rows as unknown as { id: string }[]).length === 0) {
      throw new NotFoundException('模板不存在');
    }
  }

  async resetToBuiltin(id: string): Promise<PromptTemplateEntity> {
    const existing = await this.findById(id);
    const builtin = BUILTIN_PROMPT_TEMPLATES.find(
      (b) => b.code === existing.code,
    );
    if (!builtin) {
      throw new BadRequestException('该模板无内置版本可恢复');
    }
    return this.update(id, {
      promptTemplate: builtin.promptTemplate,
      negativePrompt: builtin.negativePrompt,
      extraNegative: builtin.extraNegative,
      isEnabled: builtin.isEnabled,
    });
  }

  async preview(template: string, variables: Record<string, string>): Promise<string> {
    return this.interpolateTemplate(template, variables);
  }

  async seedBuiltinIfEmpty(): Promise<number> {
    const rows = await this.db.execute(sql`
      SELECT COUNT(*)::int as cnt FROM prompt_templates WHERE is_builtin = true
    `);
    const count = (rows as unknown as { cnt: number }[])[0]?.cnt ?? 0;
    if (count > 0) return 0;

    let seeded = 0;
    for (const t of BUILTIN_PROMPT_TEMPLATES) {
      try {
        await this.db.execute(sql`
          INSERT INTO prompt_templates (code, scene, template_key, name, prompt_template, negative_prompt, extra_negative, is_enabled, is_builtin, version)
          VALUES (${t.code}, ${t.scene}, ${t.templateKey}, ${t.name}, ${t.promptTemplate}, ${t.negativePrompt}, ${t.extraNegative}, ${t.isEnabled}, true, 1)
          ON CONFLICT DO NOTHING
        `);
        seeded += 1;
      } catch (err: unknown) {
        this.logger.warn(`初始化内置模板 ${t.code} 失败: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    return seeded;
  }

  async resolveForProductImageSet(
    characterDesc: string,
    marketStyle: string,
    product: {
      name: string;
      description: string;
      material: string;
      keyStructure: string;
      usageScenario: string;
      beforeAfter: string;
      uniqueSellingPoint: string;
      colorVariants: string;
      code: string;
      category: string;
    },
    templateKeys: string[],
    market: string = 'vn',
  ): Promise<ResolvedPromptTemplate[]> {
    const characterPrefix = characterDesc
      ? `人物设定：${characterDesc}\n\n`
      : '';

    const variables: Record<PromptPlaceholder, string> = {
      productName: product.name,
      characterPrefix,
      marketStyle,
      description: product.description,
      material: product.material,
      keyStructure: product.description || '',
      usageScenario: product.description || '',
      beforeAfter: '',
      uniqueSellingPoint: product.uniqueSellingPoint,
      colorVariants: '',
    };

    let allTemplates: PromptTemplateEntity[] = [];
    try {
      allTemplates = await this.listByScene('product_image_set');
    } catch (err: unknown) {
      this.logger.warn(
        `读取自定义 Prompt 模板失败，回退到内置模板: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    const productCode = product.code || '';
    const category = product.category || '';

    return templateKeys.map((key) => {
      const resolved = this.resolveTemplate(
        key,
        productCode,
        category,
        market,
        allTemplates,
      );
      const prompt = this.interpolateTemplate(resolved.promptTemplate, variables);
      const negativePrompt = this.buildNegativePrompt(
        resolved.negativePrompt,
        resolved.extraNegative,
      );
      return {
        templateKey: key,
        name: resolved.name,
        prompt,
        negativePrompt,
        isCustom: resolved.source !== 'builtin',
        source: resolved.source,
      };
    });
  }

  private resolveTemplate(
    templateKey: string,
    productCode: string,
    category: string,
    market: string,
    allTemplates: PromptTemplateEntity[],
  ): {
    name: string;
    promptTemplate: string;
    negativePrompt: string;
    extraNegative: string;
    source: 'product' | 'category' | 'global' | 'builtin';
  } {
    const enabled = allTemplates.filter((t) => t.isEnabled && t.templateKey === templateKey);

    // 1. 产品 + 市场
    const productMarket = enabled.find(
      (t) => t.productCode === productCode && t.category === category && t.market === market,
    );
    if (productMarket) {
      return {
        name: productMarket.name,
        promptTemplate: productMarket.promptTemplate,
        negativePrompt: productMarket.negativePrompt ?? '',
        extraNegative: productMarket.extraNegative ?? '',
        source: 'product',
      };
    }

    // 2. 产品 + 全局市场
    const productGlobal = enabled.find(
      (t) => t.productCode === productCode && t.category === category && t.market === null,
    );
    if (productGlobal) {
      return {
        name: productGlobal.name,
        promptTemplate: productGlobal.promptTemplate,
        negativePrompt: productGlobal.negativePrompt ?? '',
        extraNegative: productGlobal.extraNegative ?? '',
        source: 'product',
      };
    }

    // 3. 类目 + 市场
    const categoryMarket = enabled.find(
      (t) => t.productCode === null && t.category === category && t.market === market,
    );
    if (categoryMarket) {
      return {
        name: categoryMarket.name,
        promptTemplate: categoryMarket.promptTemplate,
        negativePrompt: categoryMarket.negativePrompt ?? '',
        extraNegative: categoryMarket.extraNegative ?? '',
        source: 'category',
      };
    }

    // 4. 类目 + 全局市场
    const categoryGlobal = enabled.find(
      (t) => t.productCode === null && t.category === category && t.market === null,
    );
    if (categoryGlobal) {
      return {
        name: categoryGlobal.name,
        promptTemplate: categoryGlobal.promptTemplate,
        negativePrompt: categoryGlobal.negativePrompt ?? '',
        extraNegative: categoryGlobal.extraNegative ?? '',
        source: 'category',
      };
    }

    // 5. 全局 + 市场
    const globalMarket = enabled.find(
      (t) => t.productCode === null && t.category === null && t.market === market,
    );
    if (globalMarket) {
      return {
        name: globalMarket.name,
        promptTemplate: globalMarket.promptTemplate,
        negativePrompt: globalMarket.negativePrompt ?? '',
        extraNegative: globalMarket.extraNegative ?? '',
        source: 'global',
      };
    }

    // 6. 全局模板（category=null, productCode=null, market=null）
    const globalGlobal = enabled.find(
      (t) => t.productCode === null && t.category === null && t.market === null,
    );
    if (globalGlobal) {
      return {
        name: globalGlobal.name,
        promptTemplate: globalGlobal.promptTemplate,
        negativePrompt: globalGlobal.negativePrompt ?? '',
        extraNegative: globalGlobal.extraNegative ?? '',
        source: 'global',
      };
    }

    // 7. 内置常量兜底
    const builtin = BUILTIN_PROMPT_TEMPLATES.find((b) => b.templateKey === templateKey);
    if (builtin) {
      return {
        name: builtin.name,
        promptTemplate: builtin.promptTemplate,
        negativePrompt: builtin.negativePrompt,
        extraNegative: builtin.extraNegative,
        source: 'builtin',
      };
    }

    // 8. 最终兜底
    return {
      name: templateKey,
      promptTemplate: '',
      negativePrompt: GLOBAL_NEGATIVE_PROMPT,
      extraNegative: '',
      source: 'builtin',
    };
  }

  private interpolateTemplate(template: string, variables: Record<string, string>): string {
    let result = template;
    for (const key of PROMPT_PLACEHOLDERS) {
      const value = variables[key] ?? '';
      const regex = new RegExp(`\\{\\{${key}\\}\\}`, 'g');
      result = result.replace(regex, value);
    }
    return result;
  }

  private buildNegativePrompt(negativePrompt: string, extraNegative: string): string {
    const base = negativePrompt && negativePrompt.trim().length > 0
      ? negativePrompt
      : GLOBAL_NEGATIVE_PROMPT;
    if (extraNegative && extraNegative.trim().length > 0) {
      return `${base}, ${extraNegative}`;
    }
    return base;
  }
}
