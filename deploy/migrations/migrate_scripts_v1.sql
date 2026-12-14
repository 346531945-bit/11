-- ============================================================
-- 迁移脚本：旧库 public.scripts → 新库 app.script
-- ------------------------------------------------------------
-- 用途：把旧库脚本主表（public.scripts，存量 74 条）的数据搬运到
--       新库脚本主表（app.script，schema: app）。
-- 源表：public.scripts（旧版 Drizzle 表，public schema）
-- 目标表：app.script（V1.1 规格表，app schema）
-- 预计条数：74 条（以执行时 public.scripts 实际行数为准）
-- 执行方式：psql -f deploy/migrations/migrate_scripts_v1.sql
--           （按需在连接串中指定目标库；本脚本不内置任何连接信息）
-- 幂等说明：
--   1) 主段使用 ON CONFLICT (script_id) DO NOTHING，重复执行不会覆盖
--      已存在的目标行，也不会产生重复主键；
--   2) 整段包在 BEGIN; ... COMMIT; 事务内，任一步失败整体回滚；
--      若需在事务外逐条执行，可去掉 BEGIN/COMMIT 两行（不影响幂等性）。
-- 边界声明：
--   * 本文件只做数据搬运，不 CREATE/ALTER/DROP 任何表，不改表结构；
--   * app.script 必须已由《建库_V1.0.sql》创建好，本脚本不负责建表；
--   * 不依赖 search_path，所有表名均使用全限定名 public.scripts / app.script；
--   * 假定 public.scripts 与 app.script 在同一 PostgreSQL 实例中可同时访问；
--     若两库分属不同实例，需先用 postgres_fdw/dblink 或导出导入把旧表
--     挂到本实例，本文件不负责跨库连接。
-- ============================================================

-- ------------------------------------------------------------
-- 字段映射规则（旧列 → 新列 → 规则依据）
-- ------------------------------------------------------------
-- script_id         ← s.code
--   旧 code 是唯一可读编号；code 为空时兜底用主键 id::text；最后 left(...,64)
--   对齐新库 varchar(64) 主键。
-- parent_script_id  ← NULL
--   旧库虽有 parent_script_id(uuid)，但新库谱系以脚本编号(varchar)为准，
--   不做 uuid→编号 转换，统一留空，谱系关系迁移后人工/脚本补录。
-- root_script_id    ← NULL
--   旧库无根脚本概念，留空。
-- source            ← s.source（枚举映射，见下方 CASE）
--   新库枚举：人工 / AI 生成 / 爆款复刻 / 裂变；left(...,32)。
-- status            ← s.status（枚举映射，见下方 CASE）
--   新库枚举：草稿 / 生成中 / 已完成 / 失败 / 已投产；left(...,32)。
-- quality_score     ← s.quality（文本等级 → 1-10 整数，见下方 CASE）
--   新库为 integer NOT NULL，强制夹紧到 1..10。
-- title             ← s.title，兜底 s.code，再兜底 '未命名脚本'；left(...,255)。
-- category_code     ← s.category
--   注意：旧库存的是类目【名称】，新库期望类目【编码】（引用 category 表）。
--   本次只做原样搬运并兜底 '未分类'；迁移后需人工或脚本把名称映射到
--   category.category_code，不能直接当作编码使用。left(...,64)。
-- sku               ← s.related_product_code（去空白，空串转 NULL）。
-- ref_video_url     ← s.reference_video_url，兜底 s.reference_video。
-- hook_type         ← s.hook_type（白名单沿用 + 关键词映射，见下方 CASE）
--   新库 CHECK 约束 10 值：pain_point / suspense / before_after /
--   result_first / creative / identity / counter_intuitive / scenario /
--   number_list / process；兜底 pain_point。
-- shot_count        ← jsonb_array_length(s.shots)
--   shots 不是数组时计 0，避免 jsonb_array_length 报错。
-- plan_duration     ← s.duration（文本时长 → numeric，正则提取数字）
--   旧时长形如 '30s' / '30 秒' / '00:30'；解析不出数字则置 NULL。
-- preset_count      ← 0（旧库无预设概念）。
-- scored_at         ← 旧 quality 非空时写 now()，否则 NULL。
-- is_deleted        ← false（旧库无软删除字段，迁移行一律视为未删除）。
-- ------------------------------------------------------------

BEGIN;

