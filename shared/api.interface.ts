/* 前后端共享的类型写在这里 */

// ===== 市场 / 多语言 =====

export const MARKETS = ['cn', 'vn', 'th', 'id', 'en'] as const;
export type Market = (typeof MARKETS)[number];
export const isMarket = (v: string): v is Market =>
  (MARKETS as readonly string[]).includes(v);
export const MARKET_LABELS: Record<Market, string> = {
  cn: '中国',
  vn: '越南',
  th: '泰国',
  id: '印尼',
  en: '全球（英语）',
};
export const MARKET_LANGUAGES: Record<Market, string> = {
  cn: '中文',
  vn: '越南语',
  th: '泰语',
  id: '印尼语',
  en: '英语',
};
export const MARKET_NATIONALITIES: Record<Market, string> = {
  cn: '中国',
  vn: '越南',
  th: '泰国',
  id: '印度尼西亚',
  en: '英语国家',
};
export const MARKET_CURRENCIES: Record<Market, string> = {
  cn: '¥',
  vn: '₫',
  th: '฿',
  id: 'Rp',
  en: '$',
};
// ===== 人物国家 =====

export const COUNTRIES = ['vn', 'th', 'id', 'cn', 'en'] as const;
export type Country = (typeof COUNTRIES)[number];
export const isCountry = (v: string): v is Country =>
  (COUNTRIES as readonly string[]).includes(v);
export const COUNTRY_LABELS: Record<Country, string> = {
  vn: '越南',
  th: '泰国',
  id: '印尼',
  cn: '中国',
  en: '英语',
};

export const MARKET_TTS_LANGUAGES: Record<Market, string> = {
  cn: 'zh',
  vn: 'vi',
  th: 'th',
  id: 'id',
  en: 'en',
};

export const LANGUAGE_CODES = ['zh', 'vi', 'th', 'id', 'en'] as const;
export type LanguageCode = (typeof LANGUAGE_CODES)[number];
export const isLanguageCode = (v: string): v is LanguageCode =>
  (LANGUAGE_CODES as readonly string[]).includes(v);

const LANGUAGE_NAME_TO_CODE: Record<string, string> = {
  '中文': 'zh',
  '越南语': 'vi',
  '泰语': 'th',
  '印尼语': 'id',
  '英语': 'en',
};

export function normalizeLanguageCode(
  lang?: string | null,
  fallback: string = MARKET_TTS_LANGUAGES[DEFAULT_MARKET],
): string {
  if (!lang) return fallback;
  const trimmed = lang.trim();
  if (isLanguageCode(trimmed)) return trimmed;
  return LANGUAGE_NAME_TO_CODE[trimmed] ?? fallback;
}
// ===== 素材校验常量 =====

export const REFERENCE_IMAGE_MAX_COUNT = 9;
export const REFERENCE_VIDEO_MAX_COUNT = 2;
export const REFERENCE_IMAGE_MAX_SIZE_MB = 10;
export const REFERENCE_VIDEO_MAX_SIZE_MB = 100;
export const REFERENCE_IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'gif'] as const;
export type ReferenceImageExtension = (typeof REFERENCE_IMAGE_EXTENSIONS)[number];
export const REFERENCE_VIDEO_EXTENSIONS = ['mp4', 'mov', 'webm'] as const;
export type ReferenceVideoExtension = (typeof REFERENCE_VIDEO_EXTENSIONS)[number];

export const DEFAULT_MARKET: Market = 'vn';
export function resolveMarket(raw?: string | null): Market {
  return isMarket(raw ?? '') ? (raw as Market) : DEFAULT_MARKET;
}

// ===== 状态/类型固定取值 =====

export const VIDEO_TASK_SOURCES = ['production', 'hook_test', 'zhiying_playground'] as const;
export type VideoTaskSource = (typeof VIDEO_TASK_SOURCES)[number];
export const isVideoTaskSource = (v: string): v is VideoTaskSource =>
  (VIDEO_TASK_SOURCES as readonly string[]).includes(v);
export const VIDEO_TASK_SOURCE_LABELS: Record<VideoTaskSource, string> = {
  production: '制作视频',
  hook_test: '开头脚本测试',
  zhiying_playground: '智颖AI视频',
};

export const SCRIPT_SOURCES = ['manual', 'ai', 'competitor', 'creative_tracking', 'ai_fission'] as const;
export type ScriptSource = (typeof SCRIPT_SOURCES)[number];
export const isScriptSource = (v: string): v is ScriptSource =>
  (SCRIPT_SOURCES as readonly string[]).includes(v);
export const SCRIPT_SOURCE_LABELS: Record<ScriptSource, string> = {
  manual: '人工上传',
  ai: 'AI生成',
  competitor: '爆款复刻',
  creative_tracking: '创意采集',
  ai_fission: 'AI裂变',
};

export const SCRIPT_QUALITIES = ['普通', '优质'] as const;
export type ScriptQuality = (typeof SCRIPT_QUALITIES)[number];
export const isScriptQuality = (v: string): v is ScriptQuality =>
  (SCRIPT_QUALITIES as readonly string[]).includes(v);
export const SCRIPT_QUALITY_LABELS: Record<ScriptQuality, string> = {
  '普通': '普通',
  '优质': '优质',
};

export const SCRIPT_STATUSES = ['draft', 'generating', 'completed', 'error', 'produced'] as const;
export type ScriptStatus = (typeof SCRIPT_STATUSES)[number];
export const isScriptStatus = (v: string): v is ScriptStatus =>
  (SCRIPT_STATUSES as readonly string[]).includes(v);
export const SCRIPT_STATUS_LABELS: Record<ScriptStatus, string> = {
  draft: '草稿',
  generating: '生成中',
  completed: '已完成',
  error: '失败',
  produced: '已投产',
};

export const CHARACTER_SOURCES = ['manual', 'ai_generated'] as const;
export type CharacterSource = (typeof CHARACTER_SOURCES)[number];
export const isCharacterSource = (v: string): v is CharacterSource =>
  (CHARACTER_SOURCES as readonly string[]).includes(v);
export const CHARACTER_SOURCE_LABELS: Record<CharacterSource, string> = {
  manual: '人工上传',
  ai_generated: 'AI自动生成',
};

export const ERROR_TYPES = [
  'product_structure',
  'character_deformity',
  'scene_mismatch',
  'action_unreasonable',
  'ai_call_failure',
  'content_safety',
  'timeout',
  'model_unavailable',
  'quality_issue',
  'frontend_runtime',
] as const;
export type ErrorType = (typeof ERROR_TYPES)[number];
export const ERROR_TYPE_LABELS: Record<ErrorType, string> = {
  product_structure: '产品结构',
  character_deformity: '人物畸形',
  scene_mismatch: '场景不符',
  action_unreasonable: '动作不合理',
  ai_call_failure: 'API调用失败',
  content_safety: '内容安全拦截',
  timeout: '请求超时',
  model_unavailable: '模型不可用',
  quality_issue: '质量问题',
  frontend_runtime: '前端运行时',
};

export const SKILL_STATUSES = ['connected', 'pending', 'builtin'] as const;
export type SkillStatus = (typeof SKILL_STATUSES)[number];
export const SKILL_STATUS_LABELS: Record<SkillStatus, string> = {
  connected: '已接入',
  pending: '待接入',
  builtin: '规则内置',
};

export const API_CONFIG_STATUSES = [
  'primary',
  'connected',
  'disconnected',
  'unconfigured',
] as const;
export type ApiConfigStatus = (typeof API_CONFIG_STATUSES)[number];
export const API_CONFIG_STATUS_LABELS: Record<ApiConfigStatus, string> = {
  primary: '推荐主用',
  connected: '已连接',
  disconnected: '未连接',
  unconfigured: '未配置',
};

export const AI_TASK_TYPES = [
  'script_generation',
  'product_extract',
  'video_understanding',
  'audio_transcription',
  'speech_synthesis',
  'image_generation',
  'video_generation',
  'video_editing',
  'consistency_check',
  'quick_video_generation',
  'hook_test_video_generation',
  'text_character_profile',
  'text_script_generate',
  'text_script_from_product',
  'text_script_translate_zh',
  'text_script_translate_vi',
  'text_script_enrich_vi',
  'text_script_category_fit',
  'text_script_publish_copy',
  'text_hook_understand',
  'text_hook_brainwriting',
  'text_hook_scoring',
  'text_video_structure_text',
  'text_viral_script_generate',
  'text_viral_custom_prompt',
  'text_creative_tracking_analysis',
  'text_cover_title',
  'text_product_selling_copy',
  'vision_consistency_image',
  'vision_consistency_video',
  'vision_hook_image_review',
  'image_character_photo',
  'image_character_three_view',
  'image_storyboard',
  'image_hook_test',
  'image_product_set',
  'image_cover_image',
  'video_understanding_script_library',
  'video_understanding_viral_recreation',
  'video_understanding_creative_tracking',
  'asr_script_library',
  'asr_viral_recreation',
  'asr_creative_tracking',
  'tts_script',
  'video_generation_storyboard',
  'video_generation_viral_recreation',
  'vision_product_extract',
  'text_product_fill_info',
  'text_video_model_test_generate',
  'text_agent_intent',
] as const;
export type AiTaskType = (typeof AI_TASK_TYPES)[number];
export const isAiTaskType = (v: string): v is AiTaskType =>
  (AI_TASK_TYPES as readonly string[]).includes(v);
export const AI_TASK_TYPE_LABELS: Record<AiTaskType, string> = {
  script_generation: '文本脚本生成',
  product_extract: '视觉理解（产品提炼）',
  video_understanding: '视频理解',
  audio_transcription: '音频转写/口播提取',
  speech_synthesis: '语音合成/多语言配音',
  image_generation: '图片生成',
  video_generation: '视频生成',
  video_editing: '视频剪辑',
  consistency_check: '一致性自查',
  quick_video_generation: '快速视频生成',
  hook_test_video_generation: '脚本测试视频生成',
  text_character_profile: '人物建档·生成人物画像',
  text_script_generate: '脚本库·AI生成脚本',
  text_script_from_product: '脚本库·从产品/爆款复刻生成脚本',
  text_script_translate_zh: '脚本库·补中文翻译',
  text_script_translate_vi: '脚本库·批量越南语翻译',
  text_script_enrich_vi: '脚本库·补全越南语口播/镜头',
  text_script_category_fit: '脚本库·类目适配打分',
  text_script_publish_copy: '脚本库·生成发布文案',
  text_hook_understand: '开头脚本测试·理解任务产品',
  text_hook_brainwriting: '开头脚本测试·构思开头变体',
  text_hook_scoring: '开头脚本测试·自我评分排序',
  text_video_structure_text: '视频分析·纯文本结构降级分析',
  text_viral_script_generate: '爆款复刻·生成同款脚本',
  text_viral_custom_prompt: '爆款复刻·自定义Prompt生成',
  text_creative_tracking_analysis: '创意采集·ASR文本结构拆解',
  text_cover_title: '成片封面·生成标题',
  text_product_selling_copy: '产品套图·生成卖点文案',
  vision_consistency_image: '一致性检查·分镜图级',
  vision_consistency_video: '一致性检查·分镜视频级',
  vision_hook_image_review: '开头脚本测试·图像一致性自查',
  image_character_photo: '人物·定妆照生成',
  image_character_three_view: '人物·三视图生成',
  image_storyboard: '分镜图生成',
  image_hook_test: '开头脚本测试·开头画面图',
  image_product_set: '产品套图·图片生成',
  image_cover_image: '成片封面·封面图生成',
  video_understanding_script_library: '脚本库·视频创意结构分析',
  video_understanding_viral_recreation: '爆款复刻·视频结构拆解',
  video_understanding_creative_tracking: '创意采集·视频结构拆解',
  asr_script_library: '脚本库·视频ASR转写',
  asr_viral_recreation: '爆款复刻·ASR转写',
  asr_creative_tracking: '创意采集·ASR转写',
  tts_script: '脚本配音（多语言TTS）',
  video_generation_storyboard: '向导·分镜视频生成',
  video_generation_viral_recreation: '爆款复刻·一键出片',
  vision_product_extract: '产品库·产品信息提炼',
  text_product_fill_info: '产品库·产品信息补全',
  text_video_model_test_generate: '视频模型测试·批量生成脚本',
  text_agent_intent: 'AI指令台·意图解析',
};

export const AI_TASK_CAPABILITY_MAP: Record<AiTaskType, ModelCapability> = {
  script_generation: 'text',
  product_extract: 'vision',
  video_understanding: 'video_understanding',
  audio_transcription: 'asr',
  speech_synthesis: 'tts',
  image_generation: 'image_generation',
  consistency_check: 'vision',
  video_generation: 'video_generation',
  video_editing: 'video_generation',
  quick_video_generation: 'video_generation',
  hook_test_video_generation: 'video_generation',
  text_character_profile: 'text',
  text_script_generate: 'text',
  text_script_from_product: 'text',
  text_script_translate_zh: 'text',
  text_script_translate_vi: 'text',
  text_script_enrich_vi: 'text',
  text_script_category_fit: 'text',
  text_script_publish_copy: 'text',
  text_hook_understand: 'text',
  text_hook_brainwriting: 'text',
  text_hook_scoring: 'text',
  text_video_structure_text: 'text',
  text_viral_script_generate: 'text',
  text_viral_custom_prompt: 'text',
  text_creative_tracking_analysis: 'text',
  text_cover_title: 'text',
  text_product_selling_copy: 'text',
  vision_consistency_image: 'vision',
  vision_consistency_video: 'vision',
  vision_hook_image_review: 'vision',
  image_character_photo: 'image_generation',
  image_character_three_view: 'image_generation',
  image_storyboard: 'image_generation',
  image_hook_test: 'image_generation',
  image_product_set: 'image_generation',
  image_cover_image: 'image_generation',
  video_understanding_script_library: 'vision',
  video_understanding_viral_recreation: 'vision',
  video_understanding_creative_tracking: 'vision',
  asr_script_library: 'asr',
  asr_viral_recreation: 'asr',
  asr_creative_tracking: 'asr',
  tts_script: 'tts',
  video_generation_storyboard: 'video_generation',
  video_generation_viral_recreation: 'video_generation',
  vision_product_extract: 'vision',
  text_product_fill_info: 'text',
  text_video_model_test_generate: 'text',
  text_agent_intent: 'text',
};

