# AI 电商带货视频生产线 — 架构文档

## 整体架构

```
┌─────────────────────────────────────────────────────────────┐
│                        前端 (React 19)                        │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────────┐ │
│  │ 页面层   │  │ 组件层   │  │ Hooks    │  │ API 调用层   │ │
│  │  10 页   │  │ shadcn/  │  │react-    │  │ axiosFor-    │ │
│  │          │  │ business │  │ query    │  │ Backend      │ │
│  └──────────┘  └──────────┘  └──────────┘  └──────┬───────┘ │
└───────────────────────────────────────────────────┼─────────┘
                                                    │ HTTP /api
┌───────────────────────────────────────────────────┼─────────┐
│                     后端 (NestJS 10)                │         │
│  ┌─────────────────────────────────────┐          │         │
│  │         Controller 层 (12 模块)      │          │         │
│  │  产品/类目/人物/脚本/错误/技能/       │          │         │
│  │  API配置/任务绑定/视频任务/操作日志/  │          │         │
│  │  总览/AI服务(非HTTP)                 │          │         │
│  └──────────────┬──────────────────────┘          │         │
│                 │ Service 层                         │         │
│  ┌──────────────┴──────────────────────┐          │         │
│  │  ┌──────────────────────────────┐  │          │         │
│  │  │  UnifiedAiService (核心路由)  │  │          │         │
│  │  │  · 任务绑定 + 回退链          │  │          │         │
│  │  │  · 内存缓存 (5min/1h)        │  │          │         │
│  │  │  · 动态鉴权 / 动态端点        │  │          │         │
│  │  └──────────────┬───────────────┘  │          │         │
│  └─────────────────┼──────────────────┘          │         │
│                    │ Drizzle ORM                   │         │
│  ┌─────────────────┴──────────────────┐          │         │
│  │         PostgreSQL 数据库           │          │         │
│  │  10 张业务表 + 系统审计字段         │          │         │
│  └────────────────────────────────────┘          │         │
└───────────────────────────────────────────────────┼─────────┘
                                                    │
                                   ┌────────────────┴──────────┐
                                   │     外部 AI 服务商          │
                                   │  · 智颖AI（视频专线）      │
                                   │  · 智增增（文本/图片/视觉） │
                                   │  · Creatok（停用）          │
                                   │  · h3/众标云（未接入）      │
                                   └───────────────────────────┘
```

---

## 后端分层

### 模块清单（12 个业务模块 + ViewModule）

| 模块 | 目录 | 职责 |
|---|---|---|
| ProductsModule | `modules/products` | 产品 CRUD、AI 提炼、批量操作 |
| CategoriesModule | `modules/categories` | 类目 CRUD |
| CharactersModule | `modules/characters` | 人物 CRUD、AI 生成人物 |
| ScriptsModule | `modules/scripts` | 脚本 CRUD、AI 生成、爆款复刻、分镜图生成 |
| ErrorsModule | `modules/errors` | 错误记忆 CRUD |
| SkillsModule | `modules/skills` | 技能库 CRUD、模型目录 |
| ApiConfigsModule | `modules/api-configs` | 服务商配置 CRUD、测试连接、模型列表 |
| TaskBindingsModule | `modules/task-bindings` | 任务绑定读写 |
| VideoTasksModule | `modules/video-tasks` | 视频任务 CRUD、提交/刷新/取消/重试/预估 |
| AiServiceModule | `modules/ai-service` | UnifiedAiService + AiRouterService（核心 AI 路由层，无 HTTP 接口） |
| OperationLogsModule | `modules/operation-logs` | 操作日志写入与查询 |
| OverviewModule | `modules/overview` | 总览统计接口 |
| ViewModule | `modules/view` | 平台模板渲染（迁移时可删除） |

### Controller 命名约定
- 路径前缀：`api/<module-name>`（kebab-case）
- 方法：GET=读、POST=创建/动作、PATCH=部分更新、DELETE=删除
- 写接口加 `@NeedLogin()`，读接口公开