INSERT INTO app.script (
    script_id,
    parent_script_id,
    root_script_id,
    source,
    status,
    quality_score,
    title,
    category_code,
    sku,
    ref_video_url,
    hook_type,
    shot_count,
    plan_duration,
    preset_count,
    scored_at,
    is_deleted
)
SELECT
    -- script_id：code 优先，空则兜底 uuid 主键；截断 64
    left(COALESCE(NULLIF(trim(s.code), ''), s.id::text), 64),

    -- 谱系：旧库不迁移 uuid 关系，统一留空
    CAST(NULL AS varchar(64)),
    CAST(NULL AS varchar(64)),

    -- source：旧 source 多为 'ai' / 'ai_generated' / 'ai_fission' / 'manual' 等，
    -- 按包含关系映射到新库中文枚举；顺序：AI → 复刻 → 裂变 → 人工。
    -- 备注：ai_fission 按此顺序会命中 'AI 生成' 分支；若业务上要求归入
    -- '裂变'，把 '%裂变%' 分支调到 '%AI%' 之前即可。
    left(
        CASE
            WHEN s.source ILIKE '%AI%' THEN 'AI 生成'
            WHEN s.source ILIKE '%复刻%' OR s.source ILIKE '%recreation%' THEN '爆款复刻'
            WHEN s.source ILIKE '%裂变%' OR s.source ILIKE '%fission%' THEN '裂变'
            ELSE '人工'
        END,
        32
    ),

    -- status：旧 status 多为 completed / draft / failed / running / pending /
    -- processing / success / skipped / prod / published 等，映射到新库中文枚举。
    -- 顺序：已完成 → 草稿 → 失败 → 已投产 → 生成中 → 兜底草稿。
    left(
        CASE
            WHEN s.status ILIKE '%completed%' OR s.status ILIKE '%success%' THEN '已完成'
            WHEN s.status ILIKE '%draft%' OR s.status ILIKE '%草稿%' THEN '草稿'
            WHEN s.status ILIKE '%fail%' OR s.status ILIKE '%error%' OR s.status ILIKE '%失败%' THEN '失败'
            WHEN s.status ILIKE '%prod%' OR s.status ILIKE '%published%' OR s.status ILIKE '%投产%' THEN '已投产'
            WHEN s.status ILIKE '%running%' OR s.status ILIKE '%gen%'
                 OR s.status ILIKE '%pending%' OR s.status ILIKE '%processing%'
                 OR s.status ILIKE '%生成%' THEN '生成中'
            ELSE '草稿'
        END,
        32
    ),

    -- quality_score：旧等级文本 → 1-10；ELSE 5（中性），再夹紧到 1..10
    GREATEST(
        1,
        LEAST(
            10,
            CASE
                WHEN s.quality ILIKE '%优秀%' OR s.quality ILIKE '%S%' THEN 9
                WHEN s.quality ILIKE '%良好%' OR s.quality ILIKE '%A%' THEN 8
                WHEN s.quality ILIKE '%普通%' OR s.quality ILIKE '%B%' THEN 6
                WHEN s.quality ILIKE '%待改%' OR s.quality ILIKE '%C%' THEN 4
                ELSE 5
            END
        )
    ),

    -- title：title → code → 固定兜底；截断 255
    left(
        COALESCE(
            NULLIF(trim(s.title), ''),
            NULLIF(trim(s.code), ''),
            '未命名脚本'
        ),
        255
    ),

    -- category_code：旧库是类目名而非编码，原样搬运；兜底 '未分类'。
    -- 迁移后需按类目名 → category.category_code 二次映射。
    left(COALESCE(NULLIF(trim(s.category), ''), '未分类'), 64),

    -- sku：关联产品编码，空串转 NULL
    NULLIF(trim(s.related_product_code), ''),

    -- ref_video_url：视频链接优先 reference_video_url，兜底 reference_video
    COALESCE(
        NULLIF(trim(s.reference_video_url), ''),
        NULLIF(trim(s.reference_video), '')
    ),

    -- hook_type：先匹配新库 10 值白名单（原样沿用），再按中文/旧英文别名
    -- 关键词映射，都不命中则兜底 pain_point。
    CASE
        -- 白名单：已是新库枚举值，直接沿用（统一转小写）
        WHEN lower(trim(s.hook_type)) IN (
            'pain_point', 'suspense', 'before_after', 'result_first',
            'creative', 'identity', 'counter_intuitive', 'scenario',
            'number_list', 'process'
        ) THEN lower(trim(s.hook_type))

        -- 中文钩子名映射
        WHEN s.hook_type ILIKE '%痛点%' THEN 'pain_point'
        WHEN s.hook_type ILIKE '%悬念%' THEN 'suspense'
        WHEN s.hook_type ILIKE '%前后对比%' OR s.hook_type ILIKE '%对比%' THEN 'before_after'
        WHEN s.hook_type ILIKE '%结果前置%' OR s.hook_type ILIKE '%效果前置%' THEN 'result_first'
        WHEN s.hook_type ILIKE '%创意%' THEN 'creative'
        WHEN s.hook_type ILIKE '%身份%' OR s.hook_type ILIKE '%人物%' THEN 'identity'
        WHEN s.hook_type ILIKE '%反常识%' THEN 'counter_intuitive'
        WHEN s.hook_type ILIKE '%场景%' OR s.hook_type ILIKE '%生活%' THEN 'scenario'
        WHEN s.hook_type ILIKE '%数字清单%' OR s.hook_type ILIKE '%清单%' THEN 'number_list'
        WHEN s.hook_type ILIKE '%流程%' THEN 'process'

        -- 旧库历史英文别名映射（HOOK_TYPES：life_scene/product_closeup/
        -- character_state/suspense_question/creative_demo/price_temptation）
        WHEN s.hook_type ILIKE '%life_scene%' THEN 'scenario'
        WHEN s.hook_type ILIKE '%product_closeup%' THEN 'creative'
        WHEN s.hook_type ILIKE '%character_state%' THEN 'identity'
        WHEN s.hook_type ILIKE '%suspense_question%' THEN 'suspense'
        WHEN s.hook_type ILIKE '%creative_demo%' THEN 'creative'
        WHEN s.hook_type ILIKE '%price_temptation%' THEN 'creative'

        ELSE 'pain_point'
    END,

    -- shot_count：shots 为数组取长度，否则计 0
    CASE
        WHEN jsonb_typeof(s.shots) = 'array' THEN jsonb_array_length(s.shots)
        ELSE 0
    END,

    -- plan_duration：从文本时长中正则提取数字；提取不到或不是合法数值则 NULL
    CASE
        WHEN NULLIF(regexp_replace(s.duration, '[^0-9.]', '', 'g'), '') ~ '^[0-9]+(\.[0-9]+)?$'
        THEN regexp_replace(s.duration, '[^0-9.]', '', 'g')::numeric(12,3)
        ELSE NULL
    END,

    -- preset_count：旧库无预设概念，置 0
    0,

    -- scored_at：旧质量等级非空时记为本次评分时间，否则 NULL
    CASE
        WHEN NULLIF(trim(s.quality), '') IS NOT NULL THEN now()
        ELSE NULL
    END,

    -- is_deleted：旧库无软删除标记，一律 false
    false

