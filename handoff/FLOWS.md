# 业务流程文档

本文档梳理 AI 电商带货视频生产线的完整业务流程，从产品入库到视频成片的全链路。

---

## 1. 新增产品流程

```
┌──────────────────────────────────────────────────────────────┐
│  产品库页面 /products                                          │
├──────────────────────────────────────────────────────────────┤
│                                                              │
│  ┌──────────┐      ┌───────────────┐      ┌──────────────┐  │
│  │ 新增产品 │ ───→ │ 填写产品信息   │ ───→ │ 上传六面参考图│  │
│  └──────────┘      └───────────────┘      └──────┬───────┘  │
│                                                  │          │
│                                            ┌─────▼──────┐   │
│                              ┌────────────┤  可选：AI  │   │
│                              │            │  视觉提炼   │   │
│                              │            └─────┬──────┘   │
│                              │                  │          │
│                              │            unifiedAiService  │
│                              │            .callChat(        │
│                              │              'product_extract'│
│                              │            )                 │
│                              │                  │          │
│                              │            自动回填：         │
│                              │            · 名称/类目        │
│                              │            · 目标人群/痛点    │
│                              │            · 卖点/材质        │
│                              │            · 颜色/尺寸/结构   │
│                              │            · 推荐场景         │
│                              │                  │          │
│                              └──────────────┐   │          │
│                                             ▼   ▼          │
│                                        ┌──────────┐        │
│                                        │ 保存入库 │        │
│                                        └────┬─────┘        │
│                                             │              │
│                                      写操作日志：            │
│                                     产品库 / 新增            │
│                                     （AI提炼则追加一条       │
│                                      AI提炼产品信息日志）    │
└──────────────────────────────────────────────────────────────┘
```

### 六面参考图
- 正面（front）、侧面（side）、背面（back）
- 细节图 × 3（detail1 / detail2 / detail3）
- 存储格式：`ref_images` JSONB 对象，`{front, side, back, detail1, detail2, detail3}`
- 上传方式：前端 dataloom SDK → 后端存 file_path

### AI 视觉提炼
- **任务类型**：`product_extract`（vision 能力）
- **输入**：6 张参考图 URL（前端转成可公网访问的 URL 或 base64）
- **输出**：产品名称、类目、目标人群、痛点、卖点列表、独特卖点、主视角、材质、颜色变体、尺寸规格、关键结构、推荐场景
- **回填**：用户可编辑修改后再保存

### 类目绑定
- 产品的 `category` 字段直接存类目名称字符串（关联 `categories.name`）
- 批量改类目：POST `/api/products/batch-update-category`，传 `{ids, category}`

---

## 2. 人物形象库流程

### 2.1 三种使用方式

| 方式 | 场景 | 操作 |
|---|---|---|
| 从库中选择 | 已有合适的人物 | 向导第 3 步搜索选择 |
| AI 自动生成 | 没有合适的，按产品生成 | 点「自动生成人物」 |
| 人工上传 | 有特定人物照片 | 人物库页面手动新增 |

### 2.2 AI 生成人物流程

```
用户点击「生成人物」
  ↓ 传 productCode, scriptId?, model?
CharactersService.generate()
  ├─ 从 products 表读产品信息
  ├─ 构造人物描述 prompt
  │   · 产品类型 → 人物身份（工具类→工人，美妆类→博主）
  │   · 市场 → 人种/外貌特征（泰语→东南亚面孔，英语→欧美面孔）
  │   · 三视图要求：正面 + 侧面（或正面 + 3/4 侧面）
  │   · 风格：写实照片 / 一致光照
  ├─ unifiedAiService.callImageGeneration(
  │    'image_generation', prompt, {size: '1024x1024'}
  │  )
  ├─ 成功：
  │   · 生成人物名称（市场+身份+序号）
  │   · 写入 characters 表（source='ai_generated'）
  │   · avatar 存生成图 URL
  │   · 写操作日志（人物形象库 / 新增）
  │   └ 返回 characterId + name + avatar
  └─ 失败：
      · 尝试回退到下一个模型
      · 全部失败 → 返回错误信息
      · 错误详情写 description 字段
```

### 2.3 三视图 Prompt 构造示例
```
A full-body character sheet of a 35-year-old Vietnamese male worker,
front view and side view, wearing work clothes and gloves,
realistic photo style, studio lighting, plain background,
consistent face and body proportions between views.

Product context: utility knife, industrial work scenario.
Negative: blurry, distorted fingers, extra limbs, unrealistic
```

### 2.4 重新生成（回退链）
人物重新生成的回退顺序（硬编码在前端 + 后端双重逻辑）：
1. preferredModel（用户指定）
2. gpt-image-2
3. gpt-image-2.5-sunburst
4. gpt-image-1.5

