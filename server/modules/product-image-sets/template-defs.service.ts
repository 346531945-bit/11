import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { UpdateTemplateDefDto } from './dto/update-template-def.dto';
import { DEFAULT_TEMPLATE_DEFS } from './default-template-defs';
import {
  DRIZZLE_DATABASE,
  type PostgresJsDatabase,
} from '@server/selfhosted/platform.module';
import {
  and,
  asc,
  eq,
} from 'drizzle-orm';
import {
  products,
  productImageTemplateDefs,
  characters,
  designPrinciples,
} from '@server/database/schema';
import { transformProductRow } from '@server/common/utils/product-transformer';
import type {
  Product,
  ProductImageTemplateDef,
  ProductTemplateGroup,
  TemplatePreviewResponse,
  CharacterProfile,
  DesignPrinciple,
  TextPolicy,
} from '@shared/api.interface';

// 中文类目 → 英文 key 映射
const CATEGORY_CN_TO_EN: Record<string, string> = {
  '塑身衣': 'slimming_top',
  '塑身裤': 'slimming_pants',
  '收腹带': 'waist_trainer',
  '收腹内裤': 'tummy_tucker',
  '通用': 'general',
};

// 英文 key → 中文标签映射
const CATEGORY_EN_TO_LABEL: Record<string, string> = {
  slimming_top: '塑身衣',
  slimming_pants: '塑身裤',
  waist_trainer: '收腹带',
  tummy_tucker: '收腹内裤',
  general: '通用',
};

const GENERIC_CATEGORY = 'general';

// market → 风格描述
const MARKET_STYLE: Record<string, string> = {
  vn: '越南本土电商风格，生活化真实感',
  th: '泰国本土电商风格，明亮活泼',
  id: '印尼本土电商风格，自然真实',
  en: '欧美电商风格，高级简约',
};

// market → 默认人物描述
const MARKET_DEFAULT_CHARACTER: Record<string, string> = {
  vn: '25-30 岁越南女性，微胖身材，允许腹部赘肉、严禁孕肚，长相自然真实，日常穿搭风格',
  th: '25-30 岁泰国女性，自然身材，长相甜美，日常穿搭风格',
  id: '25-30 岁印尼女性，自然身材，长相真实，日常穿搭风格',
  en: '25-30 岁欧美女性，自然身材，长相立体，日常穿搭风格',
};

interface RenderedTemplateItem {
  templateKey: string;
  templateName: string;
  prompt: string;
  negativePrompt: string;
  stickerPosition: string;
}

const DEFAULT_TEXT_POLICY: TextPolicy = {
  language: 'auto',
  maxCharsPerLine: 12,
  minFontSizeRatio: 6,
  contrast: 'dark_on_light',
  mixedLang: false,
  safeMarginPercent: 6,
};

// 全局共享八条原则（内存缓存，启动后首次读取）
let cachedPrinciples: DesignPrinciple[] | null = null;
let cacheTime = 0;
const CACHE_TTL_MS = 5 * 60 * 1000;