export const AI_TASK_TYPE_FALLBACK_MAP: Partial<Record<AiTaskType, AiTaskType>> = {
  text_character_profile: 'script_generation',
  text_script_generate: 'script_generation',
  text_script_from_product: 'script_generation',
  text_script_translate_zh: 'script_generation',
  text_script_translate_vi: 'script_generation',
  text_script_enrich_vi: 'script_generation',
  text_script_category_fit: 'script_generation',
  text_script_publish_copy: 'script_generation',
  text_hook_understand: 'script_generation',
  text_hook_brainwriting: 'script_generation',
  text_hook_scoring: 'script_generation',
  text_video_structure_text: 'script_generation',
  text_viral_script_generate: 'script_generation',
  text_viral_custom_prompt: 'script_generation',
  text_creative_tracking_analysis: 'script_generation',
  text_cover_title: 'script_generation',
  text_product_selling_copy: 'script_generation',
  vision_consistency_image: 'consistency_check',
  vision_consistency_video: 'consistency_check',
  vision_hook_image_review: 'product_extract',
  image_character_photo: 'image_generation',
  image_character_three_view: 'image_generation',
  image_storyboard: 'image_generation',
  image_hook_test: 'image_generation',
  image_product_set: 'image_generation',
  image_cover_image: 'image_generation',
  video_understanding_script_library: 'video_understanding',
  video_understanding_viral_recreation: 'video_understanding',
  video_understanding_creative_tracking: 'video_understanding',
  asr_script_library: 'audio_transcription',
  asr_viral_recreation: 'audio_transcription',
  asr_creative_tracking: 'audio_transcription',
  tts_script: 'speech_synthesis',
  video_generation_storyboard: 'video_generation',
  video_generation_viral_recreation: 'video_generation',
  vision_product_extract: 'product_extract',
  text_product_fill_info: 'script_generation',
  text_video_model_test_generate: 'script_generation',
};

export const AI_TASK_TYPE_GROUPS: Array<{
  groupKey: string;
  groupLabel: string;
  description?: string;
  taskTypes: AiTaskType[];
}> = [
  {
    groupKey: 'script_library',
    groupLabel: '脚本库',
    description: '脚本生成、翻译、发布文案等',
    taskTypes: [
      'text_script_generate',
      'text_script_from_product',
      'text_script_translate_zh',
      'text_script_translate_vi',
      'text_script_enrich_vi',
      'text_script_category_fit',
      'text_script_publish_copy',
      'image_storyboard',
      'tts_script',
      'asr_script_library',
      'video_understanding_script_library',
    ],
  },
  {
    groupKey: 'hook_test',
    groupLabel: '开头脚本测试',
    description: '开头钩子变体生成、评分、图片自查、视频生成',
    taskTypes: [
      'text_hook_understand',
      'text_hook_brainwriting',
      'text_hook_scoring',
      'image_hook_test',
      'vision_hook_image_review',
      'hook_test_video_generation',
    ],
  },
  {
    groupKey: 'viral_recreation',
    groupLabel: '爆款复刻',
    description: '上传视频→分析→生成脚本→一键出片',
    taskTypes: [
      'asr_viral_recreation',
      'video_understanding_viral_recreation',
      'text_video_structure_text',
      'text_viral_script_generate',
      'text_viral_custom_prompt',
      'video_generation_viral_recreation',
    ],
  },
  {
    groupKey: 'creative_tracking',
    groupLabel: '创意采集',
    description: '博主视频创意拆解与脚本生成',
    taskTypes: [
      'asr_creative_tracking',
      'video_understanding_creative_tracking',
      'text_creative_tracking_analysis',
    ],
  },
  {
    groupKey: 'characters',
    groupLabel: '人物形象库',
    description: '人物定妆照与三视图生成',
    taskTypes: [
      'text_character_profile',
      'image_character_photo',
      'image_character_three_view',
    ],
  },
  {
    groupKey: 'product_library',
    groupLabel: '产品库',
    description: '产品信息提炼与补全',
    taskTypes: [
      'vision_product_extract',
      'text_product_fill_info',
    ],
  },
  {
    groupKey: 'product_image_sets',
    groupLabel: '产品套图',
    description: '电商主图/详情图/卖点图批量生成',
    taskTypes: [
      'text_product_selling_copy',
      'image_product_set',
    ],
  },
  {
    groupKey: 'consistency_check',
    groupLabel: '一致性检查',
    description: '分镜图级与视频级四维一致性自查',
    taskTypes: [
      'vision_consistency_image',
      'vision_consistency_video',
    ],
  },
  {
    groupKey: 'video_generation',
    groupLabel: '视频生成',
    description: '向导分镜视频、成片封面、本地剪辑',
    taskTypes: [
      'video_generation_storyboard',
      'text_cover_title',
      'image_cover_image',
      'video_editing',
    ],
  },
  {
    groupKey: 'shared_legacy',
    groupLabel: '共享兜底（旧）',
    description: '细粒度绑定缺失时自动回退的共享绑定，建议直接配置细粒度项',
    taskTypes: [
      'script_generation',
      'product_extract',
      'video_understanding',
      'audio_transcription',
      'speech_synthesis',
      'image_generation',
      'video_generation',
      'consistency_check',
      'quick_video_generation',
    ],
  },
];

function getAllGroupedTaskTypes(): AiTaskType[] {
  const seen = new Set<AiTaskType>();
  const result: AiTaskType[] = [];
  for (const g of AI_TASK_TYPE_GROUPS) {
    for (const t of g.taskTypes) {
      if (!seen.has(t)) {
        seen.add(t);
        result.push(t);
      }
    }
  }
  return result;
}
export const ALL_GROUPED_TASK_TYPES = getAllGroupedTaskTypes();

// ===== 模型配置页导航分组（数据驱动） =====
//
// 扩展约定：
// 1. 顺序严格与 Layout.tsx 左侧导航从上到下保持一致（含一级分组、二级页面）。
// 2. 只列 A 类（真实业务调用点）taskType；B 类（共享兜底 fallback 目标）和
//    C 类（已废弃 DEPRECATED_TASK_TYPES）放在页面底部「未使用绑定」区，不进此表。
// 3. 同一二级页面内的 taskType 按用户操作流程排序（生成 → 翻译 → 富集 → 检查 → 出片 …）。
// 4. actionLabel 为三级描述（6-12 字），描述该调用点在页面里的具体 AI 环节。
// 5. 新增页面或调用点时，按导航位置插入一条即可，页面完全由本表驱动渲染。

export interface NavModelConfigTaskItem {
  taskType: AiTaskType;
  actionLabel: string;
  entryAction: string;
}

export interface NavModelConfigGroup {
  navGroupLabel: string;
  navPagePath: string;
  navPageLabel: string;
  taskTypes: NavModelConfigTaskItem[];
}

export const NAV_MODEL_CONFIG_GROUPS: NavModelConfigGroup[] = [
  {
    navGroupLabel: '产品库',
    navPagePath: '/products',
    navPageLabel: '产品库',
    taskTypes: [
      { taskType: 'vision_product_extract', actionLabel: '视觉提取产品信息', entryAction: '上传主图建品' },
      { taskType: 'text_product_fill_info', actionLabel: 'AI补全产品信息', entryAction: '新建/编辑产品' },
    ],
  },
  {
    navGroupLabel: '脚本库',
    navPagePath: '/scripts',
    navPageLabel: '脚本库',
    taskTypes: [
      { taskType: 'text_script_generate', actionLabel: 'AI生成脚本', entryAction: '脚本列表新建' },
      { taskType: 'text_script_from_product', actionLabel: '从产品/爆款生成', entryAction: '按产品批量生成' },
      { taskType: 'text_script_translate_zh', actionLabel: '补中文翻译', entryAction: '脚本详情本地化' },
      { taskType: 'text_script_translate_vi', actionLabel: '越南语翻译', entryAction: '脚本详情本地化' },
      { taskType: 'text_script_enrich_vi', actionLabel: '补全越语口播镜头', entryAction: '脚本详情本地化' },
      { taskType: 'text_script_category_fit', actionLabel: '类目适配打分', entryAction: '脚本详情质量检测' },
      { taskType: 'text_script_publish_copy', actionLabel: '生成发布文案', entryAction: '脚本详情发布' },
      { taskType: 'image_storyboard', actionLabel: '分镜图生成', entryAction: '脚本详情分镜' },
      { taskType: 'tts_script', actionLabel: 'TTS多语言配音', entryAction: '脚本详情配音' },
      { taskType: 'video_understanding_script_library', actionLabel: '视频创意结构分析', entryAction: '上传参考视频' },
      { taskType: 'asr_script_library', actionLabel: '爆款视频ASR转写', entryAction: '上传参考视频' },
    ],
  },
  {
    navGroupLabel: '人物形象库',
    navPagePath: '/characters',
    navPageLabel: '人物形象库',
    taskTypes: [
      { taskType: 'text_character_profile', actionLabel: '自动建档-人物画像', entryAction: '跳过人物自动建档' },
      { taskType: 'image_character_photo', actionLabel: '自动建档-定妆照', entryAction: '跳过人物自动建档' },
      { taskType: 'image_character_three_view', actionLabel: 'AI生成三视图', entryAction: '新建人物' },
    ],
  },
  {
    navGroupLabel: 'AI视频剪辑',
    navPagePath: '/flow',
    navPageLabel: '制作视频',
    taskTypes: [
      { taskType: 'video_generation_storyboard', actionLabel: '分镜视频生成', entryAction: '制作视频向导' },
      { taskType: 'vision_consistency_image', actionLabel: '分镜图一致性检查', entryAction: '制作视频向导' },
      { taskType: 'vision_consistency_video', actionLabel: '视频级一致性检查', entryAction: '制作视频向导' },
    ],
  },
  {
    navGroupLabel: 'AI视频剪辑',
    navPagePath: '/final-videos',
    navPageLabel: '成片管理',
    taskTypes: [
      { taskType: 'text_cover_title', actionLabel: '生成封面标题', entryAction: '成片封面生成' },
      { taskType: 'image_cover_image', actionLabel: '生成封面图', entryAction: '成片封面生成' },
    ],
  },
  {
    navGroupLabel: 'AI工具箱',
    navPagePath: '/hook-tests',
    navPageLabel: '脚本测试',
    taskTypes: [
      { taskType: 'text_hook_understand', actionLabel: '理解任务与产品', entryAction: '开头脚本测试' },
      { taskType: 'text_hook_brainwriting', actionLabel: '构思开头变体', entryAction: '开头脚本测试' },
      { taskType: 'text_hook_scoring', actionLabel: '自我评分排序', entryAction: '开头脚本测试' },
      { taskType: 'image_hook_test', actionLabel: '生成开头画面图', entryAction: '开头脚本测试' },
      { taskType: 'vision_hook_image_review', actionLabel: '视觉一致性自查', entryAction: '开头脚本测试' },
      { taskType: 'hook_test_video_generation', actionLabel: '确认出片生成视频', entryAction: '开头脚本测试' },
    ],
  },
  {
    navGroupLabel: 'AI工具箱',
    navPagePath: '/viral-recreation',
    navPageLabel: '爆款复刻',
    taskTypes: [
      { taskType: 'asr_viral_recreation', actionLabel: 'ASR转写', entryAction: '爆款复刻分析' },
      { taskType: 'video_understanding_viral_recreation', actionLabel: '视频结构拆解', entryAction: '爆款复刻分析' },
      { taskType: 'text_video_structure_text', actionLabel: '纯文本结构分析', entryAction: '爆款复刻分析' },
      { taskType: 'text_viral_script_generate', actionLabel: '生成同款脚本', entryAction: '爆款复刻出片' },
      { taskType: 'text_viral_custom_prompt', actionLabel: '自定义Prompt生成', entryAction: '爆款复刻出片' },
      { taskType: 'video_generation_viral_recreation', actionLabel: '一键出片', entryAction: '爆款复刻出片' },
    ],
  },
  {
    navGroupLabel: 'AI工具箱',
    navPagePath: '/creative-tracking',
    navPageLabel: '创意采集',
    taskTypes: [
      { taskType: 'asr_creative_tracking', actionLabel: 'ASR转写', entryAction: '创意采集分析' },
      { taskType: 'video_understanding_creative_tracking', actionLabel: '视频结构拆解', entryAction: '创意采集分析' },
      { taskType: 'text_creative_tracking_analysis', actionLabel: '文本结构分析', entryAction: '创意采集分析' },
    ],
  },
  {
    navGroupLabel: 'AI工具箱',
    navPagePath: '/product-image-sets',
    navPageLabel: '产品套图生成',
    taskTypes: [
      { taskType: 'text_product_selling_copy', actionLabel: '卖点文案生成', entryAction: '产品套图生成' },
      { taskType: 'image_product_set', actionLabel: '产品宣传图生成', entryAction: '产品套图生成' },
    ],
  },
];

/** 已废弃（C 类）taskType，不再有真实调用点，仅保留兼容历史数据 */
export const DEPRECATED_TASK_TYPES: AiTaskType[] = [
  'video_editing',
  'text_video_model_test_generate',
] as const;
export const isDeprecatedTaskType = (v: string): v is (typeof DEPRECATED_TASK_TYPES)[number] =>
  (DEPRECATED_TASK_TYPES as readonly string[]).includes(v);

export const LOCAL_RENDER_TASKS: AiTaskType[] = ['video_editing'] as const;
export const isLocalRenderTask = (v: AiTaskType): boolean =>
  (LOCAL_RENDER_TASKS as readonly AiTaskType[]).includes(v);
