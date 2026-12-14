-- ============================================================
-- 迁移脚本：产品库口径对齐（app.product）
-- 版本：v1.1（唯一基准＝12/09 定稿 19 项；对应 数据表清单 V1.2 / 建库_V1.1.sql）
-- ------------------------------------------------------------
-- 1) 新增 6 列（19 项里原先没落点的）：
--      spec_text     尺寸/规格/重量
--      function_desc 功能（独立列，不得与卖点②写重）
--      scene_text    推荐场景
--      usage_text    使用方法
--      style_tags    风格标签（多值）
--      hook_type     钩子类型
-- 2) 评分口径：video_score / visual_score 统一 1–5、可空、默认 3；
--    越界旧值（0 等兜底值）归一为 3；加 CHECK 约束
-- 3) 回填：从旧库 public.products 按 code = sku 回填 6 列（只填空值）
-- 4) PHASE 2 删除 12/09 定稿之外、V1.1 自加的 4 列：
--      status（产品库不表达售卖状态）、sale_price（到手价）、
--      gross_profit（毛利额）、gross_margin（毛利率）
--    价格只保留 cost_price（成本）；保留 is_deleted 软删
-- 5) PHASE 3 删除 visual_score（视觉冲击评分）——按用户 2026-12-14 明确指令
--    「产品表去掉视觉冲击评分」，与 12/09 的 19 项清单不同，后续不再加回。
--    video_score（短视频潜力评分）保留：1–5、可空、默认 3。
--
-- 【visual_score 删除前备份】执行期实测 30 行（含 2 条软删），回滚时按此还原：
--   UPDATE app.product SET visual_score = v.score FROM (VALUES
--     ('A80-fu-M',4),('A80-hei-S',4),('CT-TEST-1',0),('HWYDY-SSK-2561-fu-S',3),
--     ('HWYDY-SSK-2561-hei-L',4),('SSK-6623-hei-S',4),('SSY0238-fen-XS',4),
--     ('SSY0238-fu-M',4),('SSY0238-hei-S',4),('SSY0238-lv-L',4),('SSY0278-fu-S',4),
--     ('SSY0278-hei-XXS',4),('SSY105-fu-S',3),('SSY106-fu-S',3),('SSY106-hei-M',3),
--     ('SSY106-qianfu-L',3),('SSY106-zong-XL',3),('SSY1568-fu-M',4),
--     ('SSY1568-hei-XL',3),('SSY2741-fu-M',4),('SSY2741-hei-XXL',4),
--     ('SSY702-fu-L',3),('SSY702-hei-M',4),('SSY702-qianzong-XXL',4),
--     ('SSY702-zong-XL',4),('SSY811-hei-S',3),('SSY855-hei-XXS',3),
--     ('SSY8830-bai-M',4),('SSY8830-hei-XL',3),('ZZ-TEST-001',0)
--   ) AS v(sku, score) WHERE app.product.sku = v.sku;
--   备份时间：2026-12-14（删除前从线上 qemay 库导出）
--
-- 执行方式：psql -f deploy/migrations/migrate_product_v1.sql
-- 幂等性：可重复执行
--   * ADD COLUMN IF NOT EXISTS / DROP COLUMN IF EXISTS
--   * 回填、评分归一都只作用于「空值 / 越界值」，已有非空值不覆盖
--   * CHECK 约束先查 pg_constraint 再建
-- 注意：PHASE 2 会让仍 select status/sale_price 的旧版后端报错，
--       必须先发新版后端再执行 PHASE 2；PHASE 1 不影响旧版运行。
-- ============================================================

BEGIN;
SET search_path TO app, public;

-- ------------------------------------------------------------
-- PHASE 1：加列 + 评分口径 + 回填（旧版后端可继续运行）
-- ------------------------------------------------------------

-- 1.1 新增 6 列
ALTER TABLE app.product ADD COLUMN IF NOT EXISTS spec_text      text;
ALTER TABLE app.product ADD COLUMN IF NOT EXISTS function_desc  varchar(255);
ALTER TABLE app.product ADD COLUMN IF NOT EXISTS scene_text     varchar(255);
ALTER TABLE app.product ADD COLUMN IF NOT EXISTS usage_text     text;
ALTER TABLE app.product ADD COLUMN IF NOT EXISTS style_tags     varchar(100)[] NOT NULL DEFAULT '{}';
ALTER TABLE app.product ADD COLUMN IF NOT EXISTS hook_type      varchar(32);

COMMENT ON COLUMN app.product.spec_text     IS '尺寸/规格/重量｜手工｜尺码、规格、克重写在同一字段';
COMMENT ON COLUMN app.product.function_desc IS '功能｜手工｜产品起什么作用，内部取数用；与卖点②（对外展示那句）不得写重';
COMMENT ON COLUMN app.product.scene_text    IS '推荐场景｜枚举｜家居 / 卧室 / 试衣间 / 街拍';
COMMENT ON COLUMN app.product.usage_text    IS '使用方法｜手工｜怎么穿、怎么用';
COMMENT ON COLUMN app.product.style_tags    IS '风格标签｜枚举｜轻奢 / 日常 / 运动，多值';
COMMENT ON COLUMN app.product.hook_type     IS '钩子类型｜枚举｜该产品更适合哪种开场';

