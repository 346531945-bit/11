# 数据库设计文档

> **注意**：本项目数据库为 PostgreSQL 15+。`user_profile`、`file_attachment` 是平台自定义类型，本地迁移时可简化为 `varchar` / `text`。
> 所有表均包含系统审计字段 `_created_at` / `_created_by` / `_updated_at` / `_updated_by`，下文不再重复列出。

---

## 表总览

| 表名 | 用途 | 记录数量级 | 关键索引 |
|---|---|---|---|
| products | 产品库 | ~百~千 | products_code_key (unique) |
| categories | 类目 | ~几十 | categories_name_key (unique) |
| characters | 人物形象库 | ~百 | - |
| scripts | 脚本库 | ~千 | scripts_code_key (unique) |
| errors | 错误记忆库 | ~几十~百 | errors_code_key (unique) |
| skills | 技能库 | 12 条 | - |
| api_configs | API 服务商配置 | ~几~十 | - |
| task_bindings | 任务绑定 | 6 条 | task_bindings_task_type_key (unique) |
| video_tasks | 视频任务队列 | ~千~万 | video_tasks_task_no_key (unique), idx_status/created_at/product_code |
| operation_logs | 操作日志 | ~万+ | idx_module/action/status/created_at/target_code |

---

## 1. products（产品表）

**表名**: `products`

| 字段名 | 类型 | 必填 | 默认值 | 用途 / 说明 |
|---|---|---|---|---|
| id | uuid | 是 | gen_random_uuid() | 主键 |
| code | varchar(100) | 是 | - | 产品编码，唯一索引 |
| name | varchar(255) | 是 | - | 产品名称 |
| category | varchar(100) | 是 | - | 类目名称（关联 categories.name） |
| brand | varchar(255) | 是 | '' | 品牌 |
| market | varchar(20) | 是 | 'vn' | 市场短代码：vn（越南）/ th（泰国）/ id（印尼）/ en（英语） |
| selling_points | jsonb | 是 | '[]' | 卖点列表 `string[]` |
| target_audience | varchar(255) | 是 | '' | 目标人群 |
| pain_points | text | 是 | '' | 用户痛点 |
| unique_selling_point | text | 是 | '' | 独特卖点 USP |
| price_offer | text | 是 | '' | 价格与优惠信息 |
| main_view | varchar(100) | 是 | '' | 主视角（如 "正面前视"） |
| material | varchar(255) | 是 | '' | 材质 |
| color_variants | text | 是 | '' | 颜色变体描述 |
| size_spec | text | 是 | '' | 尺寸规格 |
| key_structure | text | 是 | '' | 关键结构描述 |
| recommended_scene | text | 是 | '' | 推荐使用场景 |
| usage_scenario | text | 是 | '' | 使用场景文案 |
| how_to_use | text | 是 | '' | 使用方法步骤 |
| before_after | text | 是 | '' | Before/After 对比描述 |
| hook_type | varchar(100) | 是 | '' | 钩子类型（如 "痛点直击"、"效果展示"） |
| negative_constraints | text | 是 | '' | 负面约束（生成时的反向 prompt） |
| ref_images | jsonb | 是 | `{front:"",side:"",back:"",detail1:"",detail2:"",detail3:""}` | 6 张参考图 URL（正面/侧面/背面/细节1/细节2/细节3） |

**索引**：
- `products_code_key` UNIQUE (code)

**示例数据**：
```json
{
  "id": "uuid",
  "code": "P005",
  "name": "多功能切割刀",
  "category": "切割工具",
  "brand": "ToolPro",
  "market": "vn",
  "selling_points": ["锋利耐用", "防滑手柄", "多用途"],
  "target_audience": "30-50岁男性工人",
  "ref_images": {
    "front": "https://...",
    "side": "https://...",
    "back": "https://...",
    "detail1": "https://...",
    "detail2": "https://...",
    "detail3": "https://..."
  }
}
```

---

