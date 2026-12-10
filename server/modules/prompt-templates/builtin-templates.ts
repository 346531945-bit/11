export const BUILTIN_PROMPT_TEMPLATES = [
  {
    code: 'pis_main_hero',
    scene: 'product_image_set',
    templateKey: 'main_hero',
    name: '主图首图',
    promptTemplate:
      '{{characterPrefix}}' +
      '{{productName}} 上身整体效果图，正面微侧角度，突出腰线与臀腿曲线，' +
      '自然光线，干净简约的室内场景，{{marketStyle}}，专业电商产品摄影，竖版 9:16 比例\n\n' +
      '产品描述：{{description}}\n' +
      '材质：{{material}}\n' +
      '核心结构：{{keyStructure}}',
    negativePrompt: '',
    extraNegative: '',
    isEnabled: true,
    isBuiltin: true,
    version: 1,
  },
  {
    code: 'pis_material_detail',
    scene: 'product_image_set',
    templateKey: 'material_detail',
    name: '材质细节特写',
    promptTemplate:
      '{{characterPrefix}}' +
      '{{productName}} 材质细节特写，面料纹理清晰可见，缝线工整，鱼骨结构与提臀设计近景展示，' +
      '弹力面料质感，微距摄影，{{marketStyle}}，专业产品细节图，竖版 9:16 比例\n\n' +
      '材质：{{material}}\n' +
      '核心结构：{{keyStructure}}',
    negativePrompt: '',
    extraNegative: '',
    isEnabled: true,
    isBuiltin: true,
    version: 1,
  },
  {
    code: 'pis_daily_outfit',
    scene: 'product_image_set',
    templateKey: 'daily_outfit',
    name: '日常穿搭场景',
    promptTemplate:
      '{{characterPrefix}}' +
      '{{productName}} 日常穿搭场景，模特搭配紧身裙或日常装，展示塑身衣隐形无痕、不卷边的效果，' +
      '生活化室内或街头场景，自然光线，真实感，{{marketStyle}}，竖版 9:16 比例\n\n' +
      '使用场景：{{usageScenario}}\n' +
      '产品描述：{{description}}',
    negativePrompt: '',
    extraNegative: '',
    isEnabled: true,
    isBuiltin: true,
    version: 1,
  },
  {
    code: 'pis_before_after',
    scene: 'product_image_set',
    templateKey: 'before_after',
    name: '前后对比图',
    promptTemplate:
      '{{characterPrefix}}' +
      '{{productName}} 穿着前后对比图，同一位模特同一角度，左侧穿着前腹部有赘肉，' +
      '右侧穿着后明显收腹提臀、腰线流畅，真实自然的对比效果，' +
      '{{marketStyle}}，专业产品展示，竖版 9:16 比例\n\n' +
      '效果描述：{{beforeAfter}}\n' +
      '核心卖点：{{uniqueSellingPoint}}',
    negativePrompt: '',
    extraNegative:
      'no pregnancy belly, no deformed body, no exaggerated proportions, ' +
      'same person both sides, same angle both sides',
    isEnabled: true,
    isBuiltin: true,
    version: 1,
  },
  {
    code: 'pis_selling_point',
    scene: 'product_image_set',
    templateKey: 'selling_point',
    name: '卖点功能图',
    promptTemplate:
      '{{characterPrefix}}' +
      '{{productName}} 穿着效果细节展示，多视角呈现收腹腰线、提臀曲线、透气网纱面料、' +
      '久坐不卷边的贴合状态，真实自然的穿着效果，干净简洁的背景，' +
      '{{marketStyle}}，专业产品摄影，竖版 9:16 比例\n\n' +
      '核心卖点：{{uniqueSellingPoint}}\n' +
      '颜色款式：{{colorVariants}}\n' +
      '材质：{{material}}',
    negativePrompt: '',
    extraNegative: '',
    isEnabled: true,
    isBuiltin: true,
    version: 1,
  },
];

export const GLOBAL_NEGATIVE_PROMPT =
  'text, watermark, logo, signature, caption, subtitle, label, ' +
  'blurry, low quality, low resolution, deformed, distorted, ' +
  'bad anatomy, extra limbs, deformed limbs, extra fingers, missing fingers, ' +
  'distorted face, deformed face, ugly, gross, ' +
  'nsfw, nude, suggestive';

export const PROMPT_PLACEHOLDERS = [
  'productName',
  'characterPrefix',
  'marketStyle',
  'description',
  'material',
  'keyStructure',
  'usageScenario',
  'beforeAfter',
  'uniqueSellingPoint',
  'colorVariants',
] as const;

export type PromptPlaceholder = (typeof PROMPT_PLACEHOLDERS)[number];
