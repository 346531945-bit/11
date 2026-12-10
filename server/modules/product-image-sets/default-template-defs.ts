import type { ProductImageTemplateDef } from '@shared/api.interface';

export type DefaultTemplateDef = Omit<
  ProductImageTemplateDef,
  'id' | 'createdAt' | 'updatedAt'
>;

export const DEFAULT_TEMPLATE_DEFS: DefaultTemplateDef[] = [
  {
    category: 'general',
    templateKey: 'p1_selling_hero',
    name: 'P1 卖点首图',
    purpose: '电商首图，突出核心卖点与产品主体',
    promptTemplate: `9:16 竖版电商卖点首图。
版式结构：顶部 15% 为标题主视觉区（主标题 + 副文案，文字在此区内生成）；左侧 35% 宽为细节特写双格，上下两格分别展示材质与工艺细节；右侧 65% 宽为产品主体整体展示，产品为画面绝对核心；底部 15% 为参数标签条，放 3-4 个短标签。
产品：{{productName}}（货号 {{productCode}}），关键结构 {{keyStructure}}，材质 {{material}}，整体风格 {{marketStyle}}。
核心卖点依次为 {{sellingPoint1}}、{{sellingPoint2}}、{{sellingPoint3}}。
模特：{{characterDesc}}，全身出镜，姿态自然挺拔，突出产品上身效果。
背景：浅灰纯色影棚背景，柔和主光加侧补光，高清商业摄影质感，画面干净。`,
    negativePrompt:
      'low quality, blurry, watermark, logo, deformed body, extra fingers, bad anatomy, cartoon, oversaturated',
    aspectRatio: '9:16',
    refImageStrategy: 'product_and_character',
    stickerPosition: 'top-center',
    sortOrder: 1,
    isEnabled: true,
    version: 1,
    layoutType: 'selling_hero',
    layoutRegions: [
      { x: 0, y: 0, name: 'title', type: 'text', width: 1, height: 0.15, contentHint: '主标题+副文案' },
      { x: 0, y: 0.15, name: 'detail_left', type: 'image', width: 0.35, height: 0.55, contentHint: '左侧细节特写双格' },
      { x: 0.35, y: 0.15, name: 'product_main', type: 'image', width: 0.65, height: 0.55, contentHint: '右侧产品主体' },
      { x: 0, y: 0.85, name: 'param_bar', type: 'text', width: 1, height: 0.15, contentHint: '底部参数标签条' },
    ],
    textZones: [
      { x: 0.05, y: 0.02, name: 'mainTitle', align: 'center', width: 0.9, height: 0.07, fontSize: '28px', maxChars: 12 },
      { x: 0.05, y: 0.09, name: 'subtitle', align: 'center', width: 0.9, height: 0.05, fontSize: '14px', maxChars: 30 },
      { x: 0.05, y: 0.87, name: 'paramLabels', align: 'center', width: 0.9, height: 0.1, fontSize: '12px', maxChars: 8 },
    ],
    maxTitleChars: 12,
    maxSubtitleChars: 30,
    sampleImageUrl: '/templates/general/p1-selling-point-hero.svg',
    sellingPoints: [
      { label: '卖点1', value: '核心功能' },
      { label: '卖点2', value: '材质工艺' },
      { label: '卖点3', value: '舒适体验' },
    ],
    templateGroup: 'p1',
    designPrincipleRefs: ['clear_goal', 'product_focus', 'selling_point', 'visual_hierarchy', 'color_style', 'differentiation', 'test_optimize'],
    textPolicy: {
      language: 'auto',
      maxCharsPerLine: 12,
      minFontSizeRatio: 5,
      contrast: 'dark_on_light',
      mixedLang: false,
      safeMarginPercent: 6,
    },
    abVariants: [],
    principleVersion: 1,
  },
  {
    category: 'general',
    templateKey: 'p2_feature_breakdown',
    name: 'P2 功能拆解图',
    purpose: '四宫格拆解产品功能点',
    promptTemplate: `9:16 竖版功能拆解图，2x2 四宫格布局。
版式结构：顶部 10% 为标题区；下方四等分宫格（左上、右上、左下、右下），每格上方为产品局部特写、下方为功能短标题带。
产品：{{productName}}（货号 {{productCode}}），材质 {{material}}，结构 {{keyStructure}}。
四格功能点依次对应：{{sellingPoint1}}、{{sellingPoint2}}、{{sellingPoint3}}、{{sellingPoint4}}，每格使用近景特写与微距打光突出该功能点细节。
风格 {{marketStyle}}，模特 {{characterDesc}} 局部出镜（手部或躯干），浅灰背景，四格光线与色调统一。`,
    negativePrompt:
      'low quality, blurry, watermark, logo, deformed body, extra fingers, bad anatomy, cartoon, oversaturated',
    aspectRatio: '9:16',
    refImageStrategy: 'product_only',
    stickerPosition: 'top-left',
    sortOrder: 2,
    isEnabled: true,
    version: 1,
    layoutType: 'feature_grid',
    layoutRegions: [
      { x: 0, y: 0, name: 'title', type: 'text', width: 1, height: 0.1, contentHint: '功能拆解标题' },
      { x: 0, y: 0.1, name: 'grid_1', type: 'mixed', width: 0.5, height: 0.45, contentHint: '左上卖点1' },
      { x: 0.5, y: 0.1, name: 'grid_2', type: 'mixed', width: 0.5, height: 0.45, contentHint: '右上卖点2' },
      { x: 0, y: 0.55, name: 'grid_3', type: 'mixed', width: 0.5, height: 0.45, contentHint: '左下卖点3' },
      { x: 0.5, y: 0.55, name: 'grid_4', type: 'mixed', width: 0.5, height: 0.45, contentHint: '右下卖点4' },
    ],
    textZones: [
      { x: 0.02, y: 0.2665, name: 'grid1Title', align: 'left', width: 0.46, height: 0.05, fontSize: '14px', maxChars: 8 },
      { x: 0.52, y: 0.2665, name: 'grid2Title', align: 'left', width: 0.46, height: 0.05, fontSize: '14px', maxChars: 8 },
      { x: 0.02, y: 0.7165, name: 'grid3Title', align: 'left', width: 0.46, height: 0.05, fontSize: '14px', maxChars: 8 },
      { x: 0.52, y: 0.7165, name: 'grid4Title', align: 'left', width: 0.46, height: 0.05, fontSize: '14px', maxChars: 8 },
    ],
    maxTitleChars: 8,
    maxSubtitleChars: 24,
    sampleImageUrl: '/templates/general/p2-feature-breakdown.svg',
    sellingPoints: [
      { label: '卖点1', value: '功能亮点' },
      { label: '卖点2', value: '材质升级' },
      { label: '卖点3', value: '细节设计' },
      { label: '卖点4', value: '穿着场景' },
    ],
    templateGroup: 'p2',
    designPrincipleRefs: ['clear_goal', 'product_focus', 'selling_point', 'visual_hierarchy', 'color_style', 'differentiation'],
    textPolicy: {
      language: 'auto',
      maxCharsPerLine: 8,
      minFontSizeRatio: 6,
      contrast: 'dark_on_light',
      mixedLang: false,
      safeMarginPercent: 6,
    },
    abVariants: [],
    principleVersion: 1,
  },
  {
    category: 'general',
    templateKey: 'p3_before_after',
    name: 'P3 前后对比图',
    purpose: '穿着前后对比，直观呈现效果',
    promptTemplate: `9:16 竖版穿着前后对比图。
版式结构：顶部 10% 为标题区；左侧 50% 为「穿着前」区块；右侧 50% 为「穿着后」区块；中间 4% 为竖分隔带；底部 15% 为效果总结条。
产品：{{productName}}（货号 {{productCode}}）。
同一模特 {{characterDesc}}、同一机位、同一光源、同一背景，仅靠体态变化呈现 {{beforeAfterDesc}}。左侧自然放松状态，右侧穿戴产品后呈现紧致流畅效果。真实皮肤质感，禁止夸张液化。背景浅灰，左右对比清晰。`,
    negativePrompt:
      'low quality, blurry, watermark, logo, deformed body, extra fingers, bad anatomy, cartoon, oversaturated',
    aspectRatio: '9:16',
    refImageStrategy: 'product_and_character',
    stickerPosition: 'top-left',
    sortOrder: 3,
    isEnabled: true,
    version: 1,
    layoutType: 'before_after',
    layoutRegions: [
      { x: 0, y: 0, name: 'title', type: 'text', width: 1, height: 0.1, contentHint: '前后对比标题' },
      { x: 0, y: 0.1, name: 'before', type: 'image', width: 0.5, height: 0.75, contentHint: '左侧穿着前' },
      { x: 0.48, y: 0.1, name: 'divider', type: 'graphic', width: 0.04, height: 0.75, contentHint: '中间分隔+箭头' },
      { x: 0.5, y: 0.1, name: 'after', type: 'image', width: 0.5, height: 0.75, contentHint: '右侧穿着后' },
      { x: 0, y: 0.85, name: 'summary', type: 'text', width: 1, height: 0.15, contentHint: '底部效果总结' },
    ],
    textZones: [
      { x: 0.05, y: 0.12, name: 'beforeLabel', align: 'center', width: 0.4, height: 0.06, fontSize: '14px', maxChars: 6 },
      { x: 0.55, y: 0.12, name: 'afterLabel', align: 'center', width: 0.4, height: 0.06, fontSize: '14px', maxChars: 6 },
      { x: 0.05, y: 0.87, name: 'summary', align: 'center', width: 0.9, height: 0.1, fontSize: '16px', maxChars: 24 },
    ],
    maxTitleChars: 10,
    maxSubtitleChars: 24,
    sampleImageUrl: '/templates/general/p3-before-after.svg',
    sellingPoints: [
      { label: '对比', value: '穿着前后视觉差异' },
    ],
    templateGroup: 'p3',
    designPrincipleRefs: ['clear_goal', 'product_focus', 'selling_point', 'visual_hierarchy', 'emotional_resonance', 'differentiation'],
    textPolicy: {
      language: 'auto',
      maxCharsPerLine: 6,
      minFontSizeRatio: 6,
      contrast: 'outline',
      mixedLang: false,
      safeMarginPercent: 6,
    },
    abVariants: [],
    principleVersion: 1,
  },
  {
    category: 'general',
    templateKey: 'p4_material_detail',
    name: 'P4 材质细节图',
    purpose: '微距展示材质与做工',
    promptTemplate: `9:16 竖版材质工艺细节图。
版式结构：顶部 10% 为标题区；正中 50%x50% 为产品整体主视觉；四角各一个细节说明位（左上、右上、左下、右下）；底部 10% 为补充说明条。
产品：{{productName}}（货号 {{productCode}}），材质 {{material}}，结构 {{keyStructure}}。
中心展示整体版型，四角分别用微距特写呈现：{{sellingPoint1}}、{{sellingPoint2}}、{{sellingPoint3}}、{{sellingPoint4}}，柔光加浅景深，纤维与走线细节清晰真实。
风格 {{marketStyle}}，浅灰背景，高级商业质感。`,
    negativePrompt:
      'low quality, blurry, watermark, logo, deformed body, extra fingers, bad anatomy, cartoon, oversaturated',
    aspectRatio: '9:16',
    refImageStrategy: 'product_only',
    stickerPosition: 'top-left',
    sortOrder: 4,
    isEnabled: true,
    version: 1,
    layoutType: 'material_detail',
    layoutRegions: [
      { x: 0, y: 0, name: 'title', type: 'text', width: 1, height: 0.1, contentHint: '材质细节标题' },
      { x: 0.25, y: 0.25, name: 'center', type: 'image', width: 0.5, height: 0.5, contentHint: '产品主视觉' },
      { x: 0, y: 0.1, name: 'corner_tl', type: 'text', width: 0.25, height: 0.15, contentHint: '左上细节1' },
      { x: 0.75, y: 0.1, name: 'corner_tr', type: 'text', width: 0.25, height: 0.15, contentHint: '右上细节2' },
      { x: 0, y: 0.75, name: 'corner_bl', type: 'text', width: 0.25, height: 0.15, contentHint: '左下细节3' },
      { x: 0.75, y: 0.75, name: 'corner_br', type: 'text', width: 0.25, height: 0.15, contentHint: '右下细节4' },
      { x: 0, y: 0.9, name: 'bottom', type: 'text', width: 1, height: 0.1, contentHint: '底部补充说明' },
    ],
    textZones: [
      { x: 0.03, y: 0.13, name: 'cornerTitle1', align: 'center', width: 0.19, height: 0.05, fontSize: '12px', maxChars: 6 },
      { x: 0.78, y: 0.13, name: 'cornerTitle2', align: 'center', width: 0.19, height: 0.05, fontSize: '12px', maxChars: 6 },
      { x: 0.03, y: 0.78, name: 'cornerTitle3', align: 'center', width: 0.19, height: 0.05, fontSize: '12px', maxChars: 6 },
      { x: 0.78, y: 0.78, name: 'cornerTitle4', align: 'center', width: 0.19, height: 0.05, fontSize: '12px', maxChars: 6 },
      { x: 0.05, y: 0.9, name: 'bottomNote', align: 'center', width: 0.9, height: 0.08, fontSize: '12px', maxChars: 20 },
    ],
    maxTitleChars: 12,
    maxSubtitleChars: 24,
    sampleImageUrl: '/templates/general/p4-material-detail.svg',
    sellingPoints: [
      { label: '面料', value: '织纹与弹力' },
      { label: '做工', value: '缝线与包边' },
      { label: '版型', value: '剪裁与贴合' },
      { label: '细节', value: '辅料与收边' },
    ],
    templateGroup: 'p4',
    designPrincipleRefs: ['product_focus', 'visual_hierarchy', 'color_style', 'differentiation'],
    textPolicy: {
      language: 'auto',
      maxCharsPerLine: 6,
      minFontSizeRatio: 6,
      contrast: 'dark_on_light',
      mixedLang: false,
      safeMarginPercent: 6,
    },
    abVariants: [],
    principleVersion: 1,
  },
  {
    category: 'general',
    templateKey: 'p5_scene_outfit',
    name: 'P5 场景穿搭图',
    purpose: '生活场景穿搭展示',
    promptTemplate: `9:16 竖版场景穿搭图。
版式结构：顶部 12% 为场景文案区；中部 63% 为人物全身场景主图；底部 25% 为产品信息条。
产品：{{productName}}（货号 {{productCode}}），使用场景 {{usageScenario}}，风格 {{marketStyle}}。
模特 {{characterDesc}} 以生活化姿态出镜，自然光加浅景深，背景为真实使用场景环境，画面有空气感与情绪，产品细节清晰可辨。`,
    negativePrompt:
      'low quality, blurry, watermark, logo, deformed body, extra fingers, bad anatomy, cartoon, oversaturated',
    aspectRatio: '9:16',
    refImageStrategy: 'product_and_character',
    stickerPosition: 'top-left',
    sortOrder: 5,
    isEnabled: true,
    version: 1,
    layoutType: 'scene_lifestyle',
    layoutRegions: [
      { x: 0, y: 0, name: 'sceneText', type: 'text', width: 1, height: 0.12, contentHint: '顶部场景文案' },
      { x: 0, y: 0.12, name: 'mainScene', type: 'image', width: 1, height: 0.63, contentHint: '人物场景主图' },
      { x: 0, y: 0.75, name: 'productInfo', type: 'text', width: 1, height: 0.25, contentHint: '底部产品信息' },
    ],
    textZones: [
      { x: 0.05, y: 0.02, name: 'sceneTitle', align: 'center', width: 0.9, height: 0.08, fontSize: '24px', maxChars: 12 },
      { x: 0.05, y: 0.78, name: 'productInfoText', align: 'left', width: 0.9, height: 0.15, fontSize: '13px', maxChars: 30 },
    ],
    maxTitleChars: 12,
    maxSubtitleChars: 30,
    sampleImageUrl: '/templates/general/p5-scene-outfit.svg',
    sellingPoints: [
      { label: '场景', value: '日常穿搭' },
    ],
    templateGroup: 'p5',
    designPrincipleRefs: ['clear_goal', 'product_focus', 'emotional_resonance', 'color_style', 'visual_hierarchy', 'differentiation'],
    textPolicy: {
      language: 'auto',
      maxCharsPerLine: 12,
      minFontSizeRatio: 5,
      contrast: 'outline',
      mixedLang: false,
      safeMarginPercent: 6,
    },
    abVariants: [],
    principleVersion: 1,
  },
];
