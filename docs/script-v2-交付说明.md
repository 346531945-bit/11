# 脚本域 V2 交付说明（分支 agent/script-v2）

基线：`v2`。分支：`agent/script-v2`。未合并、未部署、未连服务器。

## 1. 改动文件清单（全部为新增，无共享文件改动）

| 文件 | 说明 |
|---|---|
| `server/modules/script-v2/script-v2.module.ts` | 模块声明 |
| `server/modules/script-v2/script-v2.controller.ts` | 17 条路由，统一前缀 `/api/v2/scripts` |
| `server/modules/script-v2/script-v2.service.ts` | 业务实现（脚本主表 + 分镜 + 预设 + 译文） |
| `client/src/api/scripts-v2.ts` | 前端 API 封装（17 函数 + 类型） |
| `client/src/pages/script-v2/index.tsx` | P-10 列表页 |
| `client/src/pages/script-v2/edit.tsx` | P-11 编辑页 |
| `client/src/pages/script-v2/ShotTable.tsx` | P-12 分镜表格 |
| `client/src/pages/script-v2/types.ts` | 状态/钩子枚举、格式化工具 |
| `deploy/migrations/migrate_scripts_v1.sql` | 旧 `public.scripts` → `app.script`，幂等，未执行 |
| `docs/wiring-script-v2.md` | 共享文件接线说明（由主控合并时执行） |

未改动：`client/src/app.tsx`、`client/src/components/Layout.tsx`、`server/app.module.ts`、`server/database/schema_spec.ts`、`server/database/schema.ts`、`package.json`、`client/index.html`、nginx 相关。

## 2. 接口实现状态（16/16 契约内 + 1 条补充）

| # | 方法 | 路径 | 状态 |
|---|---|---|---|
| 1 | GET | `/api/v2/scripts` | ✅ page/pageSize/keyword/status/categoryCode/sku，返回 {items,total,page,pageSize} |
| 2 | POST | `/api/v2/scripts` | ✅ title 必填，scriptId 可指定或缺省生成 |
| 3 | GET | `/api/v2/scripts/:id` | ✅ |
| 4 | PUT | `/api/v2/scripts/:id` | ✅ 白名单字段，null 安全 |
| 5 | PUT | `/api/v2/scripts/:id/score` | ✅ 0-10，写 scoredAt |
| 6 | PUT | `/api/v2/scripts/:id/status` | ✅ 5 状态枚举中文校验 |
| 7 | POST | `/api/v2/scripts/:id/upgrade` | ✅ 复制四表，`base-vN`，parentScriptId=原编号 |
| 8 | POST | `/api/v2/scripts/:id/fork` | ✅ 复制四表，`base-fN`，rootScriptId=根 |
| 9 | GET | `/api/v2/scripts/:id/shots` | ✅ |
| 10 | PUT | `/api/v2/scripts/:id/shots` | ✅ 整表保存（覆盖/软删/新增），回写 shotCount+planDuration |
| 11 | GET | `/api/v2/scripts/:id/presets` | ✅ |
| 12 | PUT | `/api/v2/scripts/:id/presets` | ✅ 整表保存，回写 presetCount |
| 13 | GET | `/api/v2/scripts/:id/translations` | ✅ `app.shot_translation` |
| 14 | PUT | `/api/v2/scripts/:id/translations` | ✅ 按 (shotNo,langCode,copyType) 整表保存 |
| 15 | POST | `/api/v2/scripts/:id/translations/confirm` | ✅ items 或条件筛选，写确认人/时间 |
| 16 | GET | `/api/v2/scripts/:id/export` | ✅ {script,shots,presets,translations,exportedAt} |
| 17 | DELETE | `/api/v2/scripts/:id` | ➕ 补充：契约未列但 P-10 需要删除入口，软删级联子表 |

> 表名说明：契约写的 `app.script_translation` 在 `schema_spec.ts` 中实际为 `shot_translation`，按 schema 为准。

## 3. 验收

- `npm run type:check:server`：0 error
- `npm run type:check:client`：0 error
- `npx eslint server/modules/script-v2 client/src/api/scripts-v2.ts client/src/pages/script-v2`：0 error

## 4. 合并步骤（主控）

1. 合分支 `agent/script-v2` 到 `v2`。
2. 按 `docs/wiring-script-v2.md` 改 3 个共享文件（app.module.ts / app.tsx / Layout.tsx）。
3. 需要时执行 `deploy/migrations/migrate_scripts_v1.sql`（先备份，再跑校验段）。

## 5. 已知限制

- 预设 / 译文在前端仅只读展示（数量 + 前 5 行），编辑与确认 UI 未接；API 与后端已就绪。
- 导出 JSON 已封装 `exportScriptV2`，页面暂无下载入口。
- 旧库类目为名称、时长为自由文本，迁移后需二次映射/人工校正。
- 分镜整表保存采用「查询后逐行 update/insert + 缺额软删」，未用 `onConflict`（表在 drizzle 模型未声明唯一约束）。