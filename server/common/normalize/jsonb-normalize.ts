import type {
  ScriptShot,
  MasterStructure,
  Localization,
  VideoAnalysisStructure,
  MatchedProduct,
} from '@shared/api.interface';

/**
 * JSONB 字段轻量 normalize / type guard 工具集。
 *
 * 设计原则：
 * - 缺必填字段 → 补空字符串 / 空数组 / false 默认值
 * - 类型不符（数组当对象、对象当数组）→ 转成空的目标类型
 * - 嵌套结构 → 递归 normalize
 * - 多余字段 → 用 ...rest 透传（AI 可能返回额外字段）
 * - 所有函数永不抛异常，输入 null/undefined 返回安全默认值
 */

// ============================================================
// 基础工具
// ============================================================

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function asString(v: unknown, fallback = ''): string {
  if (typeof v === 'string') return v;
  if (v === null || v === undefined) return fallback;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return fallback;
}

function asNumber(v: unknown, fallback = 0): number {
  if (typeof v === 'number' && !Number.isNaN(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    return Number.isNaN(n) ? fallback : n;
  }
  return fallback;
}

function asStringArray(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return v
    .map((item) => asString(item))
    .filter((s) => s.length > 0);
}

// ============================================================
// MasterStructure
// ============================================================

export function isMasterStructure(v: unknown): v is MasterStructure {
  if (!isObject(v)) return false;
  return (
    typeof v.hookType === 'string' &&
    typeof v.overallStructure === 'string' &&
    typeof v.shotCount === 'string' &&
    typeof v.lensLanguage === 'string' &&
    typeof v.transitionStyle === 'string' &&
    typeof v.bgmStyle === 'string'
  );
}

export function normalizeMasterStructure(raw: unknown): MasterStructure {
  const src = isObject(raw) ? raw : {};
  const {
    hookType,
    overallStructure,
    shotCount,
    lensLanguage,
    transitionStyle,
    bgmStyle,
    ...rest
  } = src as Record<string, unknown>;
  return {
    hookType: asString(hookType),
    overallStructure: asString(overallStructure),
    shotCount: asString(shotCount),
    lensLanguage: asString(lensLanguage),
    transitionStyle: asString(transitionStyle),
    bgmStyle: asString(bgmStyle),
    ...rest,
  } as MasterStructure;
}

// ============================================================
// Localization
// ============================================================

type StickerItem = NonNullable<Localization['stickers']>[number];

function isStickerItem(v: unknown): v is StickerItem {
  if (!isObject(v)) return false;
  return typeof v.type === 'string' && typeof v.text === 'string';
}

function normalizeStickerItem(raw: unknown): StickerItem | null {
  const src = isObject(raw) ? raw : null;
  if (!src) return null;
  const { type, text, position, startFrame, durationFrames, ...rest } = src;
  const t = asString(type);
  const tx = asString(text);
  if (!t || !tx) return null;
  const validPositions: StickerItem['position'][] = [
    'top-left',
    'top-right',
    'bottom-left',
    'bottom-right',
    'center',
  ];
  const pos = asString(position) as StickerItem['position'];
  const result: StickerItem = {
    type: t as StickerItem['type'],
    text: tx,
    position: validPositions.includes(pos) ? pos : 'top-left',
    ...rest,
  };
  if (startFrame !== undefined) {
    result.startFrame = asNumber(startFrame, 0);
  }
  if (durationFrames !== undefined) {
    result.durationFrames = asNumber(durationFrames, 0);
  }
  return result;
}

function normalizeStickers(v: unknown): StickerItem[] {
  if (!Array.isArray(v)) return [];
  return v
    .map((item) => normalizeStickerItem(item))
    .filter((s): s is StickerItem => s !== null);
}

export function isLocalization(v: unknown): v is Localization {
  if (!isObject(v)) return false;
  return (
    typeof v.narrationLanguage === 'string' &&
    typeof v.characterSetting === 'string' &&
    typeof v.sceneStyle === 'string' &&
    typeof v.voiceTimbre === 'string' &&
    typeof v.subtitleStyle === 'string' &&
    typeof v.speechRate === 'string'
  );
}

export function normalizeLocalization(raw: unknown): Localization {
  const src = isObject(raw) ? raw : {};
  const {
    narrationLanguage,
    subtitleLanguage,
    nationality,
    characterSetting,
    sceneStyle,
    voiceTimbre,
    subtitleStyle,
    speechRate,
    highlights,
    stickers,
    externalCode,
    ...rest
  } = src as Record<string, unknown>;
  const result: Localization = {
    narrationLanguage: asString(narrationLanguage),
    subtitleLanguage: asString(subtitleLanguage),
    nationality: asString(nationality),
    characterSetting: asString(characterSetting),
    sceneStyle: asString(sceneStyle),
    voiceTimbre: asString(voiceTimbre),
    subtitleStyle: asString(subtitleStyle),
    speechRate: asString(speechRate),
    ...rest,
  };
  const hl = asStringArray(highlights);
  if (hl.length > 0) result.highlights = hl;
  const st = normalizeStickers(stickers);
  if (st.length > 0) result.stickers = st;
  if (externalCode !== undefined && asString(externalCode) !== '') {
    result.externalCode = asString(externalCode);
  }
  return result;
}

// ============================================================
// ScriptShot
// ============================================================

export function isScriptShot(v: unknown): v is ScriptShot {
  if (!isObject(v)) return false;
  return (
    typeof v.shotNo === 'string' &&
    typeof v.duration === 'string' &&
    typeof v.shotType === 'string' &&
    typeof v.shotAngle === 'string' &&
    typeof v.transition === 'string' &&
    typeof v.description === 'string' &&
    typeof v.dialogueOriginal === 'string' &&
    typeof v.dialogueChinese === 'string' &&
    typeof v.subtitle === 'string'
  );
}

export function normalizeScriptShot(raw: unknown): ScriptShot {
  const src = isObject(raw) ? raw : {};
  const {
    shotNo,
    duration,
    shotType,
    shotAngle,
    transition,
    description,
    action,
    expression,
    dialogueOriginal,
    dialogueChinese,
    subtitle,
    soundEffect,
    imageUrl,
    imageModel,
    imageError,
    audioUrl,
    audioDuration,
    audioModel,
    audioLanguage,
    audioError,
    videoUrl,
    videoModel,
    videoError,
    ...rest
  } = src as Record<string, unknown>;
  const result: ScriptShot = {
    shotNo: asString(shotNo),
    duration: asString(duration),
    shotType: asString(shotType),
    shotAngle: asString(shotAngle),
    transition: asString(transition),
    description: asString(description),
    dialogueOriginal: asString(dialogueOriginal),
    dialogueChinese: asString(dialogueChinese),
    subtitle: asString(subtitle),
    ...rest,
  };
  if (action !== undefined && asString(action) !== '') result.action = asString(action);
  if (expression !== undefined && asString(expression) !== '') {
    result.expression = asString(expression);
  }
  if (soundEffect !== undefined && asString(soundEffect) !== '') {
    result.soundEffect = asString(soundEffect);
  }
  if (imageUrl !== undefined && asString(imageUrl) !== '') {
    result.imageUrl = asString(imageUrl);
  }
  if (imageModel !== undefined && asString(imageModel) !== '') {
    result.imageModel = asString(imageModel);
  }
  if (imageError !== undefined && asString(imageError) !== '') {
    result.imageError = asString(imageError);
  }
  if (audioUrl !== undefined && asString(audioUrl) !== '') {
    result.audioUrl = asString(audioUrl);
  }
  if (audioDuration !== undefined) {
    const d = asNumber(audioDuration, 0);
    if (d > 0) result.audioDuration = d;
  }
  if (audioModel !== undefined && asString(audioModel) !== '') {
    result.audioModel = asString(audioModel);
  }
  if (audioLanguage !== undefined && asString(audioLanguage) !== '') {
    result.audioLanguage = asString(audioLanguage);
  }
  if (audioError !== undefined && asString(audioError) !== '') {
    result.audioError = asString(audioError);
  }
  if (videoUrl !== undefined && asString(videoUrl) !== '') {
    result.videoUrl = asString(videoUrl);
  }
  if (videoModel !== undefined && asString(videoModel) !== '') {
    result.videoModel = asString(videoModel);
  }
  if (videoError !== undefined && asString(videoError) !== '') {
    result.videoError = asString(videoError);
  }
  return result;
}

export function normalizeScriptShots(raw: unknown): ScriptShot[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => normalizeScriptShot(item))
    .filter((s) => s.shotNo !== '' || s.description !== '');
}

