# AI 视频生产线 — 研发规范

## 项目概览
AI 视频生产线：选品→国家→人物→脚本→分镜图→分镜视频→一致性自查→剪辑设置→成片的九步向导式视频生产工具（跳过人物时十步），配套视频任务队列、产品库、人物形象库、脚本库、错误记忆库、技能库、API 授权等模块。

## 技术架构
- 前端：React 19 + TypeScript + Tailwind + shadcn/ui + @tanstack/react-query
- 后端：NestJS 10 + Drizzle ORM + Postgres
- AI 服务商：服务商 A（智颖AI，视频专线 `https://zhiyingai.xyz/v1`）、服务商 B（智增增，文本/图片/视觉）

## 设计规范（素白清面 · Modern Intelligent Workspace）

### 配色（素白底 + 纯黑主色 + 浅灰层次）
- 底色 bg-background：#FAFAFA（素白近白底）— 页面、侧边栏背景
- 前景/主文字 fg-foreground：#111827（墨黑灰）— 正文、主标题
- 次文字 text-secondary：#4B5563 — 辅助说明、次要信息
- 主色 primary / accent：#000000（纯黑）— 主按钮、强调文字
- primary-foreground：#FFFFFF（纯白）— 主按钮文字
- 次色 secondary：#E5E7EB（浅灰）— 次级按钮背景、表面底色
- secondary-foreground：#111827
- 表面 surface：#E5E7EB — 卡片底色、内嵌面板
- 边框 border / input：#E5E7EB — 描边、分隔线
- muted：rgba(0, 0, 0, 0.04) — 弱化背景
- muted-foreground：#4B5563 — 次要文字
- ring / focus：#000000（纯黑 focus ring）
- 状态色：
  - 成功 success / tag-green：#10B981（翡翠绿）
  - 失败 destructive / tag-red：#EF4444（鲜红）
  - 警告 tag-yellow：#F59E0B（琥珀黄）
  - 信息 tag-blue：#3B82F6（明蓝）
  - 排队/进行中 tag-gray：#6B7280

### 字体（Inter + JetBrains Mono 双字体）
- 展示体 + 正文体（统一 Inter）：Inter 400/500/600/700
- 等宽标签体（标签、技术元数据）：JetBrains Mono 600
- CJK 兜底：'PingFang SC', 'Microsoft YaHei', 'Noto Sans SC', sans-serif
- 字体 @import 行必须原样写入全局样式首行：
  `@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;600&display=swap');`

### 字号层级
- 页面大标题（h1）：text-3xl md:text-4xl font-semibold tracking-tight leading-tight
- 区块标题（h2/card title）：text-xl font-semibold tracking-tight
- 卡片小标题（h3）：text-base font-medium
- 正文：text-sm (14px)，行高 1.6
- 辅助/标签：text-xs (12px)，行高 1.5，等宽字体

### 圆角（大圆角、友好克制）
- 按钮/控件：rounded-md（8px）
- 输入框/标签：rounded-md（8px）
- 卡片：rounded-2xl（16px）
- 徽标/头像/胶囊：rounded-full（正圆/胶囊）
- 全局 radius 基准：0.5rem (8px)

### 间距
- 基础单位：8px
- 页面内边距：p-6（移动端）/ p-8（桌面）
- 卡片内边距：p-6
- 区块间距：gap-6
- 列表行高：py-3
- 输入框内边距：px-3 py-2
- 按钮内边距：px-4 py-2（默认），px-6 py-2.5（大按钮）

### 阴影与深度
- 整体扁平微阴影风格
- 卡片：`shadow-sm`（极淡投影）+ 1px border
- 表面层次：靠 surface 色（浅灰）+ border 区分，不靠厚阴影

### 按钮规范
- 主按钮（default）：纯黑填充 bg-primary + 白文字 text-primary-foreground + rounded-md
  - hover: opacity-90
  - active: scale-[0.98]
