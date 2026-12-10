/* eslint-disable */
/** auto generated, do not edit */
import { sql } from 'drizzle-orm';
import { bigint, boolean, date, foreignKey, index, integer, jsonb, numeric, pgTable, text, uniqueIndex, uuid, varchar, customType } from "drizzle-orm/pg-core"

export const customTimestamptz = customType<{
  data: Date;
  driverData: string;
  config: { precision?: number };
}>({
  dataType(config) {
    const precision = typeof config?.precision !== 'undefined'
      ? ` (${config.precision})`
      : '';
    return `timestamptz${precision}`;
  },
  toDriver(value: Date | string | number) {
    if (value == null) return value as any;
    if (typeof value === 'number') return new Date(value).toISOString();
    if (typeof value === 'string') return value;
    if (value instanceof Date) return value.toISOString();
    throw new Error('Invalid timestamp value');
  },
  fromDriver(value: string | Date): Date {
    if (value instanceof Date) return value;
    return new Date(value);
  },
});

export const userProfile = customType<{
  data: string;
  driverData: string;
}>({
  dataType() {
    return 'user_profile';
  },
  toDriver(value: string) {
    return sql`ROW(${value})::user_profile`;
  },
  fromDriver(value: string) {
    const [userId] = value.slice(1, -1).split(',');
    return userId.trim();
  },
});

export type FileAttachment = {
  bucket_id: string;
  file_path: string;
};

export const fileAttachment = customType<{
  data: FileAttachment;
  driverData: string;
}>({
  dataType() {
    return 'file_attachment';
  },
  toDriver(value: FileAttachment) {
    return sql`ROW(${value.bucket_id},${value.file_path})::file_attachment`;
  },
  fromDriver(value: string): FileAttachment {
    const [bucketId, filePath] = value.slice(1, -1).split(',');
    return { bucket_id: bucketId.trim(), file_path: filePath.trim() };
  },
});

export function escapeLiteral(str: string): string {
  return "'" + str.replace(/'/g, "''") + "'";
}

export const userProfileArray = customType<{
  data: string[];
  driverData: string;
}>({
  dataType() {
    return 'user_profile[]';
  },
  toDriver(value: string[]) {
    if (!value || value.length === 0) {
      return sql`'{}'::user_profile[]`;
    }
    const elements = value.map(id => `ROW(${escapeLiteral(id)})::user_profile`).join(',');
    return sql.raw(`ARRAY[${elements}]::user_profile[]`);
  },
  fromDriver(value: string): string[] {
    if (!value || value === '{}') return [];
    const inner = value.slice(1, -1);
    const matches = inner.match(/\([^)]*\)/g) || [];
    return matches.map(m => m.slice(1, -1).split(',')[0].trim());
  },
});

export const fileAttachmentArray = customType<{
  data: FileAttachment[];
  driverData: string;
}>({
  dataType() {
    return 'file_attachment[]';
  },
  toDriver(value: FileAttachment[]) {
    if (!value || value.length === 0) {
      return sql`'{}'::file_attachment[]`;
    }
    const elements = value.map(f =>
      `ROW(${escapeLiteral(f.bucket_id)},${escapeLiteral(f.file_path)})::file_attachment`
    ).join(',');
    return sql.raw(`ARRAY[${elements}]::file_attachment[]`);
  },
  fromDriver(value: string): FileAttachment[] {
    if (!value || value === '{}') return [];
    const inner = value.slice(1, -1);
    const matches = inner.match(/\([^)]*\)/g) || [];
    return matches.map(m => {
      const [bucketId, filePath] = m.slice(1, -1).split(',');
      return { bucket_id: bucketId.trim(), file_path: filePath.trim() };
    });
  },
});

export const agentRunSteps = pgTable("agent_run_steps", {
  id: uuid("id").primaryKey().defaultRandom(),
  runId: uuid("run_id").notNull(),
  stepNo: integer("step_no").notNull(),
  toolName: varchar("tool_name", { length: 64 }).notNull(),
  /**
   * @type { [key: string]: any }
   */
  toolParams: jsonb("tool_params").notNull().default('{}'),
  status: varchar("status", { length: 32 }).notNull().default('pending'),
  /**
   * @type { [key: string]: any }
   */
  result: jsonb("result"),
  errorMessage: text("error_message"),
  startedAt: customTimestamptz("started_at", { precision: 3 }),
  completedAt: customTimestamptz("completed_at", { precision: 3 }),
  latencyMs: integer("latency_ms"),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  index("idx_agent_run_steps_run_id").on(table.runId),
  uniqueIndex("idx_agent_run_steps_run_step").on(table.runId, table.stepNo),
  foreignKey({
    columns: [table.runId],
    foreignColumns: [agentRuns.id],
    name: "agent_run_steps_run_id_fkey",
  }).onDelete("cascade"),
]);

export const agentRuns = pgTable("agent_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  runNo: varchar("run_no", { length: 32 }).notNull().unique(),
  userInput: text("user_input").notNull(),
  intent: varchar("intent", { length: 64 }),
  /**
   * @type { productCode?: string, productName?: string, market?: string, targetCount?: number, resolution?: string, maxShots?: number, url?: string, templateKeys?: string[], characterId?: string }
   */
  slots: jsonb("slots").notNull().default('{}'),
  /**
   * @type { stepNo: number, toolName: string, toolParams: Record<string, any>, description: string, estimatedCost?: number, estimatedMinutes?: number }[]
   */
  steps: jsonb("steps").notNull().default('[]'),
  needConfirm: boolean("need_confirm").notNull().default(true),
  estimatedCost: numeric("estimated_cost").notNull().default('0'),
  estimatedMinutes: integer("estimated_minutes").notNull().default(0),
  /**
   * @type string[]
   */
  risks: jsonb("risks").notNull().default('[]'),
  status: varchar("status", { length: 32 }).notNull().default('planning'),
  /**
   * @type { type: string, title: string, url?: string, id?: string, meta?: Record<string, any> }[]
   */
  results: jsonb("results").notNull().default('[]'),
  errorMessage: text("error_message"),
  planHash: varchar("plan_hash", { length: 64 }),
  dryRun: boolean("dry_run").notNull().default(false),
  market: varchar("market", { length: 16 }),
  productCode: varchar("product_code", { length: 64 }),
  source: varchar("source", { length: 32 }).notNull().default('web'),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  uniqueIndex("agent_runs_run_no_key").on(table.runNo),
  // Complex index: CREATE INDEX idx_agent_runs_created_by ON agent_runs USING btree (((_created_by).user_id)),
  index("idx_agent_runs_status").on(table.status),
  index("idx_agent_runs_plan_hash").on(table.planHash),
]);

export const designPrinciples = pgTable("design_principles", {
  id: uuid("id").primaryKey().defaultRandom(),
  principleNo: integer("principle_no").notNull().unique(),
  keyName: varchar("key_name", { length: 100 }).notNull(),
  title: varchar("title", { length: 200 }).notNull(),
  description: text("description").notNull(),
  constraintRule: text("constraint_rule").notNull(),
  categoryScope: varchar("category_scope", { length: 100 }).notNull().default('all'),
  isEnabled: boolean("is_enabled").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  uniqueIndex("idx_dp_no").on(table.principleNo),
  index("idx_dp_enabled").on(table.isEnabled, table.sortOrder),
]);