FROM public.scripts s

ON CONFLICT (script_id) DO NOTHING;

COMMIT;

-- ============================================================
-- 迁移后校验段（只读 SELECT，不修改任何数据）
-- 说明：以下查询可在主段提交后单独执行；结果用于核对迁移完整性与数据质量。
-- ============================================================

-- 1) 源表条数 vs 目标表条数对比
--    注意：app.script 若在本批次之前已有其它来源数据，target_count 会偏大，
--    应结合第 2) 条按 script_id 核对本批次实际迁入数。
SELECT
    (SELECT count(*) FROM public.scripts) AS source_count,
    (SELECT count(*) FROM app.script)     AS target_count;

-- 2) 未迁移条数：按迁移后 script_id 不存在于 app.script 计
SELECT count(*) AS unmigrated_count
FROM public.scripts s
WHERE NOT EXISTS (
    SELECT 1
    FROM app.script t
    WHERE t.script_id = left(COALESCE(NULLIF(trim(s.code), ''), s.id::text), 64)
);

-- 3) status 分布
SELECT status, count(*) AS cnt
FROM app.script
GROUP BY status
ORDER BY cnt DESC;

-- 4) hook_type 分布（应全部落在 10 值白名单内）
SELECT hook_type, count(*) AS cnt
FROM app.script
GROUP BY hook_type
ORDER BY cnt DESC;

-- 5) source 分布
SELECT source, count(*) AS cnt
FROM app.script
GROUP BY source
ORDER BY cnt DESC;