## 2. categories（类目表）

**表名**: `categories`

| 字段名 | 类型 | 必填 | 默认值 | 用途 / 说明 |
|---|---|---|---|---|
| id | uuid | 是 | gen_random_uuid() | 主键 |
| name | varchar(100) | 是 | - | 类目名称，唯一 |
| is_builtin | boolean | 是 | false | 是否内置类目（内置不可删除） |

**索引**：
- `categories_name_key` UNIQUE (name)

**示例数据**：
```
切割工具 (内置)
水管配件 (内置)
其他 (内置)
塑身衣 (自建)
塑腰 (自建)
```

---

## 3. characters（人物形象库表）

**表名**: `characters`

| 字段名 | 类型 | 必填 | 默认值 | 用途 / 说明 |
|---|---|---|---|---|
| id | uuid | 是 | gen_random_uuid() | 主键 |
| name | varchar(255) | 是 | - | 人物名称（如 "越南-工人男性-01"） |
| description | text | 是 | '' | 人物描述 / 生成记录（失败时存错误信息） |
| avatar | varchar(500) | 是 | '' | 头像/正面参考图 URL |
| source | varchar(50) | 是 | 'manual' | 来源：`manual` 人工上传 / `ai_generated` AI 自动生成 |
| related_product_code | varchar(100) | 是 | '' | 关联产品编码 |
| related_script_code | varchar(50) | 是 | '' | 关联脚本编码 |

**示例数据**：
```json
{
  "id": "uuid",
  "name": "越南-工人男性-01",
  "description": "基于产品 P005 自动生成",
  "avatar": "https://.../character-front.png",
  "source": "ai_generated",
  "related_product_code": "P005",
  "related_script_code": ""
}
```

---

## 4. scripts（脚本表）

**表名**: `scripts`

| 字段名 | 类型 | 必填 | 默认值 | 用途 / 说明 |
|---|---|---|---|---|
| id | uuid | 是 | gen_random_uuid() | 主键 |
| code | varchar(50) | 是 | - | 脚本编码，唯一（SCRIPT-XXX） |
| source | varchar(50) | 是 | - | 来源：`manual` / `ai` / `competitor` |
| category | varchar(100) | 是 | - | 类目 |
| market | varchar(20) | 是 | 'vn' | 市场短代码：vn / th / id / en |
| duration | varchar(50) | 是 | '' | 时长描述（如 "30s · 4镜"） |
| hook_type | varchar(100) | 是 | '' | 钩子类型 |
| quality | varchar(20) | 是 | 'normal' | 质量：`premium` 优质 / `normal` 普通 |
| master_structure | jsonb | 是 | '{}' | 主结构（见下） |
| localization | jsonb | 是 | '{}' | 本地化（见下） |
| before_after | text | 是 | '' | Before/After 文案 |
| shots | jsonb | 是 | '[]' | 分镜数组（见下） |
| full_narration | text | 是 | '' | 完整旁白全文 |
| negative_prompts | jsonb | 是 | '[]' | 负面提示词列表 `string[]` |
| related_product_code | varchar(100) | 是 | '' | 关联产品编码 |
| reference_video | text | 是 | '' | 参考视频说明 |
| reference_video_url | text | 是 | '' | 参考视频 URL |
| character_id | uuid | 否 | - | 关联人物 ID |
| character_name | varchar(255) | 是 | '' | 人物名称（冗余，便于列表展示） |

**索引**：
- `scripts_code_key` UNIQUE (code)

### master_structure 结构
```json
{
  "hookType": "痛点直击",
  "overallStructure": "痛点-产品-效果-CTA",
  "shotCount": "6镜",
  "lensLanguage": "手持跟拍 + 特写",
  "transitionStyle": "硬切为主",
  "bgmStyle": "动感电子"
}
```