- 次级按钮（secondary）：浅灰底 bg-secondary + 黑文字 + rounded-md
- 轮廓按钮（outline）：1.5px 黑描边 + 透明底 + 黑文字 + rounded-md
- 幽灵按钮（ghost）：透明底 + 黑文字，hover 加 muted 背景
- 危险按钮（destructive）：鲜红填充 + 白字 + rounded-md

### 输入框规范
- 白底 + 1.5px 浅灰描边（border-input / #E5E7EB）
- focus 时边框转纯黑 + 2px outline 纯黑 offset-2
- placeholder 用 muted-foreground 色
- rounded-md 大圆角

### 侧边栏规范
- 底色与页面一致（bg-background = #FAFAFA），右侧一条细边框（border-border）
- 选中项：纯黑文字 + 浅灰底（bg-secondary / #E5E7EB）
- 未选项：muted-foreground，hover 转 foreground + bg-muted
- 顶部 Logo 区：简洁图标 + Inter 应用名

## 新增模块：视频任务

### 数据模型
video_tasks 表：id, taskNo, taskType, status, provider, model, providerTaskId,
productCode, productName, scriptCode, scriptName, characterId, characterName,
prompt, referenceImages(jsonb), referenceVideos(jsonb), duration, resolution, aspectRatio,
estimatedPoints, pointsCharged,
resultUrl, thumbnailUrl, errorMessage,
createdAt, createdBy, updatedAt, updatedBy, completedAt, shotNo, storyboardImageUrl

### 状态
queued→processing→succeeded/failed/canceled/review
终态：succeeded/failed/canceled

### 并发实现
每个任务独立记录、独立轮询、独立更新；无全局锁；提交接口创建记录+调用服务商后立即返回，不等待生成完成。

### 前端页签结构
/flow 页内含两个 Tab：
- Tab 1「制作视频」：现有六步向导
- Tab 2「视频任务列表」：新增任务列表页

## 通用 API 服务商架构

### 数据模型
- api_configs 表扩展字段：capability_types(varchar[])、auth_type、各端点路径(chat/image/vision/video/models)、model_source、custom_models(jsonb)、priority、is_enabled、is_builtin、remark、masked_key、auth_header_name
- task_bindings 表：task_type(唯一)、primary_provider_id、primary_model、fallback_providers(jsonb)、is_enabled

### 运行时
- UnifiedAiService 统一从 DB 读取配置，按 task_type → task_bindings → 主服务商/备选列表 顺序调用
- 失败自动回退到下一个备选，回退写入操作日志（模块=AI调用，动作=回退切换）
- 内存缓存：api_configs / task_bindings TTL 5分钟，/models 列表 TTL 1小时
- 动态鉴权：bearer / custom_header / none 三种模式
- 动态端点：每个能力端点可单独配置

### 任务类型与能力映射
script_generation→text、product_extract→vision、image_generation→image_generation、
video_understanding→video_understanding、video_generation→video_generation、video_editing→video_editing

### 前端页
- /api 页双 Tab：Tab1 服务商配置（CRUD+测试连接）、Tab2 任务绑定（主服务商+备选+启用开关）
- /skills 页按生产流程分组（9组）展示模型卡片，含绑定状态、用途说明、计费口径

### 多能力模型校验
同一模型 ID 可能属于多种能力（如 claude-opus-5-5 既是 text 又是 vision）。
ModelRegistryService.validateModelForTask 支持同一 modelId 多条注册表项，按任务匹配能力。

### WuyeAI 服务商
- 平台：WuyeAI（NewAPI/OneAPI 中转）
- Base URL：https://www.wuyeai.cn/v1，Bearer 鉴权
- 模型源：custom（20 个模型，含文本/视觉/图片生成/视频生成）
- 文本模型：gpt-6-astra、gpt-6-sol、gpt-6.1-sol、claude-opus-4-5/4-8/5-5、claude-sonnet-4-6
- 图片生成：gpt-image-2.5-flare、gpt-image-2.5-sunburst
- 视频生成：Minimax-H3 系列(4)、Seedance 系列(6)、Wan3.0
- 视频生成端点可用，端点路径 `/videos`，字段名 `ratio`（非 `aspect_ratio`），duration 支持 4/6/8/15/20/30 秒；4秒 720p 9:16 视频生成约需 10-18 分钟
- 角色：6 类任务的备选渠道（priority=99 末尾），主服务商不变