export const productImageTemplateDefs = pgTable("product_image_template_defs", {
  id: uuid("id").primaryKey().defaultRandom(),
  category: varchar("category", { length: 100 }).notNull().default('general'),
  templateKey: varchar("template_key", { length: 100 }).notNull(),
  name: varchar("name", { length: 200 }).notNull(),
  purpose: text("purpose"),
  promptTemplate: text("prompt_template").notNull(),
  negativePrompt: text("negative_prompt"),
  aspectRatio: varchar("aspect_ratio", { length: 20 }).notNull().default('9:16'),
  refImageStrategy: varchar("ref_image_strategy", { length: 50 }).notNull().default('product_and_character'),
  stickerPosition: varchar("sticker_position", { length: 50 }).notNull().default('top-left'),
  sortOrder: integer("sort_order").notNull().default(0),
  isEnabled: boolean("is_enabled").notNull().default(true),
  version: integer("version").notNull().default(1),
  layoutType: varchar("layout_type", { length: 50 }).notNull().default('free'),
  /**
   * @type { name: string, x: number, y: number, width: number, height: number, type: string, contentHint: string }[]
   */
  layoutRegions: jsonb("layout_regions").notNull().default('[]'),
  /**
   * @type { name: string, x: number, y: number, width: number, height: number, maxChars: number, fontSize: string, align: string }[]
   */
  textZones: jsonb("text_zones").notNull().default('[]'),
  maxTitleChars: integer("max_title_chars").notNull().default(30),
  maxSubtitleChars: integer("max_subtitle_chars").notNull().default(60),
  sampleImageUrl: text("sample_image_url"),
  /**
   * @type { label: string, value: string }[]
   */
  sellingPoints: jsonb("selling_points").notNull().default('[]'),
  templateGroup: varchar("template_group", { length: 50 }).notNull().default('main_hero'),
  designPrincipleRefs: varchar("design_principle_refs", { length: 100 }).array().notNull().default([]),
  /**
   * @type { language: string, maxCharsPerLine: number, minFontSizeRatio: number, contrast: string, mixedLang: boolean }
   */
  textPolicy: jsonb("text_policy").notNull().default('{}'),
  /**
   * @type { variantKey: string, title: string, subtitle: string }[]
   */
  abVariants: jsonb("ab_variants").notNull().default('[]'),
  principleVersion: integer("principle_version").notNull().default(1),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  uniqueIndex("idx_pitd_category_key").on(table.category, table.templateKey),
  index("idx_pitd_category_enabled").on(table.category, table.isEnabled, table.sortOrder),
]);

export const flowRunShots = pgTable("flow_run_shots", {
  id: uuid("id").primaryKey().defaultRandom(),
  runId: uuid("run_id").notNull(),
  shotNo: varchar("shot_no", { length: 32 }).notNull(),
  status: varchar("status", { length: 32 }).notNull().default('pending'),
  videoTaskId: uuid("video_task_id"),
  prompt: text("prompt"),
  /**
   * @type { fileId?: string; localUrl?: string; category?: string; label?: string }[]
   */
  referenceImages: jsonb("reference_images").default('[]'),
  storyboardImageUrl: text("storyboard_image_url"),
  duration: varchar("duration", { length: 16 }),
  errorMessage: text("error_message"),
  startedAt: customTimestamptz("started_at", { precision: 6 }),
  completedAt: customTimestamptz("completed_at", { precision: 6 }),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  uniqueIndex("flow_run_shots_run_id_shot_no_key").on(table.runId, table.shotNo),
  index("idx_flow_run_shots_run_id").on(table.runId),
  index("idx_flow_run_shots_status").on(table.status),
  foreignKey({
    columns: [table.runId],
    foreignColumns: [flowRuns.id],
    name: "flow_run_shots_run_id_fkey",
  }).onDelete("cascade"),
]);

export const flowRuns = pgTable("flow_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  runNo: varchar("run_no", { length: 32 }).notNull(),
  scriptId: uuid("script_id").notNull(),
  productId: uuid("product_id"),
  characterId: uuid("character_id"),
  market: varchar("market", { length: 16 }).default('vn'),
  status: varchar("status", { length: 32 }).notNull().default('queued'),
  currentStage: varchar("current_stage", { length: 32 }).notNull().default('prompt_assembly'),
  stageProgress: numeric("stage_progress").default('0'),
  totalProgress: numeric("total_progress").default('0'),
  totalShots: integer("total_shots").default(0),
  completedShots: integer("completed_shots").default(0),
  failedShots: integer("failed_shots").default(0),
  shotOrder: jsonb("shot_order").default('[]'),
  resolution: varchar("resolution", { length: 16 }).default('720p'),
  aspectRatio: varchar("aspect_ratio", { length: 16 }).default('9:16'),
  duration: varchar("duration", { length: 16 }),
  stylePrompt: text("style_prompt"),
  autoGenerateTitle: boolean("auto_generate_title").default(true),
  finalVideoId: uuid("final_video_id"),
  paramsHash: varchar("params_hash", { length: 64 }),
  errorMessage: text("error_message"),
  scriptCode: varchar("script_code", { length: 64 }),
  scriptName: varchar("script_name", { length: 255 }),
  productCode: varchar("product_code", { length: 64 }),
  productName: varchar("product_name", { length: 255 }),
  characterName: varchar("character_name", { length: 255 }),
  bgmEnabled: boolean("bgm_enabled").notNull().default(false),
  subtitleEnabled: boolean("subtitle_enabled").notNull().default(true),
  /**
   * @type { string[] }
   */
  selectedShotNos: jsonb("selected_shot_nos").notNull().default('[]'),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  index("idx_flow_runs_status").on(table.status),
  index("idx_flow_runs_script_id").on(table.scriptId),
]);

export const hookTestReferenceImages = pgTable("hook_test_reference_images", {
  id: uuid("id").primaryKey().defaultRandom(),
  hookTestId: uuid("hook_test_id").notNull(),
  category: varchar("category", { length: 50 }).notNull(),
  imageUrl: text("image_url").notNull(),
  thumbnailUrl: text("thumbnail_url"),
  filePath: text("file_path"),
  bucketId: text("bucket_id"),
  displayOrder: integer("display_order").notNull().default(0),
  label: varchar("label", { length: 255 }),
  note: text("note"),
  source: varchar("source", { length: 50 }).notNull().default('manual'),
  sourceRef: varchar("source_ref", { length: 255 }),
  sourceType: varchar("source_type", { length: 30 }).notNull().default('upload'),
  sourceRefId: varchar("source_ref_id", { length: 100 }),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  index("idx_hook_test_refs_hook_test_id").on(table.hookTestId),
  index("idx_hook_test_refs_category").on(table.category),
  index("idx_hook_test_refs_order").on(table.displayOrder),
  index("idx_htri_source_type").on(table.sourceType),
  index("idx_htri_source_ref").on(table.sourceRefId),
  foreignKey({
    columns: [table.hookTestId],
    foreignColumns: [hookTests.id],
    name: "hook_test_reference_images_hook_test_id_fkey",
  }).onDelete("cascade"),
]);

export const finalVideoCoverFrames = pgTable("final_video_cover_frames", {
  id: uuid("id").primaryKey().defaultRandom(),
  finalVideoId: uuid("final_video_id").notNull(),
  frameIndex: integer("frame_index").notNull(),
  timestampMs: integer("timestamp_ms").notNull(),
  imageUrl: text("image_url").notNull(),
  filePath: text("file_path").notNull(),
  qualityScore: numeric("quality_score").notNull().default('0'),
  clarityScore: numeric("clarity_score").notNull().default('0'),
  compositionScore: numeric("composition_score").notNull().default('0'),
  isBlackFrame: boolean("is_black_frame").notNull().default(false),
  isBlurred: boolean("is_blurred").notNull().default(false),
  isOverexposed: boolean("is_overexposed").notNull().default(false),
  isUnderexposed: boolean("is_underexposed").notNull().default(false),
  hasSubtitleBlock: boolean("has_subtitle_block").notNull().default(false),
  isSelected: boolean("is_selected").notNull().default(false),
  rankNo: integer("rank_no").notNull().default(0),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  index("idx_fvcf_final_video_id").on(table.finalVideoId),
  index("idx_fvcf_selected").on(table.finalVideoId, table.isSelected),
  foreignKey({
    columns: [table.finalVideoId],
    foreignColumns: [finalVideos.id],
    name: "final_video_cover_frames_final_video_id_fkey",
  }).onDelete("cascade"),
]);