### localization 结构
```json
{
  "narrationLanguage": "vn",
  "characterSetting": "本土工人形象",
  "sceneStyle": "工地实景",
  "voiceTimbre": "中年男性磁性嗓音",
  "subtitleStyle": "底部白色描边字幕",
  "speechRate": "1.1x"
}
```

### shots（分镜数组）元素结构
| 字段 | 类型 | 说明 |
|---|---|---|
| shotNo | string | 镜号（"1"/"2"/...） |
| duration | string | 时长（"5s"） |
| shotType | string | 镜头类型（"特写"/"中景"/"全景"） |
| description | string | 镜头画面描述 |
| dialogueOriginal | string | 原文旁白（当地语言） |
| dialogueChinese | string | 中文旁白译文 |
| subtitle | string | 字幕文案 |
| imageUrl | string? | 分镜图 URL |
| imageModel | string? | 生成所用模型 |
| imageError | string? | 生成错误信息 |

**示例数据**：
```json
{
  "code": "SCRIPT-050",
  "source": "ai",
  "category": "切割工具",
  "market": "vn",
  "duration": "30s · 7镜",
  "hook_type": "痛点直击",
  "quality": "normal",
  "related_product_code": "P005",
  "character_name": "越南-工人男性-01",
  "shots": [
    {
      "shotNo": "1",
      "duration": "4s",
      "shotType": "特写",
      "description": "一只粗糙的手拿着钝刀切不开硬物",
      "dialogueOriginal": "มีดทื่อไม่คม คือปัญหาของคุณใช่ไหม",
      "dialogueChinese": "刀钝切不动，是你的困扰吗？",
      "subtitle": "มีดทื่อไม่คม?",
      "imageUrl": "https://.../shot1.png",
      "imageModel": "gpt-image-2.5-flare",
      "imageError": null
    }
  ]
}
```

---

## 5. errors（错误记忆库表）

**表名**: `errors`

| 字段名 | 类型 | 必填 | 默认值 | 用途 / 说明 |
|---|---|---|---|---|
| id | uuid | 是 | gen_random_uuid() | 主键 |
| code | varchar(50) | 是 | - | 错误编码（ERR-00x），唯一 |
| type | varchar(50) | 是 | - | 类型：`product_structure` / `character_deformity` / `scene_mismatch` / `action_unreasonable` |
| description | text | 是 | - | 错误详情描述 |
| related_product | varchar(100) | 是 | '' | 关联产品编码 / "全部工具类" |
| occurrence_count | integer | 是 | 0 | 累计出现次数 |
| scope | varchar(50) | 是 | 'global' | 影响范围：`global` 全局 / 某市场 / 某产品 |

**索引**：
- `errors_code_key` UNIQUE (code)

**示例数据**：
```
ERR-001 | product_structure | 切割刃口方向画反，应朝左 | TOOL-001 | 5 | 全局
ERR-005 | character_deformity | 戴手套的手指数目不对，多指 | TOOL-001 | 2 | 全局
ERR-007 | scene_mismatch | 工作台太干净，不符合越南工地真实感 | 全部工具类 | 1 | 仅越南市场
ERR-011 | action_unreasonable | 切割动作方向反了，应该从右往左切 | TOOL-001 | 3 | 全局
```

---

## 6. skills（技能库表）

**表名**: `skills`

| 字段名 | 类型 | 必填 | 默认值 | 用途 / 说明 |
|---|---|---|---|---|
| id | uuid | 是 | gen_random_uuid() | 主键 |
| seq_no | integer | 是 | - | 序号（排序依据） |
| name | varchar(255) | 是 | - | 技能名称 |
| stage | varchar(255) | 是 | - | 所属阶段（展示分组） |
| description | text | 是 | '' | 技能描述 |
| selected_model | varchar(255) | 是 | '' | 当前选中的模型 |
| model_options | jsonb | 是 | '[]' | 可选模型列表 `string[]` |
| status | varchar(50) | 是 | 'pending' | 状态：`connected` 已接入 / `pending` 待接入 / `builtin` 规则内置 |

