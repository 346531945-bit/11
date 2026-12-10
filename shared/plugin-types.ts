// ---- plugin:product_image_info_extraction_for_cross_border_ecommerce_1 ----
// ============================================================
// 插件 product_image_info_extraction_for_cross_border_ecommerce_1 (跨境电商产品图片信息结构化提取) 的类型定义
// 由 get_plugin_ai_json 自动生成
// ============================================================

export type ProductImageInfoExtractionForCrossBorderEcommerceOneInput = {
  /** 待提取信息的产品参考图片 */
  product_image: string[];
  /** 额外的提取要求（可选） */
  additional_extraction_requirements?: string;
};

/**
 * const input: ProductImageInfoExtractionForCrossBorderEcommerceOneInput = { product_image, additional_extraction_requirements };
 * capabilityClient.load('product_image_info_extraction_for_cross_border_ecommerce_1').call<ProductImageInfoExtractionForCrossBorderEcommerceOneOutput>('imageToJson', input)
 * 直接返回此类型，无 .data 包装，直接解构使用：
 * const { sellingPoints, sizeSpec, usageScenario, ... } = result;
 * 返回值形如：
 *   {"sellingPoints":[],"sizeSpec":"示例文本","usageScenario":"示例文本","category":"示例文本","mainView":"示例文本","howToUse":"示例文本","name":"示例文本","targetAudience":"示例文本","material":"示例文本","beforeAfter":"示例文本","painPoints":"示例文本","uniqueSellingPoint":"示例文本","colorVariants":"示例文本","keyStructure":"示例文本","hookType":"示例文本"}
 */
export type ProductImageInfoExtractionForCrossBorderEcommerceOneOutput = {
  /** 核心卖点列表，items schema: {point: string(卖点内容)} */
  sellingPoints: unknown[];
  /** 尺寸规格重量 */
  sizeSpec: string;
  /** 使用场景 */
  usageScenario: string;
  /** 产品类目 */
  category: string;
  /** 标准主视角 */
  mainView: string;
  /** 使用方式演示动作 */
  howToUse: string;
  /** 产品名称 */
  name: string;
  /** 目标人群 */
  targetAudience: string;
  /** 材质 */
  material: string;
  /** 适合的前后对比效果 */
  beforeAfter: string;
  /** 人群痛点 */
  painPoints: string;
  /** 差异化卖点 */
  uniqueSellingPoint: string;
  /** 颜色款式变体 */
  colorVariants: string;
  /** 关键结构特征 */
  keyStructure: string;
  /** 推荐钩子类型 */
  hookType: string;
};
// ---- end:product_image_info_extraction_for_cross_border_ecommerce_1 ----

// ---- plugin:cross_border_ecommerce_short_video_script_generation_1 ----
// ============================================================
// 插件 cross_border_ecommerce_short_video_script_generation_1 (跨境电商短视频脚本结构化生成) 的类型定义
// 由 get_plugin_ai_json 自动生成
// ============================================================

export type CrossBorderEcommerceShortVideoScriptGenerationOneInput = {
  /** 产品详细信息，包括产品名称、功能、卖点、目标受众、价格、使用场景等 */
  product_info: string;
  /** 目标市场地区（如欧美、东南亚、中东等） */
  target_market: string;
  /** 视频期望时长（如15秒、30秒、60秒等） */
  video_duration: string;
  /** 额外的脚本生成要求（可选） */
  additional_requirements?: string;
};

/**
 * const input: CrossBorderEcommerceShortVideoScriptGenerationOneInput = { product_info, target_market, video_duration, ... };
 * capabilityClient.load('cross_border_ecommerce_short_video_script_generation_1').call<CrossBorderEcommerceShortVideoScriptGenerationOneOutput>('textToJson', input)
 * 直接返回此类型，无 .data 包装，直接解构使用：
 * const { environmentLighting, transitionStyle, bgmStyle, ... } = result;
 * 返回值形如：
 *   {"environmentLighting":"示例文本","transitionStyle":"示例文本","bgmStyle":"示例文本","sceneStyle":"示例文本","subtitleStyle":"示例文本","characterOutfit":"示例文本","characterMakeup":"示例文本","characterExpression":"示例文本","hookType":"示例文本","shotCount":"示例文本","lensLanguage":"示例文本","characterRole":"示例文本","environmentShootingStyle":"示例文本","negativePrompts":[],"overallStructure":"示例文本","narrationLanguage":"示例文本","characterSetting":"示例文本","speechRate":"示例文本","characterAge":"示例文本","environmentScene":"示例文本","shots":[],"voiceTimbre":"示例文本","characterFigure":"示例文本","characterTags":"示例文本","beforeAfter":"示例文本","fullNarration":"示例文本"}
 */
export type CrossBorderEcommerceShortVideoScriptGenerationOneOutput = {
  /** 环境灯光要求 */
  environmentLighting: string;
  /** 转场风格 */
  transitionStyle: string;
  /** 背景音乐风格 */
  bgmStyle: string;
  /** 整体场景风格 */
  sceneStyle: string;
  /** 字幕风格 */
  subtitleStyle: string;
  /** 人物服装搭配 */
  characterOutfit: string;
  /** 人物妆容设定 */
  characterMakeup: string;
  /** 人物表情要求 */
  characterExpression: string;
  /** 视频开头钩子类型（如问题式、福利式、场景式等） */
  hookType: string;
  /** 分镜总数量 */
  shotCount: string;
  /** 镜头语言说明 */
  lensLanguage: string;
  /** 人物角色定位 */
  characterRole: string;
  /** 环境拍摄风格 */
  environmentShootingStyle: string;
  /** 拍摄和制作时需要避免的内容列表 */
  negativePrompts: unknown[];
  /** 视频整体结构说明 */
  overallStructure: string;
  /** 旁白语言类型 */
  narrationLanguage: string;
  /** 人物整体设定 */
  characterSetting: string;
  /** 配音语速 */
  speechRate: string;
  /** 人物年龄设定 */
  characterAge: string;
  /** 环境场景描述 */
  environmentScene: string;
  /** 分镜列表，items schema: {shotNo: string(分镜序号), duration: string(时长), shotType: string(镜头类型), description: string(画面描述), dialogueOriginal: string(原版对话), dialogueChinese: string(中文翻译对话), subtitle: string(字幕内容)} */
  shots: unknown[];
  /** 配音音色要求 */
  voiceTimbre: string;
  /** 人物身材特征 */
  characterFigure: string;
  /** 人物标签（如时尚达人、普通消费者等） */
  characterTags: string;
  /** 产品使用前后对比说明 */
  beforeAfter: string;
  /** 完整旁白文本 */
  fullNarration: string;
};
// ---- end:cross_border_ecommerce_short_video_script_generation_1 ----