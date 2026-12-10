import {
  DEFAULT_MARKET,
  MARKET_TTS_LANGUAGES,
  resolveMarket,
  normalizeLanguageCode,
} from '@shared/api.interface';
import type { Localization } from '@shared/api.interface';

// ====== 常量 ======

/** 平台脚本生成插件实例 ID（兜底用） */
export const SCRIPT_GENERATION_INSTANCE_ID =
  'cross_border_ecommerce_short_video_script_generation_1';

/** 内容安全敏感品类关键词（中英文） */
export const CONTENT_SAFETY_CATEGORY_KEYWORDS = [
  '塑身衣', '内衣', '泳衣', '比基尼', '性感服饰', '情趣', '性感',
  'body shaper', 'underwear', 'swimsuit', 'bikini', 'lingerie',
  'bodysuit', 'shapewear', 'swimwear',
] as const;

/** 内容安全错误关键词（中英文） */
export const CONTENT_SAFETY_ERROR_KEYWORDS = [
  'content_policy', 'safety', 'sexual', '色情', '性感', '违规',
  '内容不合规', 'mismatch', '审核不通过', 'rejected', 'content_safety',
  '安全审核', 'policy_violation', 'nsfw', 'indecent', 'obscene',
] as const;

// ====== 内容安全校验 ======

export function isContentSafetyCategory(categoryName: string): boolean {
  if (!categoryName) return false;
  const lower = categoryName.toLowerCase();
  return (CONTENT_SAFETY_CATEGORY_KEYWORDS as readonly string[]).some(
    (kw: string) => lower.includes(kw.toLowerCase()),
  );
}

export function isContentSafetyError(errorMessage: string): boolean {
  if (!errorMessage) return false;
  const lower = errorMessage.toLowerCase();
  return (CONTENT_SAFETY_ERROR_KEYWORDS as readonly string[]).some(
    (kw: string) => lower.includes(kw.toLowerCase()),
  );
}

// ====== 语速解析 ======

/**
 * speechRate 字符串转数字。
 * 支持 slow/normal/medium-fast/fast/very-fast 等命名，
 * 以及 0.9x/1x/1.15x 等数值格式，默认 1.15。
 */
export function parseSpeechRate(speechRate: string | undefined): number {
  if (!speechRate) return 1.15;
  const s = speechRate.trim().toLowerCase();
  switch (s) {
    case 'slow':
    case '0.9x':
      return 0.9;
    case 'normal':
    case 'medium':
    case '1x':
    case '1.0x':
      return 1.0;
    case 'medium-fast':
    case '1.1x':
      return 1.1;
    case 'fast':
    case '1.15x':
    case '1.2x':
      return 1.15;
    case 'very-fast':
    case '1.3x':
      return 1.3;
    default: {
      // 纯数字字符串直接 parseFloat
      const num = parseFloat(s.replace(/x$/i, ''));
      if (!isNaN(num) && num > 0) return num;
      return 1.15;
    }
  }
}

// ====== 贴纸位置归一化 ======

export type StickerPosition =
  | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'center';

const VALID_STICKER_POSITIONS: StickerPosition[] = [
  'top-left', 'top-right', 'bottom-left', 'bottom-right', 'center',
];

const STICKER_POSITION_ALIASES: Record<string, StickerPosition> = {
  'topleft': 'top-left',
  'top-left': 'top-left',
  'top': 'top-left',
  'topright': 'top-right',
  'top-right': 'top-right',
  'bottomleft': 'bottom-left',
  'bottom-left': 'bottom-left',
  'bottomright': 'bottom-right',
  'bottom-right': 'bottom-right',
  'bottom': 'bottom-left',
  'center': 'center',
  'middle': 'center',
  'left': 'top-left',
  'right': 'top-right',
};

export function normalizeStickerPosition(position: string): StickerPosition {
  const p = position.toLowerCase().replace(/\s+/g, '-');
  if (VALID_STICKER_POSITIONS.includes(p as StickerPosition)) {
    return p as StickerPosition;
  }
  return STICKER_POSITION_ALIASES[p] || 'top-left';
}

// ====== stickerConfig → localization.stickers ======

export interface StickerConfigInput {
  priceSticker?: { text: string; position: string };
  badges?: Array<{
    text: string;
    position: string;
    startFrame?: number;
    durationFrames?: number;
  }>;
  bubbles?: Array<{
    text: string;
    position: string;
    startFrame?: number;
    durationFrames?: number;
  }>;
}

/**
 * 将脚本 stickerConfig 对象转换为渲染端期望的 localization.stickers 数组格式。
 * @param stickerConfig 原始贴纸配置
 * @param totalFrames 总帧数（用于计算 priceSticker 默认时长，不传则用 60 帧）
 */
