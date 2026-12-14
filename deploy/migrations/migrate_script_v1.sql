-- =====================================================================
-- 脚本域 V2 重建（2026-12-14）
-- 口径：一条脚本只服务一个国家 → 取消本地化预设表(script_preset)、
--       译文表(shot_translation)、独立场景库(scene)；场景并入分镜
--       scene_name + scene_desc。
-- 执行前状态：app.script / script_shot / scene / script_preset /
--       shot_translation 均为 0 行（旧 74 条脚本在 public.*，按用户
--       要求不迁移）。因此本迁移是纯结构重建，无数据搬迁。
-- 幂等：全部 DROP ... IF EXISTS / CREATE，可重复执行。
-- =====================================================================
BEGIN;

-- 0) 删除三张不再需要的表（同时清掉旧的 script / script_shot / glossary 结构）
DROP TABLE IF EXISTS app.script_shot CASCADE;
DROP TABLE IF EXISTS app.script CASCADE;
DROP TABLE IF EXISTS app.script_preset CASCADE;
DROP TABLE IF EXISTS app.shot_translation CASCADE;
DROP TABLE IF EXISTS app.scene CASCADE;
DROP TABLE IF EXISTS app.glossary CASCADE;

-- 1) script 脚本主表 · 25 列
CREATE TABLE app.script (
  script_id          varchar(64)  NOT NULL,
  parent_script_id   varchar(64),
  root_script_id     varchar(64),
  source             varchar(32)  NOT NULL DEFAULT '人工',
  status             varchar(32)  NOT NULL DEFAULT '草稿',
  quality_score      integer      NOT NULL DEFAULT 5,
  title              varchar(255) NOT NULL,
  category_code      varchar(64)  NOT NULL,
  sku                varchar(255),
  ref_video_url      text,
  country_code       varchar(16)  NOT NULL,
  lang_code          varchar(16)  NOT NULL,
  char_id            varchar(64),
  char_desc          varchar(255),
  voice_code         varchar(64)  NOT NULL,
  speed              varchar(8)   NOT NULL DEFAULT '1.0',
  stress_words       varchar(255),
  styling            varchar(255) NOT NULL,
  bgm_id             varchar(64)  NOT NULL,
  hook_type          varchar(32)  NOT NULL,
  shot_count         integer,
  plan_duration      numeric(8,2),
  scored_at          timestamptz,
  created_at         timestamptz  NOT NULL DEFAULT now(),
  is_deleted         boolean      NOT NULL DEFAULT false,
  CONSTRAINT script_pkey PRIMARY KEY (script_id),
  CONSTRAINT ck_script_quality_score CHECK (quality_score BETWEEN 1 AND 10),
  CONSTRAINT ck_script_speed CHECK (speed IN ('0.9', '1.0', '1.1')),
  CONSTRAINT ck_script_hook_type CHECK (hook_type IN (
    '效果展示开场','痛点开场','对比开场','提问开场','场景代入开场',
    '价格开场','反常识开场','数字开场','悬念开场','真人出镜开场')),
  CONSTRAINT ck_script_char_one_of CHECK (char_id IS NOT NULL OR char_desc IS NOT NULL),
  CONSTRAINT fk_script_category_code FOREIGN KEY (category_code)
    REFERENCES app.category(category_code) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_script_sku FOREIGN KEY (sku)
    REFERENCES app.product(sku) ON UPDATE CASCADE ON DELETE RESTRICT
);

