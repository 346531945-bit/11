# AI 电商带货视频生产线 — 项目交接文档

## 项目目标

面向跨境电商的 AI 视频生产平台。从选品 → 人物定妆 → 脚本生成 → 分镜图 → 视频生成 → 剪辑合成的六步向导式生产流水线，配套产品库、人物形象库、脚本库（三来源）、错误记忆库、一致性保障、技能库、API 服务商授权、视频任务队列、操作日志等后台模块。

支持**整体视频生成**（脚本→一条成片）和**分镜视频生成**（逐镜生成，每镜独立任务）两种模式；支持**人工上传 / AI 生成 / 爆款复刻**三种脚本来源；支持**多服务商 + 回退链**的 AI 能力路由。

---

## 当前功能清单

| 模块 | 功能 | 状态 |
|---|---|---|
| 总览 | 各模块数量统计卡片 | ✅ 已完成 |
| 产品库 | CRUD、搜索、按类目/市场筛选、批量删除、批量改类目、AI 视觉提炼 | ✅ 已完成 |
| 类目管理 | CRUD、内置类目不可删 | ✅ 已完成 |
| 人物形象库 | CRUD、AI 自动生成人物三视图、重新生成（多模型回退） | ✅ 已完成 |
| AI 视频制作 | 六步向导（选品→脚本→人物→分镜→配置→提交） | ✅ 已完成 |
| 视频任务列表 | 分页列表、状态筛选、刷新状态、取消、重试、预估积分 | ✅ 已完成 |
| 脚本库 | CRUD、AI 单产品/批量生成、爆款复刻分析、分镜图生成 | ✅ 已完成 |
| 错误记忆库 | CRUD、按类型筛选、统计出现次数 | ✅ 已完成 |
| 一致性保障 | 规则说明页 + 配置项 | ✅ 已完成 |
| 技能库 | 12 项技能分组展示、模型绑定、状态管理 | ✅ 已完成 |
| API 授权 | 服务商配置 CRUD + 测试连接 + 模型列表、任务绑定主备配置 | ✅ 已完成 |
| 操作日志 | 全模块操作审计、按模块/动作/状态/时间筛选 | ✅ 已完成 |

### 待接入 / 部分完成

- 爆款视频拆解（技能标记「待接入」，`analyze-video` 为占位接口）
- 自动剪辑合成（FFmpeg，标记「待接入」）
- 多语言配音（豆包 TTS，登记未接入调用链）
- 字幕安全区检测（登记未接入调用链）
- h3 / 聚好帧视频生成（配置已保存，未接入 UnifiedAiService 调用链，需自研 multipart 适配）
- Creatok 账号停用

---

## 技术栈

### 后端
- **框架**: NestJS 10 + TypeScript
- **ORM**: Drizzle ORM 0.44.x
- **数据库**: PostgreSQL 15+（含 `user_profile`、`file_attachment` 自定义类型）
- **HTTP 客户端**: @nestjs/axios
- **验证**: class-validator + class-transformer
- **AI 路由**: 自研 UnifiedAiService（多服务商 + 回退链 + 内存缓存）

### 前端
- **框架**: React 19 + TypeScript
- **路由**: React Router DOM v6
- **样式**: Tailwind CSS + shadcn/ui
- **数据层**: @tanstack/react-query
- **HTTP**: @lark-apaas/client-toolkit axiosForBackend（本地迁移替换为普通 axios）
- **UI 组件**: shadcn/ui + lucide-react 图标
- **表格**: @lark-apaas/client-toolkit/antd-table
- **反馈**: sonner toast

---

## 目录结构

```
ai-video-production-line/
├── client/                          # React 前端
│   ├── src/
│   │   ├── pages/                   # 10 个页面
│   │   │   ├── overview/            # 总览
│   │   │   ├── products/            # 产品库
│   │   │   ├── characters/          # 人物形象库
│   │   │   ├── flow/                # AI视频制作（向导+任务列表）
│   │   │   ├── scripts/             # 脚本库
│   │   │   ├── errors/              # 错误记忆库
│   │   │   ├── consistency/         # 一致性保障
│   │   │   ├── skills/              # 技能库
│   │   │   ├── api/                 # API授权（服务商+任务绑定）
│   │   │   └── operation-logs/      # 操作日志
│   │   ├── components/
│   │   │   ├── ui/                  # shadcn/ui 组件
│   │   │   ├── business-ui/         # 用户选择/展示（平台组件，本地需替换）
│   │   │   └── Layout.tsx           # 侧边栏布局
│   │   ├── api/                     # API 调用层（按模块分）
│   │   ├── hooks/                   # react-query hooks
│   │   ├── utils/                   # 工具函数
│   │   ├── app.tsx                  # 路由定义
│   │   └── index.tsx                # 入口
│   └── index.html
├── server/                          # NestJS 后端
│   ├── modules/
│   │   ├── products/                # 产品模块
│   │   ├── categories/              # 类目模块
│   │   ├── characters/              # 人物模块
│   │   ├── scripts/                 # 脚本模块
│   │   ├── errors/                  # 错误记忆模块
│   │   ├── skills/                  # 技能库模块
│   │   ├── api-configs/             # API 配置模块
│   │   ├── task-bindings/           # 任务绑定模块
│   │   ├── video-tasks/             # 视频任务模块
│   │   ├── ai-service/              # 统一 AI 服务（核心路由层）
│   │   ├── operation-logs/          # 操作日志模块
│   │   ├── overview/                # 总览统计
│   │   └── view/                    # 平台视图渲染（迁移时可删）
│   ├── database/
│   │   └── schema.ts                # Drizzle schema（DDL 后自动生成）
│   ├── common/
│   │   └── filters/exception.filter.ts
│   ├── app.module.ts
│   └── main.ts
├── shared/
│   └── api.interface.ts             # 前后端共享类型 + 枚举 + 标签
├── handoff/                         # 本交接文档目录
├── package.json                     # 根 workspace
├── tsconfig.json
└── .env.example                     # 环境变量模板
```