export const promptTemplates = pgTable("prompt_templates", {
  id: uuid("id").primaryKey().defaultRandom(),
  code: varchar("code", { length: 100 }).notNull(),
  scene: varchar("scene", { length: 50 }).notNull(),
  templateKey: varchar("template_key", { length: 50 }).notNull(),
  name: varchar("name", { length: 200 }).notNull(),
  promptTemplate: text("prompt_template").notNull(),
  negativePrompt: text("negative_prompt"),
  extraNegative: text("extra_negative"),
  market: varchar("market", { length: 20 }),
  isEnabled: boolean("is_enabled").notNull().default(true),
  version: integer("version").notNull().default(1),
  isBuiltin: boolean("is_builtin").notNull().default(false),
  category: varchar("category", { length: 100 }),
  productCode: varchar("product_code", { length: 100 }),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  uniqueIndex("idx_pt_scene_key_prod_cat_market").on(table.scene, table.templateKey, table.productCode, table.category, table.market),
  uniqueIndex("idx_pt_scene_key_prod_cat_global").on(table.scene, table.templateKey, table.productCode, table.category),
  uniqueIndex("idx_pt_scene_key_prod_market").on(table.scene, table.templateKey, table.productCode, table.market),
  uniqueIndex("idx_pt_scene_key_prod_global").on(table.scene, table.templateKey, table.productCode),
  uniqueIndex("idx_pt_scene_key_cat_market").on(table.scene, table.templateKey, table.category, table.market),
  uniqueIndex("idx_pt_scene_key_cat_global").on(table.scene, table.templateKey, table.category),
  uniqueIndex("idx_pt_scene_key_global_market").on(table.scene, table.templateKey, table.market),
  uniqueIndex("idx_pt_scene_key_global").on(table.scene, table.templateKey),
  index("idx_pt_category").on(table.category),
  index("idx_pt_product_code").on(table.productCode),
]);

export const productImageSetItems = pgTable("product_image_set_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  setId: uuid("set_id").notNull(),
  templateKey: varchar("template_key", { length: 50 }).notNull(),
  templateName: varchar("template_name", { length: 100 }).notNull(),
  prompt: text("prompt").notNull(),
  negativePrompt: text("negative_prompt"),
  status: varchar("status", { length: 30 }).notNull().default('queued'),
  resultUrl: text("result_url"),
  thumbnailUrl: text("thumbnail_url"),
  filePath: text("file_path"),
  thumbFilePath: text("thumb_file_path"),
  providerName: varchar("provider_name", { length: 100 }).notNull(),
  modelName: varchar("model_name", { length: 100 }).notNull(),
  pointsCharged: numeric("points_charged").notNull().default('0'),
  errorMessage: text("error_message"),
  latencyMs: integer("latency_ms"),
  completedAt: customTimestamptz("completed_at", { precision: 3 }),
  sellingTextVi: text("selling_text_vi"),
  referenceImageUrls: jsonb("reference_image_urls").notNull().default('[]'),
  sellingTextZh: text("selling_text_zh"),
  stickerPosition: varchar("sticker_position", { length: 30 }).default('top-left'),
  compositeResultUrl: text("composite_result_url"),
  compositeFilePath: text("composite_file_path"),
  retryCount: integer("retry_count").notNull().default(0),
  characterDescription: text("character_description"),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  index("idx_product_image_set_items_set_id").on(table.setId),
  index("idx_product_image_set_items_status").on(table.status),
  uniqueIndex("idx_product_image_set_items_set_template").on(table.setId, table.templateKey),
  foreignKey({
    columns: [table.setId],
    foreignColumns: [productImageSets.id],
    name: "product_image_set_items_set_id_fkey",
  }).onDelete("cascade"),
]);

export const productImageSets = pgTable("product_image_sets", {
  id: uuid("id").primaryKey().defaultRandom(),
  setNo: varchar("set_no", { length: 50 }).notNull().unique(),
  productCode: varchar("product_code", { length: 100 }).notNull(),
  productName: varchar("product_name", { length: 255 }).notNull(),
  market: varchar("market", { length: 20 }).notNull().default('vn'),
  characterId: uuid("character_id"),
  characterName: varchar("character_name", { length: 255 }),
  status: varchar("status", { length: 30 }).notNull().default('queued'),
  totalImages: integer("total_images").notNull().default(5),
  completedImages: integer("completed_images").notNull().default(0),
  estimatedPoints: numeric("estimated_points").notNull().default('0'),
  actualPoints: numeric("actual_points").notNull().default('0'),
  errorMessage: text("error_message"),
  completedAt: customTimestamptz("completed_at", { precision: 3 }),
  characterDescription: text("character_description"),
  characterReferenceImages: jsonb("character_reference_images").notNull().default('[]'),
  retryCount: integer("retry_count").notNull().default(0),
  sellingCopyGenerated: boolean("selling_copy_generated").notNull().default(false),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  uniqueIndex("idx_product_image_sets_set_no").on(table.setNo),
  index("idx_product_image_sets_product_code").on(table.productCode),
  index("idx_product_image_sets_status").on(table.status),
  index("idx_product_image_sets_created_at").on(table.createdAt),
]);

export const creativeTrackingRuns = pgTable("creative_tracking_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  runDate: date("run_date").notNull().unique(),
  status: varchar("status", { length: 32 }).notNull().default('running'),
  totalNewVideos: integer("total_new_videos").notNull().default(0),
  scriptsGenerated: integer("scripts_generated").notNull().default(0),
  /**
   * @type { [key: string]: { newVideos: number; scriptsGenerated: number; error?: string } }
   */
  creatorResults: jsonb("creator_results").notNull().default('{}'),
  errorMessage: text("error_message").notNull(),
  startedAt: customTimestamptz("started_at", { precision: 3 }),
  completedAt: customTimestamptz("completed_at", { precision: 3 }),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  uniqueIndex("idx_ctr_run_date").on(table.runDate),
  index("idx_ctr_status").on(table.status),
]);

export const creativeVideos = pgTable("creative_videos", {
  id: uuid("id").primaryKey().defaultRandom(),
  creatorId: uuid("creator_id"),
  platformVideoId: varchar("platform_video_id", { length: 255 }).notNull(),
  platform: varchar("platform", { length: 50 }).notNull().default('douyin'),
  title: varchar("title", { length: 500 }).notNull(),
  videoUrl: text("video_url").notNull(),
  videoFilePath: text("video_file_path").notNull(),
  contentType: varchar("content_type", { length: 50 }).notNull().default('video'),
  analysisStatus: varchar("analysis_status", { length: 32 }).notNull().default('pending'),
  scriptStatus: varchar("script_status", { length: 32 }).notNull().default('none'),
  asrText: text("asr_text").notNull(),
  isVisualOnly: boolean("is_visual_only").notNull().default(false),
  creativeSummary: text("creative_summary").notNull(),
  /**
   * @type { hookType?: string; overallStructure?: string; shotCount?: string; lensLanguage?: string; transitionStyle?: string; bgmStyle?: string; sellingPoints?: string[]; painPoints?: string[]; pacing?: string; keyMoments?: string[]; dialogueStyle?: string; callToAction?: string; shots?: any[]; fullNarration?: string; category?: string; targetMarket?: string; targetAudienceDesc?: string; usageScenario?: string }
   */
  analysisStructure: jsonb("analysis_structure").notNull().default('{}'),
  /**
   * @type { productId?: string; productCode?: string; productName?: string; category?: string; market?: string; thumbnail?: string; matchScore?: number; matchReasons?: string[] }[]
   */
  matchedProducts: jsonb("matched_products").notNull().default('[]'),
  generatedScriptIds: uuid("generated_script_ids").array().notNull().default([]),
  errorMessage: text("error_message").notNull(),
  retryCount: integer("retry_count").notNull().default(0),
  batchDate: date("batch_date"),
  duration: numeric("duration").notNull().default('0'),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  uniqueIndex("idx_cv_platform_video_id").on(table.platform, table.platformVideoId),
  index("idx_cv_analysis_status").on(table.analysisStatus),
  index("idx_cv_script_status").on(table.scriptStatus),
  index("idx_cv_creator_id").on(table.creatorId),
  index("idx_cv_batch_date").on(table.batchDate),
  foreignKey({
    columns: [table.creatorId],
    foreignColumns: [creatorAccounts.id],
    name: "creative_videos_creator_id_fkey",
  }).onDelete("set null"),
]);

export const creatorAccounts = pgTable("creator_accounts", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: varchar("name", { length: 255 }).notNull(),
  platform: varchar("platform", { length: 50 }).notNull().default('douyin'),
  profileUrl: text("profile_url").notNull(),
  accountType: varchar("account_type", { length: 50 }).notNull().default('other'),
  contentFocus: text("content_focus").notNull(),
  isEnabled: boolean("is_enabled").notNull().default(true),
  lastFetchedAt: customTimestamptz("last_fetched_at", { precision: 3 }),
  lastVideoCount: integer("last_video_count").notNull().default(0),
  priority: integer("priority").notNull().default(0),
  remark: text("remark").notNull(),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  index("idx_creator_accounts_platform").on(table.platform),
  index("idx_creator_accounts_is_enabled").on(table.isEnabled),
  index("idx_creator_accounts_priority").on(table.priority),
]);

