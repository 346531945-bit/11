# 服务商配置文档

本文档记录当前系统接入的所有 AI 服务商及其配置状态、能力范围、已知问题。

---

## 服务商总览

| # | 平台名称 | Provider Type | 主用途 | 状态 | 月用量 | 优先级 |
|---|---|---|---|---|---|---|
| 1 | 智颖AI（视频专线） | provider_a | 视频生成、视频剪辑 | ✅ 已启用 | 约 1,200 秒/月 | 0 |
| 2 | 智增增 | provider_b | 文本、图片、视觉、视频理解 | ✅ 已启用 | 约 150 万 tokens/月 | 0 |
| 3 | Creatok | provider_b | 图片生成（万相） | ⚠️ 已停用 | 0 调用 | 1 |
| 4 | h3 / 众标云 | provider_b | 视频生成 | ⚠️ 已保存未绑定 | 0 调用 | 2 |

---

## 1. 智颖AI（视频专线）

### 基本信息
- **平台**：智颖AI
- **Provider Type**：`provider_a`（视频专线）
- **状态**：已启用，主用
- **Base URL**：`https://zhiyingai.xyz/v1`
- **鉴权方式**：Bearer Token
- **能力类型**：video_generation, video_editing

### 端点配置
| 能力 | 端点路径 | 说明 |
|---|---|---|
| 视频生成 | `/generations` | 创建视频生成任务（POST） |
| 视频状态查询 | `/generations/{id}` | 查询任务状态（GET） |
| 视频取消 | `/generations/{id}/cancel` | 取消任务（POST） |

### 可用模型
| 模型 ID | 能力 | 计费单位 | 说明 |
|---|---|---|---|
| `SD-特价` | video_generation | 1 点/秒 | 主力模型，性价比高 |
| `wan3.0-video` | video_generation | 2 点/秒 | 备选，质量更高 |
| `wan3.0-prime` | video_generation | 3 点/秒 | 备选，最高质量 |

### 绑定任务
| 任务类型 | 主模型 | 备选 |
|---|---|---|
| video_generation | SD-特价 | wan3.0-video, wan3.0-prime |
| video_editing | SD-特价 | wan3.0-video, wan3.0-prime |

### 已知特性
- 支持图片参考（image-to-video）
- 支持文本描述（text-to-video）
- 视频分辨率：480p / 720p / 1080p
- 比例：9:16 / 16:9 / 1:1
- 最大时长：30 秒
- 生成时长 ≈ 视频时长 × 3~5 倍

---

## 2. 智增增

### 基本信息
- **平台**：智增增
- **Provider Type**：`provider_b`（综合服务）
- **状态**：已启用，主用
- **Base URL**：`https://api.zhizengzeng.com/v1`
- **鉴权方式**：Bearer Token
- **能力类型**：text, vision, image_generation, video_understanding

### 端点配置
| 能力 | 端点路径 | 说明 |
|---|---|---|
| 文本对话 | `/chat/completions` | Chat Completions 格式 |
| 视觉理解 | `/chat/completions` | 同文本，content 支持 image_url |
| 图片生成 | `/images/generations` | Images Generations 格式 |
| 视频理解 | `/chat/completions` | 输入视频 URL，多模态理解 |
| 模型列表 | `/models` | 获取可用模型清单 |

### 可用模型清单

#### 文本模型 (text)
| 模型 ID | 说明 | 计费 |
|---|---|---|
| `doubao-seed-2-1-pro-260915` | 豆包 Pro 2.1 | 按 token |
| `qwen3-max` | 通义千问 Max | 按 token |
| `gpt-4o-mini` | GPT-4o Mini | 按 token |
| `gpt-4.1` | GPT-4.1 | 按 token |
| `claude-opus-4` | Claude Opus 4 | 按 token |

#### 视觉模型 (vision)
| 模型 ID | 说明 | 计费 |
|---|---|---|
| `qwen3-vl-plus` | 通义千问 VL Plus | 按 token |
| `doubao-vision-pro-32k` | 豆包视觉理解 Pro | 按 token |
| `gpt-4o` | GPT-4o | 按 token |

#### 图片生成模型 (image_generation)
| 模型 ID | 说明 | 计费 |
|---|---|---|
| `gpt-image-1.5` | GPT Image 1.5 | 按张 |
| `gpt-image-2` | GPT Image 2 | 按张 |
| `gpt-image-2.5-flare` | GPT Image 2.5 Flare（推荐） | 按张 |
| `gpt-image-2.5-sunburst` | GPT Image 2.5 Sunburst | 按张 |
| `gemini-3.1-flash-image` | Gemini 3.1 Flash Image | 按张 |
| `grok-4-image` | Grok 4 Image | 按张 |

