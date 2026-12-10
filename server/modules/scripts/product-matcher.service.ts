import { Injectable, Inject, Logger } from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@server/selfhosted/platform.module';
import { products } from '@server/database/schema';
import { transformProductRow } from '@server/common/utils/product-transformer';
import {
  type MatchedProduct,
  type Product,
  type VideoAnalysisStructure,
} from '@shared/api.interface';
import { PRODUCT_MATCHER } from '@server/common/constants';

export interface MatchProductsOptions {
  /** 返回 top N，默认 10 */
  limit?: number;
  /** 强匹配最低分数阈值，低于此分数不进入强匹配列表，默认 40 */
  minScore?: number;
  /**
   * 是否启用候选兜底
   * 强匹配为空时，按「品类归一化一致 + 市场一致优先 + 词元重合度排序」
   * 召回 Top N 作为候选，供人工确认。仅用于复刻/采集等有人工选品环节的链路。
   * 主流程脚本匹配不要开，保持严格匹配。
   */
  enableFallback?: boolean;
  /** 兜底模式下的最低分，默认从常量读取 */
  fallbackMinScore?: number;
}

type CategoryNormKey = keyof typeof PRODUCT_MATCHER.CATEGORY_NORM;

@Injectable()
export class ProductMatcherService {
  private readonly logger = new Logger(ProductMatcherService.name);

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
  ) {}

  /**
   * 从文本中提取关键词（去重、转小写、限长 50）
   * 中文按 2-gram + 停用词过滤，英文/拼音按空格切词
   */
  tokenize(text: string): string[] {
    if (!text) return [];
    const cleaned = text.replace(
      /[，。！？、；：,.!?;:"'\n\r\t（）()【】\[\]《》<>\-—_/\\|]/g,
      ' ',
    );
    const seen = new Set<string>();
    const result: string[] = [];

    const addToken = (t: string): void => {
      const lower = t.toLowerCase().trim();
      if (lower.length < 2) return;
      if (PRODUCT_MATCHER.STOP_WORDS.has(lower)) return;
      if (seen.has(lower)) return;
      seen.add(lower);
      result.push(lower);
    };

    const segments = cleaned.split(/\s+/);
    for (const seg of segments) {
      if (!seg) continue;
      if (/^[A-Za-z0-9]+$/.test(seg)) {
        addToken(seg);
      } else {
        for (let i = 0; i < seg.length - 1; i += 1) {
          addToken(seg.slice(i, i + 2));
        }
        if (seg.length >= 3) {
          for (let i = 0; i < seg.length - 2; i += 1) {
            addToken(seg.slice(i, i + 3));
          }
        }
      }
    }

    return result.slice(0, 80);
  }

  /**
   * 将类目文本归一化到标准品类标签集合
   * 原理：遍历 CATEGORY_NORM，文本中包含任一同义词即标记该品类
   */
  normalizeCategory(categoryText: string): CategoryNormKey[] {
    if (!categoryText) return [];
    const lower = categoryText.toLowerCase();
    const matched: CategoryNormKey[] = [];
    for (const key of Object.keys(PRODUCT_MATCHER.CATEGORY_NORM) as CategoryNormKey[]) {
      const synonyms = PRODUCT_MATCHER.CATEGORY_NORM[key].synonyms;
      for (const syn of synonyms) {
        if (lower.includes(syn.toLowerCase())) {
          matched.push(key);
          break;
        }
      }
    }
    return matched;
  }

  /**
   * 从卖点/痛点/场景等文本数组中抽取功能词元（归一化后）
   * 先做分词，再用 FEATURE_SYNONYMS 归一到标准词，最后合并
   */
  extractFeatureTokens(texts: string[]): string[] {
    if (!texts || texts.length === 0) return [];
    const allText = texts.join(' ');
    const rawTokens = this.tokenize(allText);
    const normalized = new Set<string>();

    for (const token of rawTokens) {
      let matched = false;
      for (const group of PRODUCT_MATCHER.FEATURE_SYNONYMS) {
        const std = group[0];
        for (const syn of group) {
          if (token.includes(syn.toLowerCase()) || syn.toLowerCase().includes(token)) {
            normalized.add(std);
            matched = true;
            break;
          }
        }
        if (matched) break;
      }
      if (!matched) {
        normalized.add(token);
      }
    }

    return Array.from(normalized);
  }

  /**
   * 计算两个词元集合的重合度得分（0 ~ maxScore）
   * 用 Jaccard 系数 × 最大分，双向包含也计入
   */
  computeTokenOverlapScore(
    setA: string[],
    setB: string[],
    maxScore: number,
  ): { score: number; matchedTokens: string[]; overlapRatio: number } {
    if (!setA.length || !setB.length) {
      return { score: 0, matchedTokens: [], overlapRatio: 0 };
    }
    const setB_low = new Set(setB.map((t: string) => t.toLowerCase()));
    const matched: string[] = [];
    for (const a of setA) {
      const aLow = a.toLowerCase();
      if (setB_low.has(aLow)) {
        matched.push(a);
        continue;
      }
      for (const b of setB_low) {
        if (aLow.includes(b) || b.includes(aLow)) {
          matched.push(a);
          break;
        }
      }
    }
    const unionSize = new Set([...setA.map((t: string) => t.toLowerCase()), ...setB_low]).size;
    const ratio = unionSize === 0 ? 0 : matched.length / Math.min(setA.length, setB.length);
    const score = Math.round(Math.min(ratio, 1) * maxScore);
    return { score, matchedTokens: matched.slice(0, 5), overlapRatio: ratio };
  }

  /**
   * 根据视频分析结构从产品库中匹配产品
   * @returns 按匹配度降序排列的产品列表，带分数和匹配理由
   */
  async matchProductsFromAnalysis(
    analysisStructure: VideoAnalysisStructure,
    options: MatchProductsOptions = {},
  ): Promise<MatchedProduct[]> {
    const limit = options.limit ?? PRODUCT_MATCHER.DEFAULT_LIMIT;
    const minScore = options.minScore ?? PRODUCT_MATCHER.DEFAULT_MIN_SCORE;
    const fallbackMinScore =
      options.fallbackMinScore ?? PRODUCT_MATCHER.FALLBACK_MIN_SCORE;
    const enableFallback = options.enableFallback ?? false;

    const productRows = await this.db.select().from(products);
    if (productRows.length === 0) {
      return [];
    }

    const analysisCategoryText = analysisStructure.category || '';
    const analysisNormCategories = this.normalizeCategory(analysisCategoryText);
    const analysisSellingTokens = this.extractFeatureTokens(
      analysisStructure.sellingPoints || [],
    );
    const analysisPainTokens = this.extractFeatureTokens(
      analysisStructure.painPoints || [],
    );
    const analysisScenarioTokens = this.extractFeatureTokens([
      analysisStructure.usageScenario || '',
    ]);
    const analysisMarket = this.inferMarketFromLanguage(
      analysisStructure.targetMarket || '',
    );

    const scored: Array<{
      product: Product;
      score: number;
      reasons: MatchedProduct['matchReasons'];
      categoryNormMatched: boolean;
      marketMatched: boolean;
    }> = [];

    for (const row of productRows) {
      const product: Product = transformProductRow(row);
      const refImages: string[] = product.refImages || [];
      const productNormCategories = this.normalizeCategory(product.category || '');

      const categoryNormMatched =
        analysisNormCategories.length > 0 &&
        productNormCategories.length > 0 &&
        analysisNormCategories.some((c: CategoryNormKey) =>
          productNormCategories.includes(c),
        );

      const categoryResult = this.computeCategoryScore(
        analysisCategoryText,
        analysisStructure.sellingPoints || [],
        analysisStructure.painPoints || [],
        product.category || '',
        categoryNormMatched,
        analysisNormCategories,
        productNormCategories,
      );

      const productSellingTokens = this.extractFeatureTokens(
        product.sellingPoints || [],
      );
      const sellingPointsResult = this.computeSellingPointsScore(
        analysisSellingTokens,
        productSellingTokens,
      );

      const productAudienceTokens = this.extractFeatureTokens([
        product.painPoints || '',
        product.targetAudience || '',
      ]);
      const audienceResult = this.computeAudienceScore(
        analysisPainTokens,
        productAudienceTokens,
      );

      const refImageResult = this.computeRefImageScore(refImages);

      const productScenarioTokens = this.extractFeatureTokens([
        product.recommendedScene || '',
        product.description || '',
      ]);
      const usageScenarioResult = this.computeUsageScenarioScore(
        analysisScenarioTokens,
        productScenarioTokens,
      );

      const totalScore =
        categoryResult.score +
        sellingPointsResult.score +
        audienceResult.score +
        refImageResult.score +
        usageScenarioResult.score;

      const marketMatched = false;

      scored.push({
        product,
        score: Math.min(Math.round(totalScore), 100),
        categoryNormMatched,
        marketMatched,
        reasons: {
          category: categoryResult.reason,
          sellingPoints: sellingPointsResult.reason,
          targetAudience: audienceResult.reason,
          overall: `综合匹配度 ${Math.min(Math.round(totalScore), 100)} 分`,
        },
      });
    }

    const strongMatches = scored
      .filter((item) => item.score >= minScore)
      .sort((a, b) => b.score - a.score);

    if (strongMatches.length > 0) {
      return strongMatches.slice(0, limit).map((item): MatchedProduct => {
        const refImgs = item.product.refImages || [];
        const thumbnail = refImgs[0] || refImgs[3] || '';
        return {
          productId: item.product.id,
          productCode: item.product.code,
          productName: item.product.name,
          category: item.product.category,
          thumbnail,
          refImages: refImgs,
          matchScore: item.score,
          matchReasons: item.reasons,
        };
      });
    }

    if (!enableFallback) {
      return [];
    }

    const fallbackCandidates = scored
      .filter((item) => item.categoryNormMatched && item.score >= fallbackMinScore)
      .sort((a, b) => {
        if (a.marketMatched !== b.marketMatched) {
          return a.marketMatched ? -1 : 1;
        }
        return b.score - a.score;
      });

    if (fallbackCandidates.length === 0) {
      return [];
    }

    return fallbackCandidates.slice(0, limit).map((item): MatchedProduct => {
      const refImgs = item.product.refImages || [];
      const thumbnail = refImgs[0] || refImgs[3] || '';
      const fallbackTag = item.marketMatched ? '候选·市场一致' : '候选·品类一致';
      return {
        productId: item.product.id,
        productCode: item.product.code,
        productName: item.product.name,
        category: item.product.category,
        thumbnail,
        refImages: refImgs,
        matchScore: item.score,
        matchReasons: {
          ...item.reasons,
          overall: `${fallbackTag}｜${item.reasons.overall}`,
        },
      };
    });
  }

  // ===== 私有：类目打分（基于归一化品类标签） =====
  private computeCategoryScore(
    analysisCategory: string,
    analysisSellingPoints: string[],
    analysisPainPoints: string[],
    productCategory: string,
    categoryNormMatched: boolean,
    analysisNormCats: CategoryNormKey[],
    productNormCats: CategoryNormKey[],
  ): { score: number; reason: string } {
    const productCatTrim = (productCategory || '').trim();
    if (!productCatTrim) {
      return { score: 0, reason: '产品无类目信息' };
    }

    if (categoryNormMatched) {
      const matchedLabels = analysisNormCats
        .filter((c: CategoryNormKey) => productNormCats.includes(c))
        .map((c: CategoryNormKey) => PRODUCT_MATCHER.CATEGORY_NORM[c].label)
        .join('、');
      return {
        score: 30,
        reason: `品类归一化匹配：${matchedLabels}`,
      };
    }

    const analysisText = [
      analysisCategory,
      ...(analysisSellingPoints || []),
      ...(analysisPainPoints || []),
    ].join(' ').toLowerCase();

    const productCatLower = productCatTrim.toLowerCase();
    if (analysisText.includes(productCatLower)) {
      return {
        score: 25,
        reason: `分析文本包含产品类目「${productCatTrim}」（字面匹配）`,
      };
    }

    const categoryWords = productCatLower
      .split(/[\s/\\,，、]+/)
      .filter((w: string) => w.length >= 2);
    if (categoryWords.length === 0) {
      return { score: 0, reason: '类目信息无法解析' };
    }

    let matchCount = 0;
    const matchedWords: string[] = [];
    for (const word of categoryWords) {
      if (analysisText.includes(word)) {
        matchCount += 1;
        matchedWords.push(word);
      }
    }

    if (matchCount === 0) {
      return {
        score: 0,
        reason: `未检测到与「${productCatTrim}」相关的类目关键词`,
      };
    }

    const ratio = matchCount / categoryWords.length;
    const score = Math.round(ratio * 20);
    return {
      score,
      reason: `部分类目关键词匹配（${matchedWords.join('、')}）`,
    };
  }

  // ===== 私有：市场打分 =====
  private inferMarketFromLanguage(language: string): string {
    const lang = (language || '').toLowerCase().trim();
    const map: Record<string, string> = {
      vi: 'vn',
      vietnamese: 'vn',
      '越南语': 'vn',
      '越南': 'vn',
      th: 'th',
      thai: 'th',
      '泰语': 'th',
      '泰国': 'th',
      en: 'en',
      english: 'en',
      '英语': 'en',
      '美国': 'en',
      '欧美': 'en',
      id: 'id',
      indonesian: 'id',
      '印尼语': 'id',
      '印尼': 'id',
      zh: 'zh',
      chinese: 'zh',
      '中文': 'zh',
      '汉语': 'zh',
      '中国': 'zh',
    };
    const direct = map[lang];
    if (direct) return direct;
    for (const key of Object.keys(map)) {
      if (lang.includes(key) || key.includes(lang)) {
        return map[key];
      }
    }
    return '';
  }

  // ===== 私有：卖点打分（词元重合度 + 功能同义词归一） =====
  private computeSellingPointsScore(
    analysisTokens: string[],
    productTokens: string[],
  ): { score: number; reason: string } {
    if (productTokens.length === 0) {
      return { score: 0, reason: '产品无卖点信息' };
    }
    if (analysisTokens.length === 0) {
      return { score: 5, reason: '未从视频提取到明确卖点，给基础分' };
    }

    const result = this.computeTokenOverlapScore(analysisTokens, productTokens, 25);

    if (result.matchedTokens.length === 0) {
      return { score: 0, reason: '视频卖点与产品卖点无交集' };
    }

    return {
      score: result.score,
      reason: `匹配到 ${result.matchedTokens.length} 个共同卖点词元（${result.matchedTokens.join('、')}）`,
    };
  }

  // ===== 私有：受众/痛点打分（词元重合度） =====
  private computeAudienceScore(
    analysisPainTokens: string[],
    productAudienceTokens: string[],
  ): { score: number; reason: string } {
    if (analysisPainTokens.length === 0 && productAudienceTokens.length === 0) {
      return { score: 0, reason: '无足够的痛点/人群信息做匹配' };
    }

    if (analysisPainTokens.length === 0) {
      return { score: 3, reason: '视频未提取到明显痛点，给基础分' };
    }
    if (productAudienceTokens.length === 0) {
      return { score: 0, reason: '产品无痛点/人群信息' };
    }

    const result = this.computeTokenOverlapScore(
      analysisPainTokens,
      productAudienceTokens,
      15,
    );

    if (result.matchedTokens.length === 0) {
      return { score: 0, reason: '痛点/人群关键词无交集' };
    }

    return {
      score: result.score,
      reason: `人群/痛点匹配到 ${result.matchedTokens.length} 个词元（${result.matchedTokens.join('、')}）`,
    };
  }

  // ===== 私有：使用场景打分（词元重合度） =====
  private computeUsageScenarioScore(
    analysisTokens: string[],
    productTokens: string[],
  ): { score: number; reason: string } {
    if (analysisTokens.length === 0) {
      return { score: 3, reason: '视频未提取到使用场景信息，给基础分' };
    }
    if (productTokens.length === 0) {
      return { score: 0, reason: '产品无使用场景信息' };
    }

    const result = this.computeTokenOverlapScore(analysisTokens, productTokens, 10);

    if (result.matchedTokens.length === 0) {
      return { score: 0, reason: '使用场景关键词无交集' };
    }

    return {
      score: result.score,
      reason: `使用场景匹配到 ${result.matchedTokens.length} 个词元（${result.matchedTokens.join('、')}）`,
    };
  }

  // ===== 私有：参考图打分 =====
  private computeRefImageScore(refImages: string[]): { score: number; reason: string } {
    let filledCount = 0;
    for (const url of refImages) {
      if (url && url.trim().length > 0) {
        filledCount += 1;
      }
    }

    const score = filledCount >= 3 ? 10 : Math.round((filledCount / 3) * 10);
    return {
      score,
      reason: `参考图完整度：${filledCount}/6 张${filledCount >= 3 ? '（满足主视角要求）' : ''}`,
    };
  }
}