export const systemSettings = pgTable("system_settings", {
  id: uuid("id").primaryKey().defaultRandom(),
  settingKey: varchar("setting_key", { length: 100 }).notNull().unique(),
  settingValue: text("setting_value").notNull(),
  valueType: varchar("value_type", { length: 20 }).notNull().default('string'),
  description: varchar("description", { length: 255 }),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  uniqueIndex("system_settings_setting_key_key").on(table.settingKey),
  index("idx_system_settings_key").on(table.settingKey),
]);

export const videoTestItems = pgTable("video_test_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  batchId: uuid("batch_id").notNull(),
  indexNo: integer("index_no").notNull(),
  productId: uuid("product_id"),
  productCode: varchar("product_code", { length: 50 }),
  productName: varchar("product_name", { length: 200 }),
  scriptId: uuid("script_id"),
  scriptCode: varchar("script_code", { length: 50 }),
  scriptSource: varchar("script_source", { length: 20 }).notNull().default('library'),
  scriptPrompt: text("script_prompt"),
  duration: varchar("duration", { length: 10 }),
  videoTaskId: uuid("video_task_id"),
  videoTaskNo: varchar("video_task_no", { length: 50 }),
  status: varchar("status", { length: 20 }).notNull().default('pending'),
  errorCategory: varchar("error_category", { length: 50 }),
  errorMessage: text("error_message"),
  submittedAt: customTimestamptz("submitted_at", { precision: 3 }),
  completedAt: customTimestamptz("completed_at", { precision: 3 }),
  durationMs: integer("duration_ms"),
  resultUrl: text("result_url"),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  index("idx_video_test_items_batch_id").on(table.batchId),
  index("idx_video_test_items_status").on(table.status),
  index("idx_video_test_items_video_task_id").on(table.videoTaskId),
  foreignKey({
    columns: [table.batchId],
    foreignColumns: [videoTestBatches.id],
    name: "video_test_items_batch_id_fkey",
  }).onDelete("cascade"),
]);

export const videoTestBatches = pgTable("video_test_batches", {
  id: uuid("id").primaryKey().defaultRandom(),
  batchName: varchar("batch_name", { length: 200 }).notNull(),
  targetProviderConfigId: uuid("target_provider_config_id").notNull(),
  targetModel: varchar("target_model", { length: 100 }).notNull(),
  totalCount: integer("total_count").notNull().default(0),
  status: varchar("status", { length: 20 }).notNull().default('pending'),
  resultSummary: jsonb("result_summary"),
  startedAt: customTimestamptz("started_at", { precision: 3 }),
  completedAt: customTimestamptz("completed_at", { precision: 3 }),
  market: varchar("market", { length: 20 }).notNull().default('vn'),
  duration: varchar("duration", { length: 10 }).notNull().default('4s'),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  index("idx_video_test_batches_status").on(table.status),
  index("idx_video_test_batches_created_at").on(table.createdAt),
  index("idx_video_test_batches_target_model").on(table.targetModel),
]);

export const costBudgets = pgTable("cost_budgets", {
  id: uuid("id").primaryKey().defaultRandom(),
  month: varchar("month", { length: 7 }).notNull().unique(),
  budgetAmount: numeric("budget_amount").notNull().default('0'),
  warningThreshold: numeric("warning_threshold").notNull().default('80'),
  enabled: boolean("enabled").notNull().default(true),
  remark: varchar("remark", { length: 500 }),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  uniqueIndex("idx_cost_budgets_month_unique").on(table.month),
  index("idx_cost_budgets_enabled").on(table.enabled),
  index("idx_cost_budgets_created_at").on(table.createdAt),
]);

export const costLogs = pgTable("cost_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  taskType: varchar("task_type", { length: 50 }).notNull(),
  capability: varchar("capability", { length: 30 }).notNull(),
  providerId: uuid("provider_id"),
  providerName: varchar("provider_name", { length: 100 }),
  model: varchar("model", { length: 100 }),
  refType: varchar("ref_type", { length: 30 }),
  refId: varchar("ref_id", { length: 100 }),
  inputTokens: integer("input_tokens").notNull().default(0),
  outputTokens: integer("output_tokens").notNull().default(0),
  quantity: integer("quantity").notNull().default(0),
  points: numeric("points").notNull().default('0'),
  status: varchar("status", { length: 20 }).notNull().default('success'),
  errorMessage: text("error_message"),
  recordType: varchar("record_type", { length: 20 }).notNull().default('estimated'),
  rawCredits: text("raw_credits"),
  rawAmount: numeric("raw_amount"),
  currency: varchar("currency", { length: 10 }).default('CNY'),
  /**
   * 服务商回执快照JSON
   */
  rawReceipt: jsonb("raw_receipt"),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  index("idx_cost_logs_task_type").on(table.taskType),
  index("idx_cost_logs_created_at").on(table.createdAt),
  index("idx_cost_logs_provider").on(table.providerId),
  index("idx_cost_logs_status").on(table.status),
  index("idx_cost_logs_ref").on(table.refType, table.refId),
  index("idx_cost_logs_record_type").on(table.recordType),
  uniqueIndex("idx_cost_logs_unique_ref_record").on(table.refType, table.refId, table.recordType, table.status),
  foreignKey({
    columns: [table.providerId],
    foreignColumns: [apiConfigs.id],
    name: "fk_cost_logs_provider",
  }).onDelete("set null"),
]);

export const customModels = pgTable("custom_models", {
  id: uuid("id").primaryKey().defaultRandom(),
  configId: uuid("config_id").notNull(),
  modelId: varchar("model_id", { length: 200 }).notNull(),
  capabilityTypes: varchar("capability_types", { length: 50 }).array().notNull().default([]),
  status: varchar("status", { length: 20 }).notNull().default('active'),
  vendor: varchar("vendor", { length: 100 }),
  billingUnit: varchar("billing_unit", { length: 50 }),
  lastSyncedAt: customTimestamptz("last_synced_at", { precision: 3 }),
  billingRate: numeric("billing_rate").notNull().default('1'),
  currency: varchar("currency", { length: 10 }).default('POINTS'),
  inputPrice: numeric("input_price"),
  outputPrice: numeric("output_price"),
  displayName: varchar("display_name", { length: 200 }),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  uniqueIndex("idx_custom_models_config_model").on(table.configId, table.modelId),
  index("idx_custom_models_config_status").on(table.configId, table.status),
  foreignKey({
    columns: [table.configId],
    foreignColumns: [apiConfigs.id],
    name: "custom_models_config_id_fkey",
  }).onDelete("cascade"),
]);

export const authzRolePermissions = pgTable("authz_role_permissions", {
  id: uuid("id").primaryKey().defaultRandom(),
  roleKey: varchar("role_key", { length: 100 }).notNull(),
  permissionId: uuid("permission_id").notNull(),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 6 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by"),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 6 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by"),
}, (table) => [
  uniqueIndex("authz_role_permissions_role_key_permission_id_key").on(table.roleKey, table.permissionId),
  foreignKey({
    columns: [table.permissionId],
    foreignColumns: [authzPermissions.id],
    name: "authz_role_permissions_permission_id_fkey",
  }).onDelete("cascade"),
]);

export const authzPermissions = pgTable("authz_permissions", {
  id: uuid("id").primaryKey().defaultRandom(),
  action: varchar("action", { length: 100 }).notNull(),
  subject: varchar("subject", { length: 100 }).notNull(),
  description: text("description"),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 6 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by"),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 6 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by"),
}, (table) => [
  uniqueIndex("authz_permissions_action_subject_key").on(table.action, table.subject),
]);