// ============================================================
// VideoAnalysisStructure (含嵌套 shots / asrResult)
// ============================================================

type AnalysisShot = VideoAnalysisStructure['shots'][number];

function isAnalysisShot(v: unknown): v is AnalysisShot {
  if (!isObject(v)) return false;
  return (
    typeof v.shotNo === 'string' &&
    typeof v.duration === 'string' &&
    typeof v.shotType === 'string' &&
    typeof v.description === 'string' &&
    typeof v.dialogueOriginal === 'string' &&
    typeof v.dialogueChinese === 'string' &&
    typeof v.subtitle === 'string'
  );
}

function normalizeAnalysisShot(raw: unknown): AnalysisShot | null {
  const src = isObject(raw) ? raw : null;
  if (!src) return null;
  const { shotNo, duration, shotType, description, dialogueOriginal, dialogueChinese, subtitle, ...rest } = src;
  const no = asString(shotNo);
  const desc = asString(description);
  if (!no && !desc) return null;
  return {
    shotNo: no,
    duration: asString(duration),
    shotType: asString(shotType),
    description: desc,
    dialogueOriginal: asString(dialogueOriginal),
    dialogueChinese: asString(dialogueChinese),
    subtitle: asString(subtitle),
    ...rest,
  } as AnalysisShot;
}

