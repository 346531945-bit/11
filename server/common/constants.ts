/**
 * 集中常量文件
 * 各模块的硬编码阈值、批次大小、超时、默认参数等统一在此维护
 * 所有值只读（as const），禁止运行时修改
 */

// ===== 系统级 =====
export const SYSTEM = {
  /** 系统操作员 ID（定时轮询、超时处理等自动操作的操作者） */
  OPERATOR_ID: 'system',
} as const;

// ===== 视频任务（video-tasks） =====
export const VIDEO_TASKS = {
  /** 定时轮询间隔（毫秒） */
  POLL_INTERVAL_MS: 30_000,
  /** 单次轮询最大处理任务数 */
  POLL_BATCH_SIZE: 50,
  /** 任务超时时间（小时），超过此时长仍在处理则标记为失败 */
  TIMEOUT_HOURS: 2,
  /** 超时扫描单次最大更新行数 */
  TIMEOUT_SCAN_LIMIT: 100,
  /** 视频时长档位（秒），向上取整到最近档位 */
  DURATION_TIERS: [4, 6, 8, 15, 20, 30] as readonly number[],
} as const;

// ===== 成片渲染（final-videos） =====
export const FINAL_VIDEO = {
  /** 进度上报阈值（百分比），变化小于此值不上报 DB，减少写入 */
  PROGRESS_THRESHOLD: 2,
  /** ffmpeg 归一化单条分镜视频超时（毫秒） */
  FFMPEG_NORMALIZE_VIDEO_TIMEOUT_MS: 180_000,
  /** ffmpeg 归一化单条配音超时（毫秒） */
  FFMPEG_NORMALIZE_AUDIO_TIMEOUT_MS: 60_000,
  /** ffmpeg 生成静音音轨超时（毫秒） */
  FFMPEG_SILENT_AUDIO_TIMEOUT_MS: 30_000,
  /** ffmpeg 最终压缩成片超时（毫秒） */
  FFMPEG_COMPRESS_TIMEOUT_MS: 600_000,
  /** ffmpeg 生成缩略图超时（毫秒） */
  FFMPEG_THUMBNAIL_TIMEOUT_MS: 30_000,
  /** ffprobe 探测视频信息超时（毫秒） */
  FFPROBE_VIDEO_TIMEOUT_MS: 15_000,
  /** ffprobe 探测音频信息超时（毫秒） */
  FFPROBE_AUDIO_TIMEOUT_MS: 10_000,
  /** ffmpeg 批量抽帧超时（毫秒） */
  FFMPEG_EXTRACT_FRAMES_TIMEOUT_MS: 120_000,
  /** 单帧质量评估超时（毫秒） */
  FFMPEG_FRAME_QUALITY_TIMEOUT_MS: 10_000,
  /** 封面帧下载视频超时（毫秒） */
  COVER_FRAME_DOWNLOAD_TIMEOUT_MS: 120_000,
  /** 默认抽帧数量 */
  COVER_FRAME_DEFAULT_COUNT: 12,
  /** 候选封面保留数量（top N） */
  COVER_FRAME_CANDIDATE_COUNT: 6,
  /** 任务超时时间（小时），超过此时长仍在 queued/prechecking/processing 则标记为失败 */
  TIMEOUT_HOURS: 4,
  /** 超时扫描间隔（毫秒） */
  TIMEOUT_SCAN_INTERVAL_MS: 10 * 60 * 1000,
  /** 超时扫描单次最大更新行数 */
  TIMEOUT_SCAN_LIMIT: 100,
} as const;

// ===== 脚本模块（scripts） =====
export const SCRIPTS = {
  /** 批量任务状态清理延迟（毫秒），默认 1 小时 */
  TASK_CLEANUP_MS: 60 * 60 * 1000,
  /** 分镜图生成超时阈值（毫秒），超 30 分钟仍在处理则标记失败 */
  STORYBOARD_TIMEOUT_MS: 30 * 60 * 1000,
  /** 分镜图超时扫描间隔（毫秒） */
  STORYBOARD_TIMEOUT_SCAN_INTERVAL_MS: 10 * 60 * 1000,
  /** 分镜图超时扫描单次最大更新行数 */
  STORYBOARD_TIMEOUT_SCAN_LIMIT: 100,
  /** 批量翻译/补全中文批次大小 */
  BATCH_TRANSLATE_SIZE: 10,
  /** 批量扩充（enrich）批次大小，逐张处理避免并发超限 */
  BATCH_ENRICH_SIZE: 1,
} as const;