> 注意：智增增的 gpt-image 系列含人体时容易触发安全审核，见 PROVIDERS.md

### 2.5 人物一致性保障
- 同一脚本使用同一 `character_id`，所有分镜都用相同的人物参考图
- 人物形象图作为 reference_images 传入视频生成接口
- 视频一致性校验技能（第 7 步）比对相邻镜头的人物特征

---

## 3. 脚本库流程

### 3.1 三来源对比

| 来源 | 触发方式 | 典型耗时 | 质量 |
|---|---|---|---|
| 人工上传 | 手动填写所有字段 | 5~15 分钟/条 | 最高 |
| AI 生成 | 选产品 + 自动生成 | 30~60 秒/条 | 中等 |
| 爆款复刻 | 输入竞品视频 URL + 选产品适配 | 2~5 分钟/条 | 较高 |

### 3.2 AI 生成脚本流程（单产品）

```
用户在脚本库页 / 向导第 2 步点击「AI 生成脚本」
  ↓ 传 productId, source='ai', characterId?, additionalRequirements?
ScriptsService.generate()
  ├─ 1. 查产品详情（products 表）
  ├─ 2. 查同类错误（errors 表，按 related_product/type 过滤）
  ├─ 3. 构造 system prompt + user prompt
  │   System:
  │   · 你是跨境电商短视频脚本专家
  │   · 输出严格 JSON 格式
  │   · 结构：{code?, category, market, duration, hookType, quality,
  │            masterStructure, localization, beforeAfter,
  │            shots[], fullNarration, negativePrompts}
  │   User:
  │   · 产品信息（名称/类目/卖点/痛点/目标人群/参考图描述）
  │   · 已知错误（错误类型 + 描述 + 规避建议）
  │   · 市场/语言要求
  │   · 额外需求（additionalRequirements）
  ├─ 4. unifiedAiService.callChat('script_generation', messages)
  ├─ 5. extractJson() 解析返回
  ├─ 6. 生成脚本编号 SCRIPT-XXX（取当日最大编号 +1）
  ├─ 7. 写入 scripts 表
  └─ 8. 写操作日志（脚本库 / AI生成脚本）
```

### 3.3 脚本编号生成规则
- 格式：`SCRIPT-XXX`（三位数字，全局递增）
- 生成方式：查询 `MAX(code)` → 数字部分 +1 → 补齐三位
- 唯一索引：`scripts_code_key`，并发冲突时捕获 23505 重试

### 3.4 批量生成脚本
- 前端多选产品 → POST `/api/scripts/batch-generate`
- 后端逐条串行/并行调用生成逻辑
- 返回 `{items: [{productId, productCode, productName, script}]}` 数组
- 每条独立入库、独立编号

### 3.5 爆款复刻流程

```
用户输入竞品视频 URL + 选择目标产品（可多选）
  ↓
第一步：视频分析（爆款视频拆解）
  POST /api/scripts/analyze-video
  调用 video_understanding 能力
  提取：脚本结构、分镜节奏、钩子类型、卖点排序、人物设定
  （当前为占位实现，技能标记「待接入」）

第二步：适配生成
  用解析出的脚本结构 + 目标产品信息
  → 调用 script_generation 生成适配版脚本
  → 来源标记为 'competitor'
  → referenceVideoUrl 字段保存原视频 URL
```

### 3.6 分镜文字与分镜图

**分镜文字**：
- 生成脚本时同时生成每镜的描述、旁白、字幕
- 存在 `shots` JSONB 数组中
- 用户可在脚本详情页逐镜编辑

**分镜图生成**：
- 入口：脚本详情页 → 某镜 → 点「生成/重绘分镜图」
- 或向导第 4 步逐镜生成
- 接口：POST `/api/scripts/:id/storyboard-image`
- 传参：`{scriptId, shotIndex, productCode?, characterId?, model?, size?}`
- 流程：
  1. 取脚本 + 指定镜的描述
  2. 拼 product 特征 + character 参考图 + 镜头描述 + 负面错误 → 完整 prompt
  3. 调用 `image_generation` 任务
  4. 成功：更新 `shots[shotIndex].imageUrl` 和 `imageModel`
  5. 失败：更新 `imageError`，不阻断其他分镜

---

## 4. AI 视频制作向导（六步流程）

### 整体流程

```
Step 1: 选产品         Step 2: 选脚本        Step 3: 选人物
  搜索/类目筛选   →     AI生成/选已有   →    选已有/自动生成
        │                  │                    │
        └──────────────────┼────────────────────┘
                           ▼
Step 4: 分镜图         Step 5: 剪辑配置        Step 6: 提交视频
  逐镜生成/重绘   →    模型/时长/分辨率  →     生成整体视频
                                               或逐镜视频任务
                                                       │
                                                       ▼
                                               视频任务列表 Tab
                                               查看状态/刷新/取消/重试
```