## 开头脚本测试

### 数据模型
hook_tests 表：id, productCode, productName, market, hookType, variantsCount, clipDuration,
autoGenerateImage, autoGenerateVideo, status, currentRound, maxRounds, finalScores(jsonb), errorMessage,
createdAt, createdBy, updatedAt, updatedBy
hook_test_steps 表：id, hookTestId, stepNo, stage, modelProvider, modelName,
prompt, response, score, status, latencyMs, errorMessage, createdAt, createdBy, updatedAt, updatedBy
hook_variants 表：id, hookTestId, rank, hookText, visualDescription, dialogue,
score, reasoning, imageUrl, imageModel, videoTaskId, videoUrl, issues,
createdAt, createdBy, updatedAt, updatedBy

### 状态
queued→running→awaiting_video_confirm→video_generating→reviewing→revising→completed
或 failed / canceled

### Agent 工作流（6 阶段）
1. understand - 理解任务与产品信息（文本模型）
2. brainwriting - 构思 N 个开头脚本变体（文本模型）
3. scoring - 自我评分排序（gpt-6.1-sol / WuyeAI）
4. image_generation - 生成 top 2-3 个开头画面图（图片模型，失败降级用产品主图兜底）
5. image_review - 视觉一致性自查（多模态模型，主图兜底时跳过）
6. awaiting_video_confirm - 等待用户确认后才提交视频生成（避免自动扣费）

### 模型路由
全部走 UnifiedAiService 动态路由 + task_bindings 回退链，主模型失败自动回退备选。
- understand/brainwriting → script_generation 任务类型
- scoring → text 任务类型
- image_generation → image_generation 任务类型
- image_review → vision 任务类型

### 前端页面
/hook-tests 页：表单（产品/市场/开头类型/数量/时长）+ 任务列表 + 详情（思考链折叠 + 变体卡片 + 图片 + 视频确认按钮 + 保存脚本弹窗）

## 自动剪辑 / 最终成片

### 数据模型
final_videos 表：id, taskNo, productCode, productName, scriptCode, scriptName,
characterId, characterName, status, progress, totalShots,
resolution, aspectRatio, duration, fileSize,
resultUrl, thumbnailUrl,
showChineseSubtitle, bgmEnabled, bgmUrl, transitionStyle,
errorMessage, precheckDetail(jsonb), shotMaterials(jsonb),
createdAt, createdBy, updatedAt, updatedBy, completedAt

### 状态流转
queued → prechecking → processing → succeeded/failed/canceled
终态：succeeded/failed/canceled

### FFmpeg 剪辑流水线（历史参考，已切换为 Remotion）
下载分镜视频 → 归一化（720×1280 9:16 25fps 静音）→ 生成 SRT 字幕 → 压制字幕（libass）→
音轨混流（TTS 配音替换原音轨）→ 拼接（concat demuxer 硬切）→ 缩略图 → 上传云存储

### Remotion 渲染架构

- 视频模板：`remotion/` 根目录下独立工程（不经过 NestJS 编译）
  - `remotion/index.tsx`：注册 Composition（720×1280，25fps，9:16）
  - `remotion/FinalVideoRoot.tsx`：按镜头渲染 Sequence + OffthreadVideo + Audio + Subtitle
- 服务端：`@remotion/bundler` + `@remotion/renderer`
  - `bundle()` 打包 Remotion 项目（esbuild，~25% 进度段）
  - `selectComposition()` 读取实际时长（按 audioDuration 计算总帧数）
  - `renderMedia()` H.264 渲染（30%~90% 进度段），onProgress 实时上报