### Service 层规范
- 业务逻辑全部在 Service，Controller 只做参数绑定和响应封装
- 数据库操作用 Drizzle ORM，禁止手写 SQL（除 raw SQL 审计过的聚合场景）
- 异常用 NestJS 内置 HttpException 子类：NotFoundException / BadRequestException / ConflictException / ForbiddenException
- 写操作后写操作日志（`operationLogService.create`）

---

## 统一 AI 服务 (UnifiedAiService)

### 核心职责
统一管理所有 AI 服务商的调用，屏蔽各服务商差异，提供：
- 按**任务类型**路由到正确的服务商+模型
- **主服务商 → 备选列表**的自动回退
- **内存缓存**（配置 5min、绑定 5min、模型列表 1h）
- **动态鉴权**（bearer / custom_header / none）
- **动态端点**（chat/image/vision/video/models 各自可配）

### 调用链路

```
callChat(taskType, messages) / callImageGeneration(...) / callVideoGeneration(...)
  ↓
callWithFallback(taskType, caller)
  ↓
buildCandidateList(taskType)
  → 从 task_bindings 表读取主服务商 + fallback_providers
  → 按 priority 排序
  ↓
逐个候选:
  validateCandidate(candidate, capability)
    → 读 api_configs（走缓存）
    → 检查 is_enabled、capability_types 匹配、模型在列表中
    ↓ 校验通过
    caller(config, model)
      → 拼接 URL (baseUrl + endpoint)
      → 构造鉴权头
      → 发起 HTTP 请求
      → 返回结果
    ↓ 调用失败
    writeFallbackLog(...) → 记录操作日志（AI调用/回退切换）
    继续下一个候选
  ↓ 全部失败
  throw BadRequestException("所有备选服务商均调用失败")
```

### 任务类型与能力映射

| 任务类型 (AiTaskType) | 能力类型 (ModelCapability) | 使用端点 |
|---|---|---|
| `script_generation` | text | chatEndpoint |
| `product_extract` | vision | visionEndpoint |
| `video_understanding` | video_understanding | visionEndpoint |
| `image_generation` | image_generation | imageEndpoint |
| `video_generation` | video_generation | videoEndpoint |
| `video_editing` | video_generation | videoEndpoint |

### 缓存策略

| 缓存对象 | TTL | Key | 清空时机 |
|---|---|---|---|
| API 配置详情 | 5 分钟 | configId | 修改配置时 `invalidateConfigCache()` |
| 任务绑定 | 5 分钟 | taskType | 修改绑定时 `invalidateBindingsCache()` |
| 模型列表 | 1 小时 | configId | 修改配置/模型源时清空 |

### 公开方法

| 方法 | 用途 | 返回结构 |
|---|---|---|
| `callChat(taskType, messages, options?)` | 文本/视觉对话（OpenAI 兼容格式） | `{ success, result: { text } }` |
| `callImageGeneration(taskType, prompt, options?)` | 图片生成 | `{ success, result: { url } }` |
| `callVideoGeneration(taskType, params)` | 视频生成提交（异步） | `{ success, result: { taskId, status } }` |
| `getVideoStatus(taskType, providerTaskId, providerConfigId)` | 查询视频状态 | `{ status, resultUrl?, errorMessage? }` |
| `cancelVideoGeneration(providerTaskId, providerConfigId)` | 取消视频生成 | boolean |
| `testConnection(configId, capability?)` | 测试连接（走 /models 端点） | TestConnectionResponse |
| `listModelsByConfig(configId)` | 拉取模型列表 | string[] |
| `getTaskBinding(taskType)` / `listAllBindings()` | 查询绑定 | TaskBinding |
| `extractJson(text)` | 从文本中提取 JSON | Record<string, unknown> |

### AiRouterService
辅助服务，封装基于 capability 的模型筛选、服务商列表查询等逻辑，供 Skills 模块和前端模型下拉使用。

---

## 前端页面与导航

### 左侧导航（10 项）

总览 → 产品库 → 人物形象库 → AI 视频制作 → 脚本库 → 错误记忆库 → 一致性保障 → 技能库 → API 授权 → 操作日志

### 页面详情