-- 1.2 评分口径：1–5、可空、默认 3（越界旧值归一为 3）
ALTER TABLE app.product ALTER COLUMN video_score  DROP NOT NULL;
ALTER TABLE app.product ALTER COLUMN visual_score DROP NOT NULL;
ALTER TABLE app.product ALTER COLUMN video_score  SET DEFAULT 3;
ALTER TABLE app.product ALTER COLUMN visual_score SET DEFAULT 3;

UPDATE app.product SET video_score  = 3 WHERE video_score  IS NOT NULL AND (video_score  < 1 OR video_score  > 5);
UPDATE app.product SET visual_score = 3 WHERE visual_score IS NOT NULL AND (visual_score < 1 OR visual_score > 5);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'app.product'::regclass AND conname = 'ck_product_video_score_range'
  ) THEN
    ALTER TABLE app.product
      ADD CONSTRAINT ck_product_video_score_range
      CHECK (video_score IS NULL OR (video_score BETWEEN 1 AND 5));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'app.product'::regclass AND conname = 'ck_product_visual_score_range'
  ) THEN
    ALTER TABLE app.product
      ADD CONSTRAINT ck_product_visual_score_range
      CHECK (visual_score IS NULL OR (visual_score BETWEEN 1 AND 5));
  END IF;
END $$;

-- 1.3 从旧库 public.products 回填（只填空值，不覆盖已有值）
UPDATE app.product p
SET spec_text = o.size_spec
FROM public.products o
WHERE o.code = p.sku
  AND COALESCE(btrim(p.spec_text), '') = ''
  AND COALESCE(btrim(o.size_spec), '') <> '';

UPDATE app.product p
SET function_desc = o.function_desc
FROM public.products o
WHERE o.code = p.sku
  AND COALESCE(btrim(p.function_desc), '') = ''
  AND COALESCE(btrim(o.function_desc), '') <> '';

UPDATE app.product p
SET scene_text = o.recommended_scene
FROM public.products o
WHERE o.code = p.sku
  AND COALESCE(btrim(p.scene_text), '') = ''
  AND COALESCE(btrim(o.recommended_scene), '') <> '';

UPDATE app.product p
SET usage_text = o.how_to_use
FROM public.products o
WHERE o.code = p.sku
  AND COALESCE(btrim(p.usage_text), '') = ''
  AND COALESCE(btrim(o.how_to_use), '') <> '';

UPDATE app.product p
SET style_tags = o.style_tags
FROM public.products o
WHERE o.code = p.sku
  AND (p.style_tags IS NULL OR array_length(p.style_tags, 1) IS NULL)
  AND o.style_tags IS NOT NULL
  AND array_length(o.style_tags, 1) > 0;

UPDATE app.product p
SET hook_type = o.hook_type
FROM public.products o
WHERE o.code = p.sku
  AND COALESCE(btrim(p.hook_type), '') = ''
  AND COALESCE(btrim(o.hook_type), '') <> '';

COMMIT;

-- ------------------------------------------------------------
-- PHASE 2：删除 12/09 定稿之外的 4 列（新版后端上线后再执行）
-- ------------------------------------------------------------
BEGIN;
SET search_path TO app, public;

ALTER TABLE app.product DROP COLUMN IF EXISTS status;
ALTER TABLE app.product DROP COLUMN IF EXISTS sale_price;
ALTER TABLE app.product DROP COLUMN IF EXISTS gross_profit;
ALTER TABLE app.product DROP COLUMN IF EXISTS gross_margin;

COMMIT;

-- ------------------------------------------------------------
-- PHASE 3：删除 visual_score（2026-12-14 用户指令）：新版后端上线后再执行
-- ------------------------------------------------------------
BEGIN;
SET search_path TO app, public;

ALTER TABLE app.product DROP COLUMN IF EXISTS visual_score;

COMMIT;

-- ------------------------------------------------------------
-- 执行后自检（只读）
-- ------------------------------------------------------------
-- SELECT count(*) AS total,
--        count(*) FILTER (WHERE btrim(coalesce(spec_text,'')) <> '')     AS spec_text,
--        count(*) FILTER (WHERE btrim(coalesce(function_desc,'')) <> '') AS function_desc,
--        count(*) FILTER (WHERE btrim(coalesce(scene_text,'')) <> '')    AS scene_text,
--        count(*) FILTER (WHERE btrim(coalesce(usage_text,'')) <> '')    AS usage_text,
--        count(*) FILTER (WHERE array_length(style_tags,1) > 0)          AS style_tags,
--        count(*) FILTER (WHERE btrim(coalesce(hook_type,'')) <> '')     AS hook_type
-- FROM app.product WHERE is_deleted = false;