- 字幕：React 组件实现（白色 + 黑描边阴影 + 淡入淡出），双语时原文在上、译文在下
- 视频自适应：`object-fit: contain`，黑色背景填充，无需预下载和归一化
- 缩略图：渲染完成后 ffmpeg 提取首帧（fallback，不影响主流程）
- 优势：画面完全可编程、字幕样式可控、转场特效易扩展、代码即预览

### 预检规则
- 缺少分镜视频 → 预检失败，拒绝生成
- 缺少配音 → 预检失败，拒绝生成
- 缺少字幕 → 用 dialogueOriginal 兜底，不阻止生成
- 分辨率/比例不一致 → 自动归一化（Remotion 内 object-fit 处理），记录 warning

### BGM 与转场
- bgmEnabled 开关预留，默认关闭；当前版本不强制接入 BGM
- transitionStyle 默认 'none'（硬切），预留 fade/dissolve 等扩展点

### 前端页面
- /final-videos 成片管理列表页：筛选 + 表格 + 展开详情（预检结果、各镜素材、进度、播放器、下载）
- /flow 视频任务列表增加「合成成片」入口按钮

## 爆款复刻

### 数据模型
viral_recreation_tasks 表：id, status（pending/asr_processing/analyzing/matching/script_generating/completed/failed）, current_stage, stage_progress, error_message, video_url, video_file_path, reference_video_url, asr_text, analysis_structure(jsonb), matched_products(jsonb), generated_scripts(jsonb), selected_product_ids(text)

### 后端流程
1. 创建任务 → status=pending → 调用 analyze(id) 串行执行：ASR 转写 → 视频结构分析（钩子/痛点/卖点/转化话术/CTA 结构化拆解）→ 产品库匹配（按品类/卖点/市场/场景关键词打分，取 topN）→ 同款结构越南语脚本生成 → status=completed
2. createVideoTask(id, productId)：从 generated_scripts 取对应脚本，直接 insert 一条 queued 状态 video_task，referenceVideos 含原爆款视频

### 前端页面
/viral-recreation 三步骤向导：上传视频 → 分析报告 → 生成脚本+一键出片。左侧导航独立入口。

## SSE 实时推送

- 端点：GET /api/video-tasks/sse（text/event-stream，@NeedLogin）
- VideoTaskSseManager 按 userId 管理连接集合
- 状态变更广播点：create / refreshStatus / cancel / retry
- 前端 VideoTaskList 用 EventSource 订阅，收到消息后 queryClient.setQueryData 更新列表对应项
- SSE 断开自动降级 15s 轮询，手动刷新时尝试重连恢复
- 组件卸载时 close() 清理

## 技能库模型统一

- 技能库展示的主模型/备选模型统一从 task_bindings 读取，不再走 skills.selected_model
- GET /api/skills/task-bindings 代理任务绑定查询
- 技能库各分组顶部展示：主模型标签 + 备选链（编号标签） + 配置状态
- 每组右上角「去配置」按钮跳 /api?tab=bindings
- skills.selected_model 字段保留（历史数据兼容），前端不展示不修改

## BGM 与转场（Remotion）

### BGM
- remotion/bgm.ts 内置 5 首 Pixabay 免费可商用 BGM（energetic/upbeat/dramatic/chill 多 mood）
- bgmEnabled 开关、bgmTrackId 选曲、bgmVolume 默认 0.3、bgmDucking 人声闪避（有人声镜头降至 0.15，前后 10 帧平滑过渡）

### 转场
transitionStyle 支持 9 种：none / fade（淡入淡出）/ dissolve（叠化+微缩放+亮度叠加）/ zoom（缩放）/ push-left（左推）/ slide-up（上滑）/ slide-down（下滑）/ blur-fade（模糊淡入）/ glitch（故障风）
默认 fade，转场时长 18 帧（约 0.7s），FinalVideoRoot 内通过镜头 Sequence 重叠实现

## 向导流程（九步 / 跳过人物十步）