| 页面 | 路由 | 内容结构 |
|---|---|---|
| 总览 | `/overview` | 7 张统计卡片 + 最近操作日志 |
| 产品库 | `/products` | 顶部筛选栏（搜索/类目/市场） + 表格 + 新增/批量操作按钮 |
| 人物形象库 | `/characters` | 卡片/网格布局 + AI生成按钮 + 重新生成 |
| AI 视频制作 | `/flow` | **Tab1 制作视频**（六步向导） + **Tab2 视频任务列表**（表格+筛选） |
| 脚本库 | `/scripts` | 筛选（类目/市场/质量/来源/钩子）+ 表格 + AI生成/爆款复刻按钮 |
| 错误记忆库 | `/errors` | 类型筛选 + 卡片/列表 + CRUD |
| 一致性保障 | `/consistency` | 规则说明卡 + 配置项 |
| 技能库 | `/skills` | 按生产流程分组的技能卡片（12 项） |
| API 授权 | `/api` | **Tab1 服务商配置**（列表+表单） + **Tab2 任务绑定**（6 种任务的主备配置） |
| 操作日志 | `/logs` | 筛选（模块/动作/状态/日期）+ 表格 |

### 二级页签
- `/flow`：制作视频 / 视频任务列表
- `/api`：服务商配置 / 任务绑定

---

## 异步视频任务状态机

### 状态流转

```
               ┌──────────┐
               │  queued  │  排队中
               └────┬─────┘
                    │ 提交成功，服务商接受任务
                    ▼
               ┌──────────┐
         ┌─────┤processing├─────┐   生成中
         │     └────┬─────┘     │
         │          │           │
    生成成功    生成失败      用户取消
         ▼          ▼           ▼
    ┌─────────┐ ┌────────┐ ┌──────────┐
    │succeeded│ │ failed │ │ canceled │  终态
    └─────────┘ └────────┘ └──────────┘
         │
     需人工核对
         ▼
    ┌────────┐
    │ review │  待人工核对
    └────────┘
```

### 触发关系

| 动作 | 起始状态 | 目标状态 | 触发方式 |
|---|---|---|---|
| 创建任务 | - | queued | POST /api/video-tasks |
| 服务商接受 | queued | processing | 调用服务商 API 成功后立即更新 |
| 生成成功 | processing | succeeded | 刷新状态时检测到 succeeded |
| 生成失败 | processing | failed | 刷新状态时检测到 failed，写入 error_message |
| 用户取消 | queued/processing | canceled | POST /api/video-tasks/:id/cancel |
| 人工核对 | succeeded | review | （预留，当前未自动触发） |

### 并发模型
- 每个任务独立记录、独立 `provider_task_id`
- 无全局并发控制，靠服务商侧限流
- 提交接口创建 DB 记录 → 调用服务商 → 立即返回（不等待生成完成）
- 状态刷新：用户手动点「刷新」→ 调用服务商状态接口 → 更新本地
- 每个任务有独立的 `completed_at` 时间戳

### 整体视频 vs 分镜视频

| 类型 | task_type | shot_no | 触发场景 |
|---|---|---|---|
| 整体视频 | video | 空字符串 | 向导一键生成整个脚本的视频 |
| 分镜视频 | video | "1" / "2" / ... | 逐镜生成，每镜一条独立任务 |

两者共用 `video_tasks` 表，按 `script_code + shot_no` 区分。

---

## 数据流：前端 → 后端 → AI 服务商

以「AI 生成脚本」为例：

```
前端 ScriptsPage
  ↓ POST /api/scripts/generate { productId, source: 'ai' }
ScriptsController.generate()
  ↓
ScriptsService.generate()
  ├─ 从 products 表读产品信息
  ├─ 从 errors 表读相关错误，拼入负面 prompt
  ├─ 构造 messages（system prompt + 产品信息 + 错误记忆）
  ├─ unifiedAiService.callChat('script_generation', messages)
  │   ├─ 读 task_bindings → 主服务商+备选
  │   ├─ 逐个调用，失败回退
  │   └─ 返回 AI 生成的 JSON
  ├─ extractJson() 解析返回
  ├─ 生成脚本编号（SCRIPT-XXX）
  ├─ 写入 scripts 表
  └─ 写操作日志（脚本库 / AI生成脚本）
  ↓
返回 Script 对象
```