-- 6) 异常数据清单
--    - title 为空：理论上有兜底，不应出现；
--    - category_code = '未分类'：旧类目名未匹配到编码，需人工补映射；
--    - plan_duration 为 NULL：时长文本解析失败，需人工修正；
--    - quality_score 越界（不在 1..10）：应为 0 条，出现即说明映射逻辑有问题。
SELECT
    script_id,
    title,
    category_code,
    plan_duration,
    quality_score
FROM app.script
WHERE title IS NULL
   OR trim(title) = ''
   OR category_code = '未分类'
   OR plan_duration IS NULL
   OR quality_score NOT BETWEEN 1 AND 10
ORDER BY script_id;

-- ============================================================
-- 可选第二部分：把旧库 shots jsonb 拆到 app.script_shot
-- ------------------------------------------------------------
-- 状态：默认整段注释，不随主段执行；需人工核对下列事项后再放开：
--   1) app.script 主表已迁移完成，script_id 可关联上；
--   2) 旧 shots 数组元素字段：shotNo / duration / shotType / description /
--      dialogueOriginal（其余 dialogueChinese/subtitle/imageUrl 等不迁移）；
--   3) 新表 NOT NULL 列在旧库无对应来源，统一给空串/0 兜底，事后需补录：
--      scene_id（场景引用）、camera（机位）、transition（转场）、action（动作）；
--   4) script_shot.duration 有 CHECK (duration <= 5)，超出 5 秒的单镜
--      统一夹紧到 5；解析不出时长置 0；
--   5) 放开方式：删除本块首尾的 /* 与 */，单独 psql -f 执行。
-- ============================================================
/*
BEGIN;

INSERT INTO app.script_shot (
    script_id,
    shot_no,
    scene_id,
    duration,
    shot_size,
    camera,
    transition,
    visual_desc,
    action,
    voice_text,
    ref_need,
    sfx,
    post_intent,
    char_count,
    is_deleted
)
SELECT
    t.script_id,

    -- 镜号：shotNo 是数字则沿用，否则按数组序号 ord 兜底
    CASE
        WHEN shot->>'shotNo' ~ '^[0-9]+$' THEN (shot->>'shotNo')::integer
        ELSE e.ord
    END,

    -- scene_id：旧库无场景引用，空串满足 NOT NULL，待人工关联 scene 表
    '',

    -- 单镜时长：正则提取数字，解析不出置 0；夹紧到 ≤5 秒（CHECK 约束）
    LEAST(
        COALESCE(
            CASE
                WHEN NULLIF(regexp_replace(shot->>'duration', '[^0-9.]', '', 'g'), '')
                     ~ '^[0-9]+(\.[0-9]+)?$'
                THEN regexp_replace(shot->>'duration', '[^0-9.]', '', 'g')::numeric(12,3)
                ELSE 0
            END,
            0
        ),
        5
    ),

    -- shot_size：旧 shotType 原样搬运，空串兜底
    COALESCE(NULLIF(trim(shot->>'shotType'), ''), ''),

    -- camera / transition / action：旧库无对应字段，空串满足 NOT NULL
    '',
    '',
    '',

    -- visual_desc：旧 description
    COALESCE(NULLIF(trim(shot->>'description'), ''), ''),

    -- voice_text：旧 dialogueOriginal，截断 255
    left(COALESCE(NULLIF(trim(shot->>'dialogueOriginal'), ''), ''), 255),

    -- ref_need / sfx / post_intent：旧库无对应字段，留 NULL
    NULL,
    NULL,
    NULL,

    -- char_count：口播母版字符数
    char_length(COALESCE(NULLIF(trim(shot->>'dialogueOriginal'), ''), '')),

    false
FROM public.scripts s
-- 非数组 shots 用空数组兜底，避免 jsonb_array_elements 对标量/对象报错；
-- 空数组不产生行，等价于跳过该脚本。
CROSS JOIN LATERAL jsonb_array_elements(
    CASE WHEN jsonb_typeof(s.shots) = 'array' THEN s.shots ELSE '[]'::jsonb END
) WITH ORDINALITY AS e(shot, ord)
JOIN app.script t
  ON t.script_id = left(COALESCE(NULLIF(trim(s.code), ''), s.id::text), 64)

ON CONFLICT (script_id, shot_no) DO NOTHING;

COMMIT;
*/