**示例数据（12 条）**：
```
1  产品图像分析      | 入库/选产品        | 已接入    | 豆包视觉理解 Pro
2  脚本生成引擎      | 匹配脚本/生成脚本  | 已接入    | 豆包 Pro 1.5
3  爆款视频拆解      | 脚本库扩充        | 待接入    | 豆包视频理解
4  人物定妆生成      | 第3步 人物定妆     | 已接入    | Seedream 4.0
5  分镜图生成        | 第4步 分镜图       | 已接入    | Seedream 5.0
6  分镜自校验        | 第4步 分镜图       | 已接入    | 豆包视觉理解 Pro
7  分镜视频生成      | 第6步 分镜视频     | 已接入    | Seedance 2.5
8  视频一致性校验    | 第7步 自动校验     | 已接入    | 豆包视觉理解 Pro
9  自动剪辑合成      | 第8步 剪辑合成     | 待接入    | FFmpeg 本地
10 错误记忆写入      | 第7步 自动校验     | 规则内置  | 规则引擎内置
11 多语言配音        | 第8步 剪辑合成     | 已接入    | 豆包 TTS
12 字幕安全区检测    | 第7步 自动校验     | 已接入    | 豆包视觉理解
```

---

## 7. api_configs（API 服务商配置表）

**表名**: `api_configs`

| 字段名 | 类型 | 必填 | 默认值 | 用途 / 说明 |
|---|---|---|---|---|
| id | uuid | 是 | gen_random_uuid() | 主键 |
| platform | varchar(255) | 是 | - | 平台名称（如 "智颖AI"、"智增增"） |
| purpose | text | 是 | '' | 用途说明 |
| api_key | varchar(500) | 是 | '' | API Key（**密文或加密存储，迁移时注意**） |
| status | varchar(50) | 是 | 'unconfigured' | 状态：primary/connected/disconnected/unconfigured |
| monthly_usage | varchar(100) | 是 | '' | 月用量展示（字符串描述） |
| provider_type | varchar(20) | 是 | 'b' | provider_a / provider_b |
| base_url | varchar(500) | 是 | '' | Base URL |
| masked_key | varchar(100) | 是 | '' | 脱敏显示用 Key（如 "sk-***...abcd"） |
| capability_types | varchar(100)[] | 是 | '{}' | 支持的能力类型数组（text/vision/image_generation/video_generation 等） |
| auth_type | varchar(20) | 是 | 'bearer' | 鉴权类型：bearer / custom_header / none |
| auth_header_name | varchar(50) | 是 | '' | 自定义 Header 名（auth_type=custom_header 时用） |
| chat_endpoint | varchar(200) | 是 | '/chat/completions' | 文本对话端点 |
| image_endpoint | varchar(200) | 是 | '/images/generations' | 图片生成端点 |
| vision_endpoint | varchar(200) | 是 | '/chat/completions' | 视觉理解端点 |
| video_endpoint | varchar(200) | 是 | '/generations' | 视频生成端点 |
| models_endpoint | varchar(200) | 是 | '/models' | 模型列表端点 |
| model_source | varchar(20) | 是 | 'auto' | auto（拉 /models）/ custom（手动填写） |
| custom_models | jsonb | 是 | '[]' | 自定义模型列表 `{modelId, capability, vendor?, billingUnit?}[]` |
| priority | integer | 是 | 0 | 优先级（数字越小越优先） |
| is_enabled | boolean | 是 | true | 是否启用 |
| is_builtin | boolean | 是 | false | 是否内置 |
| remark | text | 是 | '' | 备注 |

**注意**：
- `capability_types` 是 PostgreSQL array 类型（`varchar[]`），Drizzle 中直接用数组读写
- 迁移到其他数据库时改为 JSON 字段

---

## 8. task_bindings（任务绑定表）

**表名**: `task_bindings`

