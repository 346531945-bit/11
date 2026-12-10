-- 月度预算配置表
-- 执行命令：
--   lark-cli apps +db-execute --app-id "$app_id" --sql "$(cat server/modules/cost-stats/migrations/001_create_cost_budgets.sql)" --yes
-- 执行后刷新 schema：
--   npm run gen:db-schema

BEGIN;

CREATE TABLE IF NOT EXISTS cost_budgets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  month varchar(7) NOT NULL,
  budget_amount numeric(12,2) NOT NULL DEFAULT 0,
  warning_threshold numeric(5,2) NOT NULL DEFAULT 80,
  enabled boolean NOT NULL DEFAULT true,
  remark varchar(500),
  _created_at TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  _created_by user_profile DEFAULT (
    CASE
      WHEN current_setting('app.user_id', TRUE) = '' THEN NULL
      ELSE concat('(', current_setting('app.user_id', TRUE), ')')::user_profile
    END
  ),
  _updated_at TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  _updated_by user_profile DEFAULT (
    CASE
      WHEN current_setting('app.user_id', TRUE) = '' THEN NULL
      ELSE concat('(', current_setting('app.user_id', TRUE), ')')::user_profile
    END
  )
);

-- 月度唯一约束
CREATE UNIQUE INDEX IF NOT EXISTS idx_cost_budgets_month_unique
  ON cost_budgets (month);

-- 索引
CREATE INDEX IF NOT EXISTS idx_cost_budgets_enabled
  ON cost_budgets (enabled);

CREATE INDEX IF NOT EXISTS idx_cost_budgets_created_at
  ON cost_budgets (_created_at);

-- RLS
ALTER TABLE cost_budgets ENABLE ROW LEVEL SECURITY;

CREATE POLICY service_role_bypass_policy ON cost_budgets
  TO service_role USING (true);

CREATE POLICY "修改全部数据" ON cost_budgets
  AS PERMISSIVE FOR ALL TO authenticated USING (true);

CREATE POLICY "查看全部数据" ON cost_budgets
  AS PERMISSIVE FOR SELECT TO authenticated, anon USING (true);

CREATE POLICY "修改本人数据" ON cost_budgets
  AS PERMISSIVE FOR ALL TO authenticated USING (
    (current_setting('app.user_id'::text) = ANY (ARRAY[]::text[]))
    AND (current_setting('app.user_id'::text) = ((_created_by).user_id)::text)
  );

COMMIT;