### 标准路径（9 步）
选产品 → 选国家 → 选人物 → 匹配/生成脚本 → 分镜图生成 → 分镜视频生成 → 一致性检查 → 剪辑设置 → 生成成片

### 跳过人物路径（10 步）
选产品 → 选国家 → 跳过人物 → 匹配脚本 → 生成人物 → 分镜图 → 分镜视频 → 一致性检查 → 剪辑 → 成片

### 国家（market）
- 独立为向导第 2 步，卡片式选择（vn/th/id/en）
- 状态由 useMarket hook 管理（localStorage 持久化，默认 vn）
- 国家段 9 字段（旁白语言、字幕语言、国籍、音色、字幕样式、字幕动画、语速、高亮、贴纸）在脚本生成时由后端按 market 映射落库到 scripts.localization
- 音色前端侧按 market 拉取音色列表，默认选中 isDefault

## 人物素材双路径

### 路径 A：手选人物（characterId 由前端传入）
- 人物参考图（三视图+定妆照）带入 AI 请求
- **不带**人物画像文字（characterProfile）

### 路径 B：未选人物自动建档
- 触发条件：characterId 为空且脚本生成时 product 存在
- 链路：文本模型生成人物描述 → 图片模型生成定妆照 → characters 建档 → 生成三视图（正/侧/背）→ 回填 scripts.characterId/characterName
- 人物参考图 + 人物画像文字都带入 AI 请求
- 三视图生成失败不阻塞主流程，定妆照仍可用

## 提交 AI 要素矩阵

| 要素 | 选人物（路径A） | 不选人物（路径B） |
|---|---|---|
| 产品参考图 | 带 | 带 |
| 国家段（localization） | 带 | 带 |
| 内容段（结构/分镜/台词/话术） | 带 | 带 |
| 人物参考图 | 带（手选角色图） | 带（自动生成三视图） |
| 人物画像文字 | 不带 | 带（作为生成人物图依据） |

适用环节：分镜图生成、一致性自查、分镜视频任务

## 一致性检查（三节点）

### 节点 1：分镜图阶段
- 触发：向导进入一致性检查步骤时自动触发（image 级别）
- 检查对象：分镜图 + 产品参考图 + 人物参考图 + 脚本内容 + 国家段 + 人物画像

### 节点 2：分镜视频完成后（后置自动）
- 触发：视频任务状态变为 succeeded 后自动触发（video 级别）
- 位置：video-tasks.service.ts refreshStatus → succeeded 分支
- 异步 fire-and-forget，失败不影响视频任务状态

### 节点 3：成片完成后（后置自动）
- 触发：成片渲染完成 succeeded 后自动触发（video 级别）
- 位置：final-videos-renderer.service.ts succeedTaskDbOnly 之后
- 异步 fire-and-forget，失败不影响成片状态

### 评分维度
四维：characterConsistency / productConsistency / scriptAlignment / imageQuality（视频级第 4 维为画面稳定性）

## 多市场/多语言

- 市场：vn（越南）/ th（泰国）/ id（印尼）/ en（英语），对应 MARKETS / MARKET_LABELS / MARKET_LANGUAGES / MARKET_CURRENCIES
- 脚本生成 prompt 按市场切换输出语言，TTS 按市场匹配对应音色
- 产品列表支持 market 筛选参数
- 前端 useMarket hook（localStorage 持久化，默认 vn），侧边栏下拉选择器
- 默认 vn，不改变现有行为

## 视频质量提升方案（Remotion 渲染增强）

### 现状
当前成片 = 分镜视频片段拼接 + 静态字幕（淡入淡出）+ BGM + 9 种转场（none/fade/dissolve/zoom/push-left/slide-up/slide-down/blur-fade/glitch）

### 提升方向（按优先级）

#### P0：字幕动画增强
- **打字机效果**：按字符逐字出现，模拟实时口播感。可选模式：typewriter / fade / pop
- **弹出动画**：字幕入场用 spring 弹性缩放（0.8→1）+ 渐显，比纯 fade 更有活力
- **高亮描边**：白色字 + 3px 黑描边 + 0 扩散阴影（比 textShadow 更干净），提升可读性
- **重点词高亮**：字幕中用 `**关键词**` 标记的词变黄色/红色/加粗，强化卖点记忆点
- 字幕位置：默认底部 80px，可配置 top/middle/bottom

