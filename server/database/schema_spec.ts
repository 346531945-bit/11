/* eslint-disable */
/**
 * V1.1 规格数据库（schema: app）—— 由 建库_V1.0.sql 自动生成，请勿手改。
 * 共 51 张表。
 */
import {
  boolean,
  date,
  integer,
  jsonb,
  numeric,
  pgSchema,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

export const appSchema = pgSchema("app");

export const stat_daily = appSchema.table("stat_daily", {
  statDate: timestamp("stat_date", { withTimezone: true }).notNull(),
  countryCode: varchar("country_code", { length: 64 }).notNull(),
  suitCount: integer("suit_count"),
  outputCount: integer("output_count"),
  totalCost: numeric("total_cost"),
  failedCount: integer("failed_count"),
  pendingQc: integer("pending_qc"),
});

export const category = appSchema.table("category", {
  categoryCode: varchar("category_code", { length: 64 }).notNull(),
  categoryName: varchar("category_name", { length: 255 }).notNull(),
  status: varchar("status", { length: 32 }).notNull(),
  isDeleted: boolean("is_deleted").notNull(),
});

export const product = appSchema.table("product", {
  sku: varchar("sku", { length: 255 }).notNull(),
  productName: varchar("product_name", { length: 255 }).notNull(),
  categoryCode: varchar("category_code", { length: 64 }).notNull(),
  description: text("description").notNull(),
  audience: varchar("audience", { length: 255 }).notNull(),
  painPoint: varchar("pain_point", { length: 255 }).notNull(),
  sp1Core: varchar("sp_1_core", { length: 255 }).notNull(),
  sp2Function: varchar("sp_2_function", { length: 255 }).notNull(),
  sp3Compare: varchar("sp_3_compare", { length: 255 }).notNull(),
  sp4Detail: varchar("sp_4_detail", { length: 255 }).notNull(),
  sp5Scene: varchar("sp_5_scene", { length: 255 }).notNull(),
  forbidden: varchar("forbidden", { length: 255 }).notNull(),
  material: varchar("material", { length: 255 }),
  specText: text("spec_text"),
  functionDesc: varchar("function_desc", { length: 255 }),
  sceneText: varchar("scene_text", { length: 255 }),
  usageText: text("usage_text"),
  styleTags: varchar("style_tags", { length: 100 }).array().notNull().default([]),
  videoScore: integer("video_score").default(3),
  costPrice: numeric("cost_price"),
  hookType: varchar("hook_type", { length: 32 }),
  imageCount: integer("image_count"),
  completeness: numeric("completeness"),
  aiSourceImages: jsonb("ai_source_images"),
  aiConfidence: numeric("ai_confidence"),
  confirmedBy: varchar("confirmed_by", { length: 255 }),
  confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  isDeleted: boolean("is_deleted").notNull(),
});

export const product_image = appSchema.table("product_image", {
  imageId: varchar("image_id", { length: 64 }).notNull(),
  sku: varchar("sku", { length: 255 }).notNull(),
  seq: integer("seq").notNull(),
  fileUrl: text("file_url").notNull(),
  usageTag: varchar("usage_tag", { length: 32 }),
  subTag: varchar("sub_tag", { length: 64 }),
  isMain: boolean("is_main").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  isDeleted: boolean("is_deleted").notNull(),
});

export const lang = appSchema.table("lang", {
  langCode: varchar("lang_code", { length: 64 }).notNull(),
  langName: varchar("lang_name", { length: 255 }).notNull(),
  charLimit: integer("char_limit").notNull(),
  status: varchar("status", { length: 32 }).notNull(),
  isDeleted: boolean("is_deleted").notNull(),
});

export const country = appSchema.table("country", {
  countryCode: varchar("country_code", { length: 64 }).notNull(),
  countryName: varchar("country_name", { length: 255 }).notNull(),
  langCode: varchar("lang_code", { length: 64 }).notNull(),
  voiceCode: varchar("voice_code", { length: 32 }),
  status: varchar("status", { length: 32 }).notNull(),
  isDeleted: boolean("is_deleted").notNull(),
});

export const char = appSchema.table("char", {
  charId: varchar("char_id", { length: 64 }).notNull(),
  displayName: varchar("display_name", { length: 255 }),
  countryCode: varchar("country_code", { length: 64 }).notNull(),
  viewsUrl: text("views_url").notNull(),
  voiceCode: varchar("voice_code", { length: 32 }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  isDeleted: boolean("is_deleted").notNull(),
});

export const script = appSchema.table("script", {
  scriptId: varchar("script_id", { length: 64 }).notNull(),
  parentScriptId: varchar("parent_script_id", { length: 64 }),
  rootScriptId: varchar("root_script_id", { length: 64 }),
  source: varchar("source", { length: 32 }).notNull(),
  status: varchar("status", { length: 32 }).notNull(),
  qualityScore: integer("quality_score").notNull(),
  title: varchar("title", { length: 255 }).notNull(),
  categoryCode: varchar("category_code", { length: 64 }).notNull(),
  sku: varchar("sku", { length: 255 }),
  refVideoUrl: text("ref_video_url"),
  hookType: varchar("hook_type", { length: 32 }).notNull(),
  shotCount: integer("shot_count"),
  planDuration: numeric("plan_duration"),
  presetCount: integer("preset_count"),
  scoredAt: timestamp("scored_at", { withTimezone: true }),
  isDeleted: boolean("is_deleted").notNull(),
});

export const scene = appSchema.table("scene", {
  sceneId: varchar("scene_id", { length: 64 }).notNull(),
  sceneName: varchar("scene_name", { length: 255 }).notNull(),
  lighting: varchar("lighting", { length: 255 }).notNull(),
  timeOfDay: varchar("time_of_day", { length: 32 }).notNull(),
  background: text("background"),
  categoryCode: varchar("category_code", { length: 64 }),
  isDeleted: boolean("is_deleted").notNull(),
});

export const script_shot = appSchema.table("script_shot", {
  scriptId: varchar("script_id", { length: 64 }).notNull(),
  shotNo: integer("shot_no").notNull(),
  sceneId: varchar("scene_id", { length: 64 }).notNull(),
  duration: numeric("duration").notNull(),
  shotSize: varchar("shot_size", { length: 32 }).notNull(),
  camera: varchar("camera", { length: 32 }).notNull(),
  transition: varchar("transition", { length: 32 }).notNull(),
  visualDesc: text("visual_desc").notNull(),
  action: varchar("action", { length: 255 }).notNull(),
  voiceText: varchar("voice_text", { length: 255 }).notNull(),
  refNeed: varchar("ref_need", { length: 255 }),
  sfx: varchar("sfx", { length: 255 }),
  postIntent: varchar("post_intent", { length: 255 }),
  charCount: integer("char_count"),
  isDeleted: boolean("is_deleted").notNull(),
});

export const bgm = appSchema.table("bgm", {
  bgmId: varchar("bgm_id", { length: 64 }).notNull(),
  name: varchar("name", { length: 255 }).notNull(),
  mood: varchar("mood", { length: 32 }).notNull(),
  duration: numeric("duration"),
  license: varchar("license", { length: 255 }).notNull(),
  licenseExpire: timestamp("license_expire", { withTimezone: true }),
  categoryCode: varchar("category_code", { length: 64 }),
  isDeleted: boolean("is_deleted").notNull(),
});

export const script_preset = appSchema.table("script_preset", {
  presetId: varchar("preset_id", { length: 64 }).notNull(),
  scriptId: varchar("script_id", { length: 64 }).notNull(),
  countryCode: varchar("country_code", { length: 64 }).notNull(),
  langCode: varchar("lang_code", { length: 64 }).notNull(),
  charId: varchar("char_id", { length: 64 }),
  charDesc: varchar("char_desc", { length: 255 }),
  voiceCode: varchar("voice_code", { length: 32 }).notNull(),
  speed: varchar("speed", { length: 32 }).notNull(),
  stressWords: varchar("stress_words", { length: 255 }),
  styling: varchar("styling", { length: 255 }).notNull(),
  bgmId: varchar("bgm_id", { length: 64 }).notNull(),
  isDeleted: boolean("is_deleted").notNull(),
});

export const provider_config = appSchema.table("provider_config", {
  providerCode: varchar("provider_code", { length: 64 }).notNull(),
  displayName: varchar("display_name", { length: 255 }).notNull(),
  providerType: varchar("provider_type", { length: 32 }).notNull(),
  apiKeyEnc: varchar("api_key_enc", { length: 255 }).notNull(),
  balance: numeric("balance"),
  capabilities: jsonb("capabilities"),
  status: varchar("status", { length: 32 }).notNull(),
  lastOkAt: timestamp("last_ok_at", { withTimezone: true }),
  // 2026-12-11 补：迁移时从旧库 api_configs 补回，缺这几列无法真正发起调用
  baseUrl: varchar("base_url", { length: 255 }),
  authType: varchar("auth_type", { length: 32 }),
  endpoints: jsonb("endpoints"),
  priority: integer("priority"),
});

export const provider_model = appSchema.table("provider_model", {
  modelId: varchar("model_id", { length: 64 }).notNull(),
  providerCode: varchar("provider_code", { length: 64 }).notNull(),
  modelName: varchar("model_name", { length: 255 }).notNull(),
  capability: varchar("capability", { length: 32 }).notNull(),
  unitPrice: numeric("unit_price"),
  available: varchar("available", { length: 32 }).notNull(),
  refreshedAt: timestamp("refreshed_at", { withTimezone: true }).notNull(),
});

export const shot_translation = appSchema.table("shot_translation", {
  scriptId: varchar("script_id", { length: 64 }).notNull(),
  shotNo: integer("shot_no").notNull(),
  langCode: varchar("lang_code", { length: 64 }).notNull(),
  copyType: varchar("copy_type", { length: 32 }).notNull(),
  confirmStatus: varchar("confirm_status", { length: 32 }).notNull(),
  confirmedBy: varchar("confirmed_by", { length: 255 }),
  confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
  translateModel: varchar("translate_model", { length: 255 }),
  content: text("content").notNull(),
  isDeleted: boolean("is_deleted").notNull(),
});

export const render_job = appSchema.table("render_job", {
  renderId: varchar("render_id", { length: 64 }).notNull(),
  scriptId: varchar("script_id", { length: 64 }).notNull(),
  sku: varchar("sku", { length: 255 }).notNull(),
  countryCode: varchar("country_code", { length: 64 }).notNull(),
  presetId: varchar("preset_id", { length: 64 }).notNull(),
  presetSnap: jsonb("preset_snap").notNull(),
  priority: integer("priority"),
  status: varchar("status", { length: 32 }).notNull(),
  idemKey: varchar("idem_key", { length: 64 }).notNull(),
  createdBy: varchar("created_by", { length: 255 }).notNull(),
  startedAt: timestamp("started_at", { withTimezone: true }),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  totalCost: numeric("total_cost"),
});

export const model_binding = appSchema.table("model_binding", {
  bindingId: varchar("binding_id", { length: 64 }).notNull(),
  callPoint: varchar("call_point", { length: 32 }).notNull(),
  primaryModel: varchar("primary_model", { length: 255 }).notNull(),
  fallbackModels: jsonb("fallback_models"),
  fallbackOrder: jsonb("fallback_order"),
  params: jsonb("params"),
  timeoutS: integer("timeout_s"),
  concurrency: integer("concurrency"),
  unitPrice: numeric("unit_price"),
  enabled: boolean("enabled").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
});

export const job_step = appSchema.table("job_step", {
  stepId: varchar("step_id", { length: 64 }).notNull(),
  renderId: varchar("render_id", { length: 64 }).notNull(),
  stepType: varchar("step_type", { length: 32 }).notNull(),
  shotNo: integer("shot_no"),
  status: varchar("status", { length: 32 }).notNull(),
  retryCount: integer("retry_count").notNull(),
  modelName: varchar("model_name", { length: 255 }),
  params: jsonb("params"),
  externalTaskId: varchar("external_task_id", { length: 64 }),
  errorCode: varchar("error_code", { length: 64 }),
  startedAt: timestamp("started_at", { withTimezone: true }),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  cost: numeric("cost"),
});

export const api_call = appSchema.table("api_call", {
  callId: varchar("call_id", { length: 64 }).notNull(),
  callPoint: varchar("call_point", { length: 32 }).notNull(),
  providerCode: varchar("provider_code", { length: 64 }).notNull(),
  modelName: varchar("model_name", { length: 255 }).notNull(),
  paramHash: varchar("param_hash", { length: 255 }).notNull(),
  externalTaskId: varchar("external_task_id", { length: 64 }),
  status: varchar("status", { length: 32 }).notNull(),
  elapsedMs: integer("elapsed_ms"),
  cost: numeric("cost"),
  errorCode: varchar("error_code", { length: 64 }),
  errorMsg: text("error_msg"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
});

export const shot_attempt = appSchema.table("shot_attempt", {
  attemptId: varchar("attempt_id", { length: 64 }).notNull(),
  renderId: varchar("render_id", { length: 64 }).notNull(),
  shotNo: integer("shot_no").notNull(),
  attemptNo: integer("attempt_no").notNull(),
  fileUrl: text("file_url").notNull(),
  urlExpireAt: timestamp("url_expire_at", { withTimezone: true }),
  resolution: varchar("resolution", { length: 32 }),
  duration: numeric("duration"),
  isUsed: boolean("is_used").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
});

export const output = appSchema.table("output", {
  outputId: varchar("output_id", { length: 64 }).notNull(),
  renderId: varchar("render_id", { length: 64 }).notNull(),
  scriptId: varchar("script_id", { length: 64 }).notNull(),
  creativeId: varchar("creative_id", { length: 64 }),
  sku: varchar("sku", { length: 255 }).notNull(),
  countryCode: varchar("country_code", { length: 64 }).notNull(),
  langCode: varchar("lang_code", { length: 64 }).notNull(),
  videoUrl: text("video_url").notNull(),
  coverUrl: text("cover_url"),
  duration: numeric("duration"),
  resolution: varchar("resolution", { length: 32 }).notNull(),
  editSnap: jsonb("edit_snap"),
  qcStatus: varchar("qc_status", { length: 32 }).notNull(),
  publishTitle: varchar("publish_title", { length: 255 }),
  publishDesc: text("publish_desc"),
  publishedAt: timestamp("published_at", { withTimezone: true }),
});

export const cover_candidate = appSchema.table("cover_candidate", {
  coverId: varchar("cover_id", { length: 64 }).notNull(),
  renderId: varchar("render_id", { length: 64 }).notNull(),
  coverSource: varchar("cover_source", { length: 32 }).notNull(),
  fileUrl: text("file_url").notNull(),
  isUsed: boolean("is_used").notNull(),
  selectedBy: varchar("selected_by", { length: 255 }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
});

export const qc_result = appSchema.table("qc_result", {
  qcId: varchar("qc_id", { length: 64 }).notNull(),
  targetType: varchar("target_type", { length: 32 }).notNull(),
  targetId: varchar("target_id", { length: 64 }).notNull(),
  result: varchar("result", { length: 32 }).notNull(),
  issueCode: varchar("issue_code", { length: 64 }),
  issueDesc: varchar("issue_desc", { length: 255 }),
  manualNote: varchar("manual_note", { length: 255 }),
  dutyShotNo: integer("duty_shot_no"),
});

export const edit_sheet = appSchema.table("edit_sheet", {
  renderId: varchar("render_id", { length: 64 }).notNull(),
  shotNo: integer("shot_no").notNull(),
  editVersion: integer("edit_version").notNull(),
  attemptId: varchar("attempt_id", { length: 64 }).notNull(),
  inPoint: numeric("in_point").notNull(),
  outPoint: numeric("out_point").notNull(),
  clipDuration: numeric("clip_duration"),
  copyId: varchar("copy_id", { length: 64 }),
  stickerIn: numeric("sticker_in"),
  stickerHold: numeric("sticker_hold"),
  stickerPos: varchar("sticker_pos", { length: 255 }),
  bgmId: varchar("bgm_id", { length: 64 }),
  bgmIn: numeric("bgm_in"),
  bgmOut: numeric("bgm_out"),
  cornerMark: varchar("corner_mark", { length: 255 }),
  coverShot: integer("cover_shot"),
  coverSec: numeric("cover_sec"),
});

export const script_test = appSchema.table("script_test", {
  testId: varchar("test_id", { length: 64 }).notNull(),
  sku: varchar("sku", { length: 255 }).notNull(),
  countryCode: varchar("country_code", { length: 64 }).notNull(),
  sellingPoint: varchar("selling_point", { length: 255 }).notNull(),
  refImages: jsonb("ref_images"),
  variantCount: integer("variant_count").notNull(),
  stage: integer("stage").notNull(),
  status: varchar("status", { length: 32 }).notNull(),
  createdBy: varchar("created_by", { length: 255 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
});

export const script_test_variant = appSchema.table("script_test_variant", {
  variantId: varchar("variant_id", { length: 64 }).notNull(),
  testId: varchar("test_id", { length: 64 }).notNull(),
  hookType: varchar("hook_type", { length: 32 }).notNull(),
  boardUrl: text("board_url"),
  videoUrl: text("video_url"),
  isWinner: boolean("is_winner"),
  score: integer("score"),
  scriptId: varchar("script_id", { length: 64 }),
});

export const replicate_task = appSchema.table("replicate_task", {
  replicateId: varchar("replicate_id", { length: 64 }).notNull(),
  srcUrl: text("src_url").notNull(),
  platform: varchar("platform", { length: 32 }).notNull(),
  srcDuration: numeric("src_duration"),
  shotCount: integer("shot_count"),
  hookType: varchar("hook_type", { length: 32 }),
  feasibility: varchar("feasibility", { length: 32 }),
  productGap: text("product_gap"),
  scriptId: varchar("script_id", { length: 64 }),
  status: varchar("status", { length: 32 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
});

export const replicate_shot = appSchema.table("replicate_shot", {
  replicateId: varchar("replicate_id", { length: 64 }).notNull(),
  srcShotNo: integer("src_shot_no").notNull(),
  startSec: numeric("start_sec").notNull(),
  endSec: numeric("end_sec").notNull(),
  shotSize: varchar("shot_size", { length: 32 }),
  transition: varchar("transition", { length: 32 }),
  srcText: varchar("src_text", { length: 255 }),
  frameUrl: text("frame_url"),
});

export const collect_account = appSchema.table("collect_account", {
  accountId: varchar("account_id", { length: 64 }).notNull(),
  platform: varchar("platform", { length: 32 }).notNull(),
  accountName: varchar("account_name", { length: 255 }).notNull(),
  profileUrl: text("profile_url").notNull(),
  countryCode: varchar("country_code", { length: 64 }),
  categoryCode: varchar("category_code", { length: 64 }),
  followers: integer("followers"),
  postFreq: varchar("post_freq", { length: 255 }),
  collectOn: boolean("collect_on").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  isDeleted: boolean("is_deleted").notNull(),
});

export const collect_video = appSchema.table("collect_video", {
  videoId: varchar("video_id", { length: 64 }).notNull(),
  accountId: varchar("account_id", { length: 64 }).notNull(),
  platformVideoId: varchar("platform_video_id", { length: 64 }).notNull(),
  videoUrl: text("video_url").notNull(),
  views: integer("views"),
  likes: integer("likes"),
  postedAt: timestamp("posted_at", { withTimezone: true }),
  growth24h: numeric("growth_24h"),
  isSaved: boolean("is_saved").notNull(),
  hookTag: varchar("hook_tag", { length: 32 }),
  sceneTag: varchar("scene_tag", { length: 255 }),
  structureTag: varchar("structure_tag", { length: 255 }),
});

export const creative = appSchema.table("creative", {
  creativeId: varchar("creative_id", { length: 64 }).notNull(),
  videoId: varchar("video_id", { length: 64 }).notNull(),
  hookType: varchar("hook_type", { length: 32 }),
  elements: text("elements"),
  status: varchar("status", { length: 32 }).notNull(),
  usedCount: integer("used_count").notNull(),
  expireAt: timestamp("expire_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  note: varchar("note", { length: 255 }),
  isDeleted: boolean("is_deleted").notNull(),
});

export const collect_batch = appSchema.table("collect_batch", {
  batchId: varchar("batch_id", { length: 64 }).notNull(),
  batchType: varchar("batch_type", { length: 32 }).notNull(),
  total: integer("total").notNull(),
  success: integer("success"),
  failed: integer("failed"),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  createdBy: varchar("created_by", { length: 255 }).notNull(),
});

export const img_tpl = appSchema.table("img_tpl", {
  tplId: varchar("tpl_id", { length: 64 }).notNull(),
  tplName: varchar("tpl_name", { length: 255 }).notNull(),
  categoryCode: varchar("category_code", { length: 64 }).notNull(),
  tplLevel: varchar("tpl_level", { length: 32 }).notNull(),
  canvas: varchar("canvas", { length: 255 }).notNull(),
  subjectBox: jsonb("subject_box").notNull(),
  textBox: jsonb("text_box").notNull(),
  safeArea: jsonb("safe_area").notNull(),
  fontMain: integer("font_main").notNull(),
  fontSub: integer("font_sub").notNull(),
  marginX: integer("margin_x").notNull(),
  status: varchar("status", { length: 32 }).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
  isDeleted: boolean("is_deleted").notNull(),
});

export const suit_job = appSchema.table("suit_job", {
  suitId: varchar("suit_id", { length: 64 }).notNull(),
  sku: varchar("sku", { length: 255 }).notNull(),
  categoryCode: varchar("category_code", { length: 64 }).notNull(),
  tplId: varchar("tpl_id", { length: 64 }).notNull(),
  langCode: varchar("lang_code", { length: 64 }).notNull(),
  slotCount: integer("slot_count").notNull(),
  status: varchar("status", { length: 32 }).notNull(),
  cost: numeric("cost"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
});

export const image_copy = appSchema.table("image_copy", {
  copyId: varchar("copy_id", { length: 64 }).notNull(),
  sku: varchar("sku", { length: 255 }).notNull(),
  slot: varchar("slot", { length: 32 }).notNull(),
  langCode: varchar("lang_code", { length: 64 }).notNull(),
  titleText: varchar("title_text", { length: 255 }).notNull(),
  subText: varchar("sub_text", { length: 255 }),
  charCount: integer("char_count"),
  charLimit: integer("char_limit"),
  isDeleted: boolean("is_deleted").notNull(),
});

export const suit_result = appSchema.table("suit_result", {
  resultId: varchar("result_id", { length: 64 }).notNull(),
  suitId: varchar("suit_id", { length: 64 }).notNull(),
  slot: varchar("slot", { length: 32 }).notNull(),
  baseUrl: text("base_url"),
  finalUrl: text("final_url"),
  copyId: varchar("copy_id", { length: 64 }),
  fontSize: integer("font_size"),
  lineCount: integer("line_count"),
  isUsed: boolean("is_used").notNull(),
  rerunCount: integer("rerun_count").notNull(),
});

export const prompt_tpl = appSchema.table("prompt_tpl", {
  tplId: varchar("tpl_id", { length: 64 }).notNull(),
  tplType: varchar("tpl_type", { length: 32 }).notNull(),
  categoryCode: varchar("category_code", { length: 64 }),
  slot: varchar("slot", { length: 32 }),
  body: text("body").notNull(),
  variables: jsonb("variables").notNull(),
  negatives: text("negatives").notNull(),
  orderNo: integer("order_no").notNull(),
  status: varchar("status", { length: 32 }).notNull(),
  isDeleted: boolean("is_deleted").notNull(),
});

export const video_test_batch = appSchema.table("video_test_batch", {
  vtestId: varchar("vtest_id", { length: 64 }).notNull(),
  scriptId: varchar("script_id", { length: 64 }).notNull(),
  shotNo: integer("shot_no").notNull(),
  models: jsonb("models").notNull(),
  resolutions: jsonb("resolutions").notNull(),
  durations: jsonb("durations").notNull(),
  estCost: numeric("est_cost").notNull(),
  realCost: numeric("real_cost"),
  status: varchar("status", { length: 32 }).notNull(),
});

export const video_test_item = appSchema.table("video_test_item", {
  vitemId: varchar("vitem_id", { length: 64 }).notNull(),
  vtestId: varchar("vtest_id", { length: 64 }).notNull(),
  modelName: varchar("model_name", { length: 255 }).notNull(),
  resolution: varchar("resolution", { length: 32 }).notNull(),
  duration: numeric("duration").notNull(),
  fileUrl: text("file_url"),
  score: integer("score"),
  note: varchar("note", { length: 255 }),
});

export const error_memory = appSchema.table("error_memory", {
  errId: varchar("err_id", { length: 64 }).notNull(),
  providerCode: varchar("provider_code", { length: 64 }).notNull(),
  modelName: varchar("model_name", { length: 255 }),
  errorCode: varchar("error_code", { length: 64 }).notNull(),
  paramHash: varchar("param_hash", { length: 255 }),
  count: integer("count").notNull(),
  status: varchar("status", { length: 32 }).notNull(),
  workaround: text("workaround"),
  lastSeen: timestamp("last_seen", { withTimezone: true }).notNull(),
});

export const audit_log = appSchema.table("audit_log", {
  logId: varchar("log_id", { length: 64 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  operator: varchar("operator", { length: 255 }).notNull(),
  moduleCode: varchar("module_code", { length: 64 }).notNull(),
  targetType: varchar("target_type", { length: 255 }).notNull(),
  targetId: varchar("target_id", { length: 64 }).notNull(),
  action: varchar("action", { length: 32 }).notNull(),
  beforeVal: text("before_val"),
  afterVal: text("after_val"),
});

export const cost_record = appSchema.table("cost_record", {
  costSumId: varchar("cost_sum_id", { length: 64 }).notNull(),
  statDate: timestamp("stat_date", { withTimezone: true }).notNull(),
  dimension: varchar("dimension", { length: 32 }).notNull(),
  dimValue: varchar("dim_value", { length: 255 }).notNull(),
  amount: numeric("amount").notNull(),
  isEst: boolean("is_est").notNull(),
  outputCount: integer("output_count"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
});

export const sys_setting = appSchema.table("sys_setting", {
  key: varchar("key", { length: 255 }).notNull(),
  value: varchar("value", { length: 255 }).notNull(),
  valueType: varchar("value_type", { length: 32 }).notNull(),
  note: varchar("note", { length: 255 }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
});

export const cron_job = appSchema.table("cron_job", {
  cronId: varchar("cron_id", { length: 64 }).notNull(),
  cronName: varchar("cron_name", { length: 255 }).notNull(),
  cronType: varchar("cron_type", { length: 32 }).notNull(),
  cronExpr: varchar("cron_expr", { length: 255 }).notNull(),
  enabled: boolean("enabled").notNull(),
  lastRunAt: timestamp("last_run_at", { withTimezone: true }),
  lastResult: varchar("last_result", { length: 32 }),
  nextRunAt: timestamp("next_run_at", { withTimezone: true }),
});

export const user_role = appSchema.table("user_role", {
  roleCode: varchar("role_code", { length: 64 }).notNull(),
  roleName: varchar("role_name", { length: 255 }).notNull(),
  permissions: jsonb("permissions").notNull(),
  note: varchar("note", { length: 255 }),
});

export const app_user = appSchema.table("app_user", {
  userId: varchar("user_id", { length: 64 }).notNull(),
  name: varchar("name", { length: 255 }).notNull(),
  account: varchar("account", { length: 255 }).notNull(),
  roleCode: varchar("role_code", { length: 64 }).notNull(),
  status: varchar("status", { length: 32 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  isDeleted: boolean("is_deleted").notNull(),
});

export const api_key = appSchema.table("api_key", {
  keyId: varchar("key_id", { length: 64 }).notNull(),
  name: varchar("name", { length: 255 }).notNull(),
  keyHash: varchar("key_hash", { length: 255 }).notNull(),
  scopes: jsonb("scopes").notNull(),
  status: varchar("status", { length: 32 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  isDeleted: boolean("is_deleted").notNull(),
});

export const agent_run = appSchema.table("agent_run", {
  runId: varchar("run_id", { length: 64 }).notNull(),
  keyId: varchar("key_id", { length: 64 }).notNull(),
  intent: varchar("intent", { length: 255 }).notNull(),
  status: varchar("status", { length: 32 }).notNull(),
  plan: jsonb("plan"),
  estCost: numeric("est_cost"),
  realCost: numeric("real_cost"),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
  result: text("result"),
});

export const perf_daily = appSchema.table("perf_daily", {
  perfId: varchar("perf_id", { length: 64 }).notNull(),
  statDate: timestamp("stat_date", { withTimezone: true }).notNull(),
  outputId: varchar("output_id", { length: 64 }).notNull(),
  scriptId: varchar("script_id", { length: 64 }),
  hookType: varchar("hook_type", { length: 32 }),
  platform: varchar("platform", { length: 32 }).notNull(),
  views: integer("views"),
  finishRate: numeric("finish_rate"),
  clicks: integer("clicks"),
  orders: integer("orders"),
  importedAt: timestamp("imported_at", { withTimezone: true }).notNull(),
});

export const shot_lib = appSchema.table("shot_lib", {
  shotLibId: varchar("shot_lib_id", { length: 64 }).notNull(),
  shotSize: varchar("shot_size", { length: 32 }).notNull(),
  camera: varchar("camera", { length: 32 }).notNull(),
  action: varchar("action", { length: 255 }),
  visualDesc: text("visual_desc").notNull(),
  sfx: varchar("sfx", { length: 255 }),
  categoryCode: varchar("category_code", { length: 64 }),
  isDeleted: boolean("is_deleted").notNull(),
});

export const glossary = appSchema.table("glossary", {
  termId: varchar("term_id", { length: 64 }).notNull(),
  sourceTerm: varchar("source_term", { length: 255 }).notNull(),
  targetTerm: varchar("target_term", { length: 255 }).notNull(),
  langCode: varchar("lang_code", { length: 64 }).notNull(),
  categoryCode: varchar("category_code", { length: 64 }),
  status: varchar("status", { length: 32 }).notNull(),
  isDeleted: boolean("is_deleted").notNull(),
});
