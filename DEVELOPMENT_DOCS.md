# AI 视频生产线 — 开发文档

## 项目概览

AI 视频生产线：选品 → 人物形象 → 脚本 → 分镜图 → 分镜视频 → 一致性自查 → 剪辑设置 → 成片的八步向导式视频生产工具。

配套模块：视频任务队列、产品库、人物形象库、脚本库、错误记忆库、技能库、API 授权、开头脚本测试、爆款复刻、自动剪辑。

## 技术栈

- **前端**：React 19 + TypeScript + Tailwind CSS + shadcn/ui + @tanstack/react-query
- **后端**：NestJS 10 + Drizzle ORM + Postgres
- **视频剪辑**：Remotion（React 驱动视频渲染）
- **鉴权**：妙搭内置登录 + RBAC 角色权限
- **SSE**：实时任务状态推送

## 目录结构

```
├── client/                  # React 前端
│   ├── src/
│   │   ├── pages/           # 页面组件
│   │   ├── components/      # UI 组件、业务组件、Layout
│   │   ├── api/             # 前端 API 调用层（axiosForBackend）
│   │   ├── hooks/           # 自定义 hooks（react-query 封装）
│   │   ├── utils/           # 工具函数
│   │   ├── app.tsx          # 路由定义
│   │   └── index.tsx        # 入口
│   └── public/              # 静态资源
│
├── server/                  # NestJS 后端
│   ├── modules/             # 业务模块
│   │   ├── products/        # 产品库
│   │   ├── characters/      # 人物形象库
│   │   ├── scripts/         # 脚本库
│   │   ├── video-tasks/     # 视频任务队列
│   │   ├── ai-service/      # AI 服务商统一调用
│   │   ├── hook-tests/      # 开头脚本测试
│   │   ├── viral-recreation/ # 爆款复刻
│   │   ├── final-videos/    # 最终成片/自动剪辑
│   │   ├── skills/          # 技能库
│   │   ├── api-config/      # API 服务商配置
│   │   ├── error-memory/    # 错误记忆库
│   │   └── view/            # 平台模板渲染（勿改）
│   ├── database/schema.ts   # Drizzle 表结构（自动生成）
│   ├── common/              # 通用工具
│   ├── app.module.ts        # 根模块
│   └── main.ts              # 入口（勿改）
│
├── remotion/                # Remotion 视频剪辑工程
│   ├── index.tsx            # Composition 注册
│   ├── FinalVideoRoot.tsx   # 主视频模板
│   ├── components/          # 字幕、贴纸、转场等组件
│   └── bgm.ts               # BGM 资源配置
│
├── shared/
│   └── api.interface.ts     # 前后端共享类型定义
│
└── package.json             # 根配置
```

## 核心业务模块

### 1. AI 服务商统一调度 (`ai-service`)

- `UnifiedAiService`：按任务类型从 `task_bindings` 读取主服务商+备选链，失败自动回退
- `ModelRegistryService`：模型注册表，支持同模型多能力、按任务匹配
- 支持 3 种鉴权：bearer / custom_header / none
- 支持动态端点配置（chat / image / vision / video / models）
- 内存缓存：api_configs / task_bindings TTL 5 分钟，models 列表 TTL 1 小时

**任务类型与能力映射**：
| 任务类型 | 能力 | 用途 |
|---|---|---|
| script_generation | text | 脚本生成、文本理解 |
| product_extract | vision | 产品图结构化提取 |
| image_generation | image_generation | 分镜图、封面图生成 |
| video_generation | video_generation | 分镜视频生成 |
| video_understanding | video_understanding | 视频分析 |
| video_editing | video_editing | 本地剪辑 |

### 2. 视频任务队列 (`video-tasks`)

- 每个任务独立记录、独立轮询、独立更新
- SSE 实时推送状态变更（`GET /api/video-tasks/sse`）
- 状态：queued → processing → succeeded / failed / canceled / review
- 并发：提交接口创建记录 + 调用服务商后立即返回，不等生成完成

### 3. 自动剪辑 / 最终成片 (`final-videos`)

- **渲染引擎**：Remotion（React 驱动，代码即预览）
- **渲染流水线**：bundle（esbuild，~25%）→ selectComposition → renderMedia（H.264，30%~90%）
- **字幕**：React 组件实现，支持打字机/弹出/淡入 + 重点词高亮
- **转场**：9 种（none/fade/dissolve/zoom/push-left/slide-up/slide-down/blur-fade/glitch）
- **BGM**：5 首内置可商用 BGM，支持人声闪避（ducking）
- **贴纸**：价格标签、卖点气泡、限时徽章
- **调色**：vivid/warm/cool/cinema/none 预设