| 字段名 | 类型 | 必填 | 默认值 | 用途 / 说明 |
|---|---|---|---|---|
| id | uuid | 是 | gen_random_uuid() | 主键 |
| task_type | varchar(50) | 是 | - | 任务类型，唯一（6 种） |
| primary_provider_id | uuid | 否 | - | 主服务商 ID（关联 api_configs.id） |
| primary_model | varchar(255) | 是 | '' | 主模型名 |
| fallback_providers | jsonb | 是 | '[]' | 备选列表 `{providerId, model, priority}[]` |
| is_enabled | boolean | 是 | true | 是否启用 |

**索引**：
- `task_bindings_task_type_key` UNIQUE (task_type)
- `idx_task_bindings_task_type` (task_type)

**6 种任务类型**：
1. `script_generation` - 文本脚本生成
2. `product_extract` - 产品视觉提炼
3. `image_generation` - 图片生成
4. `video_understanding` - 视频理解
5. `video_generation` - 视频制作
6. `video_editing` - 视频剪辑

**当前绑定状态**：
| 任务类型 | 主服务商 | 主模型 | 备选数 | 启用 |
|---|---|---|---|---|
| image_generation | 智增增 | gpt-image-2.5-flare | 4 | ✅ |
| product_extract | 智增增 | qwen3-vl-plus | 1 | ✅ |
| script_generation | 智增增 | doubao-seed-2-1-pro-260915 | 2 | ✅ |
| video_editing | 智颖AI | SD-特价 | 2 | ✅ |
| video_generation | 智颖AI | SD-特价 | 2 | ✅ |
| video_understanding | 智增增 | hunyuan-turbos-vision-video-20250728 | 0 | ✅ |

---

## 9. video_tasks（视频任务表）

**表名**: `video_tasks`

| 字段名 | 类型 | 必填 | 默认值 | 用途 / 说明 |
|---|---|---|---|---|
| id | uuid | 是 | gen_random_uuid() | 主键 |
| task_no | varchar(50) | 是 | - | 任务编号，唯一（VIDEOTASK-YYMMDD-XXX） |
| task_type | varchar(20) | 是 | 'video' | video / image |
| status | varchar(20) | 是 | 'queued' | queued/processing/succeeded/failed/canceled/review |
| provider | varchar(20) | 是 | 'provider_a' | provider_a / provider_b |
| model | varchar(100) | 是 | - | 所用模型 |
| provider_task_id | varchar(100) | 是 | '' | 服务商侧任务 ID（轮询用） |
| product_code | varchar(100) | 是 | '' | 产品编码 |
| product_name | varchar(255) | 是 | '' | 产品名称 |
| script_code | varchar(100) | 是 | '' | 脚本编码 |
| script_name | varchar(255) | 是 | '' | 脚本名称/描述 |
| character_id | uuid | 否 | - | 关联人物 ID |
| character_name | varchar(255) | 是 | '' | 人物名称 |
| prompt | text | 是 | '' | 生成提示词 |
| reference_images | jsonb | 是 | '[]' | 参考图列表 `{fileId, localUrl}[]` |
| reference_videos | jsonb | 是 | '[]' | 参考视频 URL 列表 `string[]` |
| duration | varchar(20) | 是 | '' | 时长（如 "5s"） |
| resolution | varchar(20) | 是 | '' | 分辨率（如 "720p"） |
| aspect_ratio | varchar(20) | 是 | '' | 比例（如 "9:16"） |
| estimated_points | integer | 是 | 0 | 预估积分 |
| points_charged | integer | 是 | 0 | 实际扣费 |
| result_url | text | 是 | '' | 结果视频 URL（成功时填充） |
| thumbnail_url | text | 是 | '' | 缩略图 URL |
| error_message | text | 是 | '' | 错误信息（失败时填充） |
| completed_at | timestamptz(3) | 否 | - | 完成时间（成功/失败/取消时填充） |
| shot_no | varchar(20) | 是 | '' | 镜号（分镜任务填；整体任务空） |
| storyboard_image_url | text | 是 | '' | 分镜图 URL（分镜任务用） |

