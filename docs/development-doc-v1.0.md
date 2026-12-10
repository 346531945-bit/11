# AI 视频生产线 — 完整开发文档 v1.0

> 文档版本：v1.0  
> 生成日期：2026-11-25  
> 应用 ID：app_17gxvesq613  
> 代码基线：当前仓库 HEAD（commit fa075ea）

---

## 目录

1. [系统概览](#1-系统概览)
2. [技术栈与架构](#2-技术栈与架构)
3. [数据模型](#3-数据模型)
4. [模块清单](#4-模块清单)
5. [AI 调用点全量清单](#5-ai-调用点全量清单)
6. [模型绑定与路由机制](#6-模型绑定与路由机制)
7. [页面与导航](#7-页面与导航)
8. [核心业务流程](#8-核心业务流程)
9. [接口清单](#9-接口清单)
10. [异常与运维](#10-异常与运维)
11. [已知限制与技术债](#11-已知限制与技术债)
12. [Agent 化预留](#12-agent-化预留)

---

## 1. 系统概览

### 1.1 产品定位

AI 视频生产线是一款面向跨境电商 TikTok Shop 场景的 AI 驱动视频生产工具，覆盖从选品到成片的全链路自动化生产。核心能力包括：产品信息 AI 抽取、多语言脚本生成与翻译、人物形象库、分镜图与分镜视频生成、一致性自查、Remotion 自动剪辑成片、产品套图生成、爆款视频复刻、创意采集、开头脚本测试等。

### 1.2 当前能力边界

| 能力域 | 状态 | 说明 |
|--------|------|------|
| 产品库管理 | 已上线 | AI 抽取 + 批量导入 + 类目管理 |
| 脚本库管理 | 已上线 | AI 生成 / 翻译 / 裂变 / 发布文案 / 视频转脚本 |
| 人物形象库 | 已上线 | AI 生成人物 + 三视图 + 推荐系统 |
| 分镜图生成 | 已上线 | 按脚本逐镜生成 + 批量重生成 |
| 分镜视频生成 | 已上线 | 多服务商 + 批量创建 + SSE 推送 |
| 一致性自查 | 已上线 | 图级 + 视频级 + 成片级，三触发节点 |
| 成片自动剪辑 | 已上线 | Remotion 渲染 + 字幕 + BGM + 9 种转场 |
| 产品套图 | 已上线 | 5 张模板化电商图 + 类目模板 + 三段式 prompt |
| 爆款复刻 | 已上线 | 上传视频 → ASR → 结构分析 → 产品匹配 → 脚本生成 → 一键出片 |
| 创意采集 | 已上线（部分） | 博主管理 + 手动导入视频 + 分析 + 脚本生成；自动抓取暂不可用 |
| 开头脚本测试 | 已上线 | 6 阶段 Agent：理解→构思→评分→生图→自查→视频确认 |
| 视频模型测试 | 已上线 | 多模型批量对比测试 |
| 成本统计与预算 | 已上线 | 成本流水 + 月度预算 + 按服务商/产品维度统计 |
| 错误记忆库 | 已上线 | AI 调用错误归集 + 解决方案沉淀 |
| 技能库 | 已上线 | 生产流程分组展示模型能力 |
| 统一 AI 服务商管理 | 已上线 | 多服务商配置 + 任务绑定 + 自动回退 |
| 权限与角色 | 已上线 | RBAC + 页面级权限控制 |
| **智颖AI 视频专线** | **已下线** | **代码仍保留（provider-a），但业务侧已停用；主链路切换为智增增 + 灵境等服务商** |

### 1.3 已下线功能说明

**智颖AI（zhiying.xyz）视频板块已下线**：
- 代码层面：`provider-a.service.ts`、`ai-image.service.ts`、`ai-video.service.ts` 中仍保留智颖相关适配逻辑
- 业务层面：视频生成主链路已切换至其他服务商（智增增、灵境等），具体由 `task_bindings` 表动态配置
- 影响范围：智颖作为视频生成服务商的能力已不再作为主渠道，是否保留为备选取决于 `task_bindings` 配置

---

## 2. 技术栈与架构

### 2.1 技术栈总览

| 层级 | 技术选型 | 版本/说明 |
|------|----------|-----------|
| 前端框架 | React 19 + TypeScript | + React Router DOM v6 |
| 前端样式 | Tailwind CSS + shadcn/ui | 素白清面设计风格 |
| 前端状态 | @tanstack/react-query v5 + useState | 服务端状态与本地状态分离 |
| 前端请求 | @lark-apaas/client-toolkit axiosForBackend | 内置 CSRF + 身份注入 |
| 后端框架 | NestJS 10 + TypeScript | 模块化 DI 容器 |
| 数据库 | PostgreSQL + Drizzle ORM | 行级安全（RLS） |
| 视频渲染 | Remotion + FFmpeg | 编程化视频合成 |
| 图表 | ECharts（ReactECharts） | 统计看板 |
| 部署 | 妙搭 full-stack 平台（FaaS） | 预览态 + 运行态双环境 |
| AI 调用 | 统一适配层 + HTTP（OpenAI 兼容协议） | 智增增 / 灵境 / WuyeAI 等 |
| 文件存储 | 妙搭 dataloom 云存储 | 前端上传 + 服务端元数据 |
| 实时推送 | SSE（Server-Sent Events） | 视频任务状态变更推送 |

### 2.2 目录结构

```
├── client/                          # React 前端
│   ├── index.html                   # HTML 模板（平台关键文件）
│   ├── public/                      # 静态资源（模板 SVG 等）
│   └── src/
│       ├── index.tsx                # 入口（平台关键文件）
│       ├── app.tsx                  # 路由定义（聚合文件）
│       ├── api/                     # 前端 API 层（按模块拆分）
│       │   └── index.ts             # 命名空间导出（聚合文件）
│       ├── pages/                   # 页面组件（每页一个目录）
│       ├── components/
│       │   ├── ui/                  # shadcn/ui 组件
│       │   ├── business-ui/         # 用户/部门选择（平台内置）
│       │   └── Layout.tsx           # 布局与导航
│       ├── hooks/                   # 自定义 hooks
│       ├── utils/                   # 工具函数
│       └── assets/                  # 前端内置资源
├── server/                          # NestJS 后端
│   ├── main.ts                      # 入口（平台关键文件）
│   ├── app.module.ts                # 根模块（聚合文件）
│   ├── common/                      # 通用工具
│   │   ├── constants.ts             # 全局常量（阈值、状态等）
│   │   ├── scheduler/               # 定时任务调度器
│   │   ├── filters/                 # 全局异常过滤器
│   │   └── utils/                   # 工具函数
│   ├── database/
│   │   └── schema.ts                # Drizzle schema（DDL 后自动生成）
│   └── modules/                     # 业务模块（27 个 + view）
│       ├── ai-service/              # 统一 AI 调用层
│       ├── products/                # 产品库
│       ├── scripts/                 # 脚本库
│       ├── characters/              # 人物形象库
│       ├── video-tasks/             # 视频任务队列
│       ├── final-videos/            # 成片管理
│       ├── flow-runs/               # 向导流程编排
│       ├── consistency-check/       # 一致性检查
│       ├── hook-tests/              # 开头脚本测试
│       ├── viral-recreation/        # 爆款复刻
│       ├── creative-tracking/       # 创意采集
│       ├── product-image-sets/      # 产品套图
│       ├── api-configs/             # 服务商配置
│       ├── task-bindings/           # 任务绑定
│       ├── skills/                  # 技能库
│       ├── categories/              # 品类管理
│       ├── errors/                  # 错误记忆库
│       ├── cost-stats/              # 成本统计
│       ├── prompt-templates/        # 提示词模板
│       ├── system-settings/         # 系统设置
│       ├── operation-logs/          # 操作日志
│       ├── role-manager/            # 角色管理
│       ├── permission/              # 权限点
│       ├── overview/                # 首页概览
│       ├── health/                  # 健康检查
│       ├── video-model-test/        # 视频模型测试
│       └── view/                    # 模板渲染（平台内置，禁改）
├── shared/
│   └── api.interface.ts             # 前后端共享类型（契约源）
└── remotion/                        # Remotion 视频渲染工程（独立）
    ├── index.tsx                    # Composition 注册
    ├── FinalVideoRoot.tsx           # 视频根组件（镜头+字幕+音频+BGM）
    └── bgm.ts                       # 内置 BGM 曲目
```

### 2.3 前后端通信方式

| 方式 | 用途 | 端点 |
|------|------|------|
| HTTP REST | 常规 CRUD 与业务操作 | `/api/*`（需登录）、`/openapi/*`（对外开放） |
| SSE | 视频任务状态实时推送 | `GET /api/video-tasks/sse`（全量）、`GET /api/video-tasks/:id/sse`（单任务） |
| 长轮询 | 视频任务后台状态轮询（服务端定时拉取服务商） | 后端内部 `video-task-polling` 定时器，30s 间隔 |

通信约定：
- 所有业务接口以 `/api/` 为前缀
- 除 `health` 与部分 `debug` 接口外，全部加 `@NeedLogin()` 鉴权
- 请求/响应体类型在 `shared/api.interface.ts` 统一定义
- 异常响应格式：`{ error: { code, message, fieldErrors } }`

### 2.4 部署与发布流程

| 环境 | 说明 |
|------|------|
| 开发态（Preview） | 代码提交后自动构建，预览窗口实时可见；域名含 `preview` |
| 运行态（Production） | 通过 `lark-cli apps +release-create` 发布；域名即正式访问地址 |
| 数据库 | 单环境配置（开发与生产共享同一套数据库） |
| 发布方式 | 整包发布，前后端一体部署 |

---

## 3. 数据模型

共 **32 张业务表** + 2 张权限系统表（authz_*），全部硬删除（无 `deleted_at` 软删除）。

### 3.1 核心业务主表

| 表名 | 用途 | 关键字段 | 主要关联 |
|------|------|----------|----------|
| `products` | 产品主数据 | code(UQ), name, category, selling_points(jsonb), ref_images(jsonb), market | 被 scripts/characters/video_tasks 等按 code 软引用 |
| `scripts` | 脚本库 | code(UQ), title, shots(jsonb), localization(jsonb), character_id, related_product_code, source, status | FK→characters.id SET NULL；FK→products.code SET NULL |
| `characters` | 人物形象库 | name, front_image_url, side_image_url, back_image_url, character_profile(jsonb), is_recommended, related_product_code | FK→products.code SET NULL |
| `video_tasks` | 视频任务队列 | task_no(UQ), status, provider, model, provider_task_id, product_code, script_code, character_id, prompt, result_url, thumbnail_url, duration, error_message, shot_no, source | FK→products/code/scripts.code/characters.id/api_configs.id 均 SET NULL |
| `final_videos` | 成片记录 | task_no(UQ), status, progress, product_code, script_code, character_id, result_url, thumbnail_url, resolution, aspect_ratio, duration, shot_materials(jsonb), precheck_detail(jsonb) | FK→scripts.code/products.code/characters.id 均 SET NULL |
| `flow_runs` | 向导运行记录 | run_no(UQ), script_id(NOT NULL, 无FK), status, current_stage, product_code, character_id, final_video_id | 无外键（软关联 scripts/products/characters） |
| `flow_run_shots` | 向导分镜记录 | run_id, shot_no, status, video_task_id, storyboard_image_url | FK→flow_runs.id CASCADE |

### 3.2 AI 配置与模型表

| 表名 | 用途 | 关键字段 | 主要关联 |
|------|------|----------|----------|
| `api_configs` | AI 服务商配置 | platform, base_url, api_key, capability_types(varchar[]), auth_type, is_enabled, is_builtin, priority, masked_key | 被 custom_models/task_bindings/cost_logs 引用 |
| `custom_models` | 服务商模型清单 | config_id+model_id(UQ), capability_types, display_name, status, billing_rate | FK→api_configs.id CASCADE |
| `task_bindings` | 任务类型→服务商绑定 | task_type(UQ), primary_provider_id, primary_model, fallback_providers(jsonb), is_enabled | FK→api_configs.id SET NULL |
| `skills` | 技能库条目 | seq_no, name, stage, task_type, selected_model(兼容字段) | 展示用，selected_model 已被 task_bindings 替代 |

### 3.3 套图与模板表

| 表名 | 用途 | 关键字段 | 主要关联 |
|------|------|----------|----------|
| `product_image_sets` | 产品套图主表 | set_no(UQ), product_code(NOT NULL, 无FK), market, status, total_images, retry_count, character_id | 软关联 products.code；子项级联删除 |
| `product_image_set_items` | 套图子项（每张图一行） | set_id, template_key, prompt, status, result_url, selling_text_vi, selling_text_zh, composite_result_url | FK→product_image_sets.id CASCADE |
| `product_image_template_defs` | 套图模板定义 | category+template_key(UQ), prompt_template, layout_regions(jsonb), is_enabled | 无外键 |
| `design_principles` | 设计原则条款 | principle_no(UQ), key_name, constraint_rule, is_enabled | 无外键 |
| `prompt_templates` | 提示词模板 | scene+template_key, prompt_template, market, product_code | 无外键 |

### 3.4 爆款复刻与创意采集表

| 表名 | 用途 | 关键字段 | 主要关联 |
|------|------|----------|----------|
| `viral_recreation_tasks` | 爆款复刻任务 | status, current_stage, stage_progress, video_url, asr_text, analysis_structure(jsonb), matched_products(jsonb), generated_scripts(jsonb) | 无外键 |
| `creator_accounts` | 博主账号 | name, platform, profile_url, account_type, content_direction, priority, is_enabled | 被 creative_videos 引用 |
| `creative_videos` | 采集视频 | platform+platform_video_id(UQ), analysis_status, script_status, analysis_structure(jsonb), matched_products(jsonb), generated_script_ids(text[]), creator_id | FK→creator_accounts.id SET NULL |
| `creative_tracking_runs` | 每日批次 | run_date(UQ), status, creator_results(jsonb), total_new_videos | 无外键 |

### 3.5 脚本测试表

| 表名 | 用途 | 关键字段 | 主要关联 |
|------|------|----------|----------|
| `hook_tests` | 开头脚本测试主表 | product_name, market, hook_type, status, current_round, max_rounds, variants_count, final_scores(jsonb), product_code | FK→products.code SET NULL |
| `hook_test_steps` | 六阶段步骤记录 | hook_test_id, step_no, stage, model_provider, model_name, prompt, response, score, status, latency_ms | FK→hook_tests.id CASCADE |
| `hook_variants` | 脚本变体 | hook_test_id, rank, hook_text, visual_description, dialogue, score, reasoning, image_url, video_task_id, video_url | FK→hook_tests.id CASCADE；FK→video_tasks.id SET NULL |
| `hook_test_reference_images` | 测试参考图 | hook_test_id, category, image_url, source, sort_order | FK→hook_tests.id CASCADE |

### 3.6 一致性检查表

| 表名 | 用途 | 关键字段 | 主要关联 |
|------|------|----------|----------|
| `consistency_checks` | 一致性检查记录 | check_level(image/video), overall_score, character_consistency, product_consistency, script_alignment, image_quality, status, detail(jsonb), script_id, product_code, character_id | FK→scripts.id/products.code/characters.id 均 SET NULL（字段均可空） |

### 3.7 成本与错误表

| 表名 | 用途 | 关键字段 | 主要关联 |
|------|------|----------|----------|
| `cost_logs` | 成本流水 | task_type, points, ref_type, ref_id, record_type, provider_id, status | FK→api_configs.id SET NULL；UQ(ref_type,ref_id,record_type,status) |
| `cost_budgets` | 月度预算 | month(UQ), budget_amount, warning_threshold, enabled | 无外键 |
| `errors` | 错误记忆库 | code(UQ), type, scope, description, solution, occurrence_count, resolved | 无外键 |
| `operation_logs` | 操作日志 | module, action, detail(jsonb), operator, status, created_at | 无外键 |

### 3.8 其他辅助表

| 表名 | 用途 | 关键字段 |
|------|------|----------|
| `categories` | 品类别名 | name(UQ), is_builtin, keywords(text[]) |
| `system_settings` | KV 系统设置 | setting_key(UQ), setting_value, value_type |
| `video_test_batches` | 视频模型测试批次 | batch_name, target_provider_config_id, target_model, status |
| `video_test_items` | 视频模型测试条目 | batch_id, index_no, status, video_task_id, product_id |
| `final_video_cover_frames` | 成片封面候选帧 | final_video_id, frame_index, image_url, is_selected, rank_no |
| `authz_permissions` | 权限点 | action+subject(UQ), description |
| `authz_role_permissions` | 角色-权限映射 | role_key+permission_id(UQ) |

### 3.9 关联关系与注意事项

#### 3.9.1 SET NULL 外键（删除主记录时关联列置空）

以下外键均为 `ON DELETE SET NULL`，且对应字段**均可空**，因此删除主记录不会触发 NOT NULL 约束报错：

- `scripts.character_id` → `characters.id`
- `scripts.related_product_code` → `products.code`
- `characters.related_product_code` → `products.code`
- `video_tasks.product_code` → `products.code`
- `video_tasks.script_code` → `scripts.code`
- `video_tasks.character_id` → `characters.id`
- `video_tasks.provider_config_id` → `api_configs.id`
- `final_videos.script_code` → `scripts.code`
- `final_videos.product_code` → `products.code`
- `final_videos.character_id` → `characters.id`
- `consistency_checks.script_id` → `scripts.id`
- `consistency_checks.product_code` → `products.code`
- `consistency_checks.character_id` → `characters.id`
- `task_bindings.primary_provider_id` → `api_configs.id`
- `hook_tests.product_code` → `products.code`
- `hook_variants.video_task_id` → `video_tasks.id`
- `creative_videos.creator_id` → `creator_accounts.id`
- `cost_logs.provider_id` → `api_configs.id`

> **注意**：删除产品/脚本/人物时，历史视频任务、成片、一致性检查记录的关联列会被**真实清空**，按 `productCode`/`scriptId` 回溯历史会断链。

#### 3.9.2 无外键的强关联（潜在孤儿数据风险）

| 子表字段 | 父表 | 说明 |
|----------|------|------|
| `flow_runs.script_id` | scripts.id | NOT NULL 但无外键，删除脚本会留下孤儿 run |
| `product_image_sets.product_code` | products.code | NOT NULL 但无外键 |
| `video_test_items.product_id` | products.id | 软关联 |
| `generated_script_ids` (text[] 字段) | scripts.id | 数组形式软关联，无 FK 约束 |

#### 3.9.3 CASCADE 外键（删除主记录时子记录级联删除）

- `flow_run_shots.run_id` → `flow_runs.id`
- `final_video_cover_frames.final_video_id` → `final_videos.id`
- `hook_test_steps.hook_test_id` → `hook_tests.id`
- `hook_variants.hook_test_id` → `hook_tests.id`
- `hook_test_reference_images.hook_test_id` → `hook_tests.id`
- `custom_models.config_id` → `api_configs.id`
- `video_test_batches.target_provider_config_id` → `api_configs.id`
- `video_test_items.batch_id` → `video_test_batches.id`
- `product_image_set_items.set_id` → `product_image_sets.id`
- `authz_role_permissions.permission_id` → `authz_permissions.id`

---

## 4. 模块清单

后端共 **27 个业务模块** + 1 个平台内置 `view` 模块。

| # | 模块 | 职责 | Controller | 主要 Service | 对应前端页面 |
|---|------|------|------------|--------------|-------------|
| 1 | ai-service | 统一 AI 调用层：文本/图片/视频/音频/TTS/模型注册/回退/诊断 | tts.controller, image-params-test.controller | UnifiedAiService, AiRouterService, AiFallbackService, AiTextService, AiImageService, AiVideoService, AiAudioService, ModelRegistryService | （被其他模块调用，无独立页面） |
| 2 | api-configs | 服务商配置 CRUD、连接测试、模型刷新、视频端点探测、余额查询 | api-configs.controller | ApiConfigsService | /api（Tab1 服务商配置） |
| 3 | task-bindings | 任务类型→主备服务商绑定、健康检查 | task-bindings.controller | TaskBindingsService | /api（Tab2 任务绑定） |
| 4 | skills | 技能库展示、模型目录、任务绑定代理 | skills.controller | SkillsService | /skills |
| 5 | products | 产品库 CRUD、AI 抽取、批量导入/删除/重提取、URL 导入 | products.controller | ProductsService | /products |
| 6 | scripts | 脚本库 CRUD、匹配/生成/翻译/裂变/发布文案、分镜图/TTS、视频转脚本、爆款复刻入口 | scripts.controller | ScriptsService | /scripts |
| 7 | characters | 人物形象库 CRUD、AI 生成人物、三视图生成、推荐切换 | characters.controller | CharactersService | /characters |
| 8 | video-tasks | 视频任务队列 CRUD、批量创建/取消/重试、状态轮询、SSE 推送、预估积分、URL 修复 | video-tasks.controller | VideoTasksService, VideoTaskSseManager | /flow（Tab2 视频任务列表） |
| 9 | final-videos | 成片 CRUD、Remotion 渲染、封面帧提取/选择、配置草稿、重试/取消 | final-videos.controller | FinalVideosRendererService, FinalVideosService | /final-videos |
| 10 | flow-runs | 向导流程编排、run 管理、分镜重试、取消 | flow-runs.controller | FlowRunsService | /flow（Tab1 制作视频） |
| 11 | consistency-check | 一致性检查：图级/视频级四维打分、历史查询、删除 | consistency-check.controller | ConsistencyCheckService | /consistency（一致性检查入口） |
| 12 | hook-tests | 开头脚本测试：6 阶段 Agent、变体管理、参考图管理、视频确认、脚本保存 | hook-tests.controller | HookTestsService | /hook-tests |
| 13 | viral-recreation | 爆款复刻：任务创建/分析/脚本生成/一键出片 | viral-recreation.controller | ViralRecreationService | /viral-recreation |
| 14 | creative-tracking | 创意采集：博主管理/视频导入/分析/批次报告 | creative-tracking.controller | CreativeTrackingService, ProductMatcherService | /creative-tracking |
| 15 | product-image-sets | 产品套图：生成/重生成/下载、模板管理/预览/重置 | product-image-sets.controller | ProductImageSetsService, TemplateDefsService | /product-image-sets |
| 16 | categories | 品类管理、推荐、CRUD | categories.controller | CategoriesService | 产品库弹窗内 |
| 17 | errors | 错误记忆库 CRUD、统计、未解决列表、标记解决 | errors.controller | ErrorsService | /errors |
| 18 | cost-stats | 成本统计：概览/趋势/按服务商/按产品/退款拆解、预算管理、预估 | cost-stats.controller | CostStatsService | /cost-stats |
| 19 | prompt-templates | 提示词模板 CRUD、预览、重置 | prompt-templates.controller | PromptTemplatesService | /prompt-templates |
| 20 | system-settings | KV 系统设置读取/更新 | system-settings.controller | SystemSettingsService | /settings |
| 21 | operation-logs | 操作日志查询 | operation-logs.controller | OperationLogService | /logs |
| 22 | role-manager | 角色与成员管理（平台 authz SDK 封装） | role-manager.controller | RoleManagerService | /roles |
| 23 | permission | 权限点与角色权限映射 | permission.controller | PermissionService | /accounts（权限点配置） |
| 24 | overview | 首页概览统计/趋势/最近任务/服务商状态 | overview.controller | OverviewService | /overview |
| 25 | health | 健康检查探针（无鉴权） | health.controller | — | GET /api/health |
| 26 | video-model-test | 视频模型批量对比测试 | video-model-test.controller | VideoModelTestService | /model-config（视频模型测试页） |
| 27 | video-analysis | 视频分析抽帧 + 结构分析（纯服务模块，无 controller） | — | VideoAnalysisService | 被 scripts/viral-recreation/creative-tracking 调用 |

---

## 5. AI 调用点全量清单

AI 调用统一经 `UnifiedAiService.callAi(taskType, params)` → `AiRouterService.route(taskType)` → 具体能力方法（generateText/generateImage 等）→ 对应服务商 Provider。

### 5.1 调用点总览

- **任务类型总数**：40 种 `AiTaskType`
- **能力类型**：text / vision / image_generation / video_generation / video_understanding / asr / tts
- **调用方式**：同步（文本/图片） + 异步轮询（视频）
- **回退机制**：每个 taskType 可配置主服务商 + 多备选，失败自动回退

### 5.2 调用点明细表

| taskType | 能力类型 | 一级→二级→环节 | 当前主/备模型来源 | 代码文件 |
|----------|----------|----------------|------------------|----------|
| **脚本库组** | | | | |
| `text_script_generate` | text | 脚本库→脚本列表→AI生成脚本 | task_bindings 动态配置 | scripts.service.ts |
| `text_script_from_product` | text | 脚本库→脚本列表→从产品/爆款生成 | task_bindings 动态配置 | scripts.service.ts |
| `text_script_translate_zh` | text | 脚本库→脚本详情→补中文翻译 | task_bindings 动态配置 | scripts.service.ts |
| `text_script_translate_vi` | text | 脚本库→脚本详情→越南语翻译 | task_bindings 动态配置 | scripts.service.ts |
| `text_script_enrich_vi` | text | 脚本库→脚本详情→补全越语口播镜头 | task_bindings 动态配置 | scripts.service.ts |
| `text_script_category_fit` | text | 脚本库→脚本详情→类目适配打分 | task_bindings 动态配置 | scripts.service.ts |
| `text_script_publish_copy` | text | 脚本库→脚本详情→生成发布文案 | task_bindings 动态配置 | scripts.service.ts |
| `image_storyboard` | image_generation | 脚本库→脚本详情→分镜图生成 | task_bindings 动态配置 | scripts.service.ts |
| `tts_script` | tts | 脚本库→脚本详情→TTS多语言配音 | task_bindings 动态配置 | scripts.service.ts |
| `video_understanding_script_library` | vision | 脚本库→上传参考视频→视频创意结构分析 | task_bindings 动态配置 | scripts.service.ts |
| `asr_script_library` | asr | 脚本库→上传参考视频→ASR转写 | task_bindings 动态配置 | scripts.service.ts |
| **产品库组** | | | | |
| `vision_product_extract` | vision | 产品库→产品列表→上传主图AI提取 | task_bindings 动态配置 | products.service.ts |
| `text_product_fill_info` | text | 产品库→新建/编辑→AI补全产品信息 | task_bindings 动态配置 | products.service.ts |
| **人物形象库组** | | | | |
| `text_character_profile` | text | 人物形象库→跳过人物→自动建档画像 | task_bindings 动态配置 | characters.service.ts |
| `image_character_photo` | image_generation | 人物形象库→跳过人物→自动建档定妆照 | task_bindings 动态配置 | characters.service.ts |
| `image_character_three_view` | image_generation | 人物形象库→新建人物→AI生成三视图 | task_bindings 动态配置 | characters.service.ts |
| **制作视频组** | | | | |
| `video_generation_storyboard` | video_generation | 制作视频→向导→分镜视频生成 | task_bindings 动态配置 | video-tasks.service.ts |
| `vision_consistency_image` | vision | 制作视频→向导→分镜图一致性检查 | task_bindings 动态配置 | consistency-check.service.ts |
| `vision_consistency_video` | vision | 制作视频→后置→视频级一致性检查 | task_bindings 动态配置 | consistency-check.service.ts |
| **成片管理组** | | | | |
| `text_cover_title` | text | 成片管理→封面→生成封面标题 | task_bindings 动态配置 | final-videos.service.ts |
| `image_cover_image` | image_generation | 成片管理→封面→生成封面图 | task_bindings 动态配置 | final-videos.service.ts |
| **开头脚本测试组** | | | | |
| `text_hook_understand` | text | 脚本测试→开始测试→理解任务与产品 | task_bindings 动态配置 | hook-tests.service.ts |
| `text_hook_brainwriting` | text | 脚本测试→开始测试→构思开头变体 | task_bindings 动态配置 | hook-tests.service.ts |
| `text_hook_scoring` | text | 脚本测试→开始测试→自我评分排序 | task_bindings 动态配置 | hook-tests.service.ts |
| `image_hook_test` | image_generation | 脚本测试→开始测试→开头画面图生成 | task_bindings 动态配置 | hook-tests.service.ts |
| `vision_hook_image_review` | vision | 脚本测试→开始测试→图像一致性自查 | task_bindings 动态配置 | hook-tests.service.ts |
| `hook_test_video_generation` | video_generation | 脚本测试→确认后→视频生成 | task_bindings 动态配置 | hook-tests.service.ts |
| **爆款复刻组** | | | | |
| `asr_viral_recreation` | asr | 爆款复刻→上传→ASR转写 | task_bindings 动态配置 | viral-recreation.service.ts |
| `video_understanding_viral_recreation` | vision | 爆款复刻→分析→视频结构拆解 | task_bindings 动态配置 | viral-recreation.service.ts |
| `text_video_structure_text` | text | 爆款复刻→分析→纯文本结构降级 | task_bindings 动态配置 | viral-recreation.service.ts |
| `text_viral_script_generate` | text | 爆款复刻→生成→同款结构脚本 | task_bindings 动态配置 | viral-recreation.service.ts |
| `text_viral_custom_prompt` | text | 爆款复刻→生成→自定义Prompt | task_bindings 动态配置 | viral-recreation.service.ts |
| `video_generation_viral_recreation` | video_generation | 爆款复刻→出片→一键出片 | task_bindings 动态配置 | viral-recreation.service.ts |
| **创意采集组** | | | | |
| `asr_creative_tracking` | asr | 创意采集→视频分析→ASR转写 | task_bindings 动态配置 | creative-tracking.service.ts |
| `video_understanding_creative_tracking` | vision | 创意采集→视频分析→结构拆解 | task_bindings 动态配置 | creative-tracking.service.ts |
| `text_creative_tracking_analysis` | text | 创意采集→分析→创意结构文本拆解 | task_bindings 动态配置 | creative-tracking.service.ts |
| **产品套图组** | | | | |
| `text_product_selling_copy` | text | 产品套图→生成→卖点文案生成 | task_bindings 动态配置 | product-image-sets.service.ts |
| `image_product_set` | image_generation | 产品套图→生成→图片生成 | task_bindings 动态配置 | product-image-sets.service.ts |
| **视频模型测试组** | | | | |
| `text_video_model_test_generate` | text | 视频模型测试→批量生成测试脚本 | task_bindings 动态配置 | video-model-test.service.ts |

### 5.3 共享兜底 fallback 目标（B 类，不直接被业务调用）

这些 taskType 不直接对应业务页面，而是作为细粒度绑定缺失时的回退目标：

| taskType | 能力类型 | 用途 |
|----------|----------|------|
| `script_generation` | text | 所有文本类任务的共享兜底 |
| `product_extract` | vision | vision_hook_image_review / vision_product_extract 的兜底 |
| `video_understanding` | video_understanding | 所有视频理解类的共享兜底 |
| `audio_transcription` | asr | 所有 ASR 类的共享兜底 |
| `speech_synthesis` | tts | tts_script 的兜底 |
| `image_generation` | image_generation | 所有图片生成类的共享兜底 |
| `video_generation` | video_generation | 所有视频生成类的共享兜底 |
| `consistency_check` | vision | vision_consistency_image/video 的兜底 |
| `quick_video_generation` | video_generation | 快速视频生成（历史兼容） |

### 5.4 孤儿绑定说明

- `task_bindings` 表中 `task_type` 列是 `varchar` 而非枚举，理论上可能存在绑定了但 `AI_TASK_TYPES` 中未定义的孤儿绑定
- 前端 `/api` 任务绑定页按 `AI_TASK_TYPE_GROUPS` 分组展示，未分组的绑定会出现在「未使用绑定」区域
- 孤儿绑定不影响运行：`UnifiedAiService` 调用时若找不到绑定会报错返回，不会静默降级

---

## 6. 模型绑定与路由机制

### 6.1 架构分层

```
业务调用（scripts/video-tasks 等）
    ↓ callAi(taskType, params)
UnifiedAiService（统一入口 + 错误记忆注入 + 操作日志 + 成本记账）
    ↓
AiFallbackService（回退链执行：主→备选1→备选2...）
    ↓
AiRouterService（按能力类型分发到具体方法）
    ↓
AiTextService / AiImageService / AiVideoService / AiAudioService / AiDiagnosticsService
    ↓
ProviderB（智增增）/ ProviderA（智颖，已下线）/ ...（各服务商适配器）
    ↓
HTTP（OpenAI 兼容协议 / 各平台 API）
```

### 6.2 task_bindings 数据结构

```typescript
{
  taskType: string;           // 任务类型唯一键，如 'image_storyboard'
  primaryProviderId: string;  // 主服务商 ID（api_configs.id）
  primaryModel: string;       // 主模型 ID
  fallbackProviders: Array<{  // 备选服务商列表（有序，按优先级）
    providerId: string;
    modelId: string;
  }>;
  isEnabled: boolean;         // 是否启用
}
```

### 6.3 独立配置原则

- **每个 taskType 独立绑定**：不按能力类型批量配置，粒度精确到每个具体调用点
- **细粒度优先**：如 `text_script_generate` 有自己的绑定，不会因为 `script_generation`（共享兜底）配置了就用共享的
- **共享兜底仅作 fallback**：当细粒度绑定的主备全部失败后，才按 `AI_TASK_TYPE_FALLBACK_MAP` 找共享兜底类型继续尝试

### 6.4 回退映射规则

回退分两层：

**第一层：同 taskType 内的备选链回退**
- 主服务商失败 → fallbackProviders[0] → fallbackProviders[1] → ...
- 失败判定：网络错误、HTTP 非 2xx、业务报错
- 每次回退写入操作日志（模块=AI调用，动作=回退切换）

**第二层：跨 taskType 的共享兜底回退**
- 同 taskType 内所有备选都失败后，按 `AI_TASK_TYPE_FALLBACK_MAP` 查找共享兜底类型
- 示例：`text_script_generate` → `script_generation` → `image_storyboard` → `image_generation`
- 兜底类型也有自己的主备链，走完才真正失败

### 6.5 能力校验规则

模型注册时需声明 `capability_types`（数组），调用前 `ModelRegistryService.validateModelForTask(taskType, modelId)` 校验：

1. 从 `AI_TASK_CAPABILITY_MAP` 获取该 taskType 对应的能力类型（如 `image_generation`）
2. 检查模型的 `capability_types` 是否包含该能力
3. **vision 兼容规则**：若任务能力为 `vision`，但模型只声明了 `text`，部分服务商（如智增增）支持 text 模型同时具备视觉能力（通过 URL 传入图片），此时判定为兼容
4. 校验不通过则跳过该模型，继续回退链下一个

### 6.6 供应商差异

| 差异点 | 智增增（ProviderB） | 智颖（ProviderA，已下线） | 灵境（Lingjing） |
|--------|-------------------|-------------------------|------------------|
| 协议 | OpenAI 兼容 | 自研 | 自研 + 中转 |
| 鉴权 | Bearer Token | Bearer Token | Bearer Token |
| 图片生成 size 参数 | `size`（如 `1024x1024`） | 支持 1:1 比例 | `aspect_ratio`（如 `1:1`） + `media`（参考图） |
| 图片生成比例限制 | 支持多种比例 | **1:1 限制**（历史约束） | 支持多种比例 |
| 视频生成参数 | `/videos` 端点，`ratio` 字段 | 独立视频专线接口 | 独立视频生成接口 |
| 视频生成时长 | 4/6/8/15/20/30 秒 | — | 依模型而定 |
| 文本模型视觉能力 | 兼容（vision 可走 text 模型） | 独立 vision 模型 | 独立 vision 模型 |
| 参考图传递 | 主链路丢弃（统一层 warning），走文本兼容路径 | 完整支持 | 完整支持（media 字段） |
| 模型 ID 前缀 | 原生 ID | 原生 ID | 部分模型加 `model-` 前缀 |

### 6.7 缓存策略

| 缓存对象 | TTL | 存储位置 |
|----------|-----|----------|
| api_configs 配置 | 5 分钟 | AiCacheService 内存 Map |
| task_bindings 绑定 | 5 分钟 | AiCacheService 内存 Map |
| /models 模型列表 | 1 小时 | AiCacheService 内存 Map |
| 错误记忆规则 | 5 分钟 | UnifiedAiService 内存变量 |
| AI 调用错误记忆 | 5 分钟 | UnifiedAiService 内存变量 |

> 所有缓存为单实例内存缓存；FaaS 多实例间不共享，各实例独立过期。

---

## 7. 页面与导航

### 7.1 导航结构

左侧侧边栏导航，素白底 + 纯黑选中态，共 4 个叶子页面 + 3 个折叠组。

```
首页
└── 概览 (/overview)

产品库
└── 产品管理 (/products)

脚本库
└── 脚本管理 (/scripts)

人物形象库
└── 人物管理 (/characters)

AI视频剪辑（折叠组）
├── 制作视频 (/flow) — 双 Tab：制作视频 / 视频任务列表
├── 成片管理 (/final-videos)
├── 一致性检查 (/consistency)
├── 脚本测试 (/hook-tests)
├── 爆款复刻 (/viral-recreation)
└── 创意采集 (/creative-tracking)

AI工具箱（折叠组）
├── 产品套图 (/product-image-sets)
└── 技能库 (/skills)

系统设置（折叠组）
├── API配置 (/api) — 双 Tab：服务商配置 / 任务绑定
├── 模型测试 (/model-config)
├── 提示词模板 (/prompt-templates)
├── 错误记忆库 (/errors)
├── 成本统计 (/cost-stats)
├── 操作日志 (/logs)
├── 系统设置 (/settings)
├── 角色权限 (/roles)
└── 账号权限 (/accounts)
```

### 7.2 路由与权限映射

| 路由 | 页面组件 | 权限 action | 权限 subject |
|------|----------|-------------|--------------|
| `/overview` | OverviewPage | read | Overview |
| `/products` | ProductsPage | read | Product |
| `/scripts` | ScriptsPage | read | Script |
| `/characters` | CharactersPage | read | Character |
| `/flow` | FlowPage | read | VideoProduction |
| `/final-videos` | FinalVideosPage | read | FinalVideo |
| `/consistency` | ConsistencyPage | read | Consistency |
| `/hook-tests` | HookTestsPage | read | HookTest |
| `/viral-recreation` | ViralRecreationPage | read | VideoProduction |
| `/creative-tracking` | CreativeTrackingPage | read | VideoProduction |
| `/product-image-sets` | ProductImageSetsPage | read | Product |
| `/skills` | SkillsPage | read | Skill |
| `/api` | ApiConfigPage | read | ApiConfig |
| `/model-config` | ModelConfigPage | read | ApiConfig |
| `/prompt-templates` | PromptTemplatesPage | read | ApiConfig |
| `/errors` | ErrorsPage | read | Error |
| `/cost-stats` | CostStatsPage | read | — (待确认) |
| `/logs` | OperationLogsPage | read | OperationLog |
| `/settings` | SettingsPage | read | ApiConfig |
| `/roles` | RolesPage | manage | Permission |
| `/accounts` | AccountsPage | manage | Permission |

权限校验双层：
- **路由层**：`ProtectedRoute` 组件包裹，无权限显示无权限页
- **导航层**：`Can` 组件包裹菜单项，无权限则隐藏

### 7.3 页面职责说明

| 页面 | 核心功能 | 数据来源 |
|------|----------|----------|
| 概览 | 统计看板（任务量/成功率/成本/趋势图）+ 最近任务 + 服务商状态 | overview 模块接口 |
| 产品库 | 产品列表/筛选/CRUD/AI抽取/批量导入/类目管理 | products + categories |
| 脚本库 | 脚本列表/筛选/CRUD/AI生成/翻译/分镜/配音/视频转脚本/裂变 | scripts + video-analysis |
| 人物形象库 | 人物列表/CRUD/AI生成/三视图/推荐切换 | characters |
| 制作视频 | 九步向导（选品→国家→人物→脚本→分镜图→分镜视频→一致性→剪辑→成片）+ 任务列表 | flow-runs + video-tasks + final-videos |
| 成片管理 | 成片列表/筛选/详情/播放器/封面/下载/重渲染 | final-videos |
| 一致性检查 | 检查记录列表/详情/四维评分展示/重新检查 | consistency-check |
| 脚本测试 | 开头测试列表/新建/六阶段详情/变体卡片/视频确认/保存脚本 | hook-tests |
| 爆款复刻 | 三步骤向导（上传视频→分析报告→生成脚本+一键出片） | viral-recreation |
| 创意采集 | 三 Tab：博主管理/采集视频/批次报告 | creative-tracking |
| 产品套图 | 套图列表/生成向导/详情/单张重生成/整组重生成/下载 | product-image-sets + templates |
| 技能库 | 按生产流程 9 组展示模型卡片 + 主备模型展示 + 去配置跳转 | skills + task-bindings |
| API配置 | Tab1 服务商配置（CRUD+测试连接+模型刷新）+ Tab2 任务绑定（主备+启用） | api-configs + task-bindings |
| 模型测试 | 视频模型批量对比测试 | video-model-test |
| 提示词模板 | 模板 CRUD/预览/重置 | prompt-templates |
| 错误记忆库 | 错误列表/统计/未解决/详情/标记解决 | errors |
| 成本统计 | 概览/趋势/服务商维度/产品维度/预算管理 | cost-stats |
| 操作日志 | 操作记录查询/筛选 | operation-logs |
| 系统设置 | KV 配置项编辑 | system-settings |
| 角色权限 | 角色 CRUD/成员管理 | role-manager |
| 账号权限 | 权限点配置/角色权限映射 | permission |

---

## 8. 核心业务流程

### 8.1 产品套图生成流程

```
用户选择产品+市场+人物（可选）
    ↓
createSet() — 校验产品存在性
    ↓
resolveCharacterInfo() — 有 character_id 读人物三视图；无则按 market 生成默认形象描述
    ↓
generateSetNo() — 生成唯一编号
    ↓
模板系统：按产品 category 匹配模板 → 无匹配回退 general → 5 张模板(main_hero/material_detail/daily_outfit/before_after/selling_point)
    ↓
三段式 prompt 组装：
  ① 版式与产品主体（template.prompt_template + product 信息）
  ② 设计原则条款（design_principles 表，缓存 5min）
  ③ 文字规则/卖点/语言策略（负向词剔除 text/caption，追加乱码/水印词）
    ↓
事务写入：product_image_sets(status=queued) + 5 条 items(status=queued)
    ↓ 立即返回，异步执行
异步 runCreatePipeline()：
  1. generateSellingCopy() — 生成越南语卖点文案（text_product_selling_copy），失败仅 warn 降级
  2. generateAllImages() — 逐张调用图片生成（image_product_set）
     ├─ 单张失败不中断，错误聚合进 errorMessage
     └─ 只要有失败，主表 status=failed
    ↓
完成：所有成功 → status=succeeded；任一失败 → status=failed
```

**失败处理**：
- 单张图片生成失败：不中断其他图片，错误记入对应 item + 主表 `errorMessage`
- 整组重生成：最多 5 次重试限制（`retry_count` 计数）
- 下载优先级：`composite_result_url` > `result_url`

### 8.2 爆款复刻流程

```
用户上传视频（URL 或文件）
    ↓
createTask() — status=pending, current_stage=uploading
    ↓
analyze(id) — 同步 status=running, current_stage=analyzing, progress=5%
    ↓ 异步 runFullAnalysis() 串行五段
  1. parseVideoSource() — 解析视频源文件/URL
  2. extractFrames() — 抽 8 帧，progress=15%
  3. asrTranscribe() — ASR 转写（asr_viral_recreation），progress=30%
     └─ 无音轨 → is_visual_only=true，降级纯视觉
  4. analyzeStructure() — 视觉+文本结构拆解（video_understanding_viral_recreation），progress=45%
     └─ 视觉失败 → 纯 ASR 文本结构降级（text_video_structure_text）
  5. matchProducts() — 产品匹配（ProductMatcherService，minScore=40，top3），progress=65%
     └─ 无匹配产品 → 立即 failed，写操作日志
  6. generateScripts() — 生成越南语脚本（text_viral_script_generate），progress=80%
     └─ 脚本全失败 → failed / 80%
    ↓
完成：status=succeeded, progress=100%
```

**失败处理**：
- 无匹配产品：立即 failed + 操作日志
- 脚本全失败：failed / 80% 进度
- 外层异常：写 failed，DB 不可写时 2s 后重试一次
- `createVideoTask(id, productId)`：仅接受 `status=succeeded` 的任务

### 8.3 制作视频编排流程（向导）

**标准 9 步路径**：选产品 → 选国家 → 选人物 → 匹配/生成脚本 → 分镜图生成 → 分镜视频生成 → 一致性检查 → 剪辑设置 → 生成成片

**跳过人物 10 步路径**：选产品 → 选国家 → 跳过人物 → 匹配脚本 → 生成人物 → 分镜图 → 分镜视频 → 一致性检查 → 剪辑 → 成片

**分镜视频生成链路**：
```
前端提交分镜视频生成请求
    ↓
videoTasksService.create()
  ├─ 素材格式校验（失败抛 400）
  ├─ 按脚本 localization + 分镜拼 prompt
  ├─ 插入 video_tasks(status=queued)
  ├─ 调用服务商 API（立即返回，不等生成完成）
  └─ SSE 推送 + 操作日志
    ↓
video-task-polling 定时器（30s 间隔，batch≤50）
  ├─ 扫 queued/processing 状态任务
  ├─ 调服务商查询状态
  ├─ 更新 status + result_url
  ├─ >2h 未更新 → failed（超时）
  ├─ 服务商 404 且创建超 30min → 提前 failed
  ├─ succeeded 后 fire-and-forget 触发一致性检查（视频级）
  └─ SSE 推送状态变更
```

**成片渲染链路**：
```
用户提交成片生成
    ↓
final-videos-renderer.service create()
  ├─ 预检（prechecking, 10%）
  │   ├─ 缺分镜视频 → 直接 failed
  │   ├─ 缺配音 → 直接 failed
  │   └─ 缺字幕 → 用 dialogueOriginal 兜底（warning，不阻止）
  ├─ ffmpeg 归一化（2-30% 进度）
  ├─ Remotion bundle() — esbuild 打包（约 25% 进度段）
  ├─ selectComposition() — 读取实际时长
  ├─ renderMedia(h264, crf) — 渲染（30-90% 进度段，onProgress 实时上报）
  ├─ 抽首帧 + 上传云存储
  ├─ succeedTaskDbOnly — 更新 status=succeeded
  └─ succeeded 后 fire-and-forget 触发一致性检查（成片级）
```

### 8.4 开头脚本测试流程

```
用户提交测试（产品+市场+开头类型+数量+时长）
    ↓
createHookTest() — status=queued → 立即启动 Agent
    ↓
runAgentFromStage(understood)
  ├─ Stage 1: understand — 理解任务与产品信息（text_hook_understand）
  ├─ Stage 2: brainwriting — 构思 N 个开头脚本变体（text_hook_brainwriting）
  │   └─ 写入 hook_variants 表
  ├─ Stage 3: scoring — 自我评分排序（text_hook_scoring）
  ├─ Stage 4: image_generation — 生成 top 2-3 个开头画面图（image_hook_test）
  │   └─ 失败降级：用产品主图兜底
  ├─ Stage 5: image_review — 视觉一致性自查（vision_hook_image_review）
  │   └─ 主图兜底时跳过此阶段
  └─ Stage 6: awaiting_video_confirm — 等待用户确认
    ↓
用户确认生成视频 → confirmVideo()
  ├─ status=video_generating
  ├─ 调用 videoTasksService.create(source=hook_test)
  └─ 轮询视频任务状态
    ↓
视频完成 → reviewing/revising → completed
```

**失败处理**：
- 启动时 `recoverRunningTests`：从失败/中断阶段重跑
- `retryStep(id, stage)`：从该 stage 前一位续跑
- 待确认状态 2h 未操作 → 自动 cancelled（超时扫描）

### 8.5 创意采集分析流程

```
手动导入视频（URL / 上传文件 / 本地文件）
    ↓
analyzeVideo(id) — status=analyzing
    ↓
  1. 解析视频源
  2. 抽帧 8 张（失败则仅文本分析）
  3. ASR 转写（asr_creative_tracking）
     └─ 无音轨 → is_visual_only=true
  4. 创意结构拆解
     ├─ 视觉+文本：video_understanding_creative_tracking
     └─ 纯 ASR：text_creative_tracking_analysis
  5. 产品匹配（ProductMatcherService，minScore=40）
  6. generateScriptForVideo() — 生成脚本入库 scripts 表
     ├─ source=creative_tracking
     ├─ market=vn
     ├─ status=completed
     └─ 分镜 shots 扩展 action/expression/soundEffect 三字段
    ↓
完成：analysis_status=succeeded, script_status=succeeded
```

**批次运行（runDaily）**：
- 按 `run_date` 幂等，已 completed 直接返回
- 并发 5 处理 pending 状态视频
- `externalCode` 并发幂等：scripts 表对 `(localization->>'externalCode')` 建部分唯一索引；service 层 10 次重试循环，命中 23505 则 seq+1 重试

### 8.6 一致性检查流程

**三触发节点**：

| 节点 | 触发时机 | 级别 | 检查对象 |
|------|----------|------|----------|
| 节点 1 | 向导进入一致性检查步骤 | image | 分镜图 + 产品参考图 + 人物参考图 + 脚本内容 |
| 节点 2 | 分镜视频任务 status→succeeded | video | 视频帧 + 产品 + 人物 + 脚本（后置自动，fire-and-forget） |
| 节点 3 | 成片渲染 status→succeeded | video | 成片 + 产品 + 人物 + 脚本（后置自动，fire-and-forget） |

**评分四维**：
1. `characterConsistency` — 人物一致性（无人物参考时 100 分 pass）
2. `productConsistency` — 产品一致性（无产品参考时 100 分 pass）
3. `scriptAlignment` — 脚本内容契合度
4. `imageQuality` / 画面稳定性 — 图级为图片质量，视频级为画面稳定性

**失败处理**：
- 后置自动检查（节点 2、3）：失败只记 warn，不影响视频/成片主状态
- 手动触发检查（节点 1）：异常直接返回给前端
- 未生成分镜视频的镜头：记 0 分 + `needsRegeneration=true`

---

## 9. 接口清单

### 9.1 接口总览

- **总接口数**：约 180+ 个 HTTP 端点
- **鉴权方式**：除 `health` 和 `debug` 外，全部 `@NeedLogin()`
- **前缀约定**：`/api/*` 内部业务接口
- **协议规范**：RESTful（GET=读, POST=创建, PATCH=部分更新, PUT=全量更新, DELETE=删除）

### 9.2 产品类接口

| 方法 | 路径 | 用途 | 关键参数 |
|------|------|------|----------|
| GET | /api/products | 产品列表（分页+筛选） | page, pageSize, keyword, category, market |
| POST | /api/products | 新建产品 | name, code, category, selling_points, ref_images |
| POST | /api/products/ai-extract | AI 提取产品信息（主图 URL） | imageUrl |
| POST | /api/products/batch | 批量创建产品 | items[] |
| POST | /api/products/import-from-url | 从 URL 导入产品 | url |
| POST | /api/products/import-batch-with-transfer | 批量导入带转存图片 | urls[] |
| POST | /api/products/batch-delete | 批量删除 | ids[] |
| POST | /api/products/batch-update-category | 批量更新品类 | ids[], categoryId |
| POST | /api/products/batch-re-extract | 批量重新提取（同步） | ids[] |
| POST | /api/products/batch-re-extract-async | 批量重新提取（异步） | ids[] |
| GET | /api/products/code/:code | 按编码查产品 | — |
| GET | /api/products/:id | 产品详情 | — |
| PATCH | /api/products/:id | 更新产品 | 同新建（部分） |
| DELETE | /api/products/:id | 删除产品 | — |

### 9.3 脚本类接口

| 方法 | 路径 | 用途 | 关键参数 |
|------|------|------|----------|
| GET | /api/scripts | 脚本列表（分页+筛选） | page, pageSize, keyword, category, market, source |
| GET | /api/scripts/categories | 脚本类目 | — |
| POST | /api/scripts | 新建脚本 | title, shots, localization, character_id |
| POST | /api/scripts/match | 匹配脚本 | productCode, market |
| POST | /api/scripts/generate | AI 生成脚本 | productCode, market, characterId, style |
| POST | /api/scripts/batch-generate | 批量生成脚本（按产品） | productCodes[], market |
| POST | /api/scripts/batch-generate-scripts | 批量生成脚本（通用） | params |
| POST | /api/scripts/upload-video | 上传参考视频 | file |
| POST | /api/scripts/analyze-video | 分析视频结构 | videoUrl |
| POST | /api/scripts/batch-from-video | 从视频批量生成脚本 | videoUrl, count |
| POST | /api/scripts/fill-chinese-translation | 补中文翻译（异步） | ids[] |
| GET | /api/scripts/fill-chinese-status/:taskId | 中文翻译状态 | — |
| POST | /api/scripts/batch-localize-vietnamese | 批量越南语翻译 | ids[] |
| GET | /api/scripts/batch-localize-status/:taskId | 越语翻译状态 | — |
| POST | /api/scripts/batch-enrich | 批量补全口播镜头 | ids[] |
| GET | /api/scripts/batch-enrich-status/:taskId | 补全状态 | — |
| POST | /api/scripts/batch-analyze-category | 批量类目适配 | ids[] |
| GET | /api/scripts/batch-analyze-category-status/:taskId | 类目分析状态 | — |
| POST | /api/scripts/fission | 脚本裂变 | id, count |
| POST | /api/scripts/publish-copy | 生成发布文案 | id |
| POST | /api/scripts/fit-list | 类目适配打分列表 | ids[] |
| GET | /api/scripts/:id | 脚本详情 | — |
| PATCH | /api/scripts/:id | 更新脚本 | — |
| DELETE | /api/scripts/:id | 删除脚本 | — |
| POST | /api/scripts/:id/storyboard-image | 生成单张分镜图 | shotNo |
| POST | /api/scripts/:id/storyboard-batch | 批量生成分镜图 | shotNos[] |
| GET | /api/scripts/:id/storyboard-status | 分镜图生成状态 | — |
| POST | /api/scripts/:id/tts | 生成单镜头配音 | shotNo, voiceId |
| POST | /api/scripts/:id/tts/batch | 批量生成配音 | shotNos[], voiceId |

### 9.4 视频任务类接口

| 方法 | 路径 | 用途 | 关键参数 |
|------|------|------|----------|
| GET | /api/video-tasks/stats | 任务统计 | — |
| GET | /api/video-tasks | 任务列表（分页+筛选） | page, pageSize, status, provider, scriptCode |
| GET | /api/video-tasks/models | 可用视频模型列表 | — |
| GET | /api/video-tasks/models/:modelId/duration-tiers | 模型时长档位 | — |
| GET | /api/video-tasks/models/:modelId/duration-bounds | 模型时长边界 | — |
| GET | /api/video-tasks/sse | SSE 全量订阅 | — |
| GET | /api/video-tasks/batch-status | 批量查询状态 | ids[] |
| GET | /api/video-tasks/:id | 任务详情 | — |
| POST | /api/video-tasks | 创建视频任务 | model, prompt, referenceImages, duration |
| POST | /api/video-tasks/batch-create | 批量创建任务 | tasks[] |
| POST | /api/video-tasks/estimate | 预估积分 | model, duration, resolution |
| POST | /api/video-tasks/:id/refresh | 手动刷新状态 | — |
| POST | /api/video-tasks/:id/cancel | 取消任务 | — |
| POST | /api/video-tasks/:id/retry | 重试任务 | — |
| POST | /api/video-tasks/batch-cancel | 批量取消 | ids[] |
| POST | /api/video-tasks/batch-retry | 批量重试 | ids[] |
| POST | /api/video-tasks/batch-delete | 批量删除 | ids[] |
| DELETE | /api/video-tasks/:id | 删除任务 | — |
| POST | /api/video-tasks/repair-presigned-urls | 修复预签名 URL | — |
| POST | /api/video-tasks/repair-external-media | 修复外部媒体链接 | — |
| GET | /api/video-tasks/:id/sse | 单任务 SSE 订阅 | — |

### 9.5 成片类接口

| 方法 | 路径 | 用途 | 关键参数 |
|------|------|------|----------|
| GET | /api/final-videos | 成片列表 | page, pageSize, status, scriptCode |
| GET | /api/final-videos/by-script/:scriptCode | 按脚本查成片 | — |
| GET | /api/final-videos/render-queue-status | 渲染队列状态 | — |
| GET | /api/final-videos/:id | 成片详情 | — |
| POST | /api/final-videos | 创建成片任务 | scriptCode, resolution, subtitleConfig |
| PATCH | /api/final-videos/:id/draft-config | 更新草稿配置 | bgmEnabled, transitionStyle 等 |
| POST | /api/final-videos/:id/retry | 重试渲染 | — |
| POST | /api/final-videos/:id/cancel | 取消渲染 | — |
| DELETE | /api/final-videos/:id | 删除成片 | — |
| GET | /api/final-videos/:id/cover | 封面信息 | — |
| POST | /api/final-videos/:id/generate-cover | AI 生成封面 | — |
| POST | /api/final-videos/:id/upload-cover | 上传封面 | file |
| POST | /api/final-videos/:id/extract-cover-frames | 提取封面候选帧 | count |
| GET | /api/final-videos/:id/cover-frames | 封面候选帧列表 | — |
| POST | /api/final-videos/:id/select-cover-frame | 选择封面帧 | frameIndex |

### 9.6 AI 配置类接口

| 方法 | 路径 | 用途 | 关键参数 |
|------|------|------|----------|
| GET | /api/api-configs | 服务商配置列表 | — |
| POST | /api/api-configs/:id/test-connection | 测试连接 | — |
| POST | /api/api-configs/:id/refresh-models | 刷新模型列表 | — |
| POST | /api/api-configs/:id/probe-video | 探测视频端点 | — |
| POST | /api/api-configs/:id/raw-models | 获取原始模型列表 | — |
| POST | /api/api-configs/:id/test-tts | 测试 TTS | text, voiceId |
| PATCH | /api/api-configs/:id/models/:modelId/display-name | 修改模型显示名 | displayName |
| PATCH | /api/api-configs/:id/models/:modelId/capability-types | 修改模型能力类型 | capabilityTypes[] |
| GET | /api/api-configs/:id/video-status/:taskId | 查询视频任务状态（服务商侧） | — |
| GET | /api/api-configs/:id | 服务商详情 | — |
| GET | /api/api-configs/:id/models | 服务商模型列表 | — |
| GET | /api/api-configs/:id/balance | 查询余额 | — |
| POST | /api/api-configs | 新建服务商配置 | platform, baseUrl, apiKey, ... |
| PATCH | /api/api-configs/:id | 更新服务商配置 | — |
| GET | /api/api-configs/:id/delete-check | 删除前检查（是否被绑定引用） | — |
| DELETE | /api/api-configs/:id | 删除服务商配置 | — |
| GET | /api/task-bindings | 任务绑定列表 | — |
| GET | /api/task-bindings/health/check | 绑定健康检查 | — |
| GET | /api/task-bindings/:taskType | 单个任务绑定详情 | — |
| PATCH | /api/task-bindings/:taskType | 更新任务绑定 | primaryProviderId, primaryModel, fallbackProviders[] |
| GET | /api/skills | 技能库列表 | — |
| GET | /api/skills/models | 技能库模型 | — |
| GET | /api/skills/model-catalog | 模型目录 | — |
| GET | /api/skills/task-bindings | 任务绑定代理查询 | — |
| GET | /api/skills/:id | 技能详情 | — |
| POST | /api/skills | 新建技能 | — |
| PATCH | /api/skills/:id | 更新技能 | — |
| DELETE | /api/skills/:id | 删除技能 | — |

### 9.7 其他业务接口

| 模块 | 方法 | 路径 | 用途 |
|------|------|------|------|
| 人物 | GET/POST/PATCH/DELETE | /api/characters[/:id] | 人物 CRUD |
| 人物 | POST | /api/characters/generate | AI 生成人物 |
| 人物 | POST | /api/characters/three-view | 生成三视图 |
| 人物 | POST | /api/characters/:id/regenerate | 重新生成人物 |
| 人物 | POST | /api/characters/:id/regenerate-view | 重生成单视图 |
| 人物 | PATCH | /api/characters/:id/recommend | 切换推荐状态 |
| 套图 | GET/POST/DELETE | /api/product-image-sets[/:id] | 套图 CRUD |
| 套图 | POST | /api/product-image-sets/:id/regenerate | 整组重生成 |
| 套图 | POST | /api/product-image-sets/:id/items/:itemId/regenerate | 单张重生成 |
| 套图 | GET | /api/product-image-sets/:id/download-urls | 下载 URL 列表 |
| 套图模板 | GET | /api/product-image-sets/templates/by-category | 按品类查模板 |
| 套图模板 | GET/PATCH | /api/product-image-sets/templates/:id | 模板详情/更新 |
| 套图模板 | POST | /api/product-image-sets/templates/preview | 预览模板 prompt |
| 套图模板 | POST | /api/product-image-sets/templates/:id/reset | 重置模板 |
| 爆款复刻 | GET/POST/DELETE | /api/viral-recreation[/:id] | 任务 CRUD |
| 爆款复刻 | POST | /api/viral-recreation/:id/analyze | 开始分析 |
| 爆款复刻 | POST | /api/viral-recreation/:id/generate-script | 生成脚本 |
| 爆款复刻 | POST | /api/viral-recreation/:id/create-video | 一键出片 |
| 创意采集 | 多组 | /api/creative-tracking/... | 博主/视频/批次 CRUD + 分析 |
| 脚本测试 | GET/POST/DELETE | /api/hook-tests[/:id] | 测试 CRUD |
| 脚本测试 | POST | /api/hook-tests/:id/confirm-video | 确认生成视频 |
| 脚本测试 | POST | /api/hook-tests/:id/retry | 重试 |
| 脚本测试 | POST | /api/hook-tests/:id/save-script | 保存为脚本 |
| 一致性 | GET/POST/DELETE | /api/consistency-check/... | 检查 CRUD + 运行 |
| 向导编排 | GET/POST | /api/flow/runs[/:id] | 向导 run CRUD |
| 向导编排 | POST | /api/flow/runs/:id/cancel | 取消 run |
| 向导编排 | POST | /api/flow/runs/:id/shots/:shotNo/retry | 单镜重试 |
| 成本统计 | GET | /api/cost-stats/... | 统计/趋势/预算 |
| 错误库 | GET/POST/PATCH/DELETE | /api/errors[/:id] | 错误 CRUD + 标记解决 |
| 提示词模板 | GET/POST/PATCH/DELETE | /api/prompt-templates[/:id] | 模板 CRUD + 预览/重置 |
| 品类 | GET/POST/PATCH/DELETE | /api/categories[/:id] | 品类 CRUD |
| 系统设置 | GET/PUT | /api/system-settings[/:key] | 设置读取/更新 |
| 操作日志 | GET | /api/operation-logs | 日志查询 |
| 角色管理 | 多组 | /api/role_manager/... | 角色+成员 CRUD |
| 权限点 | GET/POST | /api/permission/... | 权限点+角色映射 |
| 概览 | GET | /api/overview/... | 统计/趋势/最近任务 |
| TTS | GET | /api/tts/voices?market= | 音色列表 |

### 9.8 管理端与调试接口

| 方法 | 路径 | 用途 | 鉴权 |
|------|------|------|------|
| GET | /api/health | 健康检查 | 无鉴权 |
| GET | /api/debug/image-params-test | 图片参数测试（基础版） | 无 `@NeedLogin`（调试用） |
| GET | /api/debug/image-params-test/full-test | 全量图片参数测试 | 无 `@NeedLogin`（调试用） |
| GET | /api/debug/image-params-test/full-test-lj | 灵境全量测试 | 无 `@NeedLogin`（调试用） |
| GET | /api/debug/image-params-test/unified-test | 统一层图片测试 | 无 `@NeedLogin`（调试用） |

> ⚠️ `image-params-test` 调试接口无鉴权，仅限开发环境使用；生产环境建议关闭或加鉴权。

---

## 10. 异常与运维

### 10.1 错误响应格式

```json
{
  "error": {
    "code": "CONFLICT",
    "message": "库存不足或商品不存在",
    "fieldErrors": {
      "fieldName": ["错误描述1", "错误描述2"]
    }
  }
}
```

### 10.2 常见错误码映射

| HTTP 状态码 | 异常类型 | 典型场景 |
|------------|----------|----------|
| 400 | BadRequestException | 参数校验失败、状态非法、缺少必填字段 |
| 401 | Unauthorized | 未登录 / token 失效（由平台中间件返回） |
| 403 | Forbidden | 无权限操作 / 角色权限不足 |
| 404 | NotFoundException | 资源不存在 / ID 无效 |
| 409 | ConflictException | 并发冲突 / 库存不足 / 唯一约束冲突 |
| 422 | UnprocessableEntity | DTO 校验失败（class-validator） |
| 428 | — | 预算不足（成本控制） |
| 500 | Internal Server Error | 未捕获异常 / 数据库连接失败 / AI 服务商异常 |

### 10.3 定时任务与超时阈值

| 任务名称 | 模块 | 间隔 | 超时阈值 | 处理逻辑 |
|----------|------|------|----------|----------|
| `video-task-polling` | video-tasks | 30 秒 | 2 小时未更新 → failed；服务商 404 且创建 > 30min → 提前 failed | 轮询 queued/processing 状态任务，批量 ≤ 50 |
| `scripts-storyboard-timeout-scan` | scripts | 10 分钟 | 30 分钟超时 | 扫描 stuck 的分镜图生成任务 |
| `final-videos-timeout-scan` | final-videos | 10 分钟 | 4 小时超时 | 扫描 stuck 的成片渲染任务 |
| `flow-run-timeout-scan` | flow-runs | 10 分钟 | queued 30min / generating 等 60min | 扫描 stuck 的向导 run |
| `hook-tests-timeout-scan` | hook-tests | 10 分钟 | 2 小时超时；待确认 2h 自动取消 | 扫描 stuck 的测试任务 |
| `viral-recreation-timeout-scan` | viral-recreation | 10 分钟 | 1 小时超时 | 扫描 stuck 的爆款复刻任务 |

调度器特性：
- 单实例内存调度（`setInterval`）
- 上一轮未跑完则跳过本次（去重锁）
- 任务信息可通过健康检查接口查询
- batch limit 统一 100 条

### 10.4 SSE 连接配置

| 参数 | 值 | 说明 |
|------|-----|------|
| 端点 | GET /api/video-tasks/sse | 全量订阅 |
| 端点 | GET /api/video-tasks/:id/sse | 单任务订阅（校验 createdBy） |
| 单用户最大连接数 | 8 | 超出时关闭最老连接 |
| 心跳 | `: ping` 注释帧 | 保持连接活跃 |
| 推送方式 | publish（精确推送）+ broadcastUpdate（按 userId 广播） | 状态变更时触发 |
| 前端降级策略 | 连接断开 → 15s 轮询 | 自动降级，手动刷新时尝试重连 |

### 10.5 健康检查

**端点**：`GET /api/health`（无鉴权）

**返回字段**：
```typescript
{
  status: 'ok' | 'degraded';
  timestamp: string;          // ISO 时间戳
  uptime: number;             // 秒
  memory: {                   // 内存使用
    rss: number;
    heapUsed: number;
    heapTotal: number;
  };
  pid: number;
  nodeVersion: string;
  db: {
    status: 'ok' | 'error';   // SELECT 1 探测，2s 超时
    responseTimeMs?: number;
    error?: string;
  };
  scheduledTasks: Array<{     // 全部定时任务状态
    name: string;
    intervalMs: number;
    lastRunAt: string | null;
    lastErrorAt: string | null;
    lastErrorMessage: string | null;
    runCount: number;
    errorCount: number;
    isRunning: boolean;
  }>;
}
```

### 10.6 常见故障排查手册

| 症状 | 可能原因 | 处理顺序 |
|------|----------|----------|
| 视频任务长时间卡在 processing | 1. 服务商侧真的在处理（大视频） 2. 轮询任务挂死 3. 服务商 API 变更 | 1. 查操作日志确认服务商返回 2. 手动调用 refresh 接口 3. 查 `video-task-polling` 定时任务状态（健康接口） 4. 若 isRunning=true 且长时间不变 → 考虑服务端挂死，重启 dev server |
| AI 调用全部失败 | 1. 主服务商 API Key 失效 2. 网络不通 3. 模型下线 | 1. 查 errors 表最近错误 2. 去 API 配置页测试连接 3. 检查 task_bindings 主备配置 4. 切换到备选服务商验证 |
| 视频任务成功但一致性检查为空 | 后置 fire-and-forget 检查失败（不影响主状态） | 1. 手动调用一致性检查接口 2. 查 consistency_checks 表对应记录的 errorMessage |
| SSE 收不到推送 | 1. 网络断开降级为轮询 2. 用户连接数超限被踢 3. 服务端推送失败 | 1. 刷新页面重连 2. 查 browser console 看 EventSource 状态 3. 确认单用户不超过 8 个标签页 |
| 成片渲染失败 | 1. 缺分镜视频/配音（预检失败） 2. Remotion 代码异常 3. 内存不足 OOM | 1. 看 final_videos.error_message 2. 查 server-devserver 日志 3. 确认所有分镜视频 status=succeeded |
| 上传图片/视频失败 | 1. dataloom 存储异常 2. 文件过大 3. 网络超时 | 1. 查 browser 控制台 Network 2. 确认文件大小限制 3. 重试一次 |
| 接口返回 403 | 1. 未登录 2. CSRF token 缺失 3. 角色权限不足 | 1. 确认登录状态 2. 检查 userContext 是否有效 3. 查 authz 权限配置 |
| 数据库报错 42501 | RLS 行级权限拒绝 | 1. 确认当前用户身份 2. 查对应表的 RLS policy 配置 3. 确认操作在用户权限范围内 |
| 页面白屏 | 1. 前端构建失败 2. JS 运行时错误 3. 接口 500 导致渲染崩溃 | 1. 查 client-devserver 日志 2. 查 browser console 报错 3. 确认后端服务正常（health 接口） |

---

## 11. 已知限制与技术债

### 11.1 功能限制

| 限制项 | 说明 | 影响范围 |
|--------|------|----------|
| 图片模型 1:1 限制 | 智颖 AI 图片生成仅支持 1:1 比例（历史约束）；灵境/智增增支持多种比例 | 切换到非智颖服务商后已解除，但老代码可能仍有假设 |
| 智增增图片参考图不生效 | 智增增（OpenAI 兼容）平台的图片生成接口，referenceImages 参数在统一层会被丢弃并记 warning | 产品套图、人物生成等依赖参考图的链路在主服务商为智增增时参考图不生效；需切换到灵境等支持参考图的服务商 |
| 创意采集自动抓取不可用 | 博主主页作品自动抓取需浏览器渲染+登录态，当前仅支持手动导入 URL/上传文件 | creative-tracking 模块的 runDaily 批次功能受限 |
| 互动数据缺失 | 点赞/评论/分享/收藏数无数据源 | 创意采集、爆款复刻的视频热度排序能力缺失 |
| 视频理解实际走 vision | `video_understanding` 能力类型实际通过多模态视觉模型实现，非真正视频理解模型 | 长视频分析依赖抽帧，可能遗漏时序信息 |
| 单实例内存调度 | 定时任务为单实例内存 setInterval，FaaS 多实例时各实例独立运行 | 可能导致重复执行；但各任务自带"上次未跑完跳过"的去重锁，降低风险 |
| 缓存为单实例内存 | API 配置/模型列表/错误记忆均为单实例内存缓存 | FaaS 多实例间不共享，冷启动时缓存为空 |

### 11.2 技术债

| 编号 | 问题描述 | 影响 | 优先级 |
|------|----------|------|--------|
| TD-01 | `flow_runs.script_id` NOT NULL 但无外键约束 | 删除脚本会留下孤儿 run，数据一致性无保障 | 高 |
| TD-02 | `product_image_sets.product_code` 无外键 | 同上，软关联无 DB 级保障 | 中 |
| TD-03 | `consistency_checks` 表无唯一约束 | 同一脚本可能产生多条重复检查记录 | 中 |
| TD-04 | 智颖 AI 代码仍保留（provider-a） | 已下线但代码未清理，增加维护成本 | 低 |
| TD-05 | 调试接口 `image-params-test` 无鉴权 | 生产环境可能被未授权访问 | 高 |
| TD-06 | `final_videos` 插入报错待查 | 历史遗留问题，具体原因待排查 | 中 |
| TD-07 | 价格/成本字段缺失 | products 表无价格字段，成本统计缺少产品单价维度 | 中 |
| TD-08 | 数据库连接池限制 | 默认连接池上限约 7，高并发查询可能排队 | 中 |
| TD-09 | 智增增图片额度 | 依赖第三方服务商额度，额度耗尽会导致图片生成全失败 | 高 |
| TD-10 | 所有表硬删除 | 无 `deleted_at` 软删除，误删不可恢复 | 中 |
| TD-11 | 脚本库 `externalCode` 幂等靠重试循环 | 虽然能工作但不够优雅，理想情况是 DB 级 upsert | 低 |
| TD-12 | `skills.selected_model` 字段保留但已弃用 | 历史兼容字段，前端不再展示 | 低 |

---

## 12. Agent 化预留

### 12.1 可原子化的动作清单

以下动作可被外部 Agent 通过 API / MCP 调用，每个动作具备独立输入输出：

| 动作 ID | 动作名称 | 对应接口 | 输入参数 | 输出 | 幂等键 |
|---------|----------|----------|----------|------|--------|
| `product.create` | 创建产品 | POST /api/products | name, code, category, selling_points, ref_images | product | code（唯一） |
| `product.extract` | AI 提取产品信息 | POST /api/products/ai-extract | imageUrl | product info | imageUrl + code |
| `product.list` | 查询产品列表 | GET /api/products | keyword, category, market, page, pageSize | { items, total } | 查询参数 |
| `script.generate` | 生成脚本 | POST /api/scripts/generate | productCode, market, characterId, style | script | productCode + market + style + timestamp |
| `script.translate` | 翻译脚本 | POST /api/scripts/batch-localize-vietnamese | ids[] | taskId | ids[] + targetLang |
| `script.storyboard` | 生成分镜图 | POST /api/scripts/:id/storyboard-batch | shotNos[] | status | scriptId + shotNos 哈希 |
| `script.tts` | 生成配音 | POST /api/scripts/:id/tts/batch | shotNos[], voiceId | status | scriptId + shotNos 哈希 + voiceId |
| `video.create` | 创建视频任务 | POST /api/video-tasks | model, prompt, referenceImages, duration, scriptCode | videoTask | 外部业务 ID + shotNo |
| `video.status` | 查询视频状态 | GET /api/video-tasks/:id | id | videoTask | id |
| `video.batch-status` | 批量查视频状态 | GET /api/video-tasks/batch-status | ids[] | { [id]: status } | ids 排序后哈希 |
| `video.retry` | 重试视频任务 | POST /api/video-tasks/:id/retry | id | videoTask | id (重试更新同一条) |
| `final-video.create` | 创建成片任务 | POST /api/final-videos | scriptCode, shotMaterials, config | finalVideo | scriptCode + config 哈希 |
| `final-video.status` | 查询成片状态 | GET /api/final-videos/:id | id | finalVideo | id |
| `consistency.run` | 运行一致性检查 | POST /api/consistency-check/run | scriptId, checkLevel, refs | checkResult | scriptId + checkLevel + refs 哈希 |
| `image-set.create` | 生成产品套图 | POST /api/product-image-sets | productCode, market, characterId | imageSet | productCode + market + template 版本 |
| `image-set.status` | 查询套图状态 | GET /api/product-image-sets/:id | id | imageSet | id |
| `hook-test.create` | 创建开头脚本测试 | POST /api/hook-tests | productCode, market, hookType, variantsCount | hookTest | productCode + hookType + params 哈希 |
| `viral-recreation.analyze` | 爆款视频分析 | POST /api/viral-recreation/:id/analyze | id | analysisResult | id（同一任务重复调用幂等） |
| `viral-recreation.create-video` | 爆款一键出片 | POST /api/viral-recreation/:id/create-video | id, productId | videoTask | recreationId + productId |
| `cost.estimate` | 预估成本 | POST /api/video-tasks/estimate | model, duration, resolution | estimatedPoints | model + duration + resolution |
| `system.health` | 系统健康检查 | GET /api/health | — | healthInfo | — |

### 12.2 回调与轮询方式

**异步任务的状态获取**：

| 任务类型 | 推荐方式 | 备选方式 | 延迟 |
|----------|----------|----------|------|
| 视频生成（video_tasks） | SSE 订阅（实时） | 轮询（默认 15s 降级） | SSE 实时 / 轮询 ≤30s |
| 成片渲染（final_videos） | 轮询（进度接口） | SSE 暂无 | 渲染进度 onProgress |
| 分镜图生成（scripts） | 轮询 status 接口 | — | 10s 级 |
| 爆款复刻分析 | 轮询（progress 字段） | — | 取决于视频长度 |
| 脚本测试 | 轮询（currentStage + status） | — | 30s-几分钟 |

**Agent 接入建议**：
1. 优先使用 SSE 订阅视频任务（低延迟）
2. 其他异步任务使用指数退避轮询：5s → 10s → 30s → 60s → 直到完成
3. 所有写操作建议带上外部幂等 ID，通过业务字段（如 `taskNo` + 自定义前缀）避免重复提交

### 12.3 成本控制点

| 控制点 | 说明 | 建议 |
|--------|------|------|
| 月度预算 | `cost_budgets` 表配置月度预算 + 告警阈值 | 为 Agent 调用设置独立预算池或子账户 |
| 预估接口 | 创建前调用 estimate 接口预估积分 | Agent 执行前先预估，超出阈值需确认 |
| 批量限制 | 批量创建接口有数量限制 | 控制单次批量大小，分批创建 |
| 失败回退 | 主服务商失败自动回退备选，可能产生多次扣费 | 配置回退链时预估总成本；可关闭自动回退 |
| 重试次数 | 视频任务可手动 retry，每次重试都会扣费 | Agent 侧设置最大重试次数（建议 ≤2） |
| 分辨率/时长 | 分辨率越高、时长越长，成本越高 | 默认 720p + 合理时长，高规格需显式指定 |

### 12.4 MCP 接入预留建议

当前应用未暴露 MCP 接口，但架构上可扩展：

1. **新增 `server/mcp/` 目录**，按 `mcp-guide` skill 规范注册 MCP Tools
2. **工具粒度**：按上表原子动作注册，每个工具对应一个业务能力
3. **认证方式**：沿用平台身份体系，MCP 调用走系统身份（类似 OpenAPI）
4. **资源（ui://）**：可将视频预览、套图展示等作为 MCP Apps UI 资源
5. **限流策略**：按用户/应用维度限流，避免 Agent 批量调用导致成本飙升

---

> 文档结束。本文档基于 2026-11-25 代码仓库实际状态盘点生成。