#### P0：卖点贴纸 / 浮动标签
- **角落价格标签**：左上角/右上角浮动价格贴纸（如 "GIÁ CHỈ 99K"），圆角胶囊 + 背景色块 + 微动效（呼吸缩放）
- **卖点气泡**：在产品展示镜头出现卖点文字气泡，从产品侧弹出带箭头
- **倒计时 / 限时徽章**：结尾 CTA 镜头出现 "HẾT HÀNG SỚM" 类倒计时徽章
- 贴纸配置结构：`{ type: 'price' | 'badge' | 'bubble', text, position: 'top-left' | 'top-right' | 'center', startFrame, durationFrames }`

#### P1：画面运动与镜头感
- **Ken Burns 效果**：镜头内缓慢推拉（slow zoom in 1.0→1.08 或缓慢平移），消除静态画面呆滞感
  - 强度：zoom 范围 1.0 → 1.08（8% 内），平移 ±3%，速度极缓，全程不察觉但画面有呼吸感
- **镜头震动/呼吸**：产品特写镜头加入极微幅缩放波动，模拟手持镜头的真实感
- 全局开关：`enableKenBurns: boolean`，每镜随机方向或按配置

#### P1：色彩调色
- **滤镜预设**：提供几组 LUT/调色预设（vivid / warm / cool / cinema / none）
- 实现：CSS filter 组合（saturate、contrast、brightness、hue-rotate），无需 FFmpeg 后处理
- 默认 vivid（saturate(1.1) contrast(1.05)），提升短视频平台观感
- 可选 preset：warm（暖色调）、cool（冷色调）、cinema（电影感降饱和+高对比）

#### P1：码率与清晰度
- **分辨率**：当前 720×1280（720p），可配置 1080×1920（1080p）
- **码率**：renderMedia 时设置 `codec: 'h264'` + `crf: 18`（质量优先），默认 ~23
- 权衡：1080p + crf18 文件体积约 720p 的 2.5-3 倍，渲染时间增加约 40%

#### P2：更多转场效果
现有 9 种（none/fade/dissolve/zoom/push-left/slide-up/slide-down/blur-fade/glitch），可补充：
- **wipe**：擦除转场（从左到右/从上到下），用 mask/clip-path 实现

#### P2：进度条 / 品牌角标
- **顶部/底部进度条**：细线条进度条，颜色随品类变
- **品牌角标**：右下角常驻品牌 Logo + 文字，低透明度不抢画面

### 实现架构
- 新增组件：`Sticker/` 目录（PriceSticker、BadgeSticker、BubbleSticker）
- 字幕组件增强：`Subtitle` 拆出 `AnimatedSubtitle`，支持 typewriter / pop / fade 三种模式
- 调色：新增 `ColorGrade` 包裹组件，接收 preset 参数
- 配置扩展：`VideoConfig` 新增 `subtitleStyle`、`stickers[]`、`colorPreset`、`enableKenBurns`、`resolution` 字段
- 向后兼容：所有增强字段可选，不传时走当前默认行为

### 数据来源
贴纸/字幕动画配置由脚本库的 `localization.highlights`、`localization.stickers` 字段提供，从脚本库读入 shotMaterials 时透传。脚本库无配置时自动降级为基础渲染。

## 产品套图（product_image_sets）

### 定位
为 TikTok Shop 等电商场景生成 5 张产品宣传图（主图/材质细节/日常穿搭/前后对比/卖点功能），竖版 9:16。