export function stickerConfigToLocalizationStickers(
  stickerConfig: StickerConfigInput,
  totalFrames?: number,
): NonNullable<Localization['stickers']> {
  const stickers: NonNullable<Localization['stickers']> = [];

  // priceSticker → type:'price'
  if (stickerConfig.priceSticker && stickerConfig.priceSticker.text) {
    const position = stickerConfig.priceSticker.position || 'top-left';
    const normalizedPosition = normalizeStickerPosition(position);
    const defaultDuration = totalFrames ? Math.round(totalFrames * 0.3) : 60;
    stickers.push({
      type: 'price',
      text: stickerConfig.priceSticker.text,
      position: normalizedPosition,
      startFrame: 0,
      durationFrames: defaultDuration,
    });
  }

  // badges → type:'badge'
  if (stickerConfig.badges && Array.isArray(stickerConfig.badges)) {
    for (const b of stickerConfig.badges) {
      if (!b || !b.text) continue;
      stickers.push({
        type: 'badge',
        text: b.text,
        position: normalizeStickerPosition(b.position || 'top-right'),
        startFrame: b.startFrame ?? 0,
        durationFrames: b.durationFrames ?? 90,
      });
    }
  }

  // bubbles → type:'bubble'
  if (stickerConfig.bubbles && Array.isArray(stickerConfig.bubbles)) {
    for (const b of stickerConfig.bubbles) {
      if (!b || !b.text) continue;
      stickers.push({
        type: 'bubble',
        text: b.text,
        position: normalizeStickerPosition(b.position || 'center'),
        startFrame: b.startFrame ?? 0,
        durationFrames: b.durationFrames ?? 90,
      });
    }
  }

  return stickers;
}

// ====== 类目话术侧重映射 ======

/**
 * 根据产品类目返回对应的卖点侧重话术。
 * 用于脚本生成时的【分类话术侧重】提示。
 */
export function getCategorySellingFocus(category: string): string {
  const focusMap: Record<string, string> = {
    '连体塑身衣': '强调一体式全身塑形、一件搞定多部位塑形、穿着便捷、整体线条流畅',
    '分体塑身衣': '强调灵活搭配、上下分开穿可单独使用、针对不同部位自由组合、日常多变穿搭',
    '收腹带': '强调强力收腰、多排扣可调节松紧、钢骨定型不卷边、腰腹赘肉克星',
    '塑身裤': '强调提臀塑形、大腿紧致、防卷边设计、臀腿线条一步到位',
    '收腹内裤': '强调隐形舒适、无痕贴身、日常长时间穿着、像内裤一样自然',
    '塑身衣': '强调基础塑形、舒适日常、百搭适配、轻松塑造好身形',
  };
  return focusMap[category] ?? '';
}

// ====== 钩子-类目适配矩阵 ======

/**
 * 钩子类型 → 兼容类目列表。
 * 不在矩阵中的钩子默认兼容所有类目（保守策略）。
 */
