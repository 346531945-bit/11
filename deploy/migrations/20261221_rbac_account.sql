-- =============================================================================
-- RBAC 身份账号表（登录用户 → 角色映射）
-- 日期：2026-12-21
-- 说明：
--   1. 本表由后端 AccountService 在启动时幂等 ensureSchema / seed，可重复执行。
--      本 SQL 仅作为数据库结构留档与手动兜底，不包含明文密码。
--   2. 密码以 scrypt + 随机 salt 哈希存储（password_hash = "<salt>:<hexhash>"），
--      库内不落明文；初始三账号由 AccountService.seedAccounts() upsert 写入：
--        owner      admin@qemay.top      角色 owner
--        operator   operator@qemay.top   角色 operator
--        purchaser  purchaser@qemay.top  角色 purchaser
--   3. 角色成员关系同步写入 app.authz_role_member(role_biz_id, user_id, user_name)。
--   4. 权限点与角色-权限映射复用既有 public.authz_permissions /
--      public.authz_role_permissions，本迁移不重建。
-- =============================================================================

CREATE SCHEMA IF NOT EXISTS app;

CREATE TABLE IF NOT EXISTS app.authz_account (
  id            varchar(64)  PRIMARY KEY,
  account       varchar(255) NOT NULL UNIQUE,
  name          varchar(255) NOT NULL,
  password_hash varchar(255) NOT NULL,
  role_key      varchar(64)  NOT NULL,
  status        varchar(32)  NOT NULL DEFAULT 'active',
  created_at    timestamptz  NOT NULL DEFAULT now(),
  is_deleted    boolean      NOT NULL DEFAULT false
);

-- 角色成员（既有表，这里仅确认存在；不改动其数据）
-- app.authz_role_member(id, role_biz_id, user_id, user_name, created_at, UNIQUE(role_biz_id,user_id))