---

## 本地安装

### 前置要求
- Node.js >= 22.0.0
- PostgreSQL >= 15
- npm 或 pnpm

### 安装步骤

```bash
# 1. 克隆项目
git clone <repo-url>
cd ai-video-production-line

# 2. 安装依赖
npm install
# 或
pnpm install

# 3. 配置环境变量
cp .env.example .env
# 编辑 .env，填入数据库连接、对象存储、服务商 Key 等

# 4. 初始化数据库
# 见 DATABASE.md 的建表 DDL 和种子数据
npm run db:migrate   # 如有 migration 脚本

# 5. 生成 Drizzle schema
npm run gen:db-schema

# 6. 启动开发服务
npm run dev
```

访问 `http://localhost:5173` 即可使用。

### 启动命令

```bash
npm run dev              # 开发模式（前后端同时启动）
npm run build            # 生产构建
npm run start:prod       # 生产启动
npm run dev:server       # 仅后端
npm run dev:client       # 仅前端
```

### 测试命令

```bash
npm run test             # 单元测试（如有）
npm run lint             # ESLint 检查
npm run type-check       # TypeScript 类型检查
```

---

## 部署 / 运行注意事项

### 数据库位置
- 生产环境使用外部 PostgreSQL，连接串通过 `DATABASE_URL` 配置
- 表结构通过 DDL 初始化，详见 DATABASE.md
- `user_profile` 自定义类型需先创建（本地可简化为 varchar）

### 对象存储
- **平台版本**：使用妙搭 dataloom SDK（`getDataloom().uploadFile`）
- **本地迁移**：替换为 S3 兼容存储（MinIO / AWS S3 / 阿里云 OSS）
- 参考图/视频上传后保存 `download_url` 到对应字段
- `file_attachment` 类型（bucket_id + file_path）迁移时可简化为直接存 URL 字符串

#### 内网图片签名 URL 换取流程
```
1. 前端上传 → dataloom.uploadFile() → 返回 file_path
2. 存入数据库 ref_images JSON 或 file_attachment 字段
3. 展示时调用 generateDownloadUrlFromFilePath(file_path) → 换取临时签名 URL
4. 迁移本地：直接存公网 URL，或用 S3 presigned URL
```

---

## 常见错误排查

| 现象 | 可能原因 | 排查方式 |
|---|---|---|
| **Resource load failed** | 图片/字体/静态资源路径不对，或对象存储 403 | 检查 URL 是否带 basePath、S3 桶权限、签名是否过期 |
| **图片 502 / 加载失败** | 内网图片无公网访问权限、签名过期、bucket 配置错误 | 用 curl 直接访问图片 URL 看状态码；检查生成的签名 URL 有效期 |
| **模型能力错配** | 任务绑定选了不支持该能力的模型 | 查看 UnifiedAiService 日志中「不支持能力」警告；检查 api_configs.capability_types |
| **视频任务一直 processing** | 服务商生成慢、任务卡住、轮询失败 | 点「刷新」手动触发状态查询；查服务商后台任务状态；检查 network 请求 |
| **内网图片不可访问** | 参考图存在内网 OSS，AI 服务商请求不到 | 需换成公网可访问的 URL；或使用服务商支持的文件上传方式 |
| **AI 返回 JSON 格式无效** | 模型输出非严格 JSON，被 markdown 代码块包裹 | UnifiedAiService.extractJson 会剥 ```json``` 包裹；复杂结构用更明确的 system prompt |
| **所有备选服务商均调用失败** | 主用+备选全挂了，或 API Key 过期 | 查 operation_logs 中「AI调用 / 回退切换」记录；逐个测试连接 |
| **分镜图全失败** | 图片模型安全审核拦截（尤其是人物/人体场景） | 换无审核的服务商；精简 prompt 敏感词；见 PROVIDERS.md 的智增增图片模型结论 |
| **502 Backend service is not running** | NestJS 编译/启动失败 | 读 server-devserver 日志，找到编译错误 |

---

## 关键文件索引

| 文件 | 说明 |
|---|---|
| `shared/api.interface.ts` | 前后端共享类型的唯一真源，所有枚举/接口/标签定义 |
| `server/database/schema.ts` | 数据库 schema（自动生成，禁止手动修改） |
| `server/modules/ai-service/unified-ai.service.ts` | 统一 AI 服务（核心路由 + 回退链 + 缓存） |
| `server/app.module.ts` | 后端模块注册 |
| `client/src/app.tsx` | 前端路由表 |
| `client/src/components/Layout.tsx` | 左侧导航配置 |
| `AGENTS.md` | 项目研发规范 |
