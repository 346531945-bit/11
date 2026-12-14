-- =====================================================================
-- 产品「短视频潜力评分」1–5 → 1–10（2026-12-14）
-- 用户口径：10 分制。存量线性 ×2 映射：1→2、2→4、3→6、4→8、5→10。
-- 执行前快照（is_deleted=false 共 28 条）：
--   A80-fu-M|4  A80-hei-S|4  HWYDY-SSK-2561-fu-S|4  HWYDY-SSK-2561-hei-L|4
--   SSK-6623-hei-S|4  SSY0238-fen-XS|4  SSY0238-fu-M|4  SSY0238-hei-S|4
--   SSY0238-lv-L|4  SSY0278-fu-S|5  SSY0278-hei-XXS|4  SSY105-fu-S|4
--   SSY106-fu-S|4  SSY106-hei-M|4  SSY106-qianfu-L|4  SSY106-zong-XL|4
--   SSY1568-fu-M|5  SSY1568-hei-XL|4  SSY2741-fu-M|5  SSY2741-hei-XXL|4
--   SSY702-fu-L|4  SSY702-hei-M|4  SSY702-qianzong-XXL|5  SSY702-zong-XL|4
--   SSY811-hei-S|4  SSY855-hei-XXS|4  SSY8830-bai-M|4  SSY8830-hei-XL|4
--   （4 分 24 条 → 8 分；5 分 4 条 → 10 分）
-- 幂等：仅当旧约束仍是 BETWEEN 1 AND 5 时才做 ×2 映射。
-- =====================================================================
BEGIN;

DO $$
BEGIN
  -- 旧约束在 PostgreSQL 里既可能显示为 BETWEEN 1 AND 5，也可能展开成 (>=1 AND <=5)
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'app.product'::regclass
      AND conname = 'ck_product_video_score_range'
      AND (pg_get_constraintdef(oid) LIKE '%BETWEEN 1 AND 5%'
           OR pg_get_constraintdef(oid) LIKE '%<= 5%')
  ) THEN
    UPDATE app.product
       SET video_score = CASE video_score
             WHEN 1 THEN 2 WHEN 2 THEN 4 WHEN 3 THEN 6 WHEN 4 THEN 8 WHEN 5 THEN 10
             ELSE video_score END
     WHERE video_score BETWEEN 1 AND 5;

    ALTER TABLE app.product DROP CONSTRAINT ck_product_video_score_range;
  END IF;
END $$;

ALTER TABLE app.product ALTER COLUMN video_score SET DEFAULT 5;

ALTER TABLE app.product DROP CONSTRAINT IF EXISTS ck_product_video_score_range;
ALTER TABLE app.product
  ADD CONSTRAINT ck_product_video_score_range
  CHECK (video_score IS NULL OR video_score BETWEEN 1 AND 10);

COMMENT ON COLUMN app.product.video_score IS '短视频潜力评分｜手工｜1–10，可空，默认 5；越高越适合做短视频素材（2026-12-14 由 1–5 改 10 分制）';

COMMIT;
