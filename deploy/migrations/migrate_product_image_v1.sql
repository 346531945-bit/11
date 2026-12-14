-- ============================================================
-- 迁移脚本：产品图子表补回标签列（app.product_image）
-- 版本：v1（唯一基准＝12/09 字段定稿 表②；对应 数据表清单 V1.2 / 建库_V1.1.sql）
-- ------------------------------------------------------------
-- 1) 子表从 7 列扩到 9 列，补回两个业务列：
--      usage_tag 用途标签：三视图 / 正面 / 侧面 / 背面 / 平铺 / 细节 / 上身 / 场景 / 尺寸表
--      sub_tag   二级标签：仅细节图用，写部位（蕾丝边 / 腰头 / 缝线 / 网眼）
--    其余 7 列不动：image_id、sku、seq、file_url、is_main、created_at、is_deleted
-- 2) 回填口径（按优先级）：
--      a. 旧库 public 若存在带 category/label 的参考图结构（ref_images_v2 一类），按 URL 对齐取标签；
--      b. 按文件名规则预填（正面/侧面/背面/平铺/细节/上身/场景/尺寸表 等关键词）；
--      c. 仍判不出的留空，等 AI 批量判一次回写（人工可改）。
--    执行期实测：线上 app.product_image 共 252 行（28 个货号），文件名全部为纯数字哈希
--    （形如 1881992960196644.png），不含任何可判读关键词；旧库 public 只有
--    public.products.ref_images（jsonb 纯 URL 数组），没有 ref_images_v2 结构。
--    ⇒ 本脚本对 252 行不写入任何猜测值，usage_tag / sub_tag 全部留空（252 条待判）。
-- 3) 幂等：ADD COLUMN IF NOT EXISTS；回填只写空值，不覆盖人工已填的标签。
-- 执行方式：psql -f deploy/migrations/migrate_product_image_v1.sql
-- ============================================================

BEGIN;
SET search_path TO app, public;

ALTER TABLE app.product_image ADD COLUMN IF NOT EXISTS usage_tag varchar(32);
ALTER TABLE app.product_image ADD COLUMN IF NOT EXISTS sub_tag   varchar(64);

COMMENT ON COLUMN app.product_image.usage_tag IS '用途标签｜枚举｜三视图/正面/侧面/背面/平铺/细节/上身/场景/尺寸表；上传时按文件名预填，未判出的留空由 AI 批量判一次';
COMMENT ON COLUMN app.product_image.sub_tag   IS '二级标签｜手工｜仅细节图用，写部位：蕾丝边/腰头/缝线/网眼';

-- (a) 若日后补录了带标签的旧结构，按 URL 对齐回填（当前库中不存在该表，本段自动跳过）
DO $$
DECLARE
  has_v2 boolean;
BEGIN
  SELECT to_regclass('public.ref_images_v2') IS NOT NULL INTO has_v2;
  IF has_v2 THEN
    EXECUTE $sql$
      UPDATE app.product_image i
      SET usage_tag = COALESCE(NULLIF(btrim(i.usage_tag), ''), NULLIF(btrim(v.category), ''))
      FROM public.ref_images_v2 v
      JOIN public.products p ON p.id = v.product_id
      WHERE p.code = i.sku
        AND v.url = i.file_url
        AND COALESCE(btrim(i.usage_tag), '') = ''
    $sql$;
  END IF;
END $$;

-- (b) 文件名关键词预填：文件名含中文标签词时按词预填；纯数字/哈希文件名不猜
UPDATE app.product_image
SET usage_tag = CASE
    WHEN file_url ~* '(三视图|three.?view)' THEN '三视图'
    WHEN file_url ~* '(正面|front)'          THEN '正面'
    WHEN file_url ~* '(侧面|侧|side)'        THEN '侧面'
    WHEN file_url ~* '(背面|back)'           THEN '背面'
    WHEN file_url ~* '(平铺|flat)'           THEN '平铺'
    WHEN file_url ~* '(细节|detail)'         THEN '细节'
    WHEN file_url ~* '(上身|model|wear)'     THEN '上身'
    WHEN file_url ~* '(场景|scene)'          THEN '场景'
    WHEN file_url ~* '(尺寸|size)'           THEN '尺寸表'
    ELSE NULL
  END
WHERE COALESCE(btrim(usage_tag), '') = ''
  AND file_url ~* '(三视图|正面|侧面|背面|平铺|细节|上身|场景|尺寸|three.?view|front|side|back|flat|detail|model|scene|size)';

COMMIT;

-- ------------------------------------------------------------
-- 执行后自检（只读）
-- ------------------------------------------------------------
-- SELECT count(*) AS total,
--        count(*) FILTER (WHERE COALESCE(btrim(usage_tag), '') <> '') AS tagged,
--        count(*) FILTER (WHERE COALESCE(btrim(sub_tag), '')   <> '') AS sub_tagged
-- FROM app.product_image WHERE is_deleted = false;