// ===== 产品匹配（product-matcher） =====
export const PRODUCT_MATCHER = {
  /** 默认最低匹配分数阈值，低于此分数返回空列表 */
  DEFAULT_MIN_SCORE: 40,
  /** 默认返回 top N 个匹配产品 */
  DEFAULT_LIMIT: 10,
  /** 候选兜底模式下的最低分数（品类一致+市场一致时的保底分） */
  FALLBACK_MIN_SCORE: 15,
  /**
   * 品类同义词归一化表：标准品类标签 → 同义词/上下位词/别名列表
   * 匹配时将拆解类目与产品类目都映射到标准标签，标签有交集即视为品类匹配
   * 维护说明：新增品类时只在对应标准标签的 synonyms 数组里加词即可
   */
  CATEGORY_NORM: {
    shapewear: {
      label: '塑身裤/收腹裤类',
      synonyms: [
        '塑身裤', '塑形裤', '收腹裤', '收腹内裤', '塑形内衣',
        '高腰塑形', '高腰塑身', '高腰收腹', '提臀裤', '塑形短裤',
        '高腰短裤', '高腰长腿', '高腰内裤', '高腰塑身裤', '高腰收腹裤',
        '塑身短裤', '收腹短裤', '美臀裤', '束腰裤', '塑腰裤',
        '腰腹塑形', '腰腹塑身', '腰腹收紧',
        // 英/越语常见拼写（越语场景下可能混出少量英文类目词）
        'shapewear', 'body shaper', 'waist trainer', 'butt lifter',
        'high waist', 'tummy control', 'slimming panty',
      ],
    },
    bra: {
      label: '文胸/内衣类',
      synonyms: [
        '文胸', '胸罩', '内衣', 'bra', 'brassiere',
        '无痕文胸', '聚拢文胸', '无钢圈文胸', '运动文胸',
        '蕾丝文胸', '哺乳文胸', '抹胸', '裹胸',
      ],
    },
    leggings: {
      label: '打底裤/瑜伽裤类',
      synonyms: [
        '打底裤', '瑜伽裤', 'leggings', '运动裤',
        '紧身裤', '健身裤', '高腰瑜伽裤', '蜜桃臀裤',
        '鲨鱼裤', '芭比裤',
      ],
    },
    dress: {
      label: '连衣裙/裙装类',
      synonyms: [
        '连衣裙', '裙装', '裙子', 'dress',
        '吊带裙', '碎花裙', '半身裙', '长裙', '短裙',
        '紧身裙', '包臀裙', 'a字裙',
      ],
    },
    top: {
      label: '上衣/T恤类',
      synonyms: [
        '上衣', 't恤', 't恤衫', '衬衫', '衬衣',
        '短袖', '长袖', '针织衫', '毛衣', '卫衣',
        '吊带', '背心', '抹胸上衣', '露脐装',
      ],
    },
    swimsuit: {
      label: '泳衣/比基尼类',
      synonyms: [
        '泳衣', '泳装', '比基尼', 'bikini', 'swimsuit',
        '分体泳衣', '连体泳衣', '温泉泳衣', '沙滩装',
      ],
    },
    pajamas: {
      label: '家居服/睡衣类',
      synonyms: [
        '家居服', '睡衣', 'pajamas', 'pyjamas',
        '睡裙', '睡袍', '家居套装', '居家服',
      ],
    },
    sock: {
      label: '袜子类',
      synonyms: [
        '袜子', '丝袜', '连裤袜', '打底袜', '棉袜',
        '船袜', '中筒袜', '长筒袜', '压力袜', '瘦腿袜',
      ],
    },
  } as const,
  /**
   * 功能诉求同义词组（用于卖点/痛点/场景的词元归一）
   * 每组内任意一个词出现都归一到组首的标准词
   */
  FEATURE_SYNONYMS: [
    ['高腰', '高腰设计', '高腰款', '高腰线', 'waist high', 'high waist'],
    ['收腹', '收腰腹', '腹部收紧', '收小腹', '腹部包覆', '腹部线条', 'tummy control', '收肚子'],
    ['提臀', '包臀', '翘臀', '蜜桃臀', '臀部曲线', '杯状剪裁', '弧形剪裁', 'butt lifter', 'hip lift'],
    ['减摩擦', '防摩擦', '防磨腿', '减少摩擦', '大腿摩擦', '防大腿摩擦'],
    ['肤色', '裸色', '自然色', '好搭浅色', '搭配浅色', 'nude', 'skin color'],
    ['透气', '透气性', '透气舒适', '不闷', '不闷汗', 'breathable'],
    ['弹性', '弹力', '高弹', '拉伸', 'stretch', 'elastic'],
    ['蕾丝', '蕾丝花边', '蕾丝裤脚', 'lace'],
    ['无缝', '无痕', '一体成型', 'seamless'],
    ['鱼骨', '定型骨', '钢骨', '防卷边', '不卷边', '防滑落'],
    ['平角', '平角裤', '四角裤', '安全裤', '防走光'],
    ['舒适', '舒服', '亲肤', '柔软', '舒适亲肤', 'comfortable'],
    ['日常', '日常穿搭', '日常通勤', '居家', '居家穿', 'daily', 'everyday'],
    ['塑形', '塑身', '显瘦', '修身', 'slim', 'shaping', 'body shaper'],
    ['腹部', '肚子', '小腹', '肚腩', 'abdomen', 'belly', 'tummy'],
    ['大腿', '腿部', '腿根', 'thigh', 'leg'],
    ['腰腹', '腰部', '腰腹部', 'waist', 'abdomen'],
  ] as const,
  /** 中文停用词（卖点/痛点/场景分词时过滤） */
  STOP_WORDS: new Set([
    '的', '了', '和', '与', '或', '及', '在', '是', '有', '能',
    '让', '使', '给', '把', '被', '从', '到', '为', '对', '更',
    '也', '都', '还', '又', '就', '才', '很', '更', '最', '非常',
    '搭配', '采用', '具有', '带有', '提供', '设计', '结构',
    '效果', '功效', '功能', '作用', '特点', '特色', '优势',
    '穿着', '穿戴', '使用', '适合', '适用', '帮助', '可以',
    '能够', '有效', '明显', '突出', '增强', '提升', '增加',
    '减少', '降低', '避免', '防止', '改善', '提高',
    '一条', '一种', '一个', '一款', '一件', '一条',
    '同时', '以及', '包括', '例如', '比如', '这样', '那样',
    '画面', '口播', '宣称', '仅能', '支持', '展示',
  ]),
} as const;