COMMENT ON TABLE app.script IS '脚本主表（一条脚本只服务一个国家）';
COMMENT ON COLUMN app.script.script_id IS '脚本编号｜系统｜人工可读标识，升版加 -v2、裂变加 -f1；谱系以父/根脚本编号为准';
COMMENT ON COLUMN app.script.parent_script_id IS '父脚本编号｜引用｜升版/裂变时指向直接来源；首次生成留空';
COMMENT ON COLUMN app.script.root_script_id IS '根脚本编号｜引用｜指向最初母本，一条骨架看全部变体';
COMMENT ON COLUMN app.script.source IS '来源｜枚举｜人工 / AI生成 / 爆款复刻 / 裂变';
COMMENT ON COLUMN app.script.status IS '状态｜枚举｜草稿 / 生成中 / 已完成 / 失败 / 已投产';
COMMENT ON COLUMN app.script.quality_score IS '质量分｜手工｜1–10 必填，默认 5；低于 5 不得标已投产';
COMMENT ON COLUMN app.script.title IS '标题｜手工｜建议写成「品类·钩子·国家」';
COMMENT ON COLUMN app.script.category_code IS '适用类目｜引用｜引用 category；决定套图模板与禁用表述';
COMMENT ON COLUMN app.script.sku IS '适用产品｜引用｜引用 product；留空表示该类目通用';
COMMENT ON COLUMN app.script.ref_video_url IS '参考视频｜手工｜对标或来源视频链接';
COMMENT ON COLUMN app.script.country_code IS '服务国家｜引用｜必填；一条脚本只服务一个国家';
COMMENT ON COLUMN app.script.lang_code IS '口播语言｜引用｜必填；口播本地语言必须用该语言';
COMMENT ON COLUMN app.script.char_id IS '人物编号｜引用｜引用 char；与人物描述二选一';
COMMENT ON COLUMN app.script.char_desc IS '人物描述｜手工｜与人物编号二选一；写年龄段/体型/气质';
COMMENT ON COLUMN app.script.voice_code IS '音色｜引用｜TTS 音色编码';
COMMENT ON COLUMN app.script.speed IS '语速｜枚举｜0.9 / 1.0 / 1.1';
COMMENT ON COLUMN app.script.stress_words IS '重音词｜手工｜顿号分隔，生成时加重';
COMMENT ON COLUMN app.script.styling IS '造型｜手工｜服装、发型、妆面';
COMMENT ON COLUMN app.script.bgm_id IS 'BGM｜引用｜引用 bgm；必填';
COMMENT ON COLUMN app.script.hook_type IS '钩子类型｜枚举｜10 值单选，约束第 1 镜写法';
COMMENT ON COLUMN app.script.shot_count IS '镜数｜公式｜统计 script_shot 有效行数';
COMMENT ON COLUMN app.script.plan_duration IS '计划时长｜公式｜各镜时长之和（秒）';
COMMENT ON COLUMN app.script.scored_at IS '评分时间｜系统｜质量分变更时写入';
COMMENT ON COLUMN app.script.created_at IS '创建时间｜系统｜入库时写入';
COMMENT ON COLUMN app.script.is_deleted IS '是否删除｜系统｜软删除标记，默认否；回收站恢复用';

CREATE INDEX idx_script_alive ON app.script (is_deleted) WHERE is_deleted = false;
CREATE INDEX idx_script_category_code ON app.script (category_code);
CREATE INDEX idx_script_sku ON app.script (sku);
CREATE INDEX idx_script_status ON app.script (status);
CREATE INDEX idx_script_country_code ON app.script (country_code);

-- 2) script_shot 分镜表 · 18 列
CREATE TABLE app.script_shot (
  script_id         varchar(64)  NOT NULL,
  shot_no           integer      NOT NULL,
  scene_name        varchar(255) NOT NULL,
  scene_desc        text,
  duration          numeric(4,2) NOT NULL,
  shot_size         varchar(32),
  camera            varchar(64),
  transition        varchar(32),
  visual_desc       text,
  action            varchar(255),
  voice_text_cn     varchar(500) NOT NULL,
  voice_text_local  varchar(500) NOT NULL,
  sticker_text      varchar(64),
  ref_need          varchar(255),
  sfx               varchar(255),
  post_intent       varchar(255),
  char_count        integer,
  is_deleted        boolean      NOT NULL DEFAULT false,
  CONSTRAINT script_shot_pkey PRIMARY KEY (script_id, shot_no),
  CONSTRAINT ck_script_shot_duration CHECK (duration > 0 AND duration <= 5),
  CONSTRAINT fk_script_shot_script_id FOREIGN KEY (script_id)
    REFERENCES app.script(script_id) ON UPDATE CASCADE ON DELETE RESTRICT
);