#### 视频理解模型 (video_understanding)
| 模型 ID | 说明 | 计费 |
|---|---|---|
| `hunyuan-turbos-vision-video-20250728` | 混元视频理解 | 按 token |

### 绑定任务
| 任务类型 | 主模型 | 备选数 |
|---|---|---|
| script_generation | doubao-seed-2-1-pro-260915 | 2 |
| product_extract | qwen3-vl-plus | 1 |
| image_generation | gpt-image-2.5-flare | 4 |
| video_understanding | hunyuan-turbos-vision-video-20250728 | 0 |

### 重要发现：图片模型探测结论

**✅ 可用的图片生成模型**：
- `gpt-image-1.5` / `gpt-image-2` / `gpt-image-2.5-flare` / `gpt-image-2.5-sunburst`
- `gemini-3.1-flash-image`
- `grok-4-image`

**❌ 不可用的图片生成模型**（在智增增平台上不支持 `/images/generations` 端点）：
- 豆包系列：`doubao-seedream-*`、`doubao-seedance-*`
- 通义千问系列：`wan-*`、`qwen-image-*`
- 其他国产：各种 doubao/qwen 图片模型

**原因**：智增增的 OpenAI 兼容层只对 gpt-image 系列等少数模型实现了图片生成端点；国产大模型的图片能力在他们平台上需要走不同的接口格式，当前未适配。

### 安全审核问题（gpt-image 系列）
- **现象**：生成含人体/人物的图片时，频繁返回 `content_filter` 错误（安全审核不通过）
- **触发条件**：prompt 中出现 worker、man、woman、person、hand、finger 等关键词
- **影响范围**：人物定妆生成、有人物的分镜图
- **应对方案**：
  1. 多模型回退链（主模型失败→自动尝试 gpt-image-2 → gpt-image-2.5-sunburst）
  2. 优化 prompt（规避敏感词、用中性描述替代）
  3. 可考虑接入 Creatok 的 wan 系列作为补充（但 Creatok 因账号问题已停用）
- **状态**：未根本解决，依赖多模型回退降低失败率

---

## 3. Creatok（已停用）

### 基本信息
- **平台**：Creatok
- **Provider Type**：`provider_b`
- **状态**：已保存，**未启用**
- **停用原因**：账号问题/配额不足
- **能力类型**：image_generation

### 可用模型
| 模型 ID | 能力 | 说明 |
|---|---|---|
| `wan2.1` | image_generation | 阿里万相 2.1 |

### 备注
- Creatok 的图片模型（万相系列）在人体/产品场景下审核较松
- 可作为 gpt-image 系列的人体场景备选
- 重新启用：充值账号 → 开启 is_enabled → 在 task_bindings 中加入备选链

---

## 4. h3 / 众标云（已保存未绑定）

### 基本信息
- **平台**：h3 / 众标云
- **Provider Type**：`provider_b`
- **状态**：已保存配置，**未绑定到任务**
- **能力类型**：video_generation（待验证）

### 待解决问题
- **multipart/form-data 适配**：h3 的视频生成接口使用 multipart 表单上传参考图，而当前 UnifiedAiService 的 `callVideoGeneration` 方法使用 JSON body 传 URL
- 需要新增 provider 适配层，将参考图下载后以 multipart 形式上传
- 模型清单待拉取验证

### 启用步骤
1. 开发 h3 专用 provider 适配（multipart 上传）
2. 拉取模型列表验证连接
3. 配置能力类型
4. 在 task_bindings 中加入备选链
5. 测试生成

---

## 五、服务商对比矩阵

| 能力 | 智颖AI | 智增增 | Creatok | h3 |
|---|---|---|---|---|
| 文本生成 | ❌ | ✅ | ❌ | ❌ |
| 视觉理解 | ❌ | ✅ | ❌ | ❌ |
| 图片生成 | ❌ | ✅（gpt-image 系列） | ✅（wan 系列） | ❌ |
| 视频生成 | ✅（SD 系列） | ⚠️（wan 系列待适配） | ❌ | ⚠️（待适配） |
| 视频理解 | ❌ | ✅ | ❌ | ❌ |
| 视频剪辑 | ✅ | ❌ | ❌ | ❌ |
| TTS 配音 | ❌ | ⚠️（待接入） | ❌ | ❌ |

---

## 六、服务商配置环境变量

见 `ENV.example`。所有 API Key 通过环境变量注入数据库初始化脚本，
或直接在管理页面配置后存入 `api_configs.api_key` 字段（建议加密存储）。