@Injectable()
export class TemplateDefsService {
  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
  ) {}

  /**
   * 按类目返回启用的模板列表（sort_order 升序）。
   * 支持中文类目名和英文 key，查不到回退到 general。
   */
  async listByCategory(
    category: string | null,
  ): Promise<ProductTemplateGroup> {
    const resolvedCategory = category
      ? this.resolveCategoryKey(category)
      : GENERIC_CATEGORY;

    const rows = await this.db
      .select()
      .from(productImageTemplateDefs)
      .where(and(
        eq(productImageTemplateDefs.category, resolvedCategory),
        eq(productImageTemplateDefs.isEnabled, true),
      ))
      .orderBy(asc(productImageTemplateDefs.sortOrder));

    if (rows.length > 0) {
      return {
        category: resolvedCategory,
        categoryLabel: CATEGORY_EN_TO_LABEL[resolvedCategory] ?? resolvedCategory,
        isGeneric: resolvedCategory === GENERIC_CATEGORY,
        templates: rows.map((r) => this.toTemplateDef(r)),
      };
    }

    // 回退到通用模板
    const fallbackRows = await this.db
      .select()
      .from(productImageTemplateDefs)
      .where(and(
        eq(productImageTemplateDefs.category, GENERIC_CATEGORY),
        eq(productImageTemplateDefs.isEnabled, true),
      ))
      .orderBy(asc(productImageTemplateDefs.sortOrder));

    return {
      category: GENERIC_CATEGORY,
      categoryLabel: CATEGORY_EN_TO_LABEL[GENERIC_CATEGORY] ?? '通用',
      isGeneric: true,
      templates: fallbackRows.map((r) => this.toTemplateDef(r)),
    };
  }

  /**
   * 管理员列表：按类目返回全部模板（含已禁用），sort_order 升序。
   * category 为 null 或空时返回 general 类目。
   * 不过滤 isEnabled，不做类目回退。
   */
  async listAdminByCategory(
    category: string | null,
  ): Promise<ProductTemplateGroup> {
    const resolvedCategory = category
      ? this.resolveCategoryKey(category)
      : GENERIC_CATEGORY;

    const rows = await this.db
      .select()
      .from(productImageTemplateDefs)
      .where(eq(productImageTemplateDefs.category, resolvedCategory))
      .orderBy(asc(productImageTemplateDefs.sortOrder));

    return {
      category: resolvedCategory,
      categoryLabel: CATEGORY_EN_TO_LABEL[resolvedCategory] ?? resolvedCategory,
      isGeneric: resolvedCategory === GENERIC_CATEGORY,
      templates: rows.map((r) => this.toTemplateDef(r)),
    };
  }

  /**
   * 按产品货号查产品类目，再返回对应类目模板集合。
   */
  async listByProductCode(productCode: string): Promise<ProductTemplateGroup> {
    const product = await this.getProductByCode(productCode);
    return this.listByCategory(product.category);
  }

  /**
   * 按 id 取单条模板。
   */
  async getById(id: string): Promise<ProductImageTemplateDef> {
    const rows = await this.db
      .select()
      .from(productImageTemplateDefs)
      .where(eq(productImageTemplateDefs.id, id))
      .limit(1);
    if (rows.length === 0) {
      throw new NotFoundException(`模板不存在: ${id}`);
    }
    return this.toTemplateDef(rows[0]);
  }

  /**
   * 更新模板（PATCH 语义，只更新传入字段）。
   */
  async update(
    id: string,
    patch: UpdateTemplateDefDto,
    userId: string,
  ): Promise<ProductImageTemplateDef> {
    // 校验：promptTemplate 不为空（如果提供了）
    if (patch.promptTemplate !== undefined) {
      const trimmed = patch.promptTemplate.trim();
      if (trimmed.length === 0) {
        throw new BadRequestException('promptTemplate 不能为空');
      }
      // 校验：不得包含禁词（大小写不敏感、宽松匹配）
      const forbiddenPatterns = [
        /不出现文字/i,
        /不带文字/i,
        /no\s+text/i,
        /without\s+text/i,
      ];
      for (const pattern of forbiddenPatterns) {
        if (pattern.test(trimmed)) {
          throw new BadRequestException(
            'promptTemplate 不得包含「不出现文字 / no text / without text / 不带文字」等字样，' +
            '文字规则由 textPolicy 与 textZones 统一控制',
          );
        }
      }
    }

    // 校验：textZones 坐标范围（如果提供了）
    if (patch.textZones !== undefined) {
      for (let i = 0; i < patch.textZones.length; i++) {
        const zone = patch.textZones[i];
        const fields = ['x', 'y', 'width', 'height'] as const;
        for (const field of fields) {
          const val = zone[field];
          if (typeof val !== 'number' || val < 0 || val > 1) {
            throw new BadRequestException(
              `textZones[${i}].${field} 必须在 [0, 1] 范围内`,
            );
          }
        }
      }
    }

    // 构造更新字段
    const setData: Partial<typeof productImageTemplateDefs.$inferInsert> = {};

    if (patch.name !== undefined) setData.name = patch.name;
    if (patch.promptTemplate !== undefined) {
      setData.promptTemplate = patch.promptTemplate;
    }
    if (patch.negativePrompt !== undefined) {
      setData.negativePrompt = patch.negativePrompt;
    }
    if (patch.textPolicy !== undefined) {
      setData.textPolicy = patch.textPolicy as typeof productImageTemplateDefs.$inferInsert['textPolicy'];
    }
    if (patch.sellingPoints !== undefined) {
      setData.sellingPoints = patch.sellingPoints as typeof productImageTemplateDefs.$inferInsert['sellingPoints'];
    }
    if (patch.designPrincipleRefs !== undefined) {
      setData.designPrincipleRefs = patch.designPrincipleRefs;
    }
    if (patch.abVariants !== undefined) {
      setData.abVariants = patch.abVariants as typeof productImageTemplateDefs.$inferInsert['abVariants'];
    }
    if (patch.sortOrder !== undefined) setData.sortOrder = patch.sortOrder;
    if (patch.isEnabled !== undefined) setData.isEnabled = patch.isEnabled;
    if (patch.version !== undefined) setData.version = patch.version;
    if (patch.sampleImageUrl !== undefined) {
      setData.sampleImageUrl = patch.sampleImageUrl;
    }
    if (patch.textZones !== undefined) {
      setData.textZones = patch.textZones as typeof productImageTemplateDefs.$inferInsert['textZones'];
    }

    if (Object.keys(setData).length === 0) {
      throw new BadRequestException('未提供可更新字段');
    }

    setData.updatedAt = new Date();
    setData.updatedBy = userId;

    const updated = await this.db
      .update(productImageTemplateDefs)
      .set(setData)
      .where(eq(productImageTemplateDefs.id, id))
      .returning();

    if (updated.length === 0) {
      throw new NotFoundException(`模板不存在: ${id}`);
    }

    return this.toTemplateDef(updated[0]);
  }

  /**
   * 将模板恢复为默认值。
   * - 保留 id / category / templateKey
   * - 其他字段从 general 同 templateKey 的默认值复制
   * - category !== 'general' 时，name 加类目后缀
   * - version 重置为 1
   */
  async resetToDefault(
    id: string,
    userId: string,
  ): Promise<ProductImageTemplateDef> {
    const current = await this.getById(id);
    const { category, templateKey } = current;

    // 从默认模板找到同 templateKey 的 general 默认值
    const defaultTpl = DEFAULT_TEMPLATE_DEFS.find(
      (t) => t.templateKey === templateKey,
    );
    if (!defaultTpl) {
      throw new BadRequestException(
        `未找到 templateKey=${templateKey} 的默认模板`,
      );
    }

    // 构造 name：非 general 类目加后缀
    let finalName = defaultTpl.name;
    if (category !== 'general') {
      const categoryLabel = CATEGORY_EN_TO_LABEL[category] ?? category;
      finalName = `${defaultTpl.name}（${categoryLabel}）`;
    }

    const setData: Partial<typeof productImageTemplateDefs.$inferInsert> = {
      name: finalName,
      purpose: defaultTpl.purpose ?? null,
      promptTemplate: defaultTpl.promptTemplate,
      negativePrompt: defaultTpl.negativePrompt ?? null,
      aspectRatio: defaultTpl.aspectRatio,
      refImageStrategy: defaultTpl.refImageStrategy,
      stickerPosition: defaultTpl.stickerPosition,
      sortOrder: defaultTpl.sortOrder,
      isEnabled: defaultTpl.isEnabled,
      version: 1,
      layoutType: defaultTpl.layoutType,
      layoutRegions: defaultTpl.layoutRegions as typeof productImageTemplateDefs.$inferInsert['layoutRegions'],
      textZones: defaultTpl.textZones as typeof productImageTemplateDefs.$inferInsert['textZones'],
      maxTitleChars: defaultTpl.maxTitleChars,
      maxSubtitleChars: defaultTpl.maxSubtitleChars,
      sampleImageUrl: defaultTpl.sampleImageUrl ?? null,
      sellingPoints: defaultTpl.sellingPoints as typeof productImageTemplateDefs.$inferInsert['sellingPoints'],
      templateGroup: defaultTpl.templateGroup,
      designPrincipleRefs: defaultTpl.designPrincipleRefs,
      textPolicy: defaultTpl.textPolicy as typeof productImageTemplateDefs.$inferInsert['textPolicy'],
      abVariants: defaultTpl.abVariants as typeof productImageTemplateDefs.$inferInsert['abVariants'],
      principleVersion: defaultTpl.principleVersion,
      updatedAt: new Date(),
      updatedBy: userId,
    };

    const updated = await this.db
      .update(productImageTemplateDefs)
      .set(setData)
      .where(eq(productImageTemplateDefs.id, id))
      .returning();

    if (updated.length === 0) {
      throw new NotFoundException(`模板不存在: ${id}`);
    }

    return this.toTemplateDef(updated[0]);
  }

  /**
   * 预览模板 prompt（用占位数据填充变量）。
   * 不调任何图片模型，纯字符串组装。
   */
  async previewPromptById(
    id: string,
  ): Promise<{ prompt: string; templateName: string; templateKey: string }> {
    const template = await this.getById(id);

    // 占位数据
    const placeholders: Record<string, string> = {
      productName: '[产品名称]',
      productCode: 'SKU-001',
      material: '[材质描述]',
      keyStructure: '[关键结构]',
      marketStyle: '越南本土电商风格，生活化真实感',
      characterDesc: '25-30 岁越南女性，微胖身材，允许腹部赘肉、严禁孕肚，长相自然真实，日常穿搭风格',
      usageScenario: '[使用场景]',
      beforeAfterDesc: '[前后对比描述]',
      sellingPoint1: '',
      sellingPoint2: '',
      sellingPoint3: '',
      sellingPoint4: '',
    };

    // 从模板的 sellingPoints 取值填充
    const spValues = template.sellingPoints.map(
      (sp: { label: string; value: string }) => sp.value,
    );
    placeholders.sellingPoint1 = spValues[0] ?? '[卖点1]';
    placeholders.sellingPoint2 = spValues[1] ?? '[卖点2]';
    placeholders.sellingPoint3 = spValues[2] ?? '[卖点3]';
    placeholders.sellingPoint4 = spValues[3] ?? '[卖点4]';

    // 用占位数据替换 promptTemplate 中的变量
    let prompt = template.promptTemplate;
    for (const [key, value] of Object.entries(placeholders)) {
      const regex = new RegExp(`\\{\\{${key}\\}\\}`, 'g');
      prompt = prompt.replace(regex, value);
    }

    // 拼接设计原则段
    const principles = await this.getPrinciplesByKeys(
      template.designPrincipleRefs,
    );
    const principleSection = this.buildPrincipleSection(principles);

    // 拼接文字规则段（用默认 market=vn）
    // 直接复用文字规则构建逻辑（从模板构建）
    const policy = { ...DEFAULT_TEXT_POLICY, ...template.textPolicy };
    const langLabel = this.getLanguageLabel('vn');

    const sellingPointTexts: string[] = [];
    for (let i = 0; i < Math.min(3, spValues.length || 3); i++) {
      const text = spValues[i] ?? `[卖点${i + 1}]`;
      if (text) sellingPointTexts.push(text);
    }
    // fallback 至少 3 条占位
    if (sellingPointTexts.length === 0) {
      sellingPointTexts.push('[卖点1]', '[卖点2]', '[卖点3]');
    }

    const zoneLines: string[] = [];
    for (const zone of template.textZones) {
      const posHint = `x=${(zone.x * 100).toFixed(0)}%, y=${(zone.y * 100).toFixed(0)}%, w=${(zone.width * 100).toFixed(0)}%, h=${(zone.height * 100).toFixed(0)}%`;
      zoneLines.push(`  - ${zone.name}（${posHint}，最多 ${zone.maxChars} 字，字号 ${zone.fontSize}，${zone.align}对齐）`);
    }

    const contrastDesc = policy.contrast === 'light_on_dark'
      ? '浅色文字配深色底色条'
      : policy.contrast === 'outline'
      ? '文字加描边保证可读'
      : '深色文字配浅色背景';

    const textRuleSection = [
      '【文字生成规则】',
      `- 语言：${langLabel}；同一画面内只使用一种语言，禁止中越混排`,
      `- 文字只允许出现在下列文字区内，不得溢出到产品与细节图区域：`,
      ...zoneLines,
      `- 字号不小于文字区高度的 1/${policy.minFontSizeRatio}，${contrastDesc}，保证可读性`,
      `- 卖点文案直击痛点，不堆砌关键词；主标题 ≤ ${policy.maxCharsPerLine} 字，单区 ≤ 2 行`,
      sellingPointTexts.length > 0
        ? `- 可用卖点文案（仅限以下 ${sellingPointTexts.length} 条，不得新增）：${sellingPointTexts.join('、')}`
        : '- 可用卖点文案：按产品核心卖点自行提炼，最多 3 条',
      `- 禁止出现平台水印、店铺 Logo、乱码文字、错别字、过度堆叠文字`,
      `- 文字不得遮挡产品主体与细节特写；安全边距 ≥ ${policy.safeMarginPercent}%`,
    ].join('\n');

    const parts: string[] = [];
    if (prompt.trim()) parts.push(prompt.trim());
    if (principleSection.trim()) parts.push(principleSection.trim());
    if (textRuleSection.trim()) parts.push(textRuleSection.trim());

    return {
      prompt: parts.join('\n\n'),
      templateName: template.name,
      templateKey: template.templateKey,
    };
  }

  /**
   * 渲染最终 prompt（三段式：版式 + 设计原则 + 产品数据 + 文字规则）
   * 不调用图片模型，纯字符串组装。
   */
  async previewRender(
    productCode: string,
    templateId: string,
    market?: string,
    characterId?: string,
  ): Promise<TemplatePreviewResponse> {
    const product = await this.getProductByCode(productCode);
    const template = await this.getById(templateId);

    const characterDesc = await this.resolveCharacterDescription(
      characterId,
      market ?? 'vn',
    );
    const marketStyle = this.getMarketStyle(market ?? 'vn');
    const resolvedMarket = market ?? 'vn';

    const principles = await this.getPrinciplesByKeys(template.designPrincipleRefs);
    const prompt = this.buildFinalPrompt(
      template,
      principles,
      product,
      marketStyle,
      characterDesc,
      resolvedMarket,
    );
    const negativePrompt = this.buildNegativePrompt(template);

    return {
      prompt,
      negativePrompt,
      template,
    };
  }

  /**
   * 为 create 流程批量渲染模板 prompt。
   * 返回格式与旧 buildTemplatePrompts 对齐，便于 service 层复用。
   */
  async buildTemplatePrompts(
    product: Product,
    characterDesc: string,
    market: string,
  ): Promise<RenderedTemplateItem[]> {
    const group = await this.listByCategory(product.category);
    const marketStyle = this.getMarketStyle(market);

    const items: RenderedTemplateItem[] = [];
    for (const tpl of group.templates) {
      const principles = await this.getPrinciplesByKeys(tpl.designPrincipleRefs);
      const prompt = this.buildFinalPrompt(
        tpl,
        principles,
        product,
        marketStyle,
        characterDesc,
        market,
      );
      items.push({
        templateKey: tpl.templateKey,
        templateName: tpl.name,
        prompt,
        negativePrompt: this.buildNegativePrompt(tpl),
        stickerPosition: tpl.stickerPosition,
      });
    }
    return items;
  }

  // ================== prompt 三段式构建 ==================

  /**
   * 三段式最终 prompt 构建：
   * [版式区定义] + [设计原则条款] + [产品数据与文字规则]
   */
  private buildFinalPrompt(
    template: ProductImageTemplateDef,
    principles: DesignPrinciple[],
    product: Product,
    marketStyle: string,
    characterDesc: string,
    market: string,
  ): string {
    const layoutSection = this.buildLayoutSection(template, product, marketStyle, characterDesc);
    const principleSection = this.buildPrincipleSection(principles);
    const textRuleSection = this.buildTextRuleSection(template, product, market);

    const parts: string[] = [];
    if (layoutSection.trim()) parts.push(layoutSection.trim());
    if (principleSection.trim()) parts.push(principleSection.trim());
    if (textRuleSection.trim()) parts.push(textRuleSection.trim());

    return parts.join('\n\n');
  }

  /**
   * 第一段：版式与产品主体描述（来自 promptTemplate 纯版式 + 产品占位符替换）
   */
  private buildLayoutSection(
    template: ProductImageTemplateDef,
    product: Product,
    marketStyle: string,
    characterDesc: string,
  ): string {
    return this.replacePlaceholders(
      template.promptTemplate,
      product,
      marketStyle,
      characterDesc,
    );
  }

  /**
   * 第二段：设计原则条款（按模板引用的 key 从原则表取）
   */
  private buildPrincipleSection(principles: DesignPrinciple[]): string {
    if (principles.length === 0) return '';
    const lines = principles.map(
      (p: DesignPrinciple) => `· ${p.title}：${p.constraintRule}`,
    );
    return `【设计原则】\n${lines.join('\n')}`;
  }

  /**
   * 第三段：文字规则 + 卖点文案 + 语言策略
   */
  private buildTextRuleSection(
    template: ProductImageTemplateDef,
    product: Product,
    market: string,
  ): string {
    const policy = { ...DEFAULT_TEXT_POLICY, ...template.textPolicy };
    const langLabel = this.getLanguageLabel(market);

    const sellingPointTexts: string[] = [];
    for (let i = 0; i < Math.min(3, product.sellingPoints.length); i++) {
      const sp = product.sellingPoints[i];
      if (!sp) continue;
      const text = typeof sp === 'string'
        ? sp
        : (sp as { value?: string; label?: string }).value ?? (sp as { label?: string }).label ?? '';
      if (text) sellingPointTexts.push(text);
    }

    const zoneLines: string[] = [];
    for (const zone of template.textZones) {
      const posHint = `x=${(zone.x * 100).toFixed(0)}%, y=${(zone.y * 100).toFixed(0)}%, w=${(zone.width * 100).toFixed(0)}%, h=${(zone.height * 100).toFixed(0)}%`;
      zoneLines.push(`  - ${zone.name}（${posHint}，最多 ${zone.maxChars} 字，字号 ${zone.fontSize}，${zone.align}对齐）`);
    }

    const contrastDesc = policy.contrast === 'light_on_dark'
      ? '浅色文字配深色底色条'
      : policy.contrast === 'outline'
      ? '文字加描边保证可读'
      : '深色文字配浅色背景';

    return [
      '【文字生成规则】',
      `- 语言：${langLabel}；同一画面内只使用一种语言，禁止中越混排`,
      `- 文字只允许出现在下列文字区内，不得溢出到产品与细节图区域：`,
      ...zoneLines,
      `- 字号不小于文字区高度的 1/${policy.minFontSizeRatio}，${contrastDesc}，保证可读性`,
      `- 卖点文案直击痛点，不堆砌关键词；主标题 ≤ ${policy.maxCharsPerLine} 字，单区 ≤ 2 行`,
      sellingPointTexts.length > 0
        ? `- 可用卖点文案（仅限以下 ${sellingPointTexts.length} 条，不得新增）：${sellingPointTexts.join('、')}`
        : '- 可用卖点文案：按产品核心卖点自行提炼，最多 3 条',
      `- 禁止出现平台水印、店铺 Logo、乱码文字、错别字、过度堆叠文字`,
      `- 文字不得遮挡产品主体与细节特写；安全边距 ≥ ${policy.safeMarginPercent}%`,
    ].join('\n');
  }

  /**
   * 负向词构建：移除 text 负面词，保留水印/Low quality 等
   */
  private buildNegativePrompt(template: ProductImageTemplateDef): string {
    const base = template.negativePrompt ?? '';
    const tokens = base
      .split(',')
      .map((t: string) => t.trim())
      .filter((t: string) => t.length > 0);
    const bannedNegatives = new Set(['text', 'caption']);
    const filtered = tokens.filter((t: string) => !bannedNegatives.has(t.toLowerCase()));
    const extras = ['garbled text', 'typos', 'platform watermark', 'store logo', 'text overlapping product', 'text overflow layout'];
    return [...filtered, ...extras].join(', ');
  }

  private getLanguageLabel(market: string): string {
    const map: Record<string, string> = {
      vn: '越南语',
      th: '泰语',
      id: '印尼语',
      en: '英语',
      cn: '中文',
    };
    return map[market] ?? '越南语';
  }

  /**
   * 读取设计原则（带内存缓存）
   */
  private async getPrinciplesByKeys(
    keyRefs: string[],
  ): Promise<DesignPrinciple[]> {
    const now = Date.now();
    if (!cachedPrinciples || now - cacheTime > CACHE_TTL_MS) {
      const rows = await this.db
        .select()
        .from(designPrinciples)
        .where(eq(designPrinciples.isEnabled, true))
        .orderBy(asc(designPrinciples.sortOrder));
      cachedPrinciples = rows.map((r) => this.toPrinciple(r));
      cacheTime = now;
    }
    if (keyRefs.length === 0) return cachedPrinciples;
    const keySet = new Set(keyRefs);
    return cachedPrinciples.filter((p: DesignPrinciple) => keySet.has(p.keyName));
  }

  private toPrinciple(
    row: typeof designPrinciples.$inferSelect,
  ): DesignPrinciple {
    return {
      id: row.id,
      principleNo: row.principleNo,
      keyName: row.keyName,
      title: row.title,
      description: row.description,
      constraintRule: row.constraintRule,
      categoryScope: row.categoryScope,
      isEnabled: row.isEnabled,
      sortOrder: row.sortOrder,
    };
  }

  // ================== 私有方法 ==================

  /**
   * 将输入的类目名解析为英文 key。
   * 策略：先原样查 → 中文映射转英文 → 原样返回（让 DB 自己查）
   */
  private resolveCategoryKey(input: string): string {
    const trimmed = input.trim();
    // 如果已经是英文 key，直接返回
    if (Object.values(CATEGORY_CN_TO_EN).includes(trimmed)) {
      return trimmed;
    }
    // 中文映射
    if (CATEGORY_CN_TO_EN[trimmed]) {
      return CATEGORY_CN_TO_EN[trimmed];
    }
    // 都不认识，原样返回，DB 查不到会走回退
    return trimmed;
  }

  private getMarketStyle(market: string): string {
    return MARKET_STYLE[market] ?? MARKET_STYLE.vn;
  }

  private async getProductByCode(productCode: string): Promise<Product> {
    const rows = await this.db
      .select()
      .from(products)
      .where(eq(products.code, productCode))
      .limit(1);
    if (rows.length === 0) {
      throw new BadRequestException(`产品不存在: ${productCode}`);
    }
    return transformProductRow(rows[0]);
  }

  /**
   * 解析人物描述：有 characterId 读库，无则按 market 用默认描述。
   */
  private async resolveCharacterDescription(
    characterId: string | undefined,
    market: string,
  ): Promise<string> {
    if (characterId) {
      const charRows = await this.db
        .select()
        .from(characters)
        .where(eq(characters.id, characterId))
        .limit(1);
      if (charRows.length > 0) {
        const c = charRows[0];
        const profile = ((c as { characterProfile?: unknown }).characterProfile ??
          {}) as CharacterProfile;
        const descParts: string[] = [];
        if (profile.age) descParts.push(profile.age);
        if (profile.ethnicity) descParts.push(profile.ethnicity);
        if (profile.bodyType) descParts.push(profile.bodyType);
        if (profile.features && Array.isArray(profile.features)) {
          descParts.push(profile.features.join('、'));
        }
        if (profile.outfit) descParts.push(profile.outfit);
        if (profile.vibe) descParts.push(profile.vibe);
        if (descParts.length > 0) return descParts.join('，');
        return (c as { featureDescription?: string }).featureDescription ||
          c.description;
      }
    }
    return MARKET_DEFAULT_CHARACTER[market] ?? MARKET_DEFAULT_CHARACTER.vn;
  }

  /**
   * 模板 placeholder 替换。
   * sellingPoints 兼容两种结构：string[] 和 { label, value }[]
   */
  private replacePlaceholders(
    template: string,
    product: Product,
    marketStyle: string,
    characterDesc: string,
  ): string {
    const getSellingPoint = (index: number): string => {
      const sp = product.sellingPoints[index];
      if (sp == null) return '';
      if (typeof sp === 'string') return sp;
      // 兼容 { label, value } 结构
      const obj = sp as { value?: string; label?: string };
      return obj.value ?? obj.label ?? '';
    };

    return template
      .replace(/\{\{productName\}\}/g, product.name)
      .replace(/\{\{productCode\}\}/g, product.code)
      .replace(/\{\{material\}\}/g, product.material)
      .replace(/\{\{keyStructure\}\}/g, product.description || '')
      .replace(/\{\{usageScenario\}\}/g, product.description || '')
      .replace(/\{\{beforeAfterDesc\}\}/g, product.description || '')
      .replace(/\{\{sellingPoint1\}\}/g, getSellingPoint(0))
      .replace(/\{\{sellingPoint2\}\}/g, getSellingPoint(1))
      .replace(/\{\{sellingPoint3\}\}/g, getSellingPoint(2))
      .replace(/\{\{sellingPoint4\}\}/g, getSellingPoint(3))
      .replace(/\{\{marketStyle\}\}/g, marketStyle)
      .replace(/\{\{characterDesc\}\}/g, characterDesc);
  }

  /**
   * DB row → 接口类型。
   */
  private toTemplateDef(
    row: typeof productImageTemplateDefs.$inferSelect,
  ): ProductImageTemplateDef {
    const tp = (row.textPolicy as Record<string, unknown>) ?? {};
    return {
      id: row.id,
      category: row.category,
      templateKey: row.templateKey,
      name: row.name,
      purpose: row.purpose ?? undefined,
      promptTemplate: row.promptTemplate,
      negativePrompt: row.negativePrompt ?? undefined,
      aspectRatio: row.aspectRatio,
      refImageStrategy: row.refImageStrategy,
      stickerPosition: row.stickerPosition,
      sortOrder: row.sortOrder,
      isEnabled: row.isEnabled,
      version: row.version,
      layoutType: row.layoutType,
      layoutRegions: (row.layoutRegions as ProductImageTemplateDef['layoutRegions']) ?? [],
      textZones: (row.textZones as ProductImageTemplateDef['textZones']) ?? [],
      maxTitleChars: row.maxTitleChars,
      maxSubtitleChars: row.maxSubtitleChars,
      sampleImageUrl: row.sampleImageUrl ?? undefined,
      sellingPoints: (row.sellingPoints as ProductImageTemplateDef['sellingPoints']) ?? [],
      templateGroup: row.templateGroup,
      designPrincipleRefs: row.designPrincipleRefs ?? [],
      textPolicy: {
        language: (typeof tp.language === 'string' ? tp.language : 'auto') as TextPolicy['language'],
        maxCharsPerLine: typeof tp.maxCharsPerLine === 'number' ? tp.maxCharsPerLine : 12,
        minFontSizeRatio: typeof tp.minFontSizeRatio === 'number' ? tp.minFontSizeRatio : 6,
        contrast: (typeof tp.contrast === 'string' ? tp.contrast : 'dark_on_light') as TextPolicy['contrast'],
        mixedLang: typeof tp.mixedLang === 'boolean' ? tp.mixedLang : false,
        safeMarginPercent: typeof tp.safeMarginPercent === 'number' ? tp.safeMarginPercent : 6,
      },
      abVariants: (row.abVariants as ProductImageTemplateDef['abVariants']) ?? [],
      principleVersion: row.principleVersion ?? 1,
    };
  }
}