COMMENT ON TABLE app.script_shot IS '分镜表（场景并入本表，不再有独立 scene 库）';
COMMENT ON COLUMN app.script_shot.script_id IS '脚本编号｜引用｜引用 script';
COMMENT ON COLUMN app.script_shot.shot_no IS '镜号｜手工｜从 1 连续，与 script_id 组成主键';
COMMENT ON COLUMN app.script_shot.scene_name IS '场景名｜手工｜如 卧室梳妆台；必填';
COMMENT ON COLUMN app.script_shot.scene_desc IS '场景描述｜手工｜光线/时段/背景一段话；可空';
COMMENT ON COLUMN app.script_shot.duration IS '时长｜手工｜秒，>0 且 ≤5';
COMMENT ON COLUMN app.script_shot.shot_size IS '景别｜枚举｜特写 / 近景 / 中景 / 全景';
COMMENT ON COLUMN app.script_shot.camera IS '运镜｜枚举｜固定 / 推 / 拉 / 摇 / 跟';
COMMENT ON COLUMN app.script_shot.transition IS '转场｜枚举｜硬切 / 叠化 / 划像 / 闪白';
COMMENT ON COLUMN app.script_shot.visual_desc IS '画面描述｜手工｜这一镜里看到什么';
COMMENT ON COLUMN app.script_shot.action IS '动作｜手工｜人物动作，与运镜配合';
COMMENT ON COLUMN app.script_shot.voice_text_cn IS '口播中文母版｜手工｜必填';
COMMENT ON COLUMN app.script_shot.voice_text_local IS '口播本地语言｜手工｜按 lang_code 写，必填';
COMMENT ON COLUMN app.script_shot.sticker_text IS '贴纸文字｜手工｜1 个关键词，可空，不带价格';
COMMENT ON COLUMN app.script_shot.ref_need IS '参考需求｜手工｜需要哪张参考图或素材';
COMMENT ON COLUMN app.script_shot.sfx IS '音效｜手工｜该镜音效';
COMMENT ON COLUMN app.script_shot.post_intent IS '后期意图｜手工｜该镜后期要做什么';
COMMENT ON COLUMN app.script_shot.char_count IS '字数｜公式｜本地语言口播字符数';
COMMENT ON COLUMN app.script_shot.is_deleted IS '是否删除｜系统｜软删除标记，默认否';

CREATE INDEX idx_script_shot_alive ON app.script_shot (is_deleted) WHERE is_deleted = false;

-- 2.1) 重建 DROP TABLE 时被级联删掉的外部外键（这些表仍指向 app.script）
--      注：app.perf_daily.hook_type 上那条名为 fk_perf_daily_hook_type 的外键原本
--      指向 script(script_id)，属历史建模错误，本次不恢复；
--      app.render_job.preset_id 指向已删除的 script_preset，也不恢复（列保留为历史列）。
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='app.output'::regclass AND conname='fk_output_script_id') THEN
    ALTER TABLE app.output ADD CONSTRAINT fk_output_script_id
      FOREIGN KEY (script_id) REFERENCES app.script(script_id) ON UPDATE CASCADE ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='app.perf_daily'::regclass AND conname='fk_perf_daily_script_id') THEN
    ALTER TABLE app.perf_daily ADD CONSTRAINT fk_perf_daily_script_id
      FOREIGN KEY (script_id) REFERENCES app.script(script_id) ON UPDATE CASCADE ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='app.render_job'::regclass AND conname='fk_render_job_script_id') THEN
    ALTER TABLE app.render_job ADD CONSTRAINT fk_render_job_script_id
      FOREIGN KEY (script_id) REFERENCES app.script(script_id) ON UPDATE CASCADE ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='app.video_test_batch'::regclass AND conname='fk_video_test_batch_script_id') THEN
    ALTER TABLE app.video_test_batch ADD CONSTRAINT fk_video_test_batch_script_id
      FOREIGN KEY (script_id) REFERENCES app.script(script_id) ON UPDATE CASCADE ON DELETE RESTRICT;
  END IF;