### Step 1: 选产品
- 入口：产品库搜索 / 向导第 1 步
- 支持：关键词搜索、类目筛选、市场筛选
- 选中产品后，后续步骤全部基于该产品
- 产品匹配脚本按「同类目 + 同市场」过滤

### Step 2: 选脚本
- 自动推荐：同类目 + 同市场的脚本，按质量排序
- 三个 Tab：
  - **AI 生成**：填需求 → 立即生成新脚本
  - **从库选择**：从已有脚本库中选
  - **爆款复刻**：输入参考视频 URL → 分析+适配
- 选完后保存 scriptId 到向导状态

### Step 3: 选人物
- 人物可选，不选则用纯产品展示场景
- 两个 Tab：
  - **从库选择**：搜索已有角色
  - **AI 自动生成**：基于产品生成新角色
- 选完后 characterId 进入向导状态

### Step 4: 分镜图
- 展示脚本所有分镜，逐镜显示缩略图
- 未生成分镜图的镜显示占位 + 「生成」按钮
- 已生成的显示图片 + 「重绘」按钮（可换模型）
- 失败的显示错误提示 + 「重试」按钮
- 全部分镜可选「一键生成所有分镜图」（串行/并发）

### Step 5: 剪辑配置
- 选择视频模型（下拉，从 video_generation 绑定的可用模型）
- 设置时长（5s / 10s / 30s，按模型支持范围）
- 设置分辨率（480p / 720p / 1080p）
- 设置比例（9:16 竖屏 / 16:9 横屏 / 1:1 方形）
- 实时计算预估积分
- 可填额外 prompt（画面风格、特效要求等）

### Step 6: 提交视频
- 点击「生成视频」→ 创建视频任务
- 立即跳转到「视频任务列表」Tab
- 显示新提交任务的状态（queued → processing）
- 支持两种模式：
  - **整体视频**：一条任务，整个脚本生成一条视频
  - **逐镜视频**：每镜一条任务，可分批生成

---

## 5. 视频任务并发队列

### 5.1 任务提交流程

```
POST /api/video-tasks
  ↓
VideoTasksService.create()
  ├─ 1. 校验产品/脚本存在
  ├─ 2. 生成任务编号 VIDEOTASK-YYMMDD-XXX
  ├─ 3. 计算预估积分（MODEL_POINT_RATES × 秒数）
  ├─ 4. 构造生成参数（prompt + reference_images + 时长/分辨率/比例）
  ├─ 5. unifiedAiService.callVideoGeneration('video_generation', params)
  │   · 走回退链调用服务商
  │   · 成功返回 provider_task_id + 初始状态
  ├─ 6. 写入 video_tasks 表（status=processing）
  ├─ 7. 写操作日志（AI视频制作 / 提交任务）
  └─ 8. 返回 VideoTask 对象
```

### 5.2 状态轮询

```
用户点击「刷新」按钮
  ↓
POST /api/video-tasks/:id/refresh
  ↓
VideoTasksService.refreshStatus()
  ├─ 1. 从 video_tasks 读 provider_task_id + provider_config_id
  ├─ 2. unifiedAiService.getVideoStatus(taskType, providerTaskId, providerConfigId)
  │   · GET {baseUrl}/{videoEndpoint}/{providerTaskId}
  │   · 返回 status / result_url / error_message
  ├─ 3. 更新本地 status：
  │   · succeeded → 填 result_url + thumbnail_url + completed_at
  │   · failed → 填 error_message + completed_at
  │   · processing → 不填 completed_at
  ├─ 4. 状态变为终态时扣减 points_charged（成功才扣）
  └─ 5. 返回更新后的任务
```

### 5.3 取消与重试

| 操作 | 起始状态 | 说明 |
|---|---|---|
| 取消 | queued / processing | 调用服务商取消接口 → 本地更新为 canceled |
| 重试 | failed / canceled | 用相同参数重新提交 → 新任务记录 + 新 task_no |

### 5.4 逐镜任务（分镜视频）
- 脚本有 N 镜 → 可提交 N 条视频任务
- 每条任务的 `shot_no` 对应该镜镜号
- `storyboard_image_url` 存该镜的分镜图 URL（作为参考图）
- 列表页可按 `script_code` 过滤，查看同一脚本的所有分镜任务
- 各镜独立生成、独立状态、互不依赖

---

## 6. API 服务商管理流程

### 6.1 新增服务商

