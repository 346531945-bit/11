# 脚本域 V2（script-v2）接线说明

本文件只描述「共享文件里需要新增的注册行」，由主控合并时统一处理。
本次分支 `agent/script-v2` **未修改**以下任何共享文件：
`client/src/app.tsx`、`client/src/components/Layout.tsx`、`server/app.module.ts`、
`server/database/schema_spec.ts`、`server/database/schema.ts`、`package.json`、`client/index.html`、nginx 相关。

新增文件（可直接合并）：

- `server/modules/script-v2/script-v2.module.ts`
- `server/modules/script-v2/script-v2.controller.ts`
- `server/modules/script-v2/script-v2.service.ts`
- `client/src/api/scripts-v2.ts`
- `client/src/pages/script-v2/index.tsx`（P-10 列表）
- `client/src/pages/script-v2/edit.tsx`（P-11 编辑）
- `client/src/pages/script-v2/ShotTable.tsx`（P-12 分镜表）
- `deploy/migrations/migrate_scripts_v1.sql`

---

## 1. server/app.module.ts

### 1.1 插入 import（第 21 行 `import { ModelConfigV2Module } ...` 之后）

定位：文件顶部 import 区，`ProductsV2Module` / `ModelConfigV2Module` 两行之后。

```ts
import { ScriptV2Module } from './modules/script-v2/script-v2.module';
```

### 1.2 插入模块注册（`// ====== @route-section: business-modules START ======` 段内）

定位：`    ModelConfigV2Module,` 这一行之后，或在 `HealthModule,` 之前任意位置（保持逗号）。

```ts
    ScriptV2Module,
```

完整上下文（合并后应为）：

```ts
    ProductsV2Module,
    ModelConfigV2Module,
    ScriptV2Module,
    OperationLogsModule,
```

> 注意：`ViewModule` 是兜底路由，必须继续留在 `@route-order: last` 注释之后，不要插到它后面。

---

## 2. client/src/app.tsx

### 2.1 插入 import（第 13 行 `import ScriptsPage from './pages/scripts';` 之后）

```ts
import ScriptV2Page from './pages/script-v2';
```

### 2.2 插入权限项（`pagePermissions` 对象内，`scripts: { action: 'read', subject: 'Script' },` 之后）

```ts
  'script-v2': { action: 'read', subject: 'Script' },
```

### 2.3 插入路由（`<Route path="scripts" ... />` 之后）

```tsx
        <Route path="script-v2" element={<ProtectedPage page="script-v2" element={<ScriptV2Page />} />} />
```

> 编辑页不单独占路由：P-10 列表内部用 state 切换到 P-11，`edit.tsx` 接收 `{ scriptId, onBack }` 两个 props。
> 若后续需要 `/script-v2/:scriptId` 深链，需要在 `edit.tsx` 内改用 `useParams`，属于后续改造项。

---

## 3. client/src/components/Layout.tsx

### 3.1 菜单项（`navItems` 数组，`{ path: 'scripts', label: '脚本库', subject: 'Script' },` 之后）

```ts
  { path: 'script-v2', label: '脚本库 V2', subject: 'Script' },
```

### 3.2 切换方案（验证通过后）

灰度期两套页面并存；验收通过后把原第 45 行：

```ts
  { path: 'scripts', label: '脚本库', subject: 'Script' },
```

替换为：

```ts
  { path: 'script-v2', label: '脚本库', subject: 'Script' },
```

同时 `app.tsx` 里把 `scripts` 路由的 element 换成 `ScriptV2Page`（或直接 `Navigate` 重定向到 `/script-v2`），老 `pages/scripts` 保留一个版本周期再删。

---

## 4. 权限点

脚本域沿用现有 `Script` subject 的 `read` 权限，未新增权限点。
若后续需要「只有运营能改状态/打分」，需在 `server/modules/permission` 里新增 `Script` 的 `update` action 并在 controller 上把 `@NeedLogin()` 换成 `@Can('update','Script')`（本次未做，避免与权限表迁移冲突）。

---

## 5. 部署侧

- 迁移 SQL 只生成文件，未执行：`deploy/migrations/migrate_scripts_v1.sql`。
- 表结构已存在（`app.script` / `app.script_shot` / `app.script_preset` / `app.shot_translation`），本分支不新增 DDL。
- 迁移执行顺序建议：先跑脚本域迁移 → 校验段确认 74 条全部落库 → 再切前端菜单。