export const HOOK_CATEGORY_COMPATIBILITY: Record<string, string[]> = {
  '奇观演示开场（抽绳收腰）': ['收腹带', '束腰', '塑身衣'],
  '痛点开场（饭后小肚腩）': ['塑身衣', '收腹带', '收腹内裤', '塑身裤'],
  '创意换装开场（风扇转场）': ['塑身裤', '收腹内裤', '塑身衣'],
  '购物场景创意开场（商品掉落）': ['塑身裤', '收腹内裤', '塑身衣'],
  '街头奇观开场（抛砸大屏）': ['塑身衣', '塑身裤', '收腹带'],
  '超现实悬浮开场（巨幅腰封）': ['收腹带', '束腰', '塑身衣'],
  '时间定格开场（响指定格）': ['塑身裤', '收腹内裤', '塑身衣', '收腹带'],
  '高速定格开场（冻结汗珠环绕）': ['塑身裤', '塑身衣', '收腹带'],
  '肤色贴合演示开场（变色比色）': ['塑身裤', '收腹内裤'],
  '节奏甩货开场（空中落裤）': ['塑身裤', '收腹内裤'],
  '超现实衣帽间开场（衣柜悬浮）': ['塑身衣', '塑身裤'],
  '平面变立体开场（海报弹实物）': ['塑身衣', '收腹带', '塑身裤'],
  '自动贩卖创意开场（硬币出裤）': ['塑身裤', '收腹内裤'],
  '动作片开场（破窗抢夺）': ['塑身裤', '塑身衣', '收腹带'],
  '灯光秀开场（整楼亮窗）': ['塑身衣', '塑身裤'],
  '破屏互动开场（Story 抓出）': ['塑身裤', '收腹内裤', '塑身衣'],
  '失重飞行开场（颠簸飘起）': ['塑身裤', '塑身衣'],
  '旋转换装开场（方向盘转场）': ['塑身裤', '塑身衣', '收腹内裤'],
  '运动趣味开场（高尔夫入篮）': ['塑身裤', '收腹带'],
  '健身挑战开场（30 秒计时）': ['塑身裤', '收腹带', '塑身衣'],
  '奇观演示开场': ['塑身衣', '塑身裤', '收腹带'],
  '痛点开场': ['塑身衣', '塑身裤', '收腹带', '收腹内裤'],
  '效果展示开场': ['塑身衣', '塑身裤', '收腹带', '收腹内裤'],
  '创意视觉开场': ['塑身衣', '塑身裤', '收腹带', '收腹内裤'],
  '对比开场': ['塑身衣', '塑身裤', '收腹带', '收腹内裤'],
  '价格冲击开场': ['塑身裤', '收腹内裤', '收腹带'],
  '人物证言': ['塑身衣', '塑身裤', '收腹带', '收腹内裤'],
  '萌宠趣味开场': ['塑身衣', '塑身裤', '收腹内裤'],
  '创意换装开场': ['塑身裤', '收腹内裤', '塑身衣'],
  '视觉冲击开场': ['塑身衣', '塑身裤', '收腹带'],
  '购物场景创意开场': ['塑身裤', '收腹内裤', '塑身衣'],
  '街头奇观开场': ['塑身衣', '塑身裤', '收腹带'],
  '平面变立体开场': ['塑身衣', '收腹带', '塑身裤'],
  '海滩变换开场': ['塑身裤', '收腹内裤', '塑身衣'],
  '健身挑战开场': ['塑身裤', '收腹带', '塑身衣'],
};

export function isHookCompatibleWithCategory(
  hookType: string,
  category: string,
): boolean {
  const compatible = HOOK_CATEGORY_COMPATIBILITY[hookType];
  if (!compatible) return true; // 不在矩阵中，默认兼容
  return compatible.includes(category);
}

// ====== 类目卖点关键词黑名单 ======

/**
 * 类目卖点关键词黑名单，用于串类目检测。
 * key = 当前目标类目，value = 不应该出现在该类目中的卖点关键词列表。
 */
export const CATEGORY_KEYWORD_BLACKLIST: Record<string, string[]> = {
  '塑身裤': ['连体', '全身塑形', '腰封', '束腰', '钢骨', '收腹带', '内裤', '无痕内裤'],
  '收腹带': ['塑身裤', '内裤', '提臀', '裤脚', '大腿', '连体', '全身'],
  '收腹内裤': ['塑身裤', '腰封', '束腰', '钢骨', '连体', '全身塑形', '大腿'],
  '塑身衣': ['内裤', '腰封', '束腰', '钢骨', '收腹带', '裤脚', '大腿塑形'],
};

// ====== 类目标签黑名单（hashtag 校验用）======

/**
 * 类目 Hashtag 黑名单，用于过滤发布素材中违禁的话题标签。
 * key = 中文类目名，value = 违禁标签数组（英文 + 越南语，全部小写，不带 #）。
 * 覆盖类目：塑身衣 / 塑身裤 / 收腹带 / 收腹内裤。
 */
