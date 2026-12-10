import { sql } from 'drizzle-orm';
import {
  boolean,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  uniqueIndex,
  uuid,
  varchar,
  customType,
} from 'drizzle-orm/pg-core';

const customTimestamptz = customType<{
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

const userProfile = customType<{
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

export const flowRuns = pgTable('flow_runs', {
  id: uuid('id').primaryKey().defaultRandom(),
  runNo: varchar('run_no', { length: 50 }).notNull().unique(),
  scriptId: uuid('script_id').notNull(),
  scriptCode: varchar('script_code', { length: 100 }),
  scriptName: varchar('script_name', { length: 255 }),
  productId: uuid('product_id'),
  productCode: varchar('product_code', { length: 100 }),
  productName: varchar('product_name', { length: 255 }),
  characterId: uuid('character_id'),
  characterName: varchar('character_name', { length: 255 }),
  market: varchar('market', { length: 10 }).notNull().default('vn'),
  status: varchar('status', { length: 20 }).notNull().default('queued'),
  currentStage: varchar('current_stage', { length: 30 }),
  stageProgress: integer('stage_progress').notNull().default(0),
  totalProgress: integer('total_progress').notNull().default(0),
  totalShots: integer('total_shots').notNull().default(0),
  completedShots: integer('completed_shots').notNull().default(0),
  failedShots: integer('failed_shots').notNull().default(0),
  shotOrder: jsonb('shot_order').notNull().default('[]'),
  stylePrompt: text('style_prompt'),
  resolution: varchar('resolution', { length: 20 }).notNull().default('720p'),
  aspectRatio: varchar('aspect_ratio', { length: 20 }).notNull().default('9:16'),
  duration: varchar('duration', { length: 20 }).notNull().default('4s'),
  bgmEnabled: boolean('bgm_enabled').notNull().default(false),
  subtitleEnabled: boolean('subtitle_enabled').notNull().default(true),
  autoGenerateTitle: boolean('auto_generate_title').notNull().default(false),
  paramsHash: varchar('params_hash', { length: 64 }),
  selectedShotNos: jsonb('selected_shot_nos').notNull().default('[]'),
  errorMessage: text('error_message').notNull().default(''),
  finalVideoId: uuid('final_video_id'),
  createdAt: customTimestamptz('_created_at', { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  createdBy: userProfile('_created_by').default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  updatedAt: customTimestamptz('_updated_at', { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedBy: userProfile('_updated_by').default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  uniqueIndex('flow_runs_run_no_key').on(table.runNo),
  index('idx_flow_runs_status').on(table.status),
  index('idx_flow_runs_script_id').on(table.scriptId),
  index('idx_flow_runs_created_at').on(table.createdAt),
]);

export const flowRunShots = pgTable('flow_run_shots', {
  id: uuid('id').primaryKey().defaultRandom(),
  runId: uuid('run_id').notNull(),
  shotNo: varchar('shot_no', { length: 20 }).notNull(),
  status: varchar('status', { length: 20 }).notNull().default('pending'),
  videoTaskId: uuid('video_task_id'),
  prompt: text('prompt'),
  referenceImages: jsonb('reference_images').notNull().default('[]'),
  duration: varchar('duration', { length: 20 }).notNull().default('4s'),
  storyboardImageUrl: text('storyboard_image_url'),
  completedAt: customTimestamptz('completed_at', { precision: 3 }),
  errorMessage: text('error_message').notNull().default(''),
  createdAt: customTimestamptz('_created_at', { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  createdBy: userProfile('_created_by').default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
  updatedAt: customTimestamptz('_updated_at', { precision: 3 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedBy: userProfile('_updated_by').default(sql`CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL`),
}, (table) => [
  uniqueIndex('flow_run_shots_run_id_shot_no_key').on(table.runId, table.shotNo),
  index('idx_flow_run_shots_run_id').on(table.runId),
  index('idx_flow_run_shots_status').on(table.status),
  foreignKey({
    columns: [table.runId],
    foreignColumns: [flowRuns.id],
    name: 'fk_flow_run_shots_run',
  }).onDelete('cascade'),
]);

export type FlowRun = typeof flowRuns.$inferSelect;
export type FlowRunInsert = typeof flowRuns.$inferInsert;
export type FlowRunShot = typeof flowRunShots.$inferSelect;
export type FlowRunShotInsert = typeof flowRunShots.$inferInsert;