export const hookVariants = pgTable("hook_variants", {
  id: uuid("id").primaryKey().defaultRandom(),
  hookTestId: uuid("hook_test_id").notNull(),
  rank: integer("rank").notNull().default(0),
  hookText: text("hook_text").notNull(),
  visualDescription: text("visual_description").notNull(),
  dialogue: text("dialogue").notNull(),
  score: integer("score").notNull().default(0),
  reasoning: text("reasoning").notNull(),
  imageUrl: text("image_url").notNull(),
  imageModel: varchar("image_model", { length: 255 }).notNull(),
  videoTaskId: uuid("video_task_id"),
  videoUrl: text("video_url").notNull(),
  issues: text("issues").notNull(),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  index("idx_hook_variants_hook_test_id").on(table.hookTestId),
  index("idx_hook_variants_rank").on(table.rank),
  index("idx_hook_variants_video_task_id").on(table.videoTaskId),
  foreignKey({
    columns: [table.hookTestId],
    foreignColumns: [hookTests.id],
    name: "hook_variants_hook_test_id_fkey",
  }).onDelete("cascade"),
  foreignKey({
    columns: [table.videoTaskId],
    foreignColumns: [videoTasks.id],
    name: "fk_hook_variants_video_task_id",
  }).onDelete("set null"),
]);

export const hookTestSteps = pgTable("hook_test_steps", {
  id: uuid("id").primaryKey().defaultRandom(),
  hookTestId: uuid("hook_test_id").notNull(),
  stepNo: integer("step_no").notNull(),
  stage: varchar("stage", { length: 30 }).notNull(),
  modelProvider: varchar("model_provider", { length: 50 }).notNull(),
  modelName: varchar("model_name", { length: 255 }).notNull(),
  prompt: text("prompt").notNull(),
  response: text("response").notNull(),
  score: integer("score"),
  status: varchar("status", { length: 20 }).notNull().default('pending'),
  latencyMs: integer("latency_ms").notNull().default(0),
  errorMessage: text("error_message").notNull(),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  index("idx_hook_test_steps_hook_test_id").on(table.hookTestId),
  index("idx_hook_test_steps_stage").on(table.stage),
  index("idx_hook_test_steps_status").on(table.status),
  foreignKey({
    columns: [table.hookTestId],
    foreignColumns: [hookTests.id],
    name: "hook_test_steps_hook_test_id_fkey",
  }).onDelete("cascade"),
]);

export const hookTests = pgTable("hook_tests", {
  id: uuid("id").primaryKey().defaultRandom(),
  productCode: varchar("product_code", { length: 100 }),
  productName: varchar("product_name", { length: 255 }).notNull(),
  market: varchar("market", { length: 50 }).notNull(),
  hookType: varchar("hook_type", { length: 50 }).notNull(),
  variantsCount: integer("variants_count").notNull().default(3),
  clipDuration: varchar("clip_duration", { length: 20 }).notNull().default('3s'),
  autoGenerateImage: boolean("auto_generate_image").notNull().default(true),
  autoGenerateVideo: boolean("auto_generate_video").notNull().default(false),
  status: varchar("status", { length: 50 }).notNull().default('pending'),
  currentRound: integer("current_round").notNull().default(0),
  maxRounds: integer("max_rounds").notNull().default(3),
  /**
   * @type { [metric: string]: number }
   */
  finalScores: jsonb("final_scores").notNull().default('{}'),
  errorMessage: text("error_message").notNull(),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  index("idx_hook_tests_product_code").on(table.productCode),
  index("idx_hook_tests_created_at").on(table.createdAt),
  index("idx_hook_tests_status").on(table.status),
  index("idx_hook_tests_market").on(table.market),
  foreignKey({
    columns: [table.productCode],
    foreignColumns: [products.code],
    name: "fk_hook_tests_product_code",
  }).onDelete("set null"),
]);

export const viralRecreationTasks = pgTable("viral_recreation_tasks", {
  id: uuid("id").primaryKey().defaultRandom(),
  status: varchar("status", { length: 20 }).notNull().default('pending'),
  currentStage: varchar("current_stage", { length: 30 }).notNull().default('uploading'),
  stageProgress: integer("stage_progress").notNull().default(0),
  errorMessage: text("error_message").notNull(),
  videoUrl: text("video_url").notNull(),
  videoFilePath: text("video_file_path").notNull(),
  referenceVideoUrl: text("reference_video_url").notNull(),
  asrText: text("asr_text").notNull(),
  /**
   * @type { hookType: string; overallStructure: string; shotCount: string; lensLanguage: string; transitionStyle: string; bgmStyle: string; sellingPoints: string[]; painPoints: string[]; pacing: string; keyMoments: string[]; dialogueStyle: string; callToAction: string; shots: object[]; fullNarration: string; category: string; targetMarket: string; targetAudienceDesc: string; usageScenario: string; narrationOriginal: string; narrationChinese: string; asrResult: object }
   */
  analysisStructure: jsonb("analysis_structure").notNull().default('{}'),
  /**
   * @type { productId: string; productCode: string; productName: string; category: string; market: string; thumbnail: string; matchScore: number; matchReasons: object }[]
   */
  matchedProducts: jsonb("matched_products").notNull().default('[]'),
  /**
   * @type { productId: string; productCode: string; productName: string; script: object }[]
   */
  generatedScripts: jsonb("generated_scripts").notNull().default('[]'),
  selectedProductIds: varchar("selected_product_ids", { length: 100 }).array().notNull().default([]),
  duration: numeric("duration").notNull().default('0'),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  index("idx_viral_recreation_tasks_status").on(table.status),
  index("idx_viral_recreation_tasks_created_at").on(table.createdAt),
  // Complex index: CREATE INDEX idx_viral_recreation_tasks_created_by_user_id ON viral_recreation_tasks USING btree (((_created_by).user_id)),
]);

export const finalVideos = pgTable("final_videos", {
  id: uuid("id").primaryKey().defaultRandom(),
  taskNo: varchar("task_no", { length: 50 }).notNull().unique(),
  productCode: varchar("product_code", { length: 100 }),
  productName: varchar("product_name", { length: 255 }).notNull(),
  scriptCode: varchar("script_code", { length: 100 }),
  scriptName: varchar("script_name", { length: 255 }).notNull(),
  characterId: uuid("character_id"),
  characterName: varchar("character_name", { length: 255 }).notNull(),
  status: varchar("status", { length: 20 }).notNull().default('queued'),
  progress: integer("progress").notNull().default(0),
  totalShots: integer("total_shots").notNull().default(0),
  resolution: varchar("resolution", { length: 20 }).notNull().default('720p'),
  aspectRatio: varchar("aspect_ratio", { length: 20 }).notNull().default('9:16'),
  duration: varchar("duration", { length: 20 }).notNull(),
  fileSize: bigint("file_size", { mode: 'number' }).notNull().default(0),
  resultUrl: text("result_url").notNull(),
  thumbnailUrl: text("thumbnail_url").notNull(),
  showChineseSubtitle: boolean("show_chinese_subtitle").notNull().default(false),
  bgmEnabled: boolean("bgm_enabled").notNull().default(false),
  bgmUrl: text("bgm_url").notNull(),
  transitionStyle: varchar("transition_style", { length: 50 }).notNull().default('none'),
  errorMessage: text("error_message").notNull(),
  /**
   * @type { passed: boolean; missingShots: string[]; missingAudio: string[]; warnings: string[] }
   */
  precheckDetail: jsonb("precheck_detail").notNull().default('{}'),
  /**
   * @type { shotNo: string; videoTaskId: string; videoUrl: string; audioUrl: string; subtitle: string; duration: string; status: string }[]
   */
  shotMaterials: jsonb("shot_materials").notNull().default('[]'),
  completedAt: customTimestamptz("completed_at", { precision: 3 }),
  bgmTrackId: varchar("bgm_track_id", { length: 50 }),
  bgmVolume: numeric("bgm_volume").default('0.30'),
  bgmDucking: boolean("bgm_ducking").default(false),
  subtitleStyle: varchar("subtitle_style", { length: 30 }).default('simple'),
  shotOrder: text("shot_order"),
  subtitleAnimation: varchar("subtitle_animation", { length: 20 }).notNull().default('fade'),
  enableKenBurns: boolean("enable_ken_burns").notNull().default(false),
  colorPreset: varchar("color_preset", { length: 20 }).notNull().default('vivid'),
  showStickers: boolean("show_stickers").notNull().default(true),
  showProgressBar: boolean("show_progress_bar").notNull().default(false),
  showBrandWatermark: boolean("show_brand_watermark").notNull().default(false),
  crf: integer("crf").notNull().default(18),
  market: varchar("market", { length: 10 }).notNull().default('vn'),
  ttsVoiceId: varchar("tts_voice_id", { length: 100 }),
  subtitlePosition: varchar("subtitle_position", { length: 20 }).notNull().default('bottom'),
  subtitleHighlightColor: varchar("subtitle_highlight_color", { length: 20 }).notNull().default('gold'),
  coverType: varchar("cover_type", { length: 20 }).notNull().default('auto'),
  coverCustomUrl: text("cover_custom_url").notNull(),
  coverAiText: text("cover_ai_text").notNull(),
  presetName: varchar("preset_name", { length: 30 }).notNull(),
  publishTitle: varchar("publish_title", { length: 255 }).notNull(),
  publishCaption: text("publish_caption").notNull(),
  /**
   * @type { string[] }
   */
  publishHashtags: jsonb("publish_hashtags").notNull().default('[]'),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  uniqueIndex("final_videos_task_no_key").on(table.taskNo),
  index("idx_final_videos_status").on(table.status),
  index("idx_final_videos_product_code").on(table.productCode),
  index("idx_final_videos_script_code").on(table.scriptCode),
  index("idx_final_videos_created_at").on(table.createdAt),
  index("idx_final_videos_character_id").on(table.characterId),
  // Complex index: CREATE INDEX idx_final_videos_created_by_user_id ON final_videos USING btree (((_created_by).user_id)),
  foreignKey({
    columns: [table.scriptCode],
    foreignColumns: [scripts.code],
    name: "fk_final_videos_script",
  }).onDelete("set null"),
  foreignKey({
    columns: [table.characterId],
    foreignColumns: [characters.id],
    name: "fk_final_videos_character",
  }).onDelete("set null"),
  foreignKey({
    columns: [table.productCode],
    foreignColumns: [products.code],
    name: "fk_final_videos_product_code",
  }).onDelete("set null"),
]);