END $$;

-- 3) glossary 术语表 · 5 列（旧 7 列 source_term/target_term/category_code/status 收敛）
CREATE TABLE app.glossary (
  term_id            varchar(64)  NOT NULL,
  term_cn            varchar(255) NOT NULL,
  lang_code          varchar(16)  NOT NULL,
  fixed_translation  varchar(255) NOT NULL,
  is_deleted         boolean      NOT NULL DEFAULT false,
  CONSTRAINT glossary_pkey PRIMARY KEY (term_id)
);

COMMENT ON TABLE app.glossary IS '术语表：中文词 → 指定语言的固定译法';
COMMENT ON COLUMN app.glossary.term_id IS '术语编号｜系统｜主键';
COMMENT ON COLUMN app.glossary.term_cn IS '中文术语｜手工｜需要固定译法的中文词';
COMMENT ON COLUMN app.glossary.lang_code IS '语言｜引用｜引用 lang';
COMMENT ON COLUMN app.glossary.fixed_translation IS '固定译法｜手工｜生成时必须照用，不得改写';
COMMENT ON COLUMN app.glossary.is_deleted IS '是否删除｜系统｜软删除标记，默认否';

CREATE INDEX idx_glossary_alive ON app.glossary (is_deleted) WHERE is_deleted = false;
CREATE INDEX idx_glossary_lang_code ON app.glossary (lang_code);

-- 4) 字典种子：国家/语言/BGM（脚本主表有必填的国家、语言、BGM，字典为空会导致无法建脚本）
--    国家用 ISO 两位码，语言用主流的 BCP-47 两位码；BGM 为内部曲库占位，可按实际替换。
INSERT INTO app.lang (lang_code, lang_name, char_limit, status, is_deleted) VALUES
  ('vi',  '越南语',   1200, '启用', false),
  ('th',  '泰语',     1200, '启用', false),
  ('id',  '印尼语',   1200, '启用', false),
  ('ms',  '马来语',   1200, '启用', false),
  ('en',  '英语',     1200, '启用', false),
  ('fil', '菲律宾语', 1200, '启用', false)
ON CONFLICT (lang_code) DO NOTHING;

INSERT INTO app.country (country_code, country_name, lang_code, voice_code, status, is_deleted) VALUES
  ('vn', '越南',   'vi',  NULL, '启用', false),
  ('th', '泰国',   'th',  NULL, '启用', false),
  ('id', '印尼',   'id',  NULL, '启用', false),
  ('my', '马来西亚','ms', NULL, '启用', false),
  ('ph', '菲律宾', 'fil', NULL, '启用', false),
  ('us', '美国',   'en',  NULL, '启用', false)
ON CONFLICT (country_code) DO NOTHING;

INSERT INTO app.bgm (bgm_id, name, mood, duration, license, license_expire, category_code, is_deleted) VALUES
  ('BGM-001', '轻奢节奏',    '轻奢', 45, '内部曲库（待补授权）', NULL, NULL, false),
  ('BGM-002', '温柔钢琴',    '温柔', 60, '内部曲库（待补授权）', NULL, NULL, false),
  ('BGM-003', '热带律动',    '热带', 40, '内部曲库（待补授权）', NULL, NULL, false),
  ('BGM-004', '都市电音',    '都市', 50, '内部曲库（待补授权）', NULL, NULL, false),
  ('BGM-005', '清新原声吉他','清新', 55, '内部曲库（待补授权）', NULL, NULL, false),
  ('BGM-006', '紧张鼓点',    '紧张', 35, '内部曲库（待补授权）', NULL, NULL, false)
ON CONFLICT (bgm_id) DO NOTHING;

COMMIT;