function normalizeAnalysisShots(v: unknown): AnalysisShot[] {
  if (!Array.isArray(v)) return [];
  return v
    .map((item) => normalizeAnalysisShot(item))
    .filter((s): s is AnalysisShot => s !== null);
}

function normalizeAsrResult(v: unknown): VideoAnalysisStructure['asrResult'] | undefined {
  const src = isObject(v) ? v : null;
  if (!src) return undefined;
  const {
    text,
    language,
    duration,
    hasSpeech,
    segments,
    words,
    confidence,
    model,
    providerId,
    ...rest
  } = src;
  const result: NonNullable<VideoAnalysisStructure['asrResult']> = {
    text: asString(text),
    language: asString(language),
    duration: asNumber(duration, 0),
    hasSpeech: Boolean(hasSpeech),
    ...rest,
  };
  if (Array.isArray(segments) && segments.length > 0) {
    result.segments = segments
      .filter(isObject)
      .map((s) => ({
        start: asNumber(s.start, 0),
        end: asNumber(s.end, 0),
        text: asString(s.text),
      }));
  }
  if (Array.isArray(words) && words.length > 0) {
    result.words = words
      .filter(isObject)
      .map((w) => ({
        word: asString(w.word),
        start: asNumber(w.start, 0),
        end: asNumber(w.end, 0),
      }));
  }
  if (confidence !== undefined) {
    result.confidence = asNumber(confidence, 0);
  }
  if (model !== undefined && asString(model) !== '') {
    result.model = asString(model);
  }
  if (providerId !== undefined && asString(providerId) !== '') {
    result.providerId = asString(providerId);
  }
  return result;
}

export function isVideoAnalysisStructure(v: unknown): v is VideoAnalysisStructure {
  if (!isObject(v)) return false;
  return (
    typeof v.hookType === 'string' &&
    typeof v.overallStructure === 'string' &&
    typeof v.shotCount === 'string' &&
    typeof v.lensLanguage === 'string' &&
    typeof v.transitionStyle === 'string' &&
    typeof v.bgmStyle === 'string' &&
    Array.isArray(v.sellingPoints) &&
    Array.isArray(v.painPoints) &&
    typeof v.pacing === 'string' &&
    Array.isArray(v.keyMoments) &&
    typeof v.dialogueStyle === 'string' &&
    typeof v.callToAction === 'string' &&
    typeof v.category === 'string' &&
    typeof v.targetMarket === 'string' &&
    typeof v.targetAudienceDesc === 'string' &&
    typeof v.usageScenario === 'string' &&
    Array.isArray(v.shots) &&
    typeof v.fullNarration === 'string'
  );
}