export const consistencyChecks = pgTable("consistency_checks", {
  id: uuid("id").primaryKey().defaultRandom(),
  scriptId: uuid("script_id"),
  productCode: varchar("product_code", { length: 100 }),
  characterId: uuid("character_id"),
  overallScore: integer("overall_score").notNull().default(0),
  characterConsistencyScore: integer("character_consistency_score").notNull().default(0),
  productConsistencyScore: integer("product_consistency_score").notNull().default(0),
  scriptAlignmentScore: integer("script_alignment_score").notNull().default(0),
  imageQualityScore: integer("image_quality_score").notNull().default(0),
  status: varchar("status", { length: 20 }).notNull().default('pending'),
  model: varchar("model", { length: 255 }).notNull(),
  errorMessage: text("error_message").notNull(),
  /**
   * @type { shotResults: object[]; overallIssues: { severity: string; description: string; suggestion: string }[]; canSubmit: boolean; warningsToConfirm: string[] }
   */
  detail: jsonb("detail").notNull().default('{}'),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  index("idx_consistency_checks_script_id").on(table.scriptId),
  index("idx_consistency_checks_product_code").on(table.productCode),
  index("idx_consistency_checks_status").on(table.status),
  index("idx_consistency_checks_character_id").on(table.characterId),
  foreignKey({
    columns: [table.characterId],
    foreignColumns: [characters.id],
    name: "fk_consistency_checks_character",
  }).onDelete("set null"),
  foreignKey({
    columns: [table.productCode],
    foreignColumns: [products.code],
    name: "fk_consistency_checks_product",
  }).onDelete("set null"),
  foreignKey({
    columns: [table.scriptId],
    foreignColumns: [scripts.id],
    name: "fk_consistency_checks_script",
  }).onDelete("set null"),
]);

export const taskBindings = pgTable("task_bindings", {
  id: uuid("id").primaryKey().defaultRandom(),
  taskType: varchar("task_type", { length: 50 }).notNull().unique(),
  primaryProviderId: uuid("primary_provider_id"),
  primaryModel: varchar("primary_model", { length: 255 }).notNull(),
  /**
   * @type { providerId: string; model: string; priority: number }[]
   */
  fallbackProviders: jsonb("fallback_providers").notNull().default('[]'),
  isEnabled: boolean("is_enabled").notNull().default(true),
  isDeprecated: boolean("is_deprecated").notNull().default(false),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  uniqueIndex("task_bindings_task_type_key").on(table.taskType),
  index("idx_task_bindings_task_type").on(table.taskType),
  index("idx_task_bindings_primary_provider_id").on(table.primaryProviderId),
  foreignKey({
    columns: [table.primaryProviderId],
    foreignColumns: [apiConfigs.id],
    name: "fk_task_bindings_primary_provider",
  }).onDelete("set null"),
]);

export const videoTasks = pgTable("video_tasks", {
  id: uuid("id").primaryKey().defaultRandom(),
  taskNo: varchar("task_no", { length: 50 }).notNull().unique(),
  taskType: varchar("task_type", { length: 20 }).notNull().default('video'),
  status: varchar("status", { length: 20 }).notNull().default('queued'),
  provider: varchar("provider", { length: 20 }).notNull().default('provider_a'),
  model: varchar("model", { length: 100 }).notNull(),
  providerTaskId: varchar("provider_task_id", { length: 100 }).notNull(),
  productCode: varchar("product_code", { length: 100 }),
  productName: varchar("product_name", { length: 255 }).notNull(),
  scriptCode: varchar("script_code", { length: 100 }),
  scriptName: varchar("script_name", { length: 255 }).notNull(),
  characterId: uuid("character_id"),
  characterName: varchar("character_name", { length: 255 }).notNull(),
  prompt: text("prompt").notNull(),
  /**
   * @type { fileId: string; localUrl: string }[]
   */
  referenceImages: jsonb("reference_images").notNull().default('[]'),
  /**
   * @type { string[] }
   */
  referenceVideos: jsonb("reference_videos").notNull().default('[]'),
  duration: varchar("duration", { length: 20 }).notNull(),
  resolution: varchar("resolution", { length: 20 }).notNull(),
  aspectRatio: varchar("aspect_ratio", { length: 20 }).notNull(),
  estimatedPoints: integer("estimated_points").notNull().default(0),
  pointsCharged: integer("points_charged").notNull().default(0),
  resultUrl: text("result_url").notNull(),
  thumbnailUrl: text("thumbnail_url").notNull(),
  errorMessage: text("error_message").notNull(),
  completedAt: customTimestamptz("completed_at", { precision: 3 }),
  shotNo: varchar("shot_no", { length: 20 }).notNull(),
  storyboardImageUrl: text("storyboard_image_url").notNull(),
  market: varchar("market", { length: 10 }).notNull().default('vn'),
  providerConfigId: uuid("provider_config_id"),
  source: varchar("source", { length: 20 }).notNull().default('production'),
  aiTaskType: varchar("ai_task_type", { length: 50 }).notNull().default('video_generation'),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  uniqueIndex("video_tasks_task_no_key").on(table.taskNo),
  index("idx_video_tasks_status").on(table.status),
  index("idx_video_tasks_task_no").on(table.taskNo),
  index("idx_video_tasks_product_code").on(table.productCode),
  index("idx_video_tasks_created_at").on(table.createdAt),
  index("idx_video_tasks_script_code").on(table.scriptCode),
  // Complex index: CREATE INDEX idx_video_tasks_created_by_user_id ON video_tasks USING btree (((_created_by).user_id)),
  index("idx_video_tasks_character_id").on(table.characterId),
  index("idx_video_tasks_provider_config_id").on(table.providerConfigId),
  index("idx_video_tasks_source").on(table.source),
  index("idx_video_tasks_ai_task_type").on(table.aiTaskType),
  foreignKey({
    columns: [table.productCode],
    foreignColumns: [products.code],
    name: "fk_video_tasks_product",
  }).onDelete("set null"),
  foreignKey({
    columns: [table.providerConfigId],
    foreignColumns: [apiConfigs.id],
    name: "fk_video_tasks_provider_config",
  }).onDelete("set null"),
  foreignKey({
    columns: [table.scriptCode],
    foreignColumns: [scripts.code],
    name: "fk_video_tasks_script",
  }).onDelete("set null"),
  foreignKey({
    columns: [table.characterId],
    foreignColumns: [characters.id],
    name: "fk_video_tasks_character",
  }).onDelete("set null"),
]);