### 4. 开头脚本测试 (`hook-tests`)

6 阶段 Agent 工作流：understand → brainwriting → scoring → image_generation → image_review → awaiting_video_confirm

### 5. 爆款复刻 (`viral-recreation`)

ASR 转写 → 视频结构分析 → 产品库匹配 → 同款结构越南语脚本生成 → 一键出片

## 数据库表清单

| 表名 | 用途 |
|---|---|
| products | 产品库 |
| characters | 人物形象库 |
| scripts | 脚本库 |
| video_tasks | 视频任务队列 |
| final_videos | 成片任务 |
| hook_tests | 开头脚本测试 |
| hook_test_steps | 测试步骤记录 |
| hook_variants | 开头变体 |
| viral_recreation_tasks | 爆款复刻任务 |
| api_configs | API 服务商配置 |
| custom_models | 自定义模型列表 |
| task_bindings | 任务类型 → 服务商绑定 |
| skills | 技能库 |
| error_memories | 错误记忆库 |
| operation_logs | 操作日志 |

**表结构查看**：`server/database/schema.ts`（Drizzle 自动生成，禁止手改）

## 路由总览

### 前端页面

| 路径 | 页面 |
|---|---|
| `/` | 总览仪表盘 |
| `/flow` | 视频制作向导（六步 + 任务列表 Tab） |
| `/products` | 产品库 |
| `/characters` | 人物形象库 |
| `/scripts` | 脚本库 |
| `/task-management` | 视频任务管理 |
| `/final-videos` | 成片管理 |
| `/hook-tests` | 开头脚本测试 |
| `/viral-recreation` | 爆款复刻 |
| `/skills` | 技能库 |
| `/error-memory` | 错误记忆库 |
| `/api` | API 服务商配置（服务商 + 任务绑定） |
| `/roles` | 角色权限管理 |

### 后端 API

| 前缀 | 模块 |
|---|---|
| `/api/products` | 产品 CRUD |
| `/api/characters` | 人物 CRUD |
| `/api/scripts` | 脚本 CRUD + 生成 |
| `/api/video-tasks` | 视频任务（含 SSE） |
| `/api/final-videos` | 成片任务 |
| `/api/hook-tests` | 开头测试 |
| `/api/viral-recreation` | 爆款复刻 |
| `/api/skills` | 技能库 |
| `/api/error-memory` | 错误记忆 |
| `/api/api-configs` | 服务商配置 |
| `/api/tts` | TTS 音色列表 |

## 开发规范

### 编码约定
- TypeScript 严格模式，禁止 `any`、禁止 `as any`
- 路径别名：`@client/` → client/，`@server/` → server/，`@shared/` → shared/
- API 请求统一用 `axiosForBackend`（禁止裸 fetch）
- 日志：前端用 `@lark-apaas/client-toolkit/logger`，后端用 NestJS `Logger`

### 数据库操作
- 使用 Drizzle ORM，禁止自建连接
- 写操作必须校验生效行数（update/delete 带 returning）
- 禁止 N+1 查询，主记录先查 ids 再批量 inArray 子记录
- 表结构变更走 DDL，codegen 后重读 schema.ts

### 安全
- 写接口加 `@NeedLogin()` 装饰器
- 用户身份从 `req.userContext` 读取，禁止从前端传递
- RLS 行级权限由平台管理

## 设计规范（素白清面）

- 配色：素白底色（#FAFAFA）+ 纯黑主色 + 浅灰层次
- 字体：Inter（正文）+ JetBrains Mono（等宽标签）
- 圆角：大圆角友好克制，卡片 16px，按钮 8px
- 风格：扁平微阴影，靠表面色 + 边框区分层次，不靠厚阴影
- 按钮：主按钮纯黑填充 + 白字，hover 透明度 0.9

## 启动与开发

```bash
# 安装依赖
npm install

# 启动开发服务（前后端同时启动）
npm run dev

# 数据库 codegen（DDL 后执行）
npm run db:generate
```

## 发布

- 提交代码到开发分支 → 预览环境自动生效
- 发布到生产环境使用妙搭平台发布功能

## 扩展建议

- 字幕动画效果可继续丰富（波浪、弹跳等）
- 转场效果可补充 wipe、zoom-blur 等
- 品牌角标、进度条等 P2 功能待实现
- 1080p 分辨率渲染（当前 720p）
- 更多 AI 服务商接入（在 api_configs 表配置即可，无需改代码）