```
API授权页 → Tab1 服务商配置 → 新增
  ↓ 填写
  · 平台名称
  · 用途说明
  · Base URL
  · API Key（存储加密，显示脱敏）
  · Provider Type（provider_a 视频专线 / provider_b 综合）
  · 鉴权类型（Bearer Token / 自定义 Header / 无鉴权）
  · 自定义 Header 名（如果选自定义 Header）
  · 各能力端点路径（chat/image/vision/video/models）
  · 模型来源（自动拉取 / 手动填写）
  · 支持的能力类型（多选：文本/视觉/图片/视频...）
  · 优先级
  · 备注
  ↓
保存 → api_configs 表新增 → 写操作日志（API授权 / 保存配置）
```

### 6.2 测试连接
- 点击「测试连接」按钮
- 调用 `POST /api/api-configs/:id/test-connection`
- 实际请求服务商的 `/models` 端点
- 返回：成功/失败、模型数量、响应时间、请求 URL、HTTP 状态码
- 成功后状态更新为 `connected`

### 6.3 模型清单
- 模型来源 = auto：从 `/models` 端点拉取（缓存 1 小时）
- 模型来源 = custom：从 `custom_models` JSONB 字段读取
- 按 `capability` 分组展示（文本/视觉/图片生成/视频生成/...）
- 每个模型显示：modelId、vendor、能力、计费单位

### 6.4 任务绑定（Tab2）

```
API授权页 → Tab2 任务绑定
  ├─ 6 种任务类型卡片
  ├─ 每个卡片：
  │   · 任务名称 + 说明
  │   · 主服务商（下拉选择）
  │   · 主模型（根据主服务商联动）
  │   · 备选列表（可增删，每个含服务商+模型+优先级）
  │   · 启用/禁用开关
  └─ 保存 → task_bindings 表 → 清缓存 + 写操作日志
```

### 6.5 回退链工作原理

```
调用 image_generation 任务
  ↓
读 task_bindings.image_generation
  primary: 智增增 / gpt-image-2.5-flare
  fallbacks:
    [0] 智增增 / gpt-image-2
    [1] 智增增 / gpt-image-2.5-sunburst
    [2] Creatok / wan2.1
    [3] h3 / h3-video
  ↓
尝试顺序（priority 升序）：
  1. 智增增 + gpt-image-2.5-flare  (主)
  2. 智增增 + gpt-image-2           (备选 0)
  3. 智增增 + gpt-image-2.5-sunburst (备选 1)
  4. Creatok + wan2.1               (备选 2)
  5. h3 + h3-video                  (备选 3)
  ↓
每个尝试前校验：
  · 服务商 is_enabled = true
  · 服务商 capability_types 包含所需能力
  · 模型在服务商模型列表中（列表为空则跳过校验）
  ↓
失败自动回退：
  · 写操作日志（AI调用 / 回退切换）
  · 详情含「从 XX/YY 回退到 ZZ/WW，原因: <错误>」
  ↓
全部失败 → 抛 BadRequestException
```

---

## 7. 操作日志记录矩阵

| 模块 | 动作 | 触发时机 |
|---|---|---|
| 产品库 | 新增 | 创建产品成功 |
| 产品库 | 编辑 | 更新产品成功 |
| 产品库 | 删除 | 删除产品成功 |
| 产品库 | AI提炼产品信息 | AI 提炼成功/失败 |
| 产品库 | 批量保存 | 批量改类目/批量删除 |
| 人物形象库 | 新增 | 创建人物成功 |
| 人物形象库 | 编辑 | 更新人物成功 |
| 人物形象库 | 删除 | 删除人物成功 |
| AI视频制作 | 提交任务 | 提交视频任务成功 |
| AI视频制作 | （无单独动作名） | 取消/重试通过任务状态反映 |
| 脚本库 | 新增 | 创建脚本成功 |
| 脚本库 | 编辑 | 更新脚本成功 |
| 脚本库 | 删除 | 删除脚本成功 |
| 脚本库 | AI生成脚本 | AI 生成脚本成功/失败 |
| 脚本库 | 爆款复刻分析 | 视频分析成功/失败 |
| 脚本库 | 爆款适配生成 | 爆款脚本生成成功/失败 |
| 错误记忆库 | 新增/编辑/删除 | 对应操作 |
| 类目管理 | 新增/编辑/删除 | 对应操作 |
| 一致性保障 | 保存配置 | 更新配置 |
| 技能库 | 模型选择保存 | 修改技能模型绑定 |
| API授权 | 保存配置 | 新建/更新服务商 |
| API授权 | 测试连接 | 测试连接（成功/失败都记） |
| AI调用 | 回退切换 | 每次模型/服务商回退时自动记录 |