export const LOCAL_RENDER_DESCRIPTIONS: Record<string, string> = {
  video_editing:
    '本地渲染（Remotion + FFmpeg），负责片段拼接、字幕压制、BGM 混排、转场特效，无需调用外部 AI 模型',
};

export const AI_PROVIDERS = ['provider_a', 'provider_b'] as const;
export type AiProvider = (typeof AI_PROVIDERS)[number];
export const AI_PROVIDER_LABELS: Record<AiProvider, string> = {
  provider_a: '智颖AI（视频专线）',
  provider_b: '智增增（文本/图片/视觉）',
};

export const AUTH_TYPES = ['bearer', 'custom_header', 'none'] as const;
export type AuthType = (typeof AUTH_TYPES)[number];
export const AUTH_TYPE_LABELS: Record<AuthType, string> = {
  bearer: 'Bearer Token',
  custom_header: '自定义 Header',
  none: '无鉴权',
};

export const MODEL_SOURCES = ['auto', 'custom'] as const;
export type ModelSource = (typeof MODEL_SOURCES)[number];
export const MODEL_SOURCE_LABELS: Record<ModelSource, string> = {
  auto: '自动拉取 /models',
  custom: '手动填写模型',
};

export interface CustomModel {
  modelId: string;
  displayName?: string;
  capability: ModelCapability;
  capabilityTypes?: ModelCapability[];
  vendor?: string;
  billingUnit?: BillingUnit;
  status?: 'active' | 'inactive' | 'offline' | 'unavailable';
  currency?: 'POINTS' | 'CNY' | 'USD';
  inputPrice?: number | null;
  outputPrice?: number | null;
}

export interface ModelSyncResult {
  total: number;
  added: number;
  removed: number;
  unchanged: number;
  syncedAt: string;
}


export interface FallbackProviderBinding {
  providerId: string;
  model: string;
  priority: number;
  providerName?: string;
}

export interface TaskBinding {
  id: string;
  taskType: AiTaskType;
  primaryProviderId: string;
  primaryModel: string;
  fallbackProviders: FallbackProviderBinding[];
  isEnabled: boolean;
  primaryProviderName?: string;
  resolvedFromFallback?: AiTaskType;
  createdAt: string;
  updatedAt: string;
}

export interface UpdateTaskBindingRequest {
  primaryProviderId?: string;
  primaryModel?: string;
  fallbackProviders?: FallbackProviderBinding[];
  isEnabled?: boolean;
}


// ===== 业务对象 =====