// ===== 爆款复刻（viral-recreation） =====
export const VIRAL_RECREATION = {
  /** 视频分析抽帧数量 */
  EXTRACT_FRAME_COUNT: 8,
  /** 产品匹配返回数量上限 */
  MATCH_PRODUCT_LIMIT: 10,
  /** 选取 Top N 个产品生成脚本 */
  TOP_PRODUCT_COUNT: 3,
  /** 默认视频时长（秒） */
  DEFAULT_VIDEO_DURATION: '5',
  /** 默认视频分辨率 */
  DEFAULT_VIDEO_RESOLUTION: '720p',
  /** 默认视频宽高比 */
  DEFAULT_VIDEO_ASPECT_RATIO: '9:16',
  /** 默认目标市场 */
  DEFAULT_MARKET: 'vn',
  /** 任务超时时间（小时），超过此时长仍在非终态则标记为失败 */
  TIMEOUT_HOURS: 1,
  /** 超时扫描间隔（毫秒） */
  TIMEOUT_SCAN_INTERVAL_MS: 10 * 60 * 1000,
  /** 超时扫描单次最大更新行数 */
  TIMEOUT_SCAN_LIMIT: 100,
} as const;

// ===== 流程任务（flow-runs） =====
export const FLOW_RUN = {
  /** 排队超时（分钟），超过此时长仍在 queued 则标记失败 */
  QUEUED_TIMEOUT_MINUTES: 30,
  /** 生成中超时（分钟），超过此时长且无更新则标记失败 */
  GENERATING_TIMEOUT_MINUTES: 60,
  /** 超时扫描间隔（毫秒） */
  TIMEOUT_SCAN_INTERVAL_MS: 10 * 60 * 1000,
  /** 超时扫描单次最大更新行数 */
  TIMEOUT_SCAN_LIMIT: 100,
} as const;

// ===== 开头脚本测试（hook-tests） =====
export const HOOK_TESTS = {
  /** 任务超时时间（小时），超过此时长仍在 queued/running/revising 则标记为失败 */
  TIMEOUT_HOURS: 2,
  /** 等待视频确认超时（小时），超过此时长用户未确认则自动取消 */
  AWAITING_CONFIRM_TIMEOUT_HOURS: 2,
  /** 超时扫描间隔（毫秒） */
  TIMEOUT_SCAN_INTERVAL_MS: 10 * 60 * 1000,
  /** 超时扫描单次最大更新行数 */
  TIMEOUT_SCAN_LIMIT: 100,
} as const;

// ===== SSE =====
export const SSE = {
  /** 单用户最大连接数，超过时自动关闭最老连接（FIFO） */
  MAX_CONNECTIONS_PER_USER: 8,
} as const;

// ===== 创意采集（creative-tracking） =====
export const CREATIVE_TRACKING = {
  /** 每日批次处理并发上限 */
  DAILY_BATCH_CONCURRENCY: 5,
} as const;

// ===== 视频模型测试（video-model-test） =====
export const VIDEO_MODEL_TEST = {
  /** 批量提交并发上限 */
  BATCH_SUBMIT_CONCURRENCY: 3,
} as const;