export const CATEGORY_HASHTAG_BLACKLIST: Record<string, string[]> = {
  '塑身衣': [
    // 医疗/减肥类违禁词（英文）
    'weightloss', 'loseweight', 'fatburn', 'fatburning', 'medical', 'therapeutic',
    'medicine', 'treatment', 'cure', 'heal', 'slimmingpill', 'dietpill',
    // 医疗/减肥类违禁词（越南语）
    'giảm_cân', 'giảmbeo', 'đốt_mỡ', 'thuốcgiảmcân', 'y_tế', 'điềutrị',
    'chữa_bệnh', 'trị_bệnh', 'thuốc', 'y_khoa', 'giảm_cân_nhanh',
    // 夸大宣传（英文）
    'miracle', 'instant', 'overnight', 'magic',
    // 夸大宣传（越南语）
    'kỳ_diệu', 'ngay_lập_tức', 'thần_kỳ', 'đột_nghiệt',
  ],
  '塑身裤': [
    'weightloss', 'loseweight', 'fatburn', 'fatburning', 'medical', 'therapeutic',
    'medicine', 'treatment', 'cure', 'heal', 'slimmingpill', 'dietpill',
    'giảm_cân', 'giảmbeo', 'đốt_mỡ', 'thuốcgiảmcân', 'y_tế', 'điềutrị',
    'chữa_bệnh', 'trị_bệnh', 'thuốc', 'y_khoa', 'giảm_cân_nhanh',
    'miracle', 'instant', 'overnight', 'magic',
    'kỳ_diệu', 'ngay_lập_tức', 'thần_kỳ', 'đột_nghiệt',
    // 跨类目：连体/腰封类
    'bodysuit', 'waisttrainer', 'waistcincher', 'tummycontrol',
    'áo_ngủ_nữ', 'quần_áo_nữ',
  ],
  '收腹带': [
    'weightloss', 'loseweight', 'fatburn', 'fatburning', 'medical', 'therapeutic',
    'medicine', 'treatment', 'cure', 'heal', 'slimmingpill', 'dietpill',
    'giảm_cân', 'giảmbeo', 'đốt_mỡ', 'thuốcgiảmcân', 'y_tế', 'điềutrị',
    'chữa_bệnh', 'trị_bệnh', 'thuốc', 'y_khoa', 'giảm_cân_nhanh',
    'miracle', 'instant', 'overnight', 'magic',
    'kỳ_diệu', 'ngay_lập_tức', 'thần_kỳ', 'đột_nghiệt',
    // 医疗类（中文拼音/英文，避免平台风控）
    'orthopedic', 'postpartum_recovery', 'postpartum_belt',
    'đai_sau_sinh', 'đai_hỗ_trợ_sau_sinh', 'vật_lý_trị_liệu',
  ],
  '收腹内裤': [
    'weightloss', 'loseweight', 'fatburn', 'fatburning', 'medical', 'therapeutic',
    'medicine', 'treatment', 'cure', 'heal', 'slimmingpill', 'dietpill',
    'giảm_cân', 'giảmbeo', 'đốt_mỡ', 'thuốcgiảmcân', 'y_tế', 'điềutrị',
    'chữa_bệnh', 'trị_bệnh', 'thuốc', 'y_khoa', 'giảm_cân_nhanh',
    'miracle', 'instant', 'overnight', 'magic',
    'kỳ_diệu', 'ngay_lập_tức', 'thần_kỳ', 'đột_nghiệt',
    // 跨类目：塑身裤/腰封相关
    'shapewearpants', 'waisttrainer', 'waistcincher', 'bodyshorts',
    'quần_nữ', 'đai_thắt_lưng',
  ],
};

/**
 * 根据类目过滤违禁 hashtag。
 * - 全部转小写后对比
 * - 移除 # 前缀后再比
 * - 支持下划线分词匹配（如 'giảm_cân' 匹配 'giamcan' 也匹配 'giảm_cân'）
 */
export function filterHashtagsByCategory(
  hashtags: string[],
  category: string,
): string[] {
  if (!hashtags || hashtags.length === 0) return [];
  const blacklist = CATEGORY_HASHTAG_BLACKLIST[category];
  if (!blacklist || blacklist.length === 0) return [...hashtags];

  // 归一化黑名单：去下划线、去空格、小写
  const normalizedBlacklist = new Set(
    blacklist.map((word: string) => word.toLowerCase().replace(/[\s_\-]+/g, '')),
  );

  return hashtags.filter((tag: string) => {
    const clean = tag.toLowerCase().replace(/^#+/, '').replace(/[\s_\-]+/g, '');
    if (!clean) return false;
    if (normalizedBlacklist.has(clean)) return false;
    // 子串包含也过滤（避免变体绕过，如 weightlossjourney 含 weightloss）
    for (const banned of normalizedBlacklist) {
      if (banned.length >= 6 && clean.includes(banned)) return false;
    }
    return true;
  });
}

// ====== TTS 语言解析 ======

/**
 * 解析 TTS 合成使用的语言。
 * 返回值始终为语言码（zh/vi/th/id/en）。
 * 优先级：显式指定 > localization.narrationLanguage > 市场默认映射
 * 读取侧归一：若存入的是中文名（如 "泰语"），会转换为对应语言码。
 */
export function resolveTtsLanguage(
  localization: Pick<Localization, 'narrationLanguage'> | undefined,
  market: string,
  explicitLanguage?: string,
): string {
  const fallback = MARKET_TTS_LANGUAGES[resolveMarket(market)]
    ?? MARKET_TTS_LANGUAGES[DEFAULT_MARKET];

  if (explicitLanguage && explicitLanguage.trim()) {
    return normalizeLanguageCode(explicitLanguage.trim(), fallback);
  }
  const narrationLang = localization?.narrationLanguage?.trim();
  if (narrationLang) {
    return normalizeLanguageCode(narrationLang, fallback);
  }
  return fallback;
}

// ====== 任务 ID 生成 ======

/**
 * 生成带前缀的唯一任务 ID（时间戳 + 随机后缀）。
 * 用于异步批量任务的内存追踪 key。
 */
export function generateTaskId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}