**索引**：
- `video_tasks_task_no_key` UNIQUE (task_no)
- `idx_video_tasks_status` (status)
- `idx_video_tasks_task_no` (task_no)
- `idx_video_tasks_product_code` (product_code)
- `idx_video_tasks_created_at` (_created_at)

**计费模型费率**（`MODEL_POINT_RATES`）：
- SD-特价: 1 点/秒
- wan3.0-video: 2 点/秒
- wan3.0-prime: 3 点/秒

---

## 10. operation_logs（操作日志表）

**表名**: `operation_logs`

| 字段名 | 类型 | 必填 | 默认值 | 用途 / 说明 |
|---|---|---|---|---|
| id | uuid | 是 | gen_random_uuid() | 主键 |
| module | varchar(50) | 是 | - | 模块名 |
| action | varchar(50) | 是 | - | 动作名 |
| target_type | varchar(50) | 是 | '' | 目标类型（产品/人物/脚本/配置等） |
| target_code | varchar(100) | 是 | '' | 目标编码 |
| target_name | varchar(255) | 是 | '' | 目标名称 |
| detail | text | 是 | '' | 操作详情（含参数/回退原因等） |
| status | varchar(20) | 是 | 'success' | 状态：success / failed |
| error_message | text | 是 | '' | 错误信息 |
| operator | user_profile | 否 | - | 操作人（平台自定义类型，本地迁移改 varchar） |
| operator_name | varchar(100) | 是 | '' | 操作人姓名 |

**索引**：
- `idx_operation_logs_created_at` (_created_at)
- `idx_operation_logs_module` (module)
- `idx_operation_logs_action` (action)
- `idx_operation_logs_status` (status)
- `idx_operation_logs_target_code` (target_code)
- `idx_operation_logs_target_name` (target_name)

**模块枚举**：产品库、人物形象库、AI视频制作、脚本库、错误记忆库、类目管理、一致性保障、技能库、API授权、AI调用

**动作枚举**：新增、编辑、删除、AI提炼产品信息、AI生成脚本、爆款复刻分析、爆款适配生成、保存配置、模型选择保存、批量保存、回退切换

---

## 产品 refImages 内网路径换签说明

### 平台版本（妙搭 dataloom）
```
存储格式: ref_images JSON 中存的是 dataloom file_path（不是 URL）
展示流程:
  1. 前端读 products.ref_images.front（file_path 字符串）
  2. 调用 getDataloom().generateDownloadUrlFromFilePath(file_path)
  3. 返回临时签名 URL（有时效，通常 24h）
  4. <Image src={signedUrl} /> 渲染
```

### 本地迁移方案（S3 兼容存储）
```
方案 A: 直接存公网 URL（最简单，推荐）
  - ref_images JSON 中直接存可公网访问的 URL
  - 无需换签，前端直接用
  - 缺点：URL 永久有效，安全性略低

方案 B: 存 S3 path + 后端换签
  - ref_images 存 bucket/key（或 file_attachment 类型）
  - 后端提供 GET /api/files/sign?path=xxx 接口
  - 返回 presigned URL（可设过期时间）
  - 前端请求后渲染

方案 C: 存 file_attachment 自定义类型
  - 保持与平台一致的 user_profile/file_attachment 类型
  - 迁移成本高，不推荐
```

---

## 自定义类型迁移说明

### user_profile 类型
- **平台用途**：复合类型 `(user_id, name, avatar, ...)`，做审计和权限
- **本地迁移**：简化为 `created_by varchar(255)`，只存用户 ID
- **Drizzle 侧**：删除 `userProfile` customType 定义，改用 `varchar("created_by")`

### file_attachment 类型
- **平台用途**：复合类型 `(bucket_id, file_path)`，配合 dataloom SDK
- **本地迁移**：直接存 URL 字符串，或改为 `bucket_id + file_path` 两个普通字段