export interface Product {
  id: string;
  code: string;
  name: string;
  category: string;
  sellingPoints: string[];
  targetAudience: string;
  painPoints: string;
  uniqueSellingPoint: string;
  material: string;
  sizeSpec: string;
  recommendedScene: string;
  howToUse: string;
  hookType: string;
  negativeConstraints: string;
  refImages: string[];
  styleTags: string[];
  shortVideoScore: number;
  visualImpactScore: number;
  cost: number;
  functionDesc: string;
  extractStatus: 'pending' | 'success' | 'failed' | 'partial';
  extractErrorMsg: string;
  // 预留字段，暂未使用
  description: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateProductRequest {
  code: string;
  name: string;
  category?: string;
  sellingPoints: string[];
  targetAudience: string;
  painPoints?: string;
  uniqueSellingPoint?: string;
  material?: string;
  sizeSpec?: string;
  recommendedScene?: string;
  // 预留字段，暂未使用
  description?: string;
  refImages: string[];
  howToUse?: string;
  hookType?: string;
  negativeConstraints?: string;
  styleTags?: string[];
  shortVideoScore?: number;
  visualImpactScore?: number;
  cost?: number;
  functionDesc?: string;
}

export interface UpdateProductRequest {
  code?: string;
  name?: string;
  category?: string;
  sellingPoints?: string[];
  targetAudience?: string;
  painPoints?: string;
  uniqueSellingPoint?: string;
  material?: string;
  sizeSpec?: string;
  recommendedScene?: string;
  // 预留字段，暂未使用
  description?: string;
  refImages?: string[];
  howToUse?: string;
  hookType?: string;
  negativeConstraints?: string;
  styleTags?: string[];
  shortVideoScore?: number;
  visualImpactScore?: number;
  cost?: number;
  functionDesc?: string;
  extractStatus?: 'pending' | 'success' | 'failed' | 'partial';
  extractErrorMsg?: string;
}



// ===== 产品批量导入 =====

export interface BulkImportResult {
  importId: string;
  status: 'parsing' | 'importing' | 'completed' | 'failed';
  totalSku: number;
  totalImages: number;
  successCount: number;
  failCount: number;
  pendingExtractCount: number;
  items: Array<{
    code: string;
    productId?: string;
    status: 'created' | 'failed' | 'skipped';
    imageCount: number;
    transferredCount: number;
    extractStatus: 'pending' | 'running' | 'completed' | 'failed' | 'skipped';
    error?: string;
  }>;
  startedAt: string;
  endedAt?: string;
}

export interface ScriptFitRequest {
  category?: string;
  mainCategory?: string;
  sellingPoints?: string[];
  market?: string;
  limit?: number;
}

export interface ScriptFitItem {
  id: string;
  code: string;
  title: string;
  category: string;
  market: string;
  hookType: string;
  quality: string;
  duration: string;
  fitDescription: string;
  matchLevel: number;
  matchReason: string;
}

export interface ScriptFitListResponse {
  items: ScriptFitItem[];
  total: number;
}

export interface BatchUpdateProductsCategoryRequest {
  ids: string[];
  category: string;
}

export interface BatchOperationError {
  id: string;
  message: string;
}

export interface BatchOperationResponse {
  successCount: number;
  failCount: number;
  errors?: BatchOperationError[];
}

export interface ProductAiExtractRequest {
  refImages: string[];
}

export interface ProductAiExtractResponse {
  name: string;
  category: string;
  targetAudience: string;
  painPoints: string;
  sellingPoints: string[];
  uniqueSellingPoint: string;
  material: string;
  sizeSpec?: string;
  hookType: string;
  howToUse: string;
  negativeConstraints: string;
  recommendedScene: string;
  description: string;
  styleTags: string[];
  shortVideoScore: number;
  shortVideoScoreReason: string;
  visualImpactScore: number;
  visualImpactScoreReason: string;
  extractStatus: 'success' | 'partial' | 'failed';
  extractErrorMsg: string;
}

export interface CharacterProfile {
  age?: string;
  gender?: string;
  ethnicity?: string;
  outfit?: string;
  vibe?: string;
  features?: string[];
  height?: string;
  bodyType?: string;
  hairStyle?: string;
  hairColor?: string;
  occupation?: string;
}

export const CHARACTER_PROFILE_FIELDS = [
  'age',
  'gender',
  'ethnicity',
  'outfit',
  'vibe',
  'features',
  'height',
  'bodyType',
  'hairStyle',
  'hairColor',
  'occupation',
] as const;
export type CharacterProfileField = (typeof CHARACTER_PROFILE_FIELDS)[number];

export const CHARACTER_PROFILE_FIELD_LABELS: Record<CharacterProfileField, string> = {
  age: '年龄',
  gender: '性别',
  ethnicity: '种族 / 肤色',
  outfit: '穿着风格',
  vibe: '气质 / 风格',
  features: '面部特征',
  height: '身高',
  bodyType: '体型',
  hairStyle: '发型',
  hairColor: '发色',
  occupation: '职业',
};

export const CHARACTER_VIEW_KEYS = ['avatar', 'front', 'side', 'back', 'three_view'] as const;
export type CharacterViewKey = (typeof CHARACTER_VIEW_KEYS)[number];
export const CHARACTER_VIEW_LABELS: Record<CharacterViewKey, string> = {
  avatar: '定妆照',
  front: '正面',
  side: '侧面',
  back: '背面',
  three_view: '三视图',
};

export interface CharacterUploadedImage {
  url: string;
  filePath?: string;
  bucketId?: string;
}

export interface CharacterUploadedImages {
  avatar?: CharacterUploadedImage;
  front?: CharacterUploadedImage;
  side?: CharacterUploadedImage;
  back?: CharacterUploadedImage;
  three_view?: CharacterUploadedImage;
}

export interface Character {
  id: string;
  code: string;
  name: string;
  description: string;
  modelInfo: string;
  country: string;
  featureDescription: string;
  avatar: string;
  source: string;
  uploadSource: 'ai_generated' | 'user_upload' | 'mixed';
  uploadedImages: CharacterUploadedImages;
  relatedProductCode: string;
  relatedScriptCode: string;
  frontImageUrl: string;
  sideImageUrl: string;
  backImageUrl: string;
  threeViewImageUrl: string;
  generationModel: string;
  generationPrompt: string;
  generationError: string;
  generationStatus?: 'succeeded' | 'failed' | 'manual';
  isRecommended: boolean;
  market: string;
  styleTags: string[];
  vibe: string;
  characterProfile: CharacterProfile;
  createdAt: string;
  updatedAt: string;
}

export interface CreateCharacterRequest {
  name: string;
  code?: string;
  description?: string;
  modelInfo?: string;
  country?: string;
  avatar?: string;
  source?: string;
  uploadSource?: 'ai_generated' | 'user_upload' | 'mixed';
  uploadedImages?: CharacterUploadedImages;
  relatedProductCode?: string;
  relatedScriptCode?: string;
  featureDescription?: string;
  market?: string;
  styleTags?: string[];
  vibe?: string;
  characterProfile?: CharacterProfile;
  frontImageUrl?: string;
  sideImageUrl?: string;
  backImageUrl?: string;
  threeViewImageUrl?: string;
}

export interface UpdateCharacterRequest {
  name?: string;
  code?: string;
  description?: string;
  modelInfo?: string;
  country?: string;
  avatar?: string;
  source?: string;
  uploadSource?: 'ai_generated' | 'user_upload' | 'mixed';
  uploadedImages?: CharacterUploadedImages;
  relatedProductCode?: string;
  relatedScriptCode?: string;
  featureDescription?: string;
  isRecommended?: boolean;
  market?: string;
  styleTags?: string[];
  vibe?: string;
  characterProfile?: CharacterProfile;
  frontImageUrl?: string;
  sideImageUrl?: string;
  backImageUrl?: string;
  threeViewImageUrl?: string;
}

export interface MasterStructure {
  hookType: string;
  overallStructure: string;
  shotCount: string;
  lensLanguage: string;
  transitionStyle: string;
  bgmStyle: string;
  kenBurns?: boolean;
}

export interface Localization {
  narrationLanguage: string;
  subtitleLanguage: string;
  nationality: string;
  characterSetting: string;
  sceneStyle: string;
  voiceTimbre: string;
  subtitleStyle: string;
  speechRate: string;
  subtitleAnimation?: string;
  highlights?: string[];
  stickers?: Array<{
    type: 'price' | 'badge' | 'bubble';
    text: string;
    position: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'center';
    startFrame?: number;
    durationFrames?: number;
  }>;
  externalCode?: string;
}

export interface ScriptShot {
  shotNo: string;
  duration: string;
  shotType: string;
  shotAngle: string;
  transition: string;
  description: string;
  action?: string;
  expression?: string;
  dialogueOriginal: string;
  dialogueChinese: string;
  subtitle: string;
  soundEffect?: string;
  imageUrl?: string;
  imageModel?: string;
  imageError?: string;
  audioUrl?: string;
  audioDuration?: number;
  audioModel?: string;
  audioLanguage?: string;
  audioError?: string;
  videoUrl?: string;
  videoModel?: string;
  videoError?: string;
}

export interface GenerateStoryboardImageRequest {
  scriptId: string;
  shotIndex: number;
  productCode?: string;
  characterId?: string;
  model?: string;
  size?: string;
}

export interface GenerateStoryboardImageResponse {
  success: boolean;
  imageUrl?: string;
  model?: string;
  error?: string;
  source?: 'ai_generated' | 'product_fallback';
  fallbackReason?: 'category_content_safety' | 'content_safety_blocked' | 'error_memory_precheck';
  autoRecorded?: boolean;
}

export interface GenerateCharacterRequest {
  productCode: string;
  scriptId?: string;
  model?: string;
  market?: string;
}

export interface GenerateCharacterResponse {
  success: boolean;
  characterId?: string;
  characterName?: string;
  avatar?: string;
  frontImageUrl?: string;
  sideImageUrl?: string;
  backImageUrl?: string;
  threeViewImageUrl?: string;
  model?: string;
  error?: string;
}


export interface GetRecommendedCharacterResponse {
  character: Character | null;
}


export interface GenerateThreeViewResponse {
  success: boolean;
  frontImageUrl?: string;
  sideImageUrl?: string;
  backImageUrl?: string;
  threeViewImageUrl?: string;
  model?: string;
  error?: string;
}


export interface Script {
  id: string;
  code: string;
  source: ScriptSource | string;
  category: string;
  market: string;
  duration: string;
  hookType: string;
  quality: ScriptQuality | string;
  relatedProductCode?: string;
  characterId?: string;
  characterName?: string;
  title: string;
  // 预留字段，暂未使用
  description: string;
  status: string;
  referenceVideo?: string;
  referenceVideoUrl?: string;
  masterStructure: MasterStructure;
  localization: Localization;
  beforeAfter: string;
  shots: ScriptShot[]; // 分镜列表，脚本库中可能为空，在制作流程中生成
  fullNarration: string;
  negativePrompts: string[];
  callToAction: string;
  categoryFit?: {
    mainCategory: string;
    fitCategories: string[];
    fitDescription: string;
  };
  stickerConfig: {
    priceSticker?: { text: string; position: string };
    badges?: Array<{ text: string; position: string; startFrame: number; durationFrames: number }>;
    bubbles?: Array<{ text: string; position: string; startFrame: number; durationFrames: number }>;
  };
  parentScriptId?: string;
  variantNo?: number;
  fissionWarnings?: string[];
  publishTitle?: string;
  publishCaption?: string;
  publishHashtags?: string[];
  publishGenStatus?: 'idle' | 'generating' | 'success' | 'failed';
  publishGenError?: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * 脚本列表轻量类型（列表卡片/表格使用）。
 * 不含 shots / masterStructure / localization / stickerConfig / negativePrompts /
 * fullNarration / referenceVideo / beforeAfter / callToAction 等大字段，
 * 详情通过 GET /api/scripts/:id 单独拉取完整 Script。
 */
export interface ScriptListItem {
  id: string;
  code: string;
  source: ScriptSource | string;
  category: string;
  market: string;
  duration: string;
  hookType: string;
  quality: ScriptQuality | string;
  status: string;
  relatedProductCode?: string;
  characterId?: string;
  characterName?: string;
  title: string;
  description: string;
  categoryFit: {
    mainCategory: string;
    fitCategories: string[];
  };
  parentScriptId?: string;
  variantNo?: number;
  publishTitle?: string;
  publishGenStatus?: 'idle' | 'generating' | 'success' | 'failed';
  createdAt: string;
  updatedAt: string;
}

export interface MatchScriptRequest {
  productCode: string;
  market?: string;
  characterId?: string;
}

export type MatchLevel =
  | 'product_market'
  | 'product_only'
  | 'category_exact_market'
  | 'category_exact_only'
  | 'category_norm_market'
  | 'category_norm_only'
  | 'content_semantic_market'
  | 'content_semantic_only';

export interface MatchScriptResponse {
  matched: boolean;
  script?: Script;
  reason: string;
  matchScore: number;
  matchLevel?: MatchLevel;
}



export interface GenerateScriptRequest {
  productId: string;
  source: 'ai' | 'competitor';
  referenceVideoUrl?: string;
  characterId?: string;
  additionalRequirements?: string;
  market?: string;
}

export interface GenerateScriptResponse {
  id?: string;
  code?: string;
  category: string;
  market: string;
  duration: string;
  hookType: string;
  quality: string;
  title?: string;
  description?: string;
  relatedProductCode?: string;
  referenceVideo?: string;
  referenceVideoUrl?: string;
  characterId?: string;
  characterName?: string;
  masterStructure: MasterStructure;
  localization: Localization;
  beforeAfter: string;
  shots: ScriptShot[];
  fullNarration: string;
  negativePrompts: string[];
}

export interface BatchGenerateScriptRequest {
  productIds: string[];
  referenceVideoUrl?: string;
  analysisStructure?: VideoAnalysisStructure;
}

export interface BatchGenerateScriptItem {
  productId: string;
  productCode: string;
  productName: string;
  script: GenerateScriptResponse;
}

export interface BatchGenerateScriptResponse {
  items: BatchGenerateScriptItem[];
}

// 按产品批量生成脚本（循环调用单条 generateScript）
export interface BatchGenerateScriptsRequest {
  productIds: string[];
  additionalRequirements?: string;
  characterId?: string;
  market?: string;
}

export interface FissionScriptRequest {
  scriptIds: string[];
  targetCategory: string;
  variantsPerScript: number;
  market?: string;
  targetProductCode?: string;
  variantDimensions?: string[];
  dryRun?: boolean;
}

export interface FissionScriptResponse {
  submitted: number;
  skipped: number;
  skippedReasons: { scriptId: string; scriptCode: string; reason: string }[];
  draftIds: string[];
  dryRun?: boolean;
}

export const FISSION_VARIANT_DIMENSIONS = ['selling_points', 'hook_type', 'scene'] as const;
export type FissionVariantDimension = (typeof FISSION_VARIANT_DIMENSIONS)[number];

export interface BatchGenerateScriptsResultItem {
  productId: string;
  scriptId?: string;
  scriptCode?: string;
  status: 'success' | 'failed';
  error?: string;
}

export interface BatchGenerateScriptsResponse {
  submitted: number;
  results: BatchGenerateScriptsResultItem[];
}

// ===== 发布素材生成（标题/caption/hashtags）=====

export interface GeneratePublishCopyRequest {
  scriptIds: string[];
  market?: string;
}

export interface GeneratePublishCopyResult {
  scriptId: string;
  publishTitle: string;
  publishCaption: string;
  publishHashtags: string[];
  hashtagsText: string;
  status: 'success' | 'failed' | 'skipped';
  errorMessage?: string;
}

export interface GeneratePublishCopyResponse {
  results: GeneratePublishCopyResult[];
  successCount: number;
  failCount: number;
}

// ===== 封面候选帧 =====

export interface CoverFrameCandidate {
  id: string;
  frameIndex: number;
  timestampMs: number;
  imageUrl: string;
  qualityScore: number;
  clarityScore: number;
  compositionScore: number;
  isBlackFrame: boolean;
  isBlurred: boolean;
  isOverexposed: boolean;
  isUnderexposed: boolean;
  hasSubtitleBlock: boolean;
  isSelected: boolean;
  rankNo: number;
}

export interface CoverFrameExtractResponse {
  finalVideoId: string;
  status: 'extracting' | 'success' | 'failed';
  candidates: CoverFrameCandidate[];
  selectedId?: string;
  errorMessage?: string;
}

export interface CoverFrameListResponse {
  candidates: CoverFrameCandidate[];
  selectedId?: string;
}

export interface SelectCoverFrameRequest {
  frameId: string;
}

// ===== 视频分析 =====

export interface ModelOverrideMap {
  asr?: string;
  videoUnderstanding?: string;
  scriptGeneration?: string;
  imageGeneration?: string;
}

export interface AnalyzeVideoRequest {
  videoUrl?: string;
  videoFilePath?: string;
  modelOverrides?: ModelOverrideMap;
}

export interface AsrResult {
  text: string;
  language: string;
  duration: number;
  hasSpeech: boolean;
  segments?: Array<{
    start: number;
    end: number;
    text: string;
  }>;
  words?: Array<{
    word: string;
    start: number;
    end: number;
  }>;
  confidence?: number;
  model?: string;
  providerId?: string;
}

export interface VideoAnalysisStructure {
  hookType: string;
  overallStructure: string;
  shotCount: string;
  lensLanguage: string;
  transitionStyle: string;
  bgmStyle: string;
  sellingPoints: string[];
  painPoints: string[];
  pacing: string;
  keyMoments: string[];
  dialogueStyle: string;
  callToAction: string;
  category: string;
  targetMarket: string;
  targetAudienceDesc: string;
  usageScenario: string;
  shots: Array<{
    shotNo: string;
    duration: string;
    shotType: string;
    description: string;
    dialogueOriginal: string;
    dialogueChinese: string;
    subtitle: string;
  }>;
  fullNarration: string;
  asrResult?: AsrResult;
  narrationOriginal?: string;
  narrationChinese?: string;
}

export interface AnalyzeVideoResponse {
  success: boolean;
  message?: string;
  structure?: VideoAnalysisStructure;
  rawAnalysis?: string;
  model?: string;
  provider?: string;
}

export interface ErrorRecord {
  id: string;
  code: string;
  type: ErrorType | string;
  description: string;
  relatedProduct: string;
  occurrenceCount: number;
  scope: string;
  taskType?: string;
  providerName?: string;
  modelName?: string;
  stage?: string;
  errorCode?: string;
  requestSnapshot?: string;
  resolved: boolean;
  resolvedNote?: string;
  resolvedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ResolveErrorRequest {
  resolvedNote?: string;
}

export interface ErrorListParams {
  type?: string;
  providerName?: string;
  taskType?: string;
  resolved?: boolean;
  days?: number;
}

export interface ErrorStats {
  totalErrors: number;
  newThisWeek: number;
  modelsInAvoidance: number;
  totalOccurrences: number;
}

export interface ErrorProviderOption {
  providerName: string;
  errorCount: number;
}

export interface Skill {
  id: string;
  seqNo: number;
  name: string;
  stage: string;
  skillType: AiTaskType | null;
  description: string;
  selectedModel: string;
  modelOptions: string[];
  status: SkillStatus;
  createdAt: string;
  updatedAt: string;
}

export interface CreateSkillRequest {
  seqNo: number;
  name: string;
  stage?: string;
  description?: string;
  selectedModel?: string;
  modelOptions?: string[];
  status?: string;
}

export interface UpdateSkillRequest {
  seqNo?: number;
  name?: string;
  stage?: string;
  description?: string;
  selectedModel?: string;
  modelOptions?: string[];
  status?: string;
}

export interface SkillListResponse {
  items: Skill[];
  total: number;
  page: number;
  pageSize: number;
}

export interface DeleteCheckResult {
  primaryBindings: number;
  fallbackBindings: number;
  total: number;
  bindingTypes: string[];
}

export interface ApiConfig {
  id: string;
  platform: string;
  purpose: string;
  /** 掩码形式的 API Key（如 sk-ab***1234），不下发明文。后端内部调用直接读 DB 解密。 */
  apiKey: string;
  providerType: 'provider_a' | 'provider_b';
  baseUrl: string;
  /** 掩码形式的 API Key（同 apiKey 字段值，兼容保留） */
  maskedKey: string;
  status: ApiConfigStatus | string;
  monthlyUsage: string;
  capabilityTypes: ModelCapability[];
  authType: AuthType;
  authHeaderName: string;
  chatEndpoint: string;
  imageEndpoint: string;
  visionEndpoint: string;
  videoEndpoint: string;
  ttsEndpoint: string;
  asrEndpoint: string;
  modelsEndpoint: string;
  modelSource: ModelSource;
  customModels: CustomModel[];
  priority: number;
  isEnabled: boolean;
  isBuiltin: boolean;
  remark: string;
  createdAt: string;
  updatedAt: string;
}

export interface TestConnectionResponse {
  success: boolean;
  message: string;
  balance?: string;
  balanceDetails?: Record<string, string | number>;
  modelCount?: number;
  activeModelCount?: number;
  capabilityBreakdown?: { capability: ModelCapability; label: string; count: number }[];
  requestUrl?: string;
  responseStatus?: number;
  responseTime?: number;
  modelChecked?: string;
  modelAvailable?: boolean;
  capabilityChecked?: ModelCapability;
  capabilityAvailable?: boolean;
}

// ===== 类目 =====

export interface Category {
  id: string;
  name: string;
  isBuiltin: boolean;
  description: string;
  keywords: string[];
  productCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateCategoryRequest {
  name: string;
  description?: string;
  keywords?: string[];
}

export interface UpdateCategoryRequest {
  name: string;
  description?: string;
  keywords?: string[];
}

export interface RecommendCategoryRequest {
  name?: string;
  description?: string;
  sellingPoints?: string[];
}

export interface RecommendCategoryMatch {
  categoryId: string;
  categoryName: string;
  hitKeywords: string[];
  score: number;
}

export interface RecommendCategoryResponse {
  recommended: Category;
  matches: RecommendCategoryMatch[];
}

// ===== 操作日志 =====

export const LOG_MODULES = [
  '产品库',
  '人物形象库',
  'AI视频制作',
  '脚本库',
  '错误记忆库',
  '类目管理',
  '一致性保障',
  '技能库',
  'API授权',
] as const;
export type LogModule = (typeof LOG_MODULES)[number];

export const LOG_ACTIONS = [
  '新增',
  '编辑',
  '删除',
  'AI提炼产品信息',
  'AI生成脚本',
  '爆款复刻分析',
  '爆款适配生成',
  '保存配置',
  '模型选择保存',
  '批量保存',
] as const;
export type LogAction = (typeof LOG_ACTIONS)[number];

export const LOG_STATUSES = ['success', 'failed', 'degraded'] as const;
export type LogStatus = (typeof LOG_STATUSES)[number];
export const LOG_STATUS_LABELS: Record<LogStatus, string> = {
  success: '成功',
  failed: '失败',
  degraded: '降级',
};

export interface OperationLog {
  id: string;
  module: string;
  action: string;
  targetType: string;
  targetCode: string;
  targetName: string;
  detail: string;
  status: LogStatus;
  errorMessage: string;
  operatorName: string;
  createdAt: string;
}

export interface OperationLogListQuery {
  page?: number;
  pageSize?: number;
  module?: string;
  action?: string;
  status?: string;
  keyword?: string;
  startDate?: string;
  endDate?: string;
}

// ===== 列表响应 =====

export interface ListResponse<T> {
  items: T[];
  total: number;
}

// ===== 模型能力分类 =====

export const MODEL_CAPABILITIES = [
  'text',
  'vision',
  'video_understanding',
  'image_generation',
  'video_generation',
  'video_editing',
  'code',
  'translation',
  'embedding',
  'reranker',
  'tts',
  'asr',
  'realtime_voice',
  'deep_research',
  'agent',
] as const;
export type ModelCapability = (typeof MODEL_CAPABILITIES)[number];
export const isModelCapability = (v: string): v is ModelCapability =>
  (MODEL_CAPABILITIES as readonly string[]).includes(v);

export const MODEL_CAPABILITY_LABELS: Record<ModelCapability, string> = {
  text: '文本生成',
  vision: '视觉理解',
  video_understanding: '视频理解',
  image_generation: '图片生成',
  video_generation: '视频生成',
  video_editing: '视频剪辑',
  code: '代码生成',
  translation: '翻译',
  embedding: '向量嵌入',
  reranker: '重排序',
  tts: '语音合成',
  asr: '语音转写',
  realtime_voice: '实时语音',
  deep_research: '深度研究',
  agent: 'Agent/函数调用',
};

// ===== 视频类能力判断 =====
// 视频类能力：这些能力下的模型允许自定义 displayName 展示
// 非视频类能力下的模型展示一律回退为 modelId
export const VIDEO_CAPABILITIES = [
  'video_generation',
  'video_editing',
  'video_understanding',
] as const;
export const isVideoCapability = (capability: string): boolean =>
  (VIDEO_CAPABILITIES as readonly string[]).includes(capability);

// ===== 图片类能力判断 =====
export const IMAGE_CAPABILITIES = [
  'image_generation',
] as const;
export const isImageCapability = (capability: string): boolean =>
  (IMAGE_CAPABILITIES as readonly string[]).includes(capability);

// ===== 支持自定义显示名的能力 =====
// 视频类 + 图片类模型允许自定义 displayName，其余能力展示 modelId
export const DISPLAY_NAME_CAPABILITIES = [
  ...VIDEO_CAPABILITIES,
  ...IMAGE_CAPABILITIES,
] as const;
export const isDisplayNameCapability = (capability: string): boolean =>
  (DISPLAY_NAME_CAPABILITIES as readonly string[]).includes(capability);

// 视频类任务类型（skill/task_binding 维度的 AiTaskType）
export const VIDEO_AI_TASK_TYPES: AiTaskType[] = [
  'video_generation',
  'video_editing',
  'quick_video_generation',
  'video_understanding',
] as const;
export const isVideoAiTaskType = (taskType: string): boolean =>
  (VIDEO_AI_TASK_TYPES as readonly string[]).includes(taskType);

// ===== AI 能力类型（生产线上实际用到的子集）=====

export const AI_CAPABILITY_TYPES = [
  'text',
  'image_generation',
  'vision',
  'video_generation',
  'video_understanding',
  'video_editing',
  'tts',
] as const;
export type AiCapabilityType = (typeof AI_CAPABILITY_TYPES)[number];
export const AI_CAPABILITY_LABELS: Record<AiCapabilityType, string> = {
  text: '文本生成',
  image_generation: '图片生成',
  vision: '视觉理解',
  video_generation: '视频生成',
  video_understanding: '视频理解',
  video_editing: '视频编辑',
  tts: '语音合成',
};

export const BILLING_UNITS = ['token', 'image', 'second', 'minute', 'char', 'free'] as const;
export type BillingUnit = (typeof BILLING_UNITS)[number];
export const BILLING_UNIT_LABELS: Record<BillingUnit, string> = {
  token: '按 token',
  image: '按张',
  second: '按秒',
  minute: '按分钟',
  char: '按字符',
  free: '免费',
};

export interface ModelRegistryItem {
  modelId: string;
  displayName?: string;
  provider: 'a' | 'b';
  providerId?: string;
  providerName?: string;
  vendor: string;
  capability: ModelCapability;
  billingUnit: BillingUnit;
  eligibleTasks: AiTaskType[];
  note?: string;
  systemDisabled?: boolean;
  isAvailable?: boolean;
  currency?: 'POINTS' | 'CNY' | 'USD';
  inputPrice?: number | null;
  outputPrice?: number | null;
}

export interface ModelGroupInfo {
  capability: ModelCapability;
  label: string;
  description: string;
  billingUnit: BillingUnit;
  count: number;
  models: ModelRegistryItem[];
  primaryModel?: string;
  fallbackModels?: string[];
  bindingStatus?: 'configured' | 'unconfigured';
}

// ===== 视频任务 =====

export const VIDEO_TASK_STATUSES = [
  'queued',
  'processing',
  'succeeded',
  'failed',
  'canceled',
  'review',
] as const;
export type VideoTaskStatus = (typeof VIDEO_TASK_STATUSES)[number];
export const isVideoTaskStatus = (v: string): v is VideoTaskStatus =>
  (VIDEO_TASK_STATUSES as readonly string[]).includes(v);
export const VIDEO_TASK_STATUS_LABELS: Record<VideoTaskStatus, string> = {
  queued: '排队中',
  processing: '生成中',
  succeeded: '已完成',
  failed: '失败',
  canceled: '已取消',
  review: '待人工核对',
};

export const VIDEO_TASK_TYPES = ['video', 'image'] as const;
export type VideoTaskType = (typeof VIDEO_TASK_TYPES)[number];
export const VIDEO_TASK_TYPE_LABELS: Record<VideoTaskType, string> = {
  video: '视频',
  image: '图片',
};

export interface ReferenceImageItem {
  fileId: string;
  localUrl: string;
  category?: 'product' | 'character' | 'scene' | 'style';
  label?: string;
  note?: string;
  refIndex?: number;
}

export interface VideoTask {
  id: string;
  taskNo: string;
  taskType: VideoTaskType;
  status: VideoTaskStatus;
  source: VideoTaskSource;
  provider: string;
  providerConfigId?: string;
  model: string;
  modelDisplayName?: string;
  providerTaskId: string;
  productCode: string;
  productName: string;
  scriptCode: string;
  scriptName: string;
  characterId?: string;
  characterName: string;
  prompt: string;
  referenceImages: ReferenceImageItem[];
  referenceVideos: string[];
  duration: string;
  resolution: string;
  aspectRatio: string;
  estimatedPoints: number;
  pointsCharged: number;
  progress?: number;
  resultUrl: string;
  thumbnailUrl: string;
  errorMessage: string;
  shotNo: string;
  storyboardImageUrl: string;
  market: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
  /**
   * resultUrl 是预签名 URL 且已过期时为 true，前端可提示「素材已失效」
   * 平台永久存储 URL 或未过期时为 false / 不传
   */
  resultUnavailable?: boolean;
  lastConsistencyCheck?: ConsistencyCheckSummary;
}

export interface CreateVideoTaskRequest {
  productId?: string;
  scriptId?: string;
  characterId?: string;
  source?: VideoTaskSource;
  model: string;
  duration: string;
  resolution: string;
  aspectRatio: string;
  prompt?: string;
  referenceImages?: string[];
  referenceImageMeta?: ReferenceImageItem[];
  referenceVideos?: string[];
  shotNo?: string;
  storyboardImageUrl?: string;
  count?: number;
  market?: string;
  providerConfigId?: string;
  aiTaskType?: AiTaskType;
}

export interface VideoModelOption {
  model: string;
  displayName?: string;
  providerId: string;
  providerName?: string;
  isPrimary: boolean;
}

export interface VideoModelsResponse {
  models: VideoModelOption[];
}

/** 视频模型支持的时长档位响应 */
export interface VideoModelDurationTiersResponse {
  tiers: number[];
}

/** 视频模型支持的时长上下界响应 */
export interface VideoModelDurationBoundsResponse {
  minDuration: number;
  maxDuration: number;
}

export interface VideoTaskListQuery {
  page?: number;
  pageSize?: number;
  status?: string;
  source?: string;
  productCode?: string;
  scriptCode?: string;
  keyword?: string;
  startDate?: string;
  endDate?: string;
}

export interface VideoTaskEstimateRequest {
  model: string;
  duration: string;
  resolution: string;
  aspectRatio: string;
}

export interface VideoTaskEstimateResponse {
  estimatedPoints: number;
  modelSupported: boolean;
  message?: string;
}

// 批量创建视频任务
export interface BatchCreateVideoTasksRequest {
  scriptIds: string[];
  productId?: string;
  characterId?: string;
  model?: string;
  duration?: string;
  resolution?: string;
  aspectRatio?: string;
}

export interface BatchCreateVideoTasksResultItem {
  scriptId: string;
  taskNo?: string;
  status: 'success' | 'queued' | 'failed';
  error?: string;
}

export interface BatchCreateVideoTasksResponse {
  submitted: number;
  taskNos: string[];
  results: BatchCreateVideoTasksResultItem[];
}

// 批量任务状态查询
export interface BatchVideoTaskStatusResponse {
  items: VideoTask[];
}

export interface VideoTaskStats {
  todayCount: number;
  processingCount: number;
  succeededCount: number;
  failedCount: number;
  queuedCount: number;
  totalPoints: number;
}

// ===== 总览统计 =====

export interface OverviewStats {
  productCount: number;
  scriptCount: number;
  errorCount: number;
  characterCount: number;
  skillCount: number;
  apiConfigCount: number;
  videoTaskCount: number;
  finalVideoCount: number;
}

export interface OverviewRecentTask {
  id: string;
  taskNo: string;
  productName: string;
  status: string;
  createdAt: string;
}

export interface OverviewProviderStatus {
  id: string;
  name: string;
  provider: string;
  isEnabled: boolean;
}

export interface OverviewTrendPoint {
  date: string;
  total: number;
  succeeded: number;
  failed: number;
  pointsCharged: number;
}


export interface OverviewTrendsSummary {
  successRate: number;
  avgDurationMin: number;
  totalPoints: number;
}

export interface OverviewTrendsResponse {
  points: OverviewTrendPoint[];
  summary: OverviewTrendsSummary;
}

export interface OverviewSummaryResponse {
  stats: OverviewStats;
  recentTasks: OverviewRecentTask[];
  providers: OverviewProviderStatus[];
  trends: OverviewTrendsResponse;
}

// ===== 自动剪辑 / 最终成片 =====

export const FINAL_VIDEO_STATUSES = [
  'draft',
  'queued',
  'prechecking',
  'processing',
  'succeeded',
  'failed',
  'canceled',
] as const;
export type FinalVideoStatus = (typeof FINAL_VIDEO_STATUSES)[number];
export const isFinalVideoStatus = (v: string): v is FinalVideoStatus =>
  (FINAL_VIDEO_STATUSES as readonly string[]).includes(v);
export const FINAL_VIDEO_STATUS_LABELS: Record<FinalVideoStatus, string> = {
  draft: '草稿',
  queued: '排队中',
  prechecking: '素材预检中',
  processing: '剪辑合成中',
  succeeded: '已完成',
  failed: '失败',
  canceled: '已取消',
};

export interface FinalVideoShotMaterial {
  shotNo: string;
  videoTaskId: string;
  videoUrl: string;
  audioUrl: string;
  subtitle: string;
  subtitleChinese: string;
  duration: string;
  audioDuration: number;
  status: 'ready' | 'missing_video' | 'missing_audio' | 'missing_subtitle';
  highlights?: string[];
  stickers?: Array<{
    type: 'price' | 'badge' | 'bubble';
    text: string;
    position: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'center';
    startFrame?: number;
    durationFrames?: number;
  }>;
}

export interface FinalVideoPrecheckDetail {
  passed: boolean;
  totalShots: number;
  readyShots: number;
  missingVideoShots: string[];
  missingAudioShots: string[];
  missingSubtitleShots: string[];
  resolutionMismatch: string[];
  aspectRatioMismatch: string[];
  warnings: string[];
}

export interface FinalVideo {
  id: string;
  taskNo: string;
  productCode: string;
  productName: string;
  scriptCode: string;
  scriptName: string;
  characterId?: string;
  characterName: string;
  status: FinalVideoStatus;
  progress: number;
  totalShots: number;
  resolution: string;
  aspectRatio: string;
  duration: string;
  fileSize: number;
  resultUrl: string;
  thumbnailUrl: string;
  showChineseSubtitle: boolean;
  bgmEnabled: boolean;
  bgmTrackId?: string;
  bgmVolume?: number;
  bgmDucking?: boolean;
  ttsVoiceId?: string;
  subtitleStyle?: 'simple' | 'darkbg';
  subtitlePosition?: 'top' | 'middle' | 'bottom';
  subtitleAnimation?: string;
  subtitleHighlightColor?: 'gold' | 'red' | 'white' | 'yellow';
  shotOrder?: string;
  transitionStyle: string;
  enableKenBurns?: boolean;
  colorPreset?: string;
  showStickers?: boolean;
  showProgressBar?: boolean;
  showBrandWatermark?: boolean;
  crf?: number;
  errorMessage: string;
  precheckDetail: FinalVideoPrecheckDetail;
  shotMaterials: FinalVideoShotMaterial[];
  market: string;
  coverType: 'auto' | 'custom' | 'ai';
  coverCustomUrl: string;
  coverAiText: string;
  presetName: string;
  publishTitle?: string;
  publishCaption?: string;
  publishHashtags?: string[];
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
  /**
   * resultUrl 是预签名 URL 且已过期时为 true，前端可提示「素材已失效」
   * 平台永久存储 URL 或未过期时为 false / 不传
   */
  resultUnavailable?: boolean;
  lastConsistencyCheck?: ConsistencyCheckSummary;
}

export interface CreateFinalVideoRequest {
  scriptCode: string;
  showChineseSubtitle?: boolean;
  bgmEnabled?: boolean;
  transitionStyle?: string;
  resolution?: string;
  bgmTrackId?:
    | 'upbeat-pop'
    | 'energetic-electronic'
    | 'dramatic-cinematic'
    | 'chill-relaxing'
    | 'inspiring-piano'
    | 'tropical-house'
    | 'lofi-beats'
    | 'epic-cinematic'
    | 'punchy-sales'
    | 'ambient-pad';
  bgmVolume?: number;
  bgmDucking?: boolean;
  ttsVoiceId?: string;
  subtitleStyle?: 'simple' | 'darkbg';
  subtitlePosition?: 'top' | 'middle' | 'bottom';
  subtitleAnimation?: 'fade' | 'pop' | 'typewriter' | 'wave' | 'slide-up';
  subtitleHighlightColor?: 'gold' | 'red' | 'yellow' | 'white';
  presetName?: string;
  enableKenBurns?: boolean;
  colorPreset?: 'none' | 'vivid' | 'warm' | 'cool' | 'cinema';
  showStickers?: boolean;
  showProgressBar?: boolean;
  showBrandWatermark?: boolean;
  crf?: number;
  shotOrder?: string;
}

export interface FinalVideoListQuery {
  page?: number;
  pageSize?: number;
  status?: FinalVideoStatus[];
  productCode?: string;
  scriptCode?: string;
  keyword?: string;
}

// ===== TTS 语音合成 =====

export interface TtsVoice {
  id: string;
  name: string;
  gender: 'female' | 'male';
  style: string;
  description: string;
  isDefault: boolean;
}


export interface GenerateTtsRequest {
  scriptId: string;
  shotIndex?: number;
  language?: string;
  voice?: string;
  model?: string;
}

export interface GenerateTtsResponse {
  success: boolean;
  audioUrl?: string;
  duration?: number;
  language?: string;
  model?: string;
  shotNo?: string;
  error?: string;
}

export interface BatchGenerateTtsResponse {
  items: Array<{
    shotIndex: number;
    shotNo: string;
    success: boolean;
    audioUrl?: string;
    duration?: number;
    error?: string;
  }>;
}

// ===== 产品匹配 =====

export interface MatchedProduct {
  productId: string;
  productCode: string;
  productName: string;
  category: string;
  thumbnail: string;
  refImages: string[];
  matchScore: number;
  matchReasons: {
    category: string;
    sellingPoints: string;
    targetAudience: string;
    overall: string;
  };
}


export interface AnalyzeVideoAndMatchResponse extends AnalyzeVideoResponse {
  matchedProducts?: MatchedProduct[];
  hasHighConfidenceMatch?: boolean;
}

// ===== 爆款复刻一键任务 =====

export const VIRAL_REC_STATUSES = ['pending', 'running', 'succeeded', 'failed'] as const;
export type ViralRecStatus = (typeof VIRAL_REC_STATUSES)[number];
export const isViralRecStatus = (v: string): v is ViralRecStatus =>
  (VIRAL_REC_STATUSES as readonly string[]).includes(v);
export const VIRAL_REC_STATUS_LABELS: Record<ViralRecStatus, string> = {
  pending: '等待中',
  running: '进行中',
  succeeded: '已完成',
  failed: '失败',
};

export const VIRAL_REC_STAGES = [
  'uploading',
  'frame_extraction',
  'asr_transcription',
  'visual_analysis',
  'product_matching',
  'script_generation',
] as const;
export type ViralRecStage = (typeof VIRAL_REC_STAGES)[number];
export const isViralRecStage = (v: string): v is ViralRecStage =>
  (VIRAL_REC_STAGES as readonly string[]).includes(v);
export const VIRAL_REC_STAGE_LABELS: Record<ViralRecStage, string> = {
  uploading: '上传中',
  frame_extraction: '视频抽帧',
  asr_transcription: '语音转写',
  visual_analysis: '画面分析',
  product_matching: '产品匹配',
  script_generation: '生成脚本',
};

export interface ViralRecreationTask {
  id: string;
  status: ViralRecStatus;
  currentStage: ViralRecStage;
  stageProgress: number;
  errorMessage: string;
  videoUrl: string;
  videoFilePath: string;
  referenceVideoUrl: string;
  asrText: string;
  analysisStructure: VideoAnalysisStructure | null;
  matchedProducts: MatchedProduct[];
  generatedScripts: BatchGenerateScriptItem[];
  selectedProductIds: string[];
  /** 视频时长（秒），上传端预填或后端探测 */
  duration: number;
  createdAt: string;
  updatedAt: string;
  /** 派生字段：status=pending 且 created_at 超过 10 分钟视为卡住 */
  isStuck: boolean;
}


export interface StartViralRecreationResponse {
  taskId: string;
}

export interface UploadVideoResponse {
  filePath: string;
  downloadUrl: string;
  fileName: string;
  fileSize: number;
  fileType: string;
}

// ===== 一致性自查 =====

export type ConsistencyCheckStatus = 'pending' | 'running' | 'succeeded' | 'failed';

export interface ConsistencyCheckItem {
  name: string;
  category: 'character' | 'product' | 'alignment' | 'quality';
  status: 'pass' | 'warning' | 'fail';
  score: number;
  confidence: number;
  description: string;
  suggestion: string;
  source: 'image' | 'video';
}

export interface ConsistencyCheckShotResult {
  shotIndex: number;
  shotNo: string;
  overallScore: number;
  characterScore: number;
  productScore: number;
  sceneScore: number;
  needsRegeneration: boolean;
  items: ConsistencyCheckItem[];
  issues: Array<{
    severity: 'warning' | 'error';
    description: string;
    suggestion: string;
    source: 'image' | 'video';
  }>;
  source: 'image' | 'video';
  videoScore?: number;
}

export interface ConsistencyCheckResult {
  id: string;
  scriptId: string;
  productCode: string;
  characterId?: string;
  overallScore: number;
  characterConsistencyScore: number;
  productConsistencyScore: number;
  scriptAlignmentScore: number;
  imageQualityScore: number;
  status: ConsistencyCheckStatus;
  model: string;
  errorMessage: string;
  shotResults: ConsistencyCheckShotResult[];
  overallIssues: Array<{
    severity: 'warning' | 'error';
    description: string;
    suggestion: string;
    source: 'image' | 'video';
  }>;
  canSubmit: boolean;
  warningsToConfirm: string[];
  checkLevel: 'image' | 'video';
  videoConsistencyScore?: number;
  createdAt: string;
  updatedAt: string;
}

export interface ConsistencyCheckListItem {
  id: string;
  scriptId: string;
  productCode: string;
  characterId?: string;
  overallScore: number;
  status: ConsistencyCheckStatus;
  model: string;
  createdAt: string;
}

export interface ConsistencyCheckListResponse {
  items: ConsistencyCheckListItem[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ConsistencyCheckSummary {
  id: string;
  overallScore: number;
  characterConsistencyScore: number;
  productConsistencyScore: number;
  scriptAlignmentScore: number;
  imageQualityScore: number;
  videoConsistencyScore?: number;
  status: ConsistencyCheckStatus;
  checkLevel: 'image' | 'video';
  canSubmit: boolean;
  createdAt: string;
}

export interface RunConsistencyCheckRequest {
  scriptId: string;
  characterId?: string;
  checkLevel?: 'image' | 'video';
}

export interface RegenerateViewRequest {
  view: 'front' | 'side' | 'back';
  model?: string;
}



// ===== 开头脚本测试（Hook Test） =====

export const HOOK_TEST_STATUSES = [
  'pending',
  'running',
  'succeeded',
  'failed',
  'awaiting_video_confirm',
  'video_generating',
] as const;
export type HookTestStatus = (typeof HOOK_TEST_STATUSES)[number];
export const HOOK_TEST_STATUS_LABELS: Record<HookTestStatus, string> = {
  pending: '待开始',
  running: '运行中',
  succeeded: '已完成',
  failed: '失败',
  awaiting_video_confirm: '等待视频确认',
  video_generating: '视频生成中',
};

export const HOOK_TEST_STAGES = [
  'understand',
  'brainwriting',
  'scoring',
  'image_generation',
  'image_review',
  'video_generation',
  'refine',
] as const;
export type HookTestStage = (typeof HOOK_TEST_STAGES)[number];
export const HOOK_TEST_STAGE_LABELS: Record<HookTestStage, string> = {
  understand: '理解任务',
  brainwriting: '构思开头',
  scoring: '自我评分',
  image_generation: '生成开头画面',
  image_review: '图片一致性检查',
  video_generation: '生成测试视频',
  refine: '复盘修正',
};

export const HOOK_TYPES = [
  'life_scene',
  'product_closeup',
  'character_state',
  'before_after',
  'suspense_question',
  'creative_demo',
  'pain_point',
  'price_temptation',
] as const;
export type HookType = (typeof HOOK_TYPES)[number];
export const HOOK_TYPE_LABELS: Record<HookType, string> = {
  life_scene: '生活场景',
  product_closeup: '产品特写',
  character_state: '人物状态',
  before_after: '前后对比',
  suspense_question: '悬念提问',
  creative_demo: '创意演示',
  pain_point: '痛点开场',
  price_temptation: '价格诱惑',
};

export interface HookVariant {
  id: string;
  hookTestId: string;
  rank: number;
  hookText: string;
  visualDescription: string;
  dialogue: string;
  score: number;
  reasoning: string;
  imageUrl: string;
  imageModel: string;
  videoTaskId?: string;
  videoUrl: string;
  issues: string;
  createdAt: string;
  updatedAt: string;
}

export interface HookTestStep {
  id: string;
  hookTestId: string;
  stepNo: number;
  stage: HookTestStage;
  modelProvider: string;
  modelName: string;
  prompt: string;
  response: string;
  score?: number;
  status: 'pending' | 'running' | 'succeeded' | 'failed';
  latencyMs: number;
  errorMessage: string;
  createdAt: string;
}

export interface HookTest {
  id: string;
  productCode: string;
  productName: string;
  market: string;
  hookType: HookType | string;
  variantsCount: number;
  clipDuration: string;
  autoGenerateImage: boolean;
  autoGenerateVideo: boolean;
  status: HookTestStatus;
  currentRound: number;
  maxRounds: number;
  finalScores: Record<string, number>;
  errorMessage: string;
  createdAt: string;
  updatedAt: string;
}

export interface HookTestDetail extends HookTest {
  steps: HookTestStep[];
  variants: HookVariant[];
}

export interface HookTestListQuery {
  page?: number;
  pageSize?: number;
  status?: string;
  productCode?: string;
}

export interface CreateHookTestRequest {
  productCode: string;
  market: string;
  hookType: string;
  variantsCount?: number;
  clipDuration?: number;
  autoGenerateImage?: boolean;
  autoGenerateVideo?: boolean;
}

export interface CreateHookTestResponse {
  id: string;
  status: HookTestStatus;
}

export interface ConfirmHookVideoRequest {
  variantIds: string[];
}

export interface SaveHookAsScriptRequest {
  variantId: string;
  scriptCode: string;
  scriptName: string;
}

export interface HookTestRetryRequest {
  stepId: string;
}

export const HOOK_TEST_REF_CATEGORIES = ['product', 'character', 'scene'] as const;
export type HookTestRefCategory = (typeof HOOK_TEST_REF_CATEGORIES)[number];
export const HOOK_TEST_REF_CATEGORY_LABELS: Record<HookTestRefCategory, string> = {
  product: '产品参考图',
  character: '人物参考图',
  scene: '场景参考图',
};
export const HOOK_TEST_REF_SOURCE_TYPES = ['upload', 'product_library', 'character_library'] as const;
export type HookTestRefSourceType = (typeof HOOK_TEST_REF_SOURCE_TYPES)[number];
export const MAX_HOOK_TEST_REF_IMAGES = 9;

export interface HookTestReferenceImage {
  id: string;
  hookTestId: string;
  category: HookTestRefCategory;
  imageUrl: string;
  thumbnailUrl?: string;
  filePath?: string;
  bucketId?: string;
  displayOrder: number;
  label?: string;
  note?: string;
  source: string;
  sourceRef?: string;
  sourceType: HookTestRefSourceType;
  sourceRefId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AddHookTestRefImageRequest {
  category: HookTestRefCategory;
  imageUrl: string;
  filePath?: string;
  bucketId?: string;
  label?: string;
  note?: string;
  source?: string;
  sourceRef?: string;
  sourceType?: HookTestRefSourceType;
  sourceRefId?: string;
}

export interface UpdateHookTestRefImageRequest {
  label?: string;
  note?: string;
  category?: HookTestRefCategory;
  displayOrder?: number;
}

// ===== 角色管理 =====

export const ROLE_MEMBER_SPECIAL_SCOPES = [
  'all_employees',
  'internet_public',
  'app_developers',
] as const;
export type RoleMemberSpecialScope =
  (typeof ROLE_MEMBER_SPECIAL_SCOPES)[number];
export const ROLE_MEMBER_SPECIAL_SCOPE_LABELS: Record<
  RoleMemberSpecialScope,
  string
> = {
  all_employees: '企业全员',
  internet_public: '互联网公开',
  app_developers: '应用开发者',
};




export interface ForceRoleMemberUsers {
  type: 'user';
  ids: string[];
}

export interface ForceRoleMemberDepartments {
  type: 'department';
  ids: string[];
  names: string[];
}

export interface ForceRoleMemberChats {
  type: 'chat';
  ids: string[];
  names: string[];
  avatars: string[];
}

export type ForceRoleMember =
  | ForceRoleMemberUsers
  | ForceRoleMemberDepartments
  | ForceRoleMemberChats;

export interface ForceRoleDTO {
  bizID: string;
  name: string;
  description: string;
  members: ForceRoleMember[];
  specialScopes: RoleMemberSpecialScope[];
  memberCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateRoleRequest {
  bizID: string;
  name: string;
  description?: string;
}

export interface UpdateRoleRequest {
  name?: string;
  description?: string;
}

export interface AddMembersRequest {
  userIds?: string[];
  departmentIds?: string[];
  chatIds?: string[];
  specialScopes?: RoleMemberSpecialScope[];
}

export interface RemoveMembersRequest {
  userIds?: string[];
  departmentIds?: string[];
  chatIds?: string[];
  specialScopes?: RoleMemberSpecialScope[];
}

export interface SearchMembersRequest {
  keyword: string;
  type: 'user' | 'department' | 'chat';
  page?: number;
  pageSize?: number;
}

// ===== 费用统计 =====

export const COST_LOG_STATUSES = ['success', 'failed'] as const;
export type CostLogStatus = (typeof COST_LOG_STATUSES)[number];
export const COST_LOG_STATUS_LABELS: Record<CostLogStatus, string> = {
  success: '成功',
  failed: '失败',
};

export const COST_RANGES = ['today', 'week', 'month', 'custom'] as const;
export type CostRange = (typeof COST_RANGES)[number];
export const isCostRange = (v: string): v is CostRange =>
  (COST_RANGES as readonly string[]).includes(v);
export const COST_RANGE_LABELS: Record<CostRange, string> = {
  today: '今日',
  week: '本周',
  month: '本月',
  custom: '自定义',
};

export const COST_GRANULARITIES = ['day', 'hour'] as const;
export type CostGranularity = (typeof COST_GRANULARITIES)[number];

export const COST_RECORD_TYPES = ['all', 'estimated', 'actual'] as const;
export type CostRecordType = (typeof COST_RECORD_TYPES)[number];
export const isCostRecordType = (v: string): v is CostRecordType =>
  (COST_RECORD_TYPES as readonly string[]).includes(v);
export const COST_RECORD_TYPE_LABELS: Record<CostRecordType, string> = {
  all: '全部',
  estimated: '预估',
  actual: '实扣',
};

export const PROVIDER_NAME_MAP: Record<string, string> = {
  provider_a: '智颖AI',
  provider_b: '智增增',
};

export const TASK_TYPE_NAME_MAP: Record<string, string> = {
  video_generation: '视频生成',
  image_generation: '图片生成',
  text: '文本生成',
  vision: '视觉理解',
  video_understanding: '视频理解',
  video_editing: '视频剪辑',
  script_generation: '脚本生成',
  product_extract: '产品提炼',
  consistency_check: '一致性自查',
  audio_transcription: '音频转写',
  speech_synthesis: '语音合成',
  asr: '语音识别',
  tts: '语音合成',
  video: '视频生成',
  image: '图片生成',
};

// ===== 系统设置 =====

export interface SystemSettingItem {
  key: string;
  value: string | number;
  valueType: 'string' | 'number' | 'boolean' | 'json';
  description?: string;
}

export interface SystemSettingsListResponse {
  items: SystemSettingItem[];
}

export interface UpdateSystemSettingRequest {
  value: string | number;
  description?: string;
}

// ===== 费用统计 =====

export interface CostOverviewResponse {
  totalCost: number;
  totalCalls: number;
  todayCost: number;
  currency?: string;
  providerBreakdown: Array<{
    provider: string;
    providerName: string;
    cost: number;
    calls: number;
    percentage: number;
  }>;
  taskTypeBreakdown: Array<{
    taskType: string;
    taskTypeName: string;
    cost: number;
    calls: number;
  }>;
}

export interface CostTrendResponse {
  items: Array<{ date: string; cost: number; calls: number; recordType?: string; currency?: string }>;
  currency?: string;
}

export interface VideoTaskCostItem {
  id: string;
  taskNo: string;
  provider: string;
  model: string;
  status: string;
  duration: string;
  resolution: string;
  pointsCharged: number;
  cost: number;
  productName: string;
  recordType?: 'estimated' | 'actual';
  currency?: string;
  createdAt: string;
  completedAt: string | null;
}

export interface VideoTaskCostListResponse {
  items: VideoTaskCostItem[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ProviderCostDetailResponse {
  items: Array<{
    provider: string;
    providerName: string;
    totalCost: number;
    totalCalls: number;
    modelBreakdown: Array<{
      model: string;
      cost: number;
      calls: number;
      unitPrice: string | null;
    }>;
  }>;
}

// 按关联任务聚合
export interface RefCostBreakdownResponse {
  items: Array<{
    refType: string;
    refId: string;
    refName: string;
    cost: number;
    calls: number;
    percentage: number;
  }>;
  totalCost: number;
}

// 按产品聚合
export interface ProductCostBreakdownResponse {
  items: Array<{
    productCode: string;
    productName: string;
    category: string;
    cost: number;
    calls: number;
    percentage: number;
  }>;
  totalCost: number;
}

// ===== 预算管理 =====

export const BUDGET_STATUSES = ['normal', 'warning', 'exceeded'] as const;
export type BudgetStatus = (typeof BUDGET_STATUSES)[number];
export const BUDGET_STATUS_LABELS: Record<BudgetStatus, string> = {
  normal: '正常',
  warning: '预警',
  exceeded: '已超支',
};

export interface CostBudget {
  id: string;
  month: string;
  budgetAmount: number;
  warningThreshold: number;
  enabled: boolean;
  remark: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UpsertBudgetRequest {
  month: string;
  budgetAmount: number;
  warningThreshold?: number;
  enabled?: boolean;
  remark?: string;
}

export interface BudgetStatusResponse {
  month: string;
  budgetAmount: number;
  spentAmount: number;
  usedPercent: number;
  status: BudgetStatus;
  warningThreshold: number;
  remainingAmount: number;
}

// ===== 成本预估 =====

export const COST_ESTIMATE_TASK_TYPES = [
  'video_generation',
  'image_generation',
  'text',
] as const;
export type CostEstimateTaskType = (typeof COST_ESTIMATE_TASK_TYPES)[number];

export interface CostEstimateResponse {
  taskType: string;
  model: string;
  estimate: number | null;
  reliable: boolean;
  sampleCount: number;
  unit?: string;
  note?: string;
}


export interface SearchMemberItem {
  id: string;
  name: string;
  avatar?: string;
  type: 'user' | 'department' | 'chat';
}

export interface SearchResponse {
  items: SearchMemberItem[];
  total: number;
}

// ===== 权限管理 =====

export interface AuthzPermission {
  id: string;
  action: string;
  subject: string;
  description: string;
}

export interface AuthzRolePermission {
  id: string;
  roleKey: string;
  permissionId: string;
  action: string;
  subject: string;
}

export interface BatchUpdateRoleMappingsRequest {
  roleKey: string;
  addPermissionIds: string[];
  removePermissionIds: string[];
}

// ===== 任务绑定健康检查 =====

export interface TaskBindingHealthWarning {
  taskType: AiTaskType;
  taskLabel: string;
  level: 'warning' | 'error';
  message: string;
  primaryProvider: string | null;
  primaryModel: string;
  fallbackCount: number;
  totalAvailable: number;
}

export interface TaskBindingHealthCheckResponse {
  overallStatus: 'healthy' | 'warning' | 'error';
  totalTaskTypes: number;
  healthyCount: number;
  warningCount: number;
  errorCount: number;
  warnings: TaskBindingHealthWarning[];
}

// ===== 脚本批量翻译异步任务 =====


export interface BatchLocalizeStartResponse {
  taskId: string;
  total: number;
}

export interface BatchLocalizeStatusResponse {
  taskId: string;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  total: number;
  completed: number;
  failed: number;
  currentScriptName?: string;
  errors?: Array<{ scriptId: string; message: string }>;
}

export interface BatchLocalizeStartResponse {
  taskId: string;
  total: number;
}

export interface BatchLocalizeStatusResponse {
  taskId: string;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  total: number;
  completed: number;
  failed: number;
  currentScriptName?: string;
  errors?: Array<{ scriptId: string; message: string }>;
}

export interface FillChineseTranslationStartResponse {
  taskId: string;
  total: number;
}

// ===== 分镜图异步生成任务 =====

export const STORYBOARD_TASK_STATUSES = [
  'idle',
  'pending',
  'processing',
  'completed',
  'failed',
] as const;
export type StoryboardTaskStatus = (typeof STORYBOARD_TASK_STATUSES)[number];

export interface StoryboardTaskState {
  taskId: string;
  status: StoryboardTaskStatus;
  total: number;
  completed: number;
  failed: number;
  errorMessage?: string;
}

export interface StoryboardStartResponse {
  taskId: string;
  status: StoryboardTaskStatus;
}

export interface StoryboardStatusResponse {
  status: StoryboardTaskStatus;
  total: number;
  completed: number;
  failed: number;
  errorMessage?: string;
  shots?: ScriptShot[];
}

// ===== 字幕动画 & BGM 曲目白名单 =====

export const SUBTITLE_ANIMATIONS = ['fade', 'pop', 'typewriter', 'wave', 'slide-up'] as const;
export type SubtitleAnimation = (typeof SUBTITLE_ANIMATIONS)[number];
export const SUBTITLE_ANIMATION_LABELS: Record<SubtitleAnimation, string> = {
  fade: '淡入淡出',
  pop: '弹出',
  typewriter: '打字机',
  wave: '波浪',
  'slide-up': '上滑',
};

export const BGM_TRACK_IDS = [
  'upbeat-pop',
  'energetic-electronic',
  'dramatic-cinematic',
  'chill-relaxing',
  'inspiring-piano',
  'tropical-house',
  'lofi-beats',
  'epic-cinematic',
  'punchy-sales',
  'ambient-pad',
] as const;
export type BgmTrackId = (typeof BGM_TRACK_IDS)[number];
export const BGM_TRACK_LABELS: Record<BgmTrackId, string> = {
  'upbeat-pop': '欢快流行',
  'energetic-electronic': '活力电子',
  'dramatic-cinematic': '紧张大气',
  'chill-relaxing': '轻松舒缓',
  'inspiring-piano': '温暖励志',
  'tropical-house': '热带浩室',
  'lofi-beats': 'Lo-Fi 节拍',
  'epic-cinematic': '史诗交响',
  'punchy-sales': '叫卖节奏',
  'ambient-pad': '氛围铺底',
};

// ==================== Creative Tracking（创意采集） ====================

export const CREATOR_PLATFORMS = ['douyin', 'tiktok', 'xhs', 'instagram', 'other'] as const;
export type CreatorPlatform = (typeof CREATOR_PLATFORMS)[number];
export const isCreatorPlatform = (v: string): v is CreatorPlatform =>
  (CREATOR_PLATFORMS as readonly string[]).includes(v);
export const CREATOR_PLATFORM_LABELS: Record<CreatorPlatform, string> = {
  douyin: '抖音',
  tiktok: 'TikTok',
  xhs: '小红书',
  instagram: 'Instagram',
  other: '其他',
};

export const CREATOR_ACCOUNT_TYPES = [
  'product_script',
  'creative_tutorial',
  'outfit_transition',
  'operation',
  'other',
] as const;
export type CreatorAccountType = (typeof CREATOR_ACCOUNT_TYPES)[number];
export const isCreatorAccountType = (v: string): v is CreatorAccountType =>
  (CREATOR_ACCOUNT_TYPES as readonly string[]).includes(v);
export const CREATOR_ACCOUNT_TYPE_LABELS: Record<CreatorAccountType, string> = {
  product_script: '产品脚本类',
  creative_tutorial: '创意教学类',
  outfit_transition: '变装穿搭类',
  operation: '运营打法类',
  other: '其他',
};

export const CREATIVE_ANALYSIS_STATUSES = [
  'pending',
  'analyzing',
  'succeeded',
  'failed',
  'skipped',
] as const;
export type CreativeAnalysisStatus = (typeof CREATIVE_ANALYSIS_STATUSES)[number];
export const isCreativeAnalysisStatus = (v: string): v is CreativeAnalysisStatus =>
  (CREATIVE_ANALYSIS_STATUSES as readonly string[]).includes(v);
export const CREATIVE_ANALYSIS_STATUS_LABELS: Record<CreativeAnalysisStatus, string> = {
  pending: '待分析',
  analyzing: '分析中',
  succeeded: '分析完成',
  failed: '分析失败',
  skipped: '已跳过',
};

export const CREATIVE_SCRIPT_STATUSES = [
  'none',
  'generating',
  'succeeded',
  'failed',
] as const;
export type CreativeScriptStatus = (typeof CREATIVE_SCRIPT_STATUSES)[number];
export const isCreativeScriptStatus = (v: string): v is CreativeScriptStatus =>
  (CREATIVE_SCRIPT_STATUSES as readonly string[]).includes(v);
export const CREATIVE_SCRIPT_STATUS_LABELS: Record<CreativeScriptStatus, string> = {
  none: '未生成',
  generating: '生成中',
  succeeded: '已生成',
  failed: '生成失败',
};

export const CREATIVE_CONTENT_TYPES = ['video', 'image_carousel'] as const;
export type CreativeContentType = (typeof CREATIVE_CONTENT_TYPES)[number];
export const CREATIVE_CONTENT_TYPE_LABELS: Record<CreativeContentType, string> = {
  video: '视频',
  image_carousel: '图集',
};

export const CREATIVE_RUN_STATUSES = ['running', 'completed', 'failed', 'partial'] as const;
export type CreativeRunStatus = (typeof CREATIVE_RUN_STATUSES)[number];
export const CREATIVE_RUN_STATUS_LABELS: Record<CreativeRunStatus, string> = {
  running: '进行中',
  completed: '已完成',
  failed: '失败',
  partial: '部分完成',
};

export interface CreatorAccount {
  id: string;
  name: string;
  platform: CreatorPlatform;
  profileUrl: string;
  accountType: CreatorAccountType;
  contentFocus: string;
  isEnabled: boolean;
  lastFetchedAt?: string;
  lastVideoCount: number;
  priority: number;
  remark: string;
  createdAt: string;
  createdBy?: string;
}

export interface CreativeVideo {
  id: string;
  creatorId?: string;
  creatorName?: string;
  platformVideoId: string;
  platform: CreatorPlatform;
  title: string;
  videoUrl: string;
  videoFilePath: string;
  contentType: CreativeContentType;
  analysisStatus: CreativeAnalysisStatus;
  scriptStatus: CreativeScriptStatus;
  asrText: string;
  isVisualOnly: boolean;
  creativeSummary: string;
  analysisStructure: VideoAnalysisStructure;
  matchedProducts: MatchedProduct[];
  generatedScriptIds: string[];
  errorMessage: string;
  retryCount: number;
  batchDate?: string;
  createdAt: string;
  createdBy?: string;
}

export interface CreativeTrackingRun {
  id: string;
  runDate: string;
  status: CreativeRunStatus;
  totalNewVideos: number;
  scriptsGenerated: number;
  creatorResults: Record<string, { newVideos: number; scriptsGenerated: number; error?: string }>;
  errorMessage: string;
  startedAt?: string;
  completedAt?: string;
  createdAt: string;
  /** 分析成功 / 失败条数（按批次日期回查视频记录） */
  analysisSucceeded?: number;
  analysisFailed?: number;
  /** 脚本生成成功 / 失败条数 */
  scriptSucceeded?: number;
  scriptFailed?: number;
  /** 批次耗时（秒） */
  durationSec?: number | null;
}

export interface CreatorListQuery {
  page?: number;
  pageSize?: number;
  platform?: CreatorPlatform;
  isEnabled?: boolean;
  keyword?: string;
}

export interface CreatorListResponse {
  items: CreatorAccount[];
  total: number;
  page: number;
  pageSize: number;
}

export interface CreateCreatorDto {
  name: string;
  platform: CreatorPlatform;
  profileUrl: string;
  accountType: CreatorAccountType;
  contentFocus?: string;
  isEnabled?: boolean;
  priority?: number;
  remark?: string;
}

export interface UpdateCreatorDto {
  name?: string;
  platform?: CreatorPlatform;
  profileUrl?: string;
  accountType?: CreatorAccountType;
  contentFocus?: string;
  isEnabled?: boolean;
  priority?: number;
  remark?: string;
}

export interface BatchUpsertCreatorsDto {
  items: CreateCreatorDto[];
}

export interface BatchUpsertCreatorsResult {
  total: number;
  created: number;
  updated: number;
  failed: number;
  items: CreatorAccount[];
  errors: Array<{ index: number; message: string }>;
}

export interface CreativeVideoListQuery {
  page?: number;
  pageSize?: number;
  creatorId?: string;
  analysisStatus?: CreativeAnalysisStatus;
  scriptStatus?: CreativeScriptStatus;
  batchDate?: string;
  keyword?: string;
}

export interface CreativeVideoListResponse {
  items: CreativeVideo[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ImportVideosDto {
  urls: string[];
  creatorId?: string;
  platform?: CreatorPlatform;
}

export interface ImportResult {
  total: number;
  imported: number;
  skipped: number;
  failed: number;
  items: CreativeVideo[];
  errors: { url: string; message: string }[];
}

export interface BatchAnalyzeDto {
  ids: string[];
  modelOverrides?: ModelOverrideMap;
}

export interface UploadLocalVideoDto {
  platform: CreatorPlatform;
  platformVideoId: string;
  creatorAccountId?: string;
}

// 脚本来源枚举扩展：creative_tracking
export const SCRIPT_SOURCE_CREATIVE_TRACKING = 'creative_tracking';

// ===== 产品套图 =====
export const PRODUCT_IMAGE_SET_STATUSES = [
  'queued',
  'generating',
  'succeeded',
  'failed',
] as const;
export type ProductImageSetStatus =
  (typeof PRODUCT_IMAGE_SET_STATUSES)[number];
export const PRODUCT_IMAGE_SET_STATUS_LABELS: Record<
  ProductImageSetStatus,
  string
> = {
  queued: '排队中',
  generating: '生成中',
  succeeded: '已完成',
  failed: '失败',
};

export const PRODUCT_IMAGE_TEMPLATES = [
  'main_hero',
  'material_detail',
  'daily_outfit',
  'before_after',
  'selling_point',
] as const;
export type ProductImageTemplate =
  (typeof PRODUCT_IMAGE_TEMPLATES)[number];
export const PRODUCT_IMAGE_TEMPLATE_LABELS: Record<
  ProductImageTemplate,
  string
> = {
  main_hero: '主图首图',
  material_detail: '材质细节特写',
  daily_outfit: '日常穿搭场景',
  before_after: '前后对比图',
  selling_point: '卖点功能图',
};

export interface ProductImageSetItem {
  id: string;
  setId: string;
  templateKey: ProductImageTemplate;
  templateName: string;
  prompt: string;
  negativePrompt?: string;
  status: ProductImageSetStatus;
  resultUrl?: string;
  thumbnailUrl?: string;
  filePath?: string;
  thumbFilePath?: string;
  providerName?: string;
  modelName?: string;
  pointsCharged: number;
  errorMessage?: string;
  latencyMs?: number;
  createdAt: string;
  completedAt?: string;
  sellingTextVi?: string;
  sellingTextZh?: string;
  stickerPosition?: string;
  compositeResultUrl?: string;
  compositeFilePath?: string;
  retryCount: number;
  characterDescription?: string;
  referenceImageUrls?: string[];
}

export interface ProductImageSet {
  id: string;
  setNo: string;
  productCode: string;
  productName: string;
  market: string;
  characterId?: string;
  characterName?: string;
  status: ProductImageSetStatus;
  totalImages: number;
  completedImages: number;
  estimatedPoints: number;
  actualPoints: number;
  errorMessage?: string;
  items: ProductImageSetItem[];
  createdAt: string;
  completedAt?: string;
  characterDescription?: string;
  characterReferenceImages?: string[];
  retryCount: number;
  sellingCopyGenerated: boolean;
}

export interface CreateProductImageSetRequest {
  productCode: string;
  market: string;
  characterId?: string;
  modelOverrides?: ModelOverrideMap;
}

export interface ProductImageSetListResponse {
  items: ProductImageSet[];
  total: number;
  page: number;
  pageSize: number;
}

export interface LayoutRegion {
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  type: 'text' | 'image' | 'mixed' | 'graphic';
  contentHint: string;
}

export interface TextZone {
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  maxChars: number;
  fontSize: string;
  align: 'left' | 'center' | 'right';
  lineHeight?: string;
  maxLines?: number;
}

export interface TextPolicy {
  language: 'auto' | 'zh' | 'vi' | 'th' | 'id' | 'en';
  maxCharsPerLine: number;
  minFontSizeRatio: number;
  contrast: 'dark_on_light' | 'light_on_dark' | 'outline';
  mixedLang: boolean;
  safeMarginPercent: number;
}

export interface AbVariant {
  variantKey: string;
  title: string;
  subtitle: string;
}

export interface DesignPrinciple {
  id: string;
  principleNo: number;
  keyName: string;
  title: string;
  description: string;
  constraintRule: string;
  categoryScope: string;
  isEnabled: boolean;
  sortOrder: number;
}

export interface SellingPointItem {
  label: string;
  value: string;
}

export interface ProductImageTemplateDef {
  id: string;
  category: string;
  templateKey: string;
  name: string;
  purpose?: string;
  promptTemplate: string;
  negativePrompt?: string;
  aspectRatio: string;
  refImageStrategy: string;
  stickerPosition: string;
  sortOrder: number;
  isEnabled: boolean;
  version: number;
  layoutType: string;
  layoutRegions: LayoutRegion[];
  textZones: TextZone[];
  maxTitleChars: number;
  maxSubtitleChars: number;
  sampleImageUrl?: string;
  sellingPoints: SellingPointItem[];
  templateGroup: string;
  designPrincipleRefs: string[];
  textPolicy: TextPolicy;
  abVariants: AbVariant[];
  principleVersion: number;
}

export interface ProductTemplateGroup {
  category: string;
  categoryLabel: string;
  isGeneric: boolean;
  templates: ProductImageTemplateDef[];
}

export interface TemplatePreviewRequest {
  productCode: string;
  templateId: string;
  market?: string;
  characterId?: string;
}

export interface TemplatePreviewResponse {
  prompt: string;
  negativePrompt: string;
  template: ProductImageTemplateDef;
}

// ===== 分镜成片编排（Flow Run） =====

export const FLOW_RUN_STATUSES = [
  'draft',
  'queued',
  'prompting',
  'generating',
  'editing',
  'titling',
  'succeeded',
  'failed',
  'canceled',
] as const;
export type FlowRunStatus = (typeof FLOW_RUN_STATUSES)[number];
export const isFlowRunStatus = (v: string): v is FlowRunStatus =>
  (FLOW_RUN_STATUSES as readonly string[]).includes(v);
export const FLOW_RUN_STATUS_LABELS: Record<FlowRunStatus, string> = {
  draft: '草稿',
  queued: '排队中',
  prompting: '拼接提示词',
  generating: '逐镜生成中',
  editing: '剪辑合成中',
  titling: '生成发布文案',
  succeeded: '已完成',
  failed: '失败',
  canceled: '已取消',
};

export const FLOW_RUN_STAGES = [
  'draft',
  'prompt_assembly',
  'shot_generation',
  'video_editing',
  'title_generation',
  'completed',
] as const;
export type FlowRunStage = (typeof FLOW_RUN_STAGES)[number];
export const FLOW_RUN_STAGE_LABELS: Record<FlowRunStage, string> = {
  draft: '准备中',
  prompt_assembly: '拼接提示词',
  shot_generation: '逐镜生成',
  video_editing: '剪辑合成',
  title_generation: '生成发布文案',
  completed: '已完成',
};

export const FLOW_SHOT_STATUSES = [
  'pending',
  'queued',
  'processing',
  'succeeded',
  'failed',
  'skipped',
] as const;
export type FlowShotStatus = (typeof FLOW_SHOT_STATUSES)[number];
export const isFlowShotStatus = (v: string): v is FlowShotStatus =>
  (FLOW_SHOT_STATUSES as readonly string[]).includes(v);
export const FLOW_SHOT_STATUS_LABELS: Record<FlowShotStatus, string> = {
  pending: '待生成',
  queued: '排队中',
  processing: '生成中',
  succeeded: '已完成',
  failed: '失败',
  skipped: '已跳过',
};

export interface FlowRunShot {
  id: string;
  runId: string;
  shotNo: string;
  status: FlowShotStatus;
  videoTaskId?: string;
  prompt?: string;
  referenceImages?: ReferenceImageItem[];
  storyboardImageUrl?: string;
  duration?: string;
  errorMessage?: string;
  startedAt?: string;
  completedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface FlowRun {
  id: string;
  runNo: string;
  scriptId: string;
  productId?: string;
  characterId?: string;
  market: string;
  status: FlowRunStatus;
  currentStage: FlowRunStage;
  stageProgress: number;
  totalProgress: number;
  totalShots: number;
  completedShots: number;
  failedShots: number;
  shotOrder?: string[];
  resolution: string;
  aspectRatio: string;
  duration?: string;
  stylePrompt?: string;
  autoGenerateTitle: boolean;
  finalVideoId?: string;
  errorMessage?: string;
  shots: FlowRunShot[];
  createdAt: string;
  updatedAt: string;
}

export interface FlowRunDetail extends FlowRun {
  shots: FlowRunShot[];
}

export interface FlowRunListQuery {
  page?: number;
  pageSize?: number;
  scriptId?: string;
  status?: FlowRunStatus;
}

export interface CreateFlowRunRequest {
  scriptId: string;
  productId?: string;
  characterId?: string;
  market?: string;
  shotNos?: string[];
  resolution?: string;
  aspectRatio?: string;
  duration?: string;
  stylePrompt?: string;
  autoGenerateTitle?: boolean;
  showChineseSubtitle?: boolean;
  bgmEnabled?: boolean;
  transitionStyle?: string;
  subtitleStyle?: string;
  bgmTrackId?: string;
  bgmVolume?: number;
  bgmDucking?: boolean;
  subtitleAnimation?: string;
  enableKenBurns?: boolean;
  colorPreset?: string;
  showStickers?: boolean;
  crf?: number;
  ttsVoiceId?: string;
  subtitlePosition?: string;
  subtitleHighlightColor?: string;
  presetName?: string;
  dryRun?: boolean;
}

export interface CreateFlowRunResponse {
  runId: string;
  runNo: string;
  totalShots: number;
  estimatedDuration?: string;
}

export interface FlowRunListResponse {
  items: FlowRun[];
  total: number;
  page: number;
  pageSize: number;
}

export interface FlowRunEstimateResponse {
  totalShots: number;
  estimatedTotalDuration: string;
  estimatedPoints: number;
  concurrencyLimit: number;
}

// ===== Agent 指令台 =====

export const AGENT_RUN_STATUSES = [
  'planning',
  'awaiting_confirm',
  'running',
  'succeeded',
  'failed',
  'canceled',
] as const;
export type AgentRunStatus = (typeof AGENT_RUN_STATUSES)[number];
export const isAgentRunStatus = (v: string): v is AgentRunStatus =>
  (AGENT_RUN_STATUSES as readonly string[]).includes(v);
export const AGENT_RUN_STATUS_LABELS: Record<AgentRunStatus, string> = {
  planning: '规划中',
  awaiting_confirm: '待确认',
  running: '执行中',
  succeeded: '已完成',
  failed: '失败',
  canceled: '已取消',
};

export const AGENT_STEP_STATUSES = [
  'pending',
  'running',
  'succeeded',
  'failed',
  'skipped',
] as const;
export type AgentStepStatus = (typeof AGENT_STEP_STATUSES)[number];
export const isAgentStepStatus = (v: string): v is AgentStepStatus =>
  (AGENT_STEP_STATUSES as readonly string[]).includes(v);

export const AGENT_INTENTS = [
  'image_set',
  'video_batch',
  'ingest_viral',
  'search_product',
  'search_script',
  'list_final_videos',
  'unknown',
] as const;
export type AgentIntent = (typeof AGENT_INTENTS)[number];

export interface AgentPlanStep {
  stepNo: number;
  toolName: string;
  toolParams: Record<string, unknown>;
  description: string;
  estimatedCost?: number;
  estimatedMinutes?: number;
}

export interface AgentResultItem {
  type: string;
  title: string;
  url?: string;
  id?: string;
  meta?: Record<string, unknown>;
}

export interface AgentRun {
  id: string;
  runNo: string;
  userInput: string;
  intent?: string;
  slots: Record<string, unknown>;
  steps: AgentPlanStep[];
  needConfirm: boolean;
  estimatedCost: number;
  estimatedMinutes: number;
  risks: string[];
  status: AgentRunStatus;
  results: AgentResultItem[];
  errorMessage?: string;
  dryRun: boolean;
  market?: string;
  productCode?: string;
  source: string;
  createdAt: string;
  updatedAt: string;
}

export interface AgentRunStep {
  id: string;
  runId: string;
  stepNo: number;
  toolName: string;
  toolParams: Record<string, unknown>;
  status: AgentStepStatus;
  result?: Record<string, unknown>;
  errorMessage?: string;
  startedAt?: string;
  completedAt?: string;
  latencyMs?: number;
}

export interface AgentCommandRequest {
  text: string;
  market?: string;
  productCode?: string;
  dryRun?: boolean;
}

export interface AgentCommandResponse {
  runId: string;
  runNo: string;
  intent: string;
  slots: Record<string, unknown>;
  steps: AgentPlanStep[];
  needConfirm: boolean;
  estimatedCost: number;
  estimatedMinutes: number;
  risks: string[];
  status: AgentRunStatus;
}

export interface AgentRunDetailResponse {
  run: AgentRun;
  steps: AgentRunStep[];
}

export interface AgentRunListResponse {
  items: AgentRun[];
  total: number;
  page: number;
  pageSize: number;
}