### 生成链路
1. 选产品 → 选市场 → 选人物（可选）→ 生成套图
2. 前置文案：生成前调用文本模型生成越南语（或对应市场语言）主标题 + 卖点短句，落库到 item 层
3. 底图：图片模型纯文生图（无图内文字，负向词禁 text/watermark/logo/caption 等，避免乱码）
4. 人物：选人物时带入三视图作为 referenceImages + 人物画像描述；未选时按 market 生成默认形象描述
5. 卖点叠加：通过后期图片合成叠加越南语卖点贴纸到成图，套图豁免视频链路"无字幕/无品牌文字"约束（叠加的是电商卖点文案，不是字幕）

### 创意模板（5 张）
- main_hero 主图首图
- material_detail 材质细节特写
- daily_outfit 日常穿搭场景
- before_after 前后对比图
- selling_point 卖点功能图

### 人物形象映射（默认）
| market | 默认形象 |
|---|---|
| vn | 25-30 岁越南女性，微胖身材，允许腹部赘肉、严禁孕肚 |
| th | 25-30 岁泰国女性，自然身材，长相甜美 |
| id | 25-30 岁印尼女性，自然身材，长相真实 |
| en | 25-30 岁欧美女性，自然身材，长相立体 |

### 数据模型
- product_image_sets：主表，含 set_no / product_code / market / character_id / status / total_images / retry_count / selling_copy_generated 等
- product_image_set_items：子表，每张图一行，含 template_key / prompt / result_url / selling_text_vi / selling_text_zh / sticker_position / composite_result_url / retry_count / character_description / reference_image_urls 等

### 重生成与下载
- 单张重生成：已有，重复原 prompt，retry_count + 1
- 整组重生成：新增，最多 5 次重试限制
- 单张下载：图片 URL 直链下载，优先 composite_result_url
- 整组下载：前端打包（JSZip 或链接列表），后端提供 URL 列表

### 能力边界
- 主服务商为智增增（gpt-image-2.6-flare），属 OpenAI 兼容平台，referenceImages 会被统一层丢弃并记 warn，参考图在主链路不生效
- 切换到智颖/灵境等支持参考图的服务商后，人物三视图+产品图才能真正生效
- 越南语卖点文字不直接让生图模型输出（小语种文字乱码率高），通过后期合成叠加

## 创意采集（博主视频创意迁移）

### 数据模型
- creator_accounts：博主账号（平台、主页链接、账号类型、内容方向、优先级、启用状态、备注）
- creative_videos：采集视频（platform+platform_video_id 联合唯一去重，analysis_status/script_status 双状态机，analysis_structure jsonb、matched_products jsonb、generated_script_ids uuid[]）
- creative_tracking_runs：每日批次（run_date 唯一幂等，状态 running/completed/failed/partial，creator_results jsonb）
- 三表均含审计列 + RLS + 4 条默认 policy

### 分析链路（复用 viral-recreation + 扩展）
抽帧 → ASR（无音轨降级纯视觉 is_visual_only） → 视觉创意结构拆解 → 产品匹配（ProductMatcherService，minScore=40） → 越南语脚本生成 → ScriptsService.create 真正入库 scripts 表。
- 脚本 source = creative_tracking，market = vn，status = completed
- 分镜 shots 扩展 action/expression/soundEffect 三字段（jsonb 兼容，不破坏旧数据）
- 外部编号 VN-SHAPEWEAR-{YYYYMMDD}-{seq} 存入 localization.externalCode
- **externalCode 并发幂等**：scripts 表对 `(localization->>'externalCode')` 建部分唯一索引（非空时唯一）；service 层在 `scriptsService.create` 外加 10 次重试循环，命中 23505 + external_code 冲突时 seq+1 重试，保证同日编号永不重复

### 明确不可行项（如实标注，无假数据）
- 博主主页作品自动抓取（需浏览器渲染+登录态）
- 点赞/评论/分享/收藏互动数（无数据源）
- 评论抓取、实时热榜
- 关键词搜索发现（无搜索源）

### 前端页面
/creative-tracking 三 Tab：博主管理 / 采集视频 / 批次报告。导航归入「AI视频生成」分组。
批次报告页标注自动抓取暂不可用，互动数据/热榜等项灰色占位。