export function normalizeVideoAnalysisStructure(raw: unknown): VideoAnalysisStructure {
  const src = isObject(raw) ? raw : {};
  const {
    hookType,
    overallStructure,
    shotCount,
    lensLanguage,
    transitionStyle,
    bgmStyle,
    sellingPoints,
    painPoints,
    pacing,
    keyMoments,
    dialogueStyle,
    callToAction,
    category,
    targetMarket,
    targetAudienceDesc,
    usageScenario,
    shots,
    fullNarration,
    asrResult,
    narrationOriginal,
    narrationChinese,
    ...rest
  } = src as Record<string, unknown>;
  const result: VideoAnalysisStructure = {
    hookType: asString(hookType),
    overallStructure: asString(overallStructure),
    shotCount: asString(shotCount),
    lensLanguage: asString(lensLanguage),
    transitionStyle: asString(transitionStyle),
    bgmStyle: asString(bgmStyle),
    sellingPoints: asStringArray(sellingPoints),
    painPoints: asStringArray(painPoints),
    pacing: asString(pacing),
    keyMoments: asStringArray(keyMoments),
    dialogueStyle: asString(dialogueStyle),
    callToAction: asString(callToAction),
    category: asString(category),
    targetMarket: asString(targetMarket),
    targetAudienceDesc: asString(targetAudienceDesc),
    usageScenario: asString(usageScenario),
    shots: normalizeAnalysisShots(shots),
    fullNarration: asString(fullNarration),
    ...rest,
  };
  const ar = normalizeAsrResult(asrResult);
  if (ar) result.asrResult = ar;
  if (narrationOriginal !== undefined && asString(narrationOriginal) !== '') {
    result.narrationOriginal = asString(narrationOriginal);
  }
  if (narrationChinese !== undefined && asString(narrationChinese) !== '') {
    result.narrationChinese = asString(narrationChinese);
  }
  return result;
}

// ============================================================
// MatchedProduct
// ============================================================

export function isMatchedProduct(v: unknown): v is MatchedProduct {
  if (!isObject(v)) return false;
  const mr = v.matchReasons;
  return (
    typeof v.productId === 'string' &&
    typeof v.productCode === 'string' &&
    typeof v.productName === 'string' &&
    typeof v.category === 'string' &&
    typeof v.thumbnail === 'string' &&
    typeof v.matchScore === 'number' &&
    isObject(mr) &&
    typeof mr.category === 'string' &&
    typeof mr.sellingPoints === 'string' &&
    typeof mr.targetAudience === 'string' &&
    typeof mr.overall === 'string'
  );
}

export function normalizeMatchedProduct(raw: unknown): MatchedProduct | null {
  const src = isObject(raw) ? raw : null;
  if (!src) return null;
  const {
    productId,
    productCode,
    productName,
    category,
    thumbnail,
    refImages,
    matchScore,
    matchReasons,
    ...rest
  } = src;
  const pid = asString(productId);
  const pcode = asString(productCode);
  const pname = asString(productName);
  if (!pid && !pcode && !pname) return null;
  const mr = isObject(matchReasons) ? matchReasons : {};
  const ri = Array.isArray(refImages)
    ? refImages.map((x: unknown) => asString(x)).filter(Boolean)
    : [];
  return {
    productId: pid,
    productCode: pcode,
    productName: pname,
    category: asString(category),
    thumbnail: asString(thumbnail),
    refImages: ri,
    matchScore: asNumber(matchScore, 0),
    matchReasons: {
      category: asString(mr.category),
      sellingPoints: asString(mr.sellingPoints),
      targetAudience: asString(mr.targetAudience),
      overall: asString(mr.overall),
    },
    ...rest,
  } as MatchedProduct;
}

export function normalizeMatchedProducts(raw: unknown): MatchedProduct[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => normalizeMatchedProduct(item))
    .filter((p): p is MatchedProduct => p !== null);
}

// ============================================================
// 统一导出
// ============================================================

export const JsonbNormalize = {
  isMasterStructure,
  normalizeMasterStructure,
  isLocalization,
  normalizeLocalization,
  isScriptShot,
  normalizeScriptShot,
  normalizeScriptShots,
  isVideoAnalysisStructure,
  normalizeVideoAnalysisStructure,
  isMatchedProduct,
  normalizeMatchedProduct,
  normalizeMatchedProducts,
};