export const operationLogs = pgTable("operation_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  module: varchar("module", { length: 50 }).notNull(),
  action: varchar("action", { length: 50 }).notNull(),
  targetType: varchar("target_type", { length: 50 }).notNull(),
  targetCode: varchar("target_code", { length: 100 }).notNull(),
  targetName: varchar("target_name", { length: 255 }).notNull(),
  detail: text("detail").notNull(),
  status: varchar("status", { length: 20 }).notNull().default('success'),
  errorMessage: text("error_message").notNull(),
  operator: userProfile("operator"),
  operatorName: varchar("operator_name", { length: 100 }).notNull(),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  index("idx_operation_logs_created_at").on(table.createdAt),
  index("idx_operation_logs_module").on(table.module),
  index("idx_operation_logs_action").on(table.action),
  index("idx_operation_logs_status").on(table.status),
  index("idx_operation_logs_target_code").on(table.targetCode),
  index("idx_operation_logs_target_name").on(table.targetName),
]);

export const categories = pgTable("categories", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: varchar("name", { length: 100 }).notNull().unique(),
  isBuiltin: boolean("is_builtin").notNull().default(false),
  description: text("description"),
  keywords: varchar("keywords", { length: 255 }).array().notNull().default([]),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  uniqueIndex("categories_name_key").on(table.name),
]);

export const apiConfigs = pgTable("api_configs", {
  id: uuid("id").primaryKey().defaultRandom(),
  platform: varchar("platform", { length: 255 }).notNull(),
  purpose: text("purpose").notNull(),
  apiKey: varchar("api_key", { length: 500 }).notNull(),
  status: varchar("status", { length: 50 }).notNull().default('unconfigured'),
  monthlyUsage: varchar("monthly_usage", { length: 100 }).notNull(),
  providerType: varchar("provider_type", { length: 20 }).notNull().default('b'),
  baseUrl: varchar("base_url", { length: 500 }).notNull(),
  maskedKey: varchar("masked_key", { length: 100 }).notNull(),
  capabilityTypes: varchar("capability_types", { length: 100 }).array().notNull().default([]),
  authType: varchar("auth_type", { length: 20 }).notNull().default('bearer'),
  authHeaderName: varchar("auth_header_name", { length: 50 }).notNull(),
  chatEndpoint: varchar("chat_endpoint", { length: 200 }).notNull().default('/chat/completions'),
  imageEndpoint: varchar("image_endpoint", { length: 200 }).notNull().default('/images/generations'),
  visionEndpoint: varchar("vision_endpoint", { length: 200 }).notNull().default('/chat/completions'),
  videoEndpoint: varchar("video_endpoint", { length: 200 }).notNull().default('/generations'),
  modelsEndpoint: varchar("models_endpoint", { length: 200 }).notNull().default('/models'),
  modelSource: varchar("model_source", { length: 20 }).notNull().default('auto'),
  /**
   * @type { modelId: string; capability: string; vendor?: string; billingUnit?: string }[]
   */
  customModels: jsonb("custom_models").notNull().default('[]'),
  priority: integer("priority").notNull().default(0),
  isEnabled: boolean("is_enabled").notNull().default(true),
  isBuiltin: boolean("is_builtin").notNull().default(false),
  remark: text("remark").notNull(),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
});

export const skills = pgTable("skills", {
  id: uuid("id").primaryKey().defaultRandom(),
  seqNo: integer("seq_no").notNull(),
  name: varchar("name", { length: 255 }).notNull(),
  stage: varchar("stage", { length: 255 }).notNull(),
  description: text("description").notNull(),
  selectedModel: varchar("selected_model", { length: 255 }).notNull(),
  /**
   * @type { string[] }
   */
  modelOptions: jsonb("model_options").notNull().default('[]'),
  status: varchar("status", { length: 50 }).notNull().default('pending'),
  taskType: varchar("task_type", { length: 50 }),
  skillType: varchar("skill_type", { length: 50 }),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
});

export const errors = pgTable("errors", {
  id: uuid("id").primaryKey().defaultRandom(),
  code: varchar("code", { length: 50 }).notNull().unique(),
  type: varchar("type", { length: 50 }).notNull(),
  description: text("description").notNull(),
  relatedProduct: varchar("related_product", { length: 100 }).notNull(),
  occurrenceCount: integer("occurrence_count").notNull().default(0),
  scope: varchar("scope", { length: 50 }).notNull().default('global'),
  taskType: varchar("task_type", { length: 100 }),
  providerName: varchar("provider_name", { length: 100 }),
  modelName: varchar("model_name", { length: 100 }),
  stage: varchar("stage", { length: 100 }),
  errorCode: varchar("error_code", { length: 100 }),
  requestSnapshot: text("request_snapshot"),
  resolved: boolean("resolved").notNull().default(false),
  resolvedNote: text("resolved_note"),
  resolvedAt: customTimestamptz("resolved_at", { precision: 3 }),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  uniqueIndex("errors_code_key").on(table.code),
  index("idx_errors_task_type_model").on(table.taskType, table.modelName),
  index("idx_errors_resolved").on(table.resolved),
]);

export const scripts = pgTable("scripts", {
  id: uuid("id").primaryKey().defaultRandom(),
  code: varchar("code", { length: 100 }).notNull().unique(),
  source: varchar("source", { length: 50 }).notNull(),
  category: varchar("category", { length: 100 }).notNull(),
  market: varchar("market", { length: 50 }).notNull(),
  duration: varchar("duration", { length: 50 }).notNull(),
  hookType: varchar("hook_type", { length: 100 }).notNull(),
  quality: varchar("quality", { length: 20 }).notNull().default('普通'),
  /**
   * @type { hookType: string; overallStructure: string; shotCount: string; lensLanguage: string; transitionStyle: string; bgmStyle: string }
   */
  masterStructure: jsonb("master_structure").notNull().default('{}'),
  /**
   * @type { narrationLanguage: string; characterSetting: string; sceneStyle: string; voiceTimbre: string; subtitleStyle: string; speechRate: string }
   */
  localization: jsonb("localization").notNull().default('{}'),
  beforeAfter: text("before_after").notNull(),
  /**
   * @type { shotNo: string; duration: string; shotType: string; description: string; dialogueOriginal: string; dialogueChinese: string; subtitle: string; imageUrl: string; imageModel: string; imageError: string }[]
   */
  shots: jsonb("shots").notNull().default('[]'),
  fullNarration: text("full_narration").notNull(),
  /**
   * @type { string[] }
   */
  negativePrompts: jsonb("negative_prompts").notNull().default('[]'),
  relatedProductCode: varchar("related_product_code", { length: 100 }),
  referenceVideo: text("reference_video").notNull(),
  referenceVideoUrl: text("reference_video_url").notNull(),
  characterId: uuid("character_id"),
  characterName: varchar("character_name", { length: 255 }).notNull(),
  title: varchar("title", { length: 255 }).notNull(),
  description: text("description").notNull(),
  status: varchar("status", { length: 50 }).notNull().default('completed'),
  callToAction: text("call_to_action").notNull(),
  /**
   * @type { priceSticker?: { text: string; position: string }; badges?: { text: string; position: string; startFrame: number; durationFrames: number }[]; bubbles?: { text: string; position: string; startFrame: number; durationFrames: number }[] }
   */
  stickerConfig: jsonb("sticker_config").notNull().default('{}'),
  storyboardGenStatus: varchar("storyboard_gen_status", { length: 32 }).notNull().default('idle'),
  storyboardGenError: text("storyboard_gen_error"),
  storyboardGenStartedAt: customTimestamptz("storyboard_gen_started_at", { precision: 6 }),
  storyboardGenCompletedAt: customTimestamptz("storyboard_gen_completed_at", { precision: 6 }),
  /**
   * @type { mainCategory: string; fitCategories: string[]; fitDescription: string }
   */
  categoryFit: jsonb("category_fit").notNull().default('{}'),
  parentScriptId: uuid("parent_script_id"),
  variantNo: integer("variant_no"),
  fissionWarnings: jsonb("fission_warnings").notNull().default('[]'),
  publishTitle: varchar("publish_title", { length: 255 }).notNull(),
  publishCaption: text("publish_caption").notNull(),
  /**
   * @type { string[] }
   */
  publishHashtags: jsonb("publish_hashtags").notNull().default('[]'),
  publishGenStatus: varchar("publish_gen_status", { length: 20 }).notNull().default('idle'),
  publishGenError: text("publish_gen_error").notNull(),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  uniqueIndex("scripts_code_key").on(table.code),
  index("idx_scripts_market").on(table.market),
  index("idx_scripts_category").on(table.category),
  index("idx_scripts_source").on(table.source),
  index("idx_scripts_status").on(table.status),
  index("idx_scripts_related_product_code").on(table.relatedProductCode),
  index("idx_scripts_created_at").on(table.createdAt),
  index("idx_scripts_storyboard_gen_status").on(table.storyboardGenStatus),
  // Complex index: CREATE UNIQUE INDEX idx_scripts_external_code_unique ON scripts USING btree (((localization ->> 'externalCode'::text))) WHERE (((localization ->> 'externalCode'::text) IS NOT NULL) AND ((localization ->> 'externalCode'::text) <> ''::text)),
  index("idx_scripts_parent_script_id").on(table.parentScriptId),
  index("idx_scripts_fission_status").on(table.status),
  foreignKey({
    columns: [table.relatedProductCode],
    foreignColumns: [products.code],
    name: "fk_scripts_related_product",
  }).onDelete("set null"),
  foreignKey({
    columns: [table.characterId],
    foreignColumns: [characters.id],
    name: "fk_scripts_character",
  }).onDelete("set null"),
]);

