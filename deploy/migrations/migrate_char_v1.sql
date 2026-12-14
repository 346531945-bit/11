-- =============================================================
-- 人物库对齐：public.characters（旧，30 列）→ app.char（新，7 列）
-- 背景：后台「人物形象库」原来读 public.characters（country / three_view_image_url 那套），
--       脚本域已经按 app.char 建模（char_id / display_name / country_code / views_url / voice_code），
--       两套并存导致脚本人物下拉和人物库对不上。本迁移把存量一次性搬进 app.char，只搬不删旧表。
-- 映射（固定，不猜）：
--   char_id      ← code（为空时用 CHR-<id 前 6 位 md5> 兜底，保证可追溯）
--   display_name ← name
--   country_code ← country（空则 vn，脚本主表国家必填，留空会建不了脚本）
--   views_url    ← three_view_image_url；为空时用 front/side/back 三个地址按逗号拼
--   voice_code   ← 旧表没有音色列，置 NULL（记账，不编造）
--   created_at   ← _created_at
-- 同时把旧表 6 条原样备份到 backup.characters_20261214，便于回溯。
-- 幂等：已存在的 char_id 不覆盖（改口径要人工确认，不自动覆盖）。
-- =============================================================
SET search_path TO app, public;

CREATE SCHEMA IF NOT EXISTS backup;

DROP TABLE IF EXISTS backup.characters_20261214;
CREATE TABLE backup.characters_20261214 AS SELECT * FROM public.characters;

INSERT INTO app.char (char_id, display_name, country_code, views_url, voice_code, created_at, is_deleted)
SELECT
  COALESCE(
    NULLIF(btrim(c.code), ''),
    'CHR-' || substr(md5(c.id::text), 1, 6)
  ) AS char_id,
  NULLIF(btrim(c.name), '') AS display_name,
  COALESCE(NULLIF(btrim(c.country), ''), 'vn') AS country_code,
  COALESCE(
    NULLIF(btrim(c.three_view_image_url), ''),
    NULLIF(
      concat_ws(
        ',',
        NULLIF(btrim(c.front_image_url), ''),
        NULLIF(btrim(c.side_image_url), ''),
        NULLIF(btrim(c.back_image_url), '')
      ),
      ''
    ),
    ''
  ) AS views_url,
  NULL::varchar(32) AS voice_code,
  COALESCE(c._created_at, now()) AS created_at,
  false AS is_deleted
FROM public.characters c
WHERE NOT EXISTS (
  SELECT 1
  FROM app.char x
  WHERE x.char_id = COALESCE(NULLIF(btrim(c.code), ''), 'CHR-' || substr(md5(c.id::text), 1, 6))
);

-- 校验：应等于 public.characters 的条数
-- SELECT (SELECT count(*) FROM public.characters) AS old_cnt,
--        (SELECT count(*) FROM app.char WHERE is_deleted = false) AS new_cnt,
--        (SELECT count(*) FROM app.char WHERE voice_code IS NULL) AS no_voice_cnt;