export const characters = pgTable("characters", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: varchar("name", { length: 255 }).notNull(),
  description: text("description").notNull(),
  avatar: varchar("avatar", { length: 500 }).notNull(),
  source: varchar("source", { length: 50 }).notNull().default('manual'),
  relatedProductCode: varchar("related_product_code", { length: 100 }),
  relatedScriptCode: varchar("related_script_code", { length: 50 }),
  frontImageUrl: text("front_image_url").notNull(),
  sideImageUrl: text("side_image_url").notNull(),
  backImageUrl: text("back_image_url").notNull(),
  threeViewImageUrl: text("three_view_image_url").notNull(),
  generationModel: varchar("generation_model", { length: 255 }).notNull(),
  generationPrompt: text("generation_prompt").notNull(),
  generationError: text("generation_error").notNull(),
  featureDescription: text("feature_description").notNull(),
  isRecommended: boolean("is_recommended").notNull().default(false),
  market: varchar("market", { length: 20 }).notNull().default('vn'),
  styleTags: varchar("style_tags", { length: 100 }).array().notNull().default([]),
  vibe: varchar("vibe", { length: 50 }).notNull(),
  /**
   * @type { age?: string, gender?: string, ethnicity?: string, outfit?: string, vibe?: string, features?: string[], height?: string, bodyType?: string, hairStyle?: string, hairColor?: string, occupation?: string }
   */
  characterProfile: jsonb("character_profile").notNull().default('{}'),
  uploadSource: varchar("upload_source", { length: 50 }).notNull().default('ai_generated'),
  /**
   * @type { avatar?: { url: string; filePath?: string; bucketId?: string }; front?: { url: string; filePath?: string; bucketId?: string }; side?: { url: string; filePath?: string; bucketId?: string }; back?: { url: string; filePath?: string; bucketId?: string }; three_view?: { url: string; filePath?: string; bucketId?: string } }
   */
  uploadedImages: jsonb("uploaded_images").notNull().default('{}'),
  code: varchar("code", { length: 50 }).unique(),
  modelInfo: text("model_info").notNull(),
  country: varchar("country", { length: 20 }).notNull().default('vn'),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  index("idx_characters_recommended").on(table.isRecommended),
  index("idx_characters_related_product_code").on(table.relatedProductCode),
  index("idx_characters_market").on(table.market),
  index("idx_characters_created_at").on(table.createdAt),
  index("idx_characters_is_recommended").on(table.isRecommended),
  uniqueIndex("idx_characters_code").on(table.code),
  foreignKey({
    columns: [table.relatedProductCode],
    foreignColumns: [products.code],
    name: "fk_characters_related_product",
  }).onDelete("set null"),
  foreignKey({
    columns: [table.relatedScriptCode],
    foreignColumns: [scripts.code],
    name: "fk_characters_related_script",
  }).onDelete("set null"),
]);

export const products = pgTable("products", {
  id: uuid("id").primaryKey().defaultRandom(),
  code: varchar("code", { length: 100 }).notNull().unique(),
  name: varchar("name", { length: 255 }).notNull(),
  category: varchar("category", { length: 100 }).notNull(),
  /**
   * @type { string[] }
   */
  sellingPoints: jsonb("selling_points").notNull().default('[]'),
  targetAudience: varchar("target_audience", { length: 255 }).notNull(),
  painPoints: text("pain_points").notNull(),
  uniqueSellingPoint: text("unique_selling_point").notNull(),
  material: varchar("material", { length: 255 }).notNull(),
  sizeSpec: text("size_spec").notNull(),
  howToUse: text("how_to_use").notNull(),
  hookType: varchar("hook_type", { length: 100 }).notNull(),
  negativeConstraints: text("negative_constraints").notNull(),
  recommendedScene: text("recommended_scene").notNull(),
  /**
   * @type { string[] }
   */
  refImages: jsonb("ref_images").notNull().default('[]'),
  description: text("description").notNull(),
  styleTags: varchar("style_tags", { length: 100 }).array().notNull().default([]),
  shortVideoScore: integer("short_video_score").notNull().default(3),
  visualImpactScore: integer("visual_impact_score").notNull().default(3),
  extractStatus: varchar("extract_status", { length: 20 }).notNull().default('success'),
  extractErrorMsg: text("extract_error_msg"),
  cost: numeric("cost").notNull().default('0'),
  functionDesc: text("function_desc").notNull(),
  // System field: Creation time (auto-filled, do not modify)
  createdAt: customTimestamptz("_created_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Creator (auto-filled, do not modify)
  createdBy: userProfile("_created_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  // System field: Update time (auto-filled, do not modify)
  updatedAt: customTimestamptz("_updated_at", { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  // System field: Updater (auto-filled, do not modify)
  updatedBy: userProfile("_updated_by").default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  uniqueIndex("products_code_key").on(table.code),
  index("idx_products_category").on(table.category),
  index("idx_products_created_at").on(table.createdAt),
]);

// table aliases
export const agentRunStepsTable = agentRunSteps;
export const agentRunsTable = agentRuns;
export const apiConfigsTable = apiConfigs;
export const authzPermissionsTable = authzPermissions;
export const authzRolePermissionsTable = authzRolePermissions;
export const categoriesTable = categories;
export const charactersTable = characters;
export const consistencyChecksTable = consistencyChecks;
export const costBudgetsTable = costBudgets;
export const costLogsTable = costLogs;
export const creativeTrackingRunsTable = creativeTrackingRuns;
export const creativeVideosTable = creativeVideos;
export const creatorAccountsTable = creatorAccounts;
export const customModelsTable = customModels;
export const designPrinciplesTable = designPrinciples;
export const errorsTable = errors;
export const finalVideoCoverFramesTable = finalVideoCoverFrames;
export const finalVideosTable = finalVideos;
export const flowRunShotsTable = flowRunShots;
export const flowRunsTable = flowRuns;
export const hookTestReferenceImagesTable = hookTestReferenceImages;
export const hookTestStepsTable = hookTestSteps;
export const hookTestsTable = hookTests;
export const hookVariantsTable = hookVariants;
export const operationLogsTable = operationLogs;
export const productImageSetItemsTable = productImageSetItems;
export const productImageSetsTable = productImageSets;
export const productImageTemplateDefsTable = productImageTemplateDefs;
export const productsTable = products;
export const promptTemplatesTable = promptTemplates;
export const scriptsTable = scripts;
export const skillsTable = skills;
export const systemSettingsTable = systemSettings;
export const taskBindingsTable = taskBindings;
export const videoTasksTable = videoTasks;
export const videoTestBatchesTable = videoTestBatches;
export const videoTestItemsTable = videoTestItems;
export const viralRecreationTasksTable = viralRecreationTasks;
