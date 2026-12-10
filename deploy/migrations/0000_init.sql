CREATE TABLE "agent_run_steps" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"step_no" integer NOT NULL,
	"tool_name" varchar(64) NOT NULL,
	"tool_params" jsonb DEFAULT '{}' NOT NULL,
	"status" varchar(32) DEFAULT 'pending' NOT NULL,
	"result" jsonb,
	"error_message" text,
	"started_at" timestamptz (3),
	"completed_at" timestamptz (3),
	"latency_ms" integer,
	"_created_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_created_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	"_updated_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_updated_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL
);
--> statement-breakpoint
CREATE TABLE "agent_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_no" varchar(32) NOT NULL,
	"user_input" text NOT NULL,
	"intent" varchar(64),
	"slots" jsonb DEFAULT '{}' NOT NULL,
	"steps" jsonb DEFAULT '[]' NOT NULL,
	"need_confirm" boolean DEFAULT true NOT NULL,
	"estimated_cost" numeric DEFAULT '0' NOT NULL,
	"estimated_minutes" integer DEFAULT 0 NOT NULL,
	"risks" jsonb DEFAULT '[]' NOT NULL,
	"status" varchar(32) DEFAULT 'planning' NOT NULL,
	"results" jsonb DEFAULT '[]' NOT NULL,
	"error_message" text,
	"plan_hash" varchar(64),
	"dry_run" boolean DEFAULT false NOT NULL,
	"market" varchar(16),
	"product_code" varchar(64),
	"source" varchar(32) DEFAULT 'web' NOT NULL,
	"_created_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_created_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	"_updated_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_updated_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	CONSTRAINT "agent_runs_run_no_unique" UNIQUE("run_no")
);
--> statement-breakpoint
CREATE TABLE "api_configs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"platform" varchar(255) NOT NULL,
	"purpose" text NOT NULL,
	"api_key" varchar(500) NOT NULL,
	"status" varchar(50) DEFAULT 'unconfigured' NOT NULL,
	"monthly_usage" varchar(100) NOT NULL,
	"provider_type" varchar(20) DEFAULT 'b' NOT NULL,
	"base_url" varchar(500) NOT NULL,
	"masked_key" varchar(100) NOT NULL,
	"capability_types" varchar(100)[] DEFAULT '{}' NOT NULL,
	"auth_type" varchar(20) DEFAULT 'bearer' NOT NULL,
	"auth_header_name" varchar(50) NOT NULL,
	"chat_endpoint" varchar(200) DEFAULT '/chat/completions' NOT NULL,
	"image_endpoint" varchar(200) DEFAULT '/images/generations' NOT NULL,
	"vision_endpoint" varchar(200) DEFAULT '/chat/completions' NOT NULL,
	"video_endpoint" varchar(200) DEFAULT '/generations' NOT NULL,
	"models_endpoint" varchar(200) DEFAULT '/models' NOT NULL,
	"model_source" varchar(20) DEFAULT 'auto' NOT NULL,
	"custom_models" jsonb DEFAULT '[]' NOT NULL,
	"priority" integer DEFAULT 0 NOT NULL,
	"is_enabled" boolean DEFAULT true NOT NULL,
	"is_builtin" boolean DEFAULT false NOT NULL,
	"remark" text NOT NULL,
	"_created_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_created_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	"_updated_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_updated_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL
);
--> statement-breakpoint
CREATE TABLE "authz_permissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"action" varchar(100) NOT NULL,
	"subject" varchar(100) NOT NULL,
	"description" text,
	"_created_at" timestamptz (6) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_created_by" "user_profile",
	"_updated_at" timestamptz (6) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_updated_by" "user_profile"
);
--> statement-breakpoint
CREATE TABLE "authz_role_permissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"role_key" varchar(100) NOT NULL,
	"permission_id" uuid NOT NULL,
	"_created_at" timestamptz (6) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_created_by" "user_profile",
	"_updated_at" timestamptz (6) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_updated_by" "user_profile"
);
--> statement-breakpoint
CREATE TABLE "categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(100) NOT NULL,
	"is_builtin" boolean DEFAULT false NOT NULL,
	"description" text,
	"keywords" varchar(255)[] DEFAULT '{}' NOT NULL,
	"_created_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_created_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	"_updated_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_updated_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	CONSTRAINT "categories_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "characters" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(255) NOT NULL,
	"description" text NOT NULL,
	"avatar" varchar(500) NOT NULL,
	"source" varchar(50) DEFAULT 'manual' NOT NULL,
	"related_product_code" varchar(100),
	"related_script_code" varchar(50),
	"front_image_url" text NOT NULL,
	"side_image_url" text NOT NULL,
	"back_image_url" text NOT NULL,
	"three_view_image_url" text NOT NULL,
	"generation_model" varchar(255) NOT NULL,
	"generation_prompt" text NOT NULL,
	"generation_error" text NOT NULL,
	"feature_description" text NOT NULL,
	"is_recommended" boolean DEFAULT false NOT NULL,
	"market" varchar(20) DEFAULT 'vn' NOT NULL,
	"style_tags" varchar(100)[] DEFAULT '{}' NOT NULL,
	"vibe" varchar(50) NOT NULL,
	"character_profile" jsonb DEFAULT '{}' NOT NULL,
	"upload_source" varchar(50) DEFAULT 'ai_generated' NOT NULL,
	"uploaded_images" jsonb DEFAULT '{}' NOT NULL,
	"code" varchar(50),
	"model_info" text NOT NULL,
	"country" varchar(20) DEFAULT 'vn' NOT NULL,
	"_created_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_created_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	"_updated_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_updated_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	CONSTRAINT "characters_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "consistency_checks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"script_id" uuid,
	"product_code" varchar(100),
	"character_id" uuid,
	"overall_score" integer DEFAULT 0 NOT NULL,
	"character_consistency_score" integer DEFAULT 0 NOT NULL,
	"product_consistency_score" integer DEFAULT 0 NOT NULL,
	"script_alignment_score" integer DEFAULT 0 NOT NULL,
	"image_quality_score" integer DEFAULT 0 NOT NULL,
	"status" varchar(20) DEFAULT 'pending' NOT NULL,
	"model" varchar(255) NOT NULL,
	"error_message" text NOT NULL,
	"detail" jsonb DEFAULT '{}' NOT NULL,
	"_created_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_created_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	"_updated_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_updated_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL
);
--> statement-breakpoint
CREATE TABLE "cost_budgets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"month" varchar(7) NOT NULL,
	"budget_amount" numeric DEFAULT '0' NOT NULL,
	"warning_threshold" numeric DEFAULT '80' NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"remark" varchar(500),
	"_created_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_created_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	"_updated_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_updated_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	CONSTRAINT "cost_budgets_month_unique" UNIQUE("month")
);
--> statement-breakpoint
CREATE TABLE "cost_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"task_type" varchar(50) NOT NULL,
	"capability" varchar(30) NOT NULL,
	"provider_id" uuid,
	"provider_name" varchar(100),
	"model" varchar(100),
	"ref_type" varchar(30),
	"ref_id" varchar(100),
	"input_tokens" integer DEFAULT 0 NOT NULL,
	"output_tokens" integer DEFAULT 0 NOT NULL,
	"quantity" integer DEFAULT 0 NOT NULL,
	"points" numeric DEFAULT '0' NOT NULL,
	"status" varchar(20) DEFAULT 'success' NOT NULL,
	"error_message" text,
	"record_type" varchar(20) DEFAULT 'estimated' NOT NULL,
	"raw_credits" text,
	"raw_amount" numeric,
	"currency" varchar(10) DEFAULT 'CNY',
	"raw_receipt" jsonb,
	"_created_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_created_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	"_updated_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_updated_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL
);
--> statement-breakpoint
CREATE TABLE "creative_tracking_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_date" date NOT NULL,
	"status" varchar(32) DEFAULT 'running' NOT NULL,
	"total_new_videos" integer DEFAULT 0 NOT NULL,
	"scripts_generated" integer DEFAULT 0 NOT NULL,
	"creator_results" jsonb DEFAULT '{}' NOT NULL,
	"error_message" text NOT NULL,
	"started_at" timestamptz (3),
	"completed_at" timestamptz (3),
	"_created_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_created_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	"_updated_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_updated_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	CONSTRAINT "creative_tracking_runs_run_date_unique" UNIQUE("run_date")
);
--> statement-breakpoint
CREATE TABLE "creative_videos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"creator_id" uuid,
	"platform_video_id" varchar(255) NOT NULL,
	"platform" varchar(50) DEFAULT 'douyin' NOT NULL,
	"title" varchar(500) NOT NULL,
	"video_url" text NOT NULL,
	"video_file_path" text NOT NULL,
	"content_type" varchar(50) DEFAULT 'video' NOT NULL,
	"analysis_status" varchar(32) DEFAULT 'pending' NOT NULL,
	"script_status" varchar(32) DEFAULT 'none' NOT NULL,
	"asr_text" text NOT NULL,
	"is_visual_only" boolean DEFAULT false NOT NULL,
	"creative_summary" text NOT NULL,
	"analysis_structure" jsonb DEFAULT '{}' NOT NULL,
	"matched_products" jsonb DEFAULT '[]' NOT NULL,
	"generated_script_ids" uuid[] DEFAULT '{}' NOT NULL,
	"error_message" text NOT NULL,
	"retry_count" integer DEFAULT 0 NOT NULL,
	"batch_date" date,
	"duration" numeric DEFAULT '0' NOT NULL,
	"_created_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_created_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	"_updated_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_updated_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL
);
--> statement-breakpoint
CREATE TABLE "creator_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(255) NOT NULL,
	"platform" varchar(50) DEFAULT 'douyin' NOT NULL,
	"profile_url" text NOT NULL,
	"account_type" varchar(50) DEFAULT 'other' NOT NULL,
	"content_focus" text NOT NULL,
	"is_enabled" boolean DEFAULT true NOT NULL,
	"last_fetched_at" timestamptz (3),
	"last_video_count" integer DEFAULT 0 NOT NULL,
	"priority" integer DEFAULT 0 NOT NULL,
	"remark" text NOT NULL,
	"_created_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_created_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	"_updated_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_updated_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL
);
--> statement-breakpoint
CREATE TABLE "custom_models" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"config_id" uuid NOT NULL,
	"model_id" varchar(200) NOT NULL,
	"capability_types" varchar(50)[] DEFAULT '{}' NOT NULL,
	"status" varchar(20) DEFAULT 'active' NOT NULL,
	"vendor" varchar(100),
	"billing_unit" varchar(50),
	"last_synced_at" timestamptz (3),
	"billing_rate" numeric DEFAULT '1' NOT NULL,
	"currency" varchar(10) DEFAULT 'POINTS',
	"input_price" numeric,
	"output_price" numeric,
	"display_name" varchar(200),
	"_created_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_created_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	"_updated_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_updated_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL
);
--> statement-breakpoint
CREATE TABLE "design_principles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"principle_no" integer NOT NULL,
	"key_name" varchar(100) NOT NULL,
	"title" varchar(200) NOT NULL,
	"description" text NOT NULL,
	"constraint_rule" text NOT NULL,
	"category_scope" varchar(100) DEFAULT 'all' NOT NULL,
	"is_enabled" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"_created_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_created_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	"_updated_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_updated_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	CONSTRAINT "design_principles_principle_no_unique" UNIQUE("principle_no")
);
--> statement-breakpoint
CREATE TABLE "errors" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" varchar(50) NOT NULL,
	"type" varchar(50) NOT NULL,
	"description" text NOT NULL,
	"related_product" varchar(100) NOT NULL,
	"occurrence_count" integer DEFAULT 0 NOT NULL,
	"scope" varchar(50) DEFAULT 'global' NOT NULL,
	"task_type" varchar(100),
	"provider_name" varchar(100),
	"model_name" varchar(100),
	"stage" varchar(100),
	"error_code" varchar(100),
	"request_snapshot" text,
	"resolved" boolean DEFAULT false NOT NULL,
	"resolved_note" text,
	"resolved_at" timestamptz (3),
	"_created_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_created_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	"_updated_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_updated_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	CONSTRAINT "errors_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "final_video_cover_frames" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"final_video_id" uuid NOT NULL,
	"frame_index" integer NOT NULL,
	"timestamp_ms" integer NOT NULL,
	"image_url" text NOT NULL,
	"file_path" text NOT NULL,
	"quality_score" numeric DEFAULT '0' NOT NULL,
	"clarity_score" numeric DEFAULT '0' NOT NULL,
	"composition_score" numeric DEFAULT '0' NOT NULL,
	"is_black_frame" boolean DEFAULT false NOT NULL,
	"is_blurred" boolean DEFAULT false NOT NULL,
	"is_overexposed" boolean DEFAULT false NOT NULL,
	"is_underexposed" boolean DEFAULT false NOT NULL,
	"has_subtitle_block" boolean DEFAULT false NOT NULL,
	"is_selected" boolean DEFAULT false NOT NULL,
	"rank_no" integer DEFAULT 0 NOT NULL,
	"_created_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_created_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	"_updated_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_updated_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL
);
--> statement-breakpoint
CREATE TABLE "final_videos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"task_no" varchar(50) NOT NULL,
	"product_code" varchar(100),
	"product_name" varchar(255) NOT NULL,
	"script_code" varchar(100),
	"script_name" varchar(255) NOT NULL,
	"character_id" uuid,
	"character_name" varchar(255) NOT NULL,
	"status" varchar(20) DEFAULT 'queued' NOT NULL,
	"progress" integer DEFAULT 0 NOT NULL,
	"total_shots" integer DEFAULT 0 NOT NULL,
	"resolution" varchar(20) DEFAULT '720p' NOT NULL,
	"aspect_ratio" varchar(20) DEFAULT '9:16' NOT NULL,
	"duration" varchar(20) NOT NULL,
	"file_size" bigint DEFAULT 0 NOT NULL,
	"result_url" text NOT NULL,
	"thumbnail_url" text NOT NULL,
	"show_chinese_subtitle" boolean DEFAULT false NOT NULL,
	"bgm_enabled" boolean DEFAULT false NOT NULL,
	"bgm_url" text NOT NULL,
	"transition_style" varchar(50) DEFAULT 'none' NOT NULL,
	"error_message" text NOT NULL,
	"precheck_detail" jsonb DEFAULT '{}' NOT NULL,
	"shot_materials" jsonb DEFAULT '[]' NOT NULL,
	"completed_at" timestamptz (3),
	"bgm_track_id" varchar(50),
	"bgm_volume" numeric DEFAULT '0.30',
	"bgm_ducking" boolean DEFAULT false,
	"subtitle_style" varchar(30) DEFAULT 'simple',
	"shot_order" text,
	"subtitle_animation" varchar(20) DEFAULT 'fade' NOT NULL,
	"enable_ken_burns" boolean DEFAULT false NOT NULL,
	"color_preset" varchar(20) DEFAULT 'vivid' NOT NULL,
	"show_stickers" boolean DEFAULT true NOT NULL,
	"show_progress_bar" boolean DEFAULT false NOT NULL,
	"show_brand_watermark" boolean DEFAULT false NOT NULL,
	"crf" integer DEFAULT 18 NOT NULL,
	"market" varchar(10) DEFAULT 'vn' NOT NULL,
	"tts_voice_id" varchar(100),
	"subtitle_position" varchar(20) DEFAULT 'bottom' NOT NULL,
	"subtitle_highlight_color" varchar(20) DEFAULT 'gold' NOT NULL,
	"cover_type" varchar(20) DEFAULT 'auto' NOT NULL,
	"cover_custom_url" text NOT NULL,
	"cover_ai_text" text NOT NULL,
	"preset_name" varchar(30) NOT NULL,
	"publish_title" varchar(255) NOT NULL,
	"publish_caption" text NOT NULL,
	"publish_hashtags" jsonb DEFAULT '[]' NOT NULL,
	"_created_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_created_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	"_updated_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_updated_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	CONSTRAINT "final_videos_task_no_unique" UNIQUE("task_no")
);
--> statement-breakpoint
CREATE TABLE "flow_run_shots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"shot_no" varchar(32) NOT NULL,
	"status" varchar(32) DEFAULT 'pending' NOT NULL,
	"video_task_id" uuid,
	"prompt" text,
	"reference_images" jsonb DEFAULT '[]',
	"storyboard_image_url" text,
	"duration" varchar(16),
	"error_message" text,
	"started_at" timestamptz (6),
	"completed_at" timestamptz (6),
	"_created_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_created_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	"_updated_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_updated_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL
);
--> statement-breakpoint
CREATE TABLE "flow_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_no" varchar(32) NOT NULL,
	"script_id" uuid NOT NULL,
	"product_id" uuid,
	"character_id" uuid,
	"market" varchar(16) DEFAULT 'vn',
	"status" varchar(32) DEFAULT 'queued' NOT NULL,
	"current_stage" varchar(32) DEFAULT 'prompt_assembly' NOT NULL,
	"stage_progress" numeric DEFAULT '0',
	"total_progress" numeric DEFAULT '0',
	"total_shots" integer DEFAULT 0,
	"completed_shots" integer DEFAULT 0,
	"failed_shots" integer DEFAULT 0,
	"shot_order" jsonb DEFAULT '[]',
	"resolution" varchar(16) DEFAULT '720p',
	"aspect_ratio" varchar(16) DEFAULT '9:16',
	"duration" varchar(16),
	"style_prompt" text,
	"auto_generate_title" boolean DEFAULT true,
	"final_video_id" uuid,
	"params_hash" varchar(64),
	"error_message" text,
	"script_code" varchar(64),
	"script_name" varchar(255),
	"product_code" varchar(64),
	"product_name" varchar(255),
	"character_name" varchar(255),
	"bgm_enabled" boolean DEFAULT false NOT NULL,
	"subtitle_enabled" boolean DEFAULT true NOT NULL,
	"selected_shot_nos" jsonb DEFAULT '[]' NOT NULL,
	"_created_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_created_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	"_updated_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_updated_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL
);
--> statement-breakpoint
CREATE TABLE "hook_test_reference_images" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"hook_test_id" uuid NOT NULL,
	"category" varchar(50) NOT NULL,
	"image_url" text NOT NULL,
	"thumbnail_url" text,
	"file_path" text,
	"bucket_id" text,
	"display_order" integer DEFAULT 0 NOT NULL,
	"label" varchar(255),
	"note" text,
	"source" varchar(50) DEFAULT 'manual' NOT NULL,
	"source_ref" varchar(255),
	"source_type" varchar(30) DEFAULT 'upload' NOT NULL,
	"source_ref_id" varchar(100),
	"_created_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_created_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	"_updated_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_updated_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL
);
--> statement-breakpoint
CREATE TABLE "hook_test_steps" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"hook_test_id" uuid NOT NULL,
	"step_no" integer NOT NULL,
	"stage" varchar(30) NOT NULL,
	"model_provider" varchar(50) NOT NULL,
	"model_name" varchar(255) NOT NULL,
	"prompt" text NOT NULL,
	"response" text NOT NULL,
	"score" integer,
	"status" varchar(20) DEFAULT 'pending' NOT NULL,
	"latency_ms" integer DEFAULT 0 NOT NULL,
	"error_message" text NOT NULL,
	"_created_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_created_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	"_updated_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_updated_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL
);
--> statement-breakpoint
CREATE TABLE "hook_tests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"product_code" varchar(100),
	"product_name" varchar(255) NOT NULL,
	"market" varchar(50) NOT NULL,
	"hook_type" varchar(50) NOT NULL,
	"variants_count" integer DEFAULT 3 NOT NULL,
	"clip_duration" varchar(20) DEFAULT '3s' NOT NULL,
	"auto_generate_image" boolean DEFAULT true NOT NULL,
	"auto_generate_video" boolean DEFAULT false NOT NULL,
	"status" varchar(50) DEFAULT 'pending' NOT NULL,
	"current_round" integer DEFAULT 0 NOT NULL,
	"max_rounds" integer DEFAULT 3 NOT NULL,
	"final_scores" jsonb DEFAULT '{}' NOT NULL,
	"error_message" text NOT NULL,
	"_created_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_created_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	"_updated_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_updated_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL
);
--> statement-breakpoint
CREATE TABLE "hook_variants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"hook_test_id" uuid NOT NULL,
	"rank" integer DEFAULT 0 NOT NULL,
	"hook_text" text NOT NULL,
	"visual_description" text NOT NULL,
	"dialogue" text NOT NULL,
	"score" integer DEFAULT 0 NOT NULL,
	"reasoning" text NOT NULL,
	"image_url" text NOT NULL,
	"image_model" varchar(255) NOT NULL,
	"video_task_id" uuid,
	"video_url" text NOT NULL,
	"issues" text NOT NULL,
	"_created_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_created_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	"_updated_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_updated_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL
);
--> statement-breakpoint
CREATE TABLE "operation_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"module" varchar(50) NOT NULL,
	"action" varchar(50) NOT NULL,
	"target_type" varchar(50) NOT NULL,
	"target_code" varchar(100) NOT NULL,
	"target_name" varchar(255) NOT NULL,
	"detail" text NOT NULL,
	"status" varchar(20) DEFAULT 'success' NOT NULL,
	"error_message" text NOT NULL,
	"operator" "user_profile",
	"operator_name" varchar(100) NOT NULL,
	"_created_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_created_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	"_updated_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_updated_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL
);
--> statement-breakpoint
CREATE TABLE "product_image_set_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"set_id" uuid NOT NULL,
	"template_key" varchar(50) NOT NULL,
	"template_name" varchar(100) NOT NULL,
	"prompt" text NOT NULL,
	"negative_prompt" text,
	"status" varchar(30) DEFAULT 'queued' NOT NULL,
	"result_url" text,
	"thumbnail_url" text,
	"file_path" text,
	"thumb_file_path" text,
	"provider_name" varchar(100) NOT NULL,
	"model_name" varchar(100) NOT NULL,
	"points_charged" numeric DEFAULT '0' NOT NULL,
	"error_message" text,
	"latency_ms" integer,
	"completed_at" timestamptz (3),
	"selling_text_vi" text,
	"reference_image_urls" jsonb DEFAULT '[]' NOT NULL,
	"selling_text_zh" text,
	"sticker_position" varchar(30) DEFAULT 'top-left',
	"composite_result_url" text,
	"composite_file_path" text,
	"retry_count" integer DEFAULT 0 NOT NULL,
	"character_description" text,
	"_created_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_created_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	"_updated_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_updated_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL
);
--> statement-breakpoint
CREATE TABLE "product_image_sets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"set_no" varchar(50) NOT NULL,
	"product_code" varchar(100) NOT NULL,
	"product_name" varchar(255) NOT NULL,
	"market" varchar(20) DEFAULT 'vn' NOT NULL,
	"character_id" uuid,
	"character_name" varchar(255),
	"status" varchar(30) DEFAULT 'queued' NOT NULL,
	"total_images" integer DEFAULT 5 NOT NULL,
	"completed_images" integer DEFAULT 0 NOT NULL,
	"estimated_points" numeric DEFAULT '0' NOT NULL,
	"actual_points" numeric DEFAULT '0' NOT NULL,
	"error_message" text,
	"completed_at" timestamptz (3),
	"character_description" text,
	"character_reference_images" jsonb DEFAULT '[]' NOT NULL,
	"retry_count" integer DEFAULT 0 NOT NULL,
	"selling_copy_generated" boolean DEFAULT false NOT NULL,
	"_created_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_created_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	"_updated_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_updated_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	CONSTRAINT "product_image_sets_set_no_unique" UNIQUE("set_no")
);
--> statement-breakpoint
CREATE TABLE "product_image_template_defs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"category" varchar(100) DEFAULT 'general' NOT NULL,
	"template_key" varchar(100) NOT NULL,
	"name" varchar(200) NOT NULL,
	"purpose" text,
	"prompt_template" text NOT NULL,
	"negative_prompt" text,
	"aspect_ratio" varchar(20) DEFAULT '9:16' NOT NULL,
	"ref_image_strategy" varchar(50) DEFAULT 'product_and_character' NOT NULL,
	"sticker_position" varchar(50) DEFAULT 'top-left' NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_enabled" boolean DEFAULT true NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"layout_type" varchar(50) DEFAULT 'free' NOT NULL,
	"layout_regions" jsonb DEFAULT '[]' NOT NULL,
	"text_zones" jsonb DEFAULT '[]' NOT NULL,
	"max_title_chars" integer DEFAULT 30 NOT NULL,
	"max_subtitle_chars" integer DEFAULT 60 NOT NULL,
	"sample_image_url" text,
	"selling_points" jsonb DEFAULT '[]' NOT NULL,
	"template_group" varchar(50) DEFAULT 'main_hero' NOT NULL,
	"design_principle_refs" varchar(100)[] DEFAULT '{}' NOT NULL,
	"text_policy" jsonb DEFAULT '{}' NOT NULL,
	"ab_variants" jsonb DEFAULT '[]' NOT NULL,
	"principle_version" integer DEFAULT 1 NOT NULL,
	"_created_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_created_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	"_updated_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_updated_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL
);
--> statement-breakpoint
CREATE TABLE "products" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" varchar(100) NOT NULL,
	"name" varchar(255) NOT NULL,
	"category" varchar(100) NOT NULL,
	"selling_points" jsonb DEFAULT '[]' NOT NULL,
	"target_audience" varchar(255) NOT NULL,
	"pain_points" text NOT NULL,
	"unique_selling_point" text NOT NULL,
	"material" varchar(255) NOT NULL,
	"size_spec" text NOT NULL,
	"how_to_use" text NOT NULL,
	"hook_type" varchar(100) NOT NULL,
	"negative_constraints" text NOT NULL,
	"recommended_scene" text NOT NULL,
	"ref_images" jsonb DEFAULT '[]' NOT NULL,
	"description" text NOT NULL,
	"style_tags" varchar(100)[] DEFAULT '{}' NOT NULL,
	"short_video_score" integer DEFAULT 3 NOT NULL,
	"visual_impact_score" integer DEFAULT 3 NOT NULL,
	"extract_status" varchar(20) DEFAULT 'success' NOT NULL,
	"extract_error_msg" text,
	"cost" numeric DEFAULT '0' NOT NULL,
	"function_desc" text NOT NULL,
	"_created_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_created_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	"_updated_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_updated_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	CONSTRAINT "products_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "prompt_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" varchar(100) NOT NULL,
	"scene" varchar(50) NOT NULL,
	"template_key" varchar(50) NOT NULL,
	"name" varchar(200) NOT NULL,
	"prompt_template" text NOT NULL,
	"negative_prompt" text,
	"extra_negative" text,
	"market" varchar(20),
	"is_enabled" boolean DEFAULT true NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"is_builtin" boolean DEFAULT false NOT NULL,
	"category" varchar(100),
	"product_code" varchar(100),
	"_created_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_created_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	"_updated_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_updated_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL
);
--> statement-breakpoint
CREATE TABLE "scripts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" varchar(100) NOT NULL,
	"source" varchar(50) NOT NULL,
	"category" varchar(100) NOT NULL,
	"market" varchar(50) NOT NULL,
	"duration" varchar(50) NOT NULL,
	"hook_type" varchar(100) NOT NULL,
	"quality" varchar(20) DEFAULT '普通' NOT NULL,
	"master_structure" jsonb DEFAULT '{}' NOT NULL,
	"localization" jsonb DEFAULT '{}' NOT NULL,
	"before_after" text NOT NULL,
	"shots" jsonb DEFAULT '[]' NOT NULL,
	"full_narration" text NOT NULL,
	"negative_prompts" jsonb DEFAULT '[]' NOT NULL,
	"related_product_code" varchar(100),
	"reference_video" text NOT NULL,
	"reference_video_url" text NOT NULL,
	"character_id" uuid,
	"character_name" varchar(255) NOT NULL,
	"title" varchar(255) NOT NULL,
	"description" text NOT NULL,
	"status" varchar(50) DEFAULT 'completed' NOT NULL,
	"call_to_action" text NOT NULL,
	"sticker_config" jsonb DEFAULT '{}' NOT NULL,
	"storyboard_gen_status" varchar(32) DEFAULT 'idle' NOT NULL,
	"storyboard_gen_error" text,
	"storyboard_gen_started_at" timestamptz (6),
	"storyboard_gen_completed_at" timestamptz (6),
	"category_fit" jsonb DEFAULT '{}' NOT NULL,
	"parent_script_id" uuid,
	"variant_no" integer,
	"fission_warnings" jsonb DEFAULT '[]' NOT NULL,
	"publish_title" varchar(255) NOT NULL,
	"publish_caption" text NOT NULL,
	"publish_hashtags" jsonb DEFAULT '[]' NOT NULL,
	"publish_gen_status" varchar(20) DEFAULT 'idle' NOT NULL,
	"publish_gen_error" text NOT NULL,
	"_created_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_created_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	"_updated_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_updated_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	CONSTRAINT "scripts_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "skills" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"seq_no" integer NOT NULL,
	"name" varchar(255) NOT NULL,
	"stage" varchar(255) NOT NULL,
	"description" text NOT NULL,
	"selected_model" varchar(255) NOT NULL,
	"model_options" jsonb DEFAULT '[]' NOT NULL,
	"status" varchar(50) DEFAULT 'pending' NOT NULL,
	"task_type" varchar(50),
	"skill_type" varchar(50),
	"_created_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_created_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	"_updated_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_updated_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL
);
--> statement-breakpoint
CREATE TABLE "system_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"setting_key" varchar(100) NOT NULL,
	"setting_value" text NOT NULL,
	"value_type" varchar(20) DEFAULT 'string' NOT NULL,
	"description" varchar(255),
	"_created_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_created_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	"_updated_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_updated_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	CONSTRAINT "system_settings_setting_key_unique" UNIQUE("setting_key")
);
--> statement-breakpoint
CREATE TABLE "task_bindings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"task_type" varchar(50) NOT NULL,
	"primary_provider_id" uuid,
	"primary_model" varchar(255) NOT NULL,
	"fallback_providers" jsonb DEFAULT '[]' NOT NULL,
	"is_enabled" boolean DEFAULT true NOT NULL,
	"is_deprecated" boolean DEFAULT false NOT NULL,
	"_created_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_created_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	"_updated_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_updated_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	CONSTRAINT "task_bindings_task_type_unique" UNIQUE("task_type")
);
--> statement-breakpoint
CREATE TABLE "video_tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"task_no" varchar(50) NOT NULL,
	"task_type" varchar(20) DEFAULT 'video' NOT NULL,
	"status" varchar(20) DEFAULT 'queued' NOT NULL,
	"provider" varchar(20) DEFAULT 'provider_a' NOT NULL,
	"model" varchar(100) NOT NULL,
	"provider_task_id" varchar(100) NOT NULL,
	"product_code" varchar(100),
	"product_name" varchar(255) NOT NULL,
	"script_code" varchar(100),
	"script_name" varchar(255) NOT NULL,
	"character_id" uuid,
	"character_name" varchar(255) NOT NULL,
	"prompt" text NOT NULL,
	"reference_images" jsonb DEFAULT '[]' NOT NULL,
	"reference_videos" jsonb DEFAULT '[]' NOT NULL,
	"duration" varchar(20) NOT NULL,
	"resolution" varchar(20) NOT NULL,
	"aspect_ratio" varchar(20) NOT NULL,
	"estimated_points" integer DEFAULT 0 NOT NULL,
	"points_charged" integer DEFAULT 0 NOT NULL,
	"result_url" text NOT NULL,
	"thumbnail_url" text NOT NULL,
	"error_message" text NOT NULL,
	"completed_at" timestamptz (3),
	"shot_no" varchar(20) NOT NULL,
	"storyboard_image_url" text NOT NULL,
	"market" varchar(10) DEFAULT 'vn' NOT NULL,
	"provider_config_id" uuid,
	"source" varchar(20) DEFAULT 'production' NOT NULL,
	"ai_task_type" varchar(50) DEFAULT 'video_generation' NOT NULL,
	"_created_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_created_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	"_updated_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_updated_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	CONSTRAINT "video_tasks_task_no_unique" UNIQUE("task_no")
);
--> statement-breakpoint
CREATE TABLE "video_test_batches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"batch_name" varchar(200) NOT NULL,
	"target_provider_config_id" uuid NOT NULL,
	"target_model" varchar(100) NOT NULL,
	"total_count" integer DEFAULT 0 NOT NULL,
	"status" varchar(20) DEFAULT 'pending' NOT NULL,
	"result_summary" jsonb,
	"started_at" timestamptz (3),
	"completed_at" timestamptz (3),
	"market" varchar(20) DEFAULT 'vn' NOT NULL,
	"duration" varchar(10) DEFAULT '4s' NOT NULL,
	"_created_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_created_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	"_updated_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_updated_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL
);
--> statement-breakpoint
CREATE TABLE "video_test_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"batch_id" uuid NOT NULL,
	"index_no" integer NOT NULL,
	"product_id" uuid,
	"product_code" varchar(50),
	"product_name" varchar(200),
	"script_id" uuid,
	"script_code" varchar(50),
	"script_source" varchar(20) DEFAULT 'library' NOT NULL,
	"script_prompt" text,
	"duration" varchar(10),
	"video_task_id" uuid,
	"video_task_no" varchar(50),
	"status" varchar(20) DEFAULT 'pending' NOT NULL,
	"error_category" varchar(50),
	"error_message" text,
	"submitted_at" timestamptz (3),
	"completed_at" timestamptz (3),
	"duration_ms" integer,
	"result_url" text,
	"_created_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_created_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	"_updated_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_updated_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL
);
--> statement-breakpoint
CREATE TABLE "viral_recreation_tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"status" varchar(20) DEFAULT 'pending' NOT NULL,
	"current_stage" varchar(30) DEFAULT 'uploading' NOT NULL,
	"stage_progress" integer DEFAULT 0 NOT NULL,
	"error_message" text NOT NULL,
	"video_url" text NOT NULL,
	"video_file_path" text NOT NULL,
	"reference_video_url" text NOT NULL,
	"asr_text" text NOT NULL,
	"analysis_structure" jsonb DEFAULT '{}' NOT NULL,
	"matched_products" jsonb DEFAULT '[]' NOT NULL,
	"generated_scripts" jsonb DEFAULT '[]' NOT NULL,
	"selected_product_ids" varchar(100)[] DEFAULT '{}' NOT NULL,
	"duration" numeric DEFAULT '0' NOT NULL,
	"_created_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_created_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL,
	"_updated_at" timestamptz (3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"_updated_by" "user_profile" DEFAULT CASE
    WHEN (current_setting('app.user_id'::text, true) = ''::text) THEN NULL
);
--> statement-breakpoint
ALTER TABLE "agent_run_steps" ADD CONSTRAINT "agent_run_steps_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "public"."agent_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "authz_role_permissions" ADD CONSTRAINT "authz_role_permissions_permission_id_fkey" FOREIGN KEY ("permission_id") REFERENCES "public"."authz_permissions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "characters" ADD CONSTRAINT "fk_characters_related_product" FOREIGN KEY ("related_product_code") REFERENCES "public"."products"("code") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "characters" ADD CONSTRAINT "fk_characters_related_script" FOREIGN KEY ("related_script_code") REFERENCES "public"."scripts"("code") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consistency_checks" ADD CONSTRAINT "fk_consistency_checks_character" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consistency_checks" ADD CONSTRAINT "fk_consistency_checks_product" FOREIGN KEY ("product_code") REFERENCES "public"."products"("code") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consistency_checks" ADD CONSTRAINT "fk_consistency_checks_script" FOREIGN KEY ("script_id") REFERENCES "public"."scripts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cost_logs" ADD CONSTRAINT "fk_cost_logs_provider" FOREIGN KEY ("provider_id") REFERENCES "public"."api_configs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "creative_videos" ADD CONSTRAINT "creative_videos_creator_id_fkey" FOREIGN KEY ("creator_id") REFERENCES "public"."creator_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "custom_models" ADD CONSTRAINT "custom_models_config_id_fkey" FOREIGN KEY ("config_id") REFERENCES "public"."api_configs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "final_video_cover_frames" ADD CONSTRAINT "final_video_cover_frames_final_video_id_fkey" FOREIGN KEY ("final_video_id") REFERENCES "public"."final_videos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "final_videos" ADD CONSTRAINT "fk_final_videos_script" FOREIGN KEY ("script_code") REFERENCES "public"."scripts"("code") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "final_videos" ADD CONSTRAINT "fk_final_videos_character" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "final_videos" ADD CONSTRAINT "fk_final_videos_product_code" FOREIGN KEY ("product_code") REFERENCES "public"."products"("code") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "flow_run_shots" ADD CONSTRAINT "flow_run_shots_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "public"."flow_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hook_test_reference_images" ADD CONSTRAINT "hook_test_reference_images_hook_test_id_fkey" FOREIGN KEY ("hook_test_id") REFERENCES "public"."hook_tests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hook_test_steps" ADD CONSTRAINT "hook_test_steps_hook_test_id_fkey" FOREIGN KEY ("hook_test_id") REFERENCES "public"."hook_tests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hook_tests" ADD CONSTRAINT "fk_hook_tests_product_code" FOREIGN KEY ("product_code") REFERENCES "public"."products"("code") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hook_variants" ADD CONSTRAINT "hook_variants_hook_test_id_fkey" FOREIGN KEY ("hook_test_id") REFERENCES "public"."hook_tests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hook_variants" ADD CONSTRAINT "fk_hook_variants_video_task_id" FOREIGN KEY ("video_task_id") REFERENCES "public"."video_tasks"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_image_set_items" ADD CONSTRAINT "product_image_set_items_set_id_fkey" FOREIGN KEY ("set_id") REFERENCES "public"."product_image_sets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scripts" ADD CONSTRAINT "fk_scripts_related_product" FOREIGN KEY ("related_product_code") REFERENCES "public"."products"("code") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scripts" ADD CONSTRAINT "fk_scripts_character" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_bindings" ADD CONSTRAINT "fk_task_bindings_primary_provider" FOREIGN KEY ("primary_provider_id") REFERENCES "public"."api_configs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_tasks" ADD CONSTRAINT "fk_video_tasks_product" FOREIGN KEY ("product_code") REFERENCES "public"."products"("code") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_tasks" ADD CONSTRAINT "fk_video_tasks_provider_config" FOREIGN KEY ("provider_config_id") REFERENCES "public"."api_configs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_tasks" ADD CONSTRAINT "fk_video_tasks_script" FOREIGN KEY ("script_code") REFERENCES "public"."scripts"("code") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_tasks" ADD CONSTRAINT "fk_video_tasks_character" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_test_items" ADD CONSTRAINT "video_test_items_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "public"."video_test_batches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_agent_run_steps_run_id" ON "agent_run_steps" USING btree ("run_id");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_agent_run_steps_run_step" ON "agent_run_steps" USING btree ("run_id","step_no");--> statement-breakpoint
CREATE UNIQUE INDEX "agent_runs_run_no_key" ON "agent_runs" USING btree ("run_no");--> statement-breakpoint
CREATE INDEX "idx_agent_runs_status" ON "agent_runs" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_agent_runs_plan_hash" ON "agent_runs" USING btree ("plan_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "authz_permissions_action_subject_key" ON "authz_permissions" USING btree ("action","subject");--> statement-breakpoint
CREATE UNIQUE INDEX "authz_role_permissions_role_key_permission_id_key" ON "authz_role_permissions" USING btree ("role_key","permission_id");--> statement-breakpoint
CREATE UNIQUE INDEX "categories_name_key" ON "categories" USING btree ("name");--> statement-breakpoint
CREATE INDEX "idx_characters_recommended" ON "characters" USING btree ("is_recommended");--> statement-breakpoint
CREATE INDEX "idx_characters_related_product_code" ON "characters" USING btree ("related_product_code");--> statement-breakpoint
CREATE INDEX "idx_characters_market" ON "characters" USING btree ("market");--> statement-breakpoint
CREATE INDEX "idx_characters_created_at" ON "characters" USING btree ("_created_at");--> statement-breakpoint
CREATE INDEX "idx_characters_is_recommended" ON "characters" USING btree ("is_recommended");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_characters_code" ON "characters" USING btree ("code");--> statement-breakpoint
CREATE INDEX "idx_consistency_checks_script_id" ON "consistency_checks" USING btree ("script_id");--> statement-breakpoint
CREATE INDEX "idx_consistency_checks_product_code" ON "consistency_checks" USING btree ("product_code");--> statement-breakpoint
CREATE INDEX "idx_consistency_checks_status" ON "consistency_checks" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_consistency_checks_character_id" ON "consistency_checks" USING btree ("character_id");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_cost_budgets_month_unique" ON "cost_budgets" USING btree ("month");--> statement-breakpoint
CREATE INDEX "idx_cost_budgets_enabled" ON "cost_budgets" USING btree ("enabled");--> statement-breakpoint
CREATE INDEX "idx_cost_budgets_created_at" ON "cost_budgets" USING btree ("_created_at");--> statement-breakpoint
CREATE INDEX "idx_cost_logs_task_type" ON "cost_logs" USING btree ("task_type");--> statement-breakpoint
CREATE INDEX "idx_cost_logs_created_at" ON "cost_logs" USING btree ("_created_at");--> statement-breakpoint
CREATE INDEX "idx_cost_logs_provider" ON "cost_logs" USING btree ("provider_id");--> statement-breakpoint
CREATE INDEX "idx_cost_logs_status" ON "cost_logs" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_cost_logs_ref" ON "cost_logs" USING btree ("ref_type","ref_id");--> statement-breakpoint
CREATE INDEX "idx_cost_logs_record_type" ON "cost_logs" USING btree ("record_type");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_cost_logs_unique_ref_record" ON "cost_logs" USING btree ("ref_type","ref_id","record_type","status");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_ctr_run_date" ON "creative_tracking_runs" USING btree ("run_date");--> statement-breakpoint
CREATE INDEX "idx_ctr_status" ON "creative_tracking_runs" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_cv_platform_video_id" ON "creative_videos" USING btree ("platform","platform_video_id");--> statement-breakpoint
CREATE INDEX "idx_cv_analysis_status" ON "creative_videos" USING btree ("analysis_status");--> statement-breakpoint
CREATE INDEX "idx_cv_script_status" ON "creative_videos" USING btree ("script_status");--> statement-breakpoint
CREATE INDEX "idx_cv_creator_id" ON "creative_videos" USING btree ("creator_id");--> statement-breakpoint
CREATE INDEX "idx_cv_batch_date" ON "creative_videos" USING btree ("batch_date");--> statement-breakpoint
CREATE INDEX "idx_creator_accounts_platform" ON "creator_accounts" USING btree ("platform");--> statement-breakpoint
CREATE INDEX "idx_creator_accounts_is_enabled" ON "creator_accounts" USING btree ("is_enabled");--> statement-breakpoint
CREATE INDEX "idx_creator_accounts_priority" ON "creator_accounts" USING btree ("priority");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_custom_models_config_model" ON "custom_models" USING btree ("config_id","model_id");--> statement-breakpoint
CREATE INDEX "idx_custom_models_config_status" ON "custom_models" USING btree ("config_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_dp_no" ON "design_principles" USING btree ("principle_no");--> statement-breakpoint
CREATE INDEX "idx_dp_enabled" ON "design_principles" USING btree ("is_enabled","sort_order");--> statement-breakpoint
CREATE UNIQUE INDEX "errors_code_key" ON "errors" USING btree ("code");--> statement-breakpoint
CREATE INDEX "idx_errors_task_type_model" ON "errors" USING btree ("task_type","model_name");--> statement-breakpoint
CREATE INDEX "idx_errors_resolved" ON "errors" USING btree ("resolved");--> statement-breakpoint
CREATE INDEX "idx_fvcf_final_video_id" ON "final_video_cover_frames" USING btree ("final_video_id");--> statement-breakpoint
CREATE INDEX "idx_fvcf_selected" ON "final_video_cover_frames" USING btree ("final_video_id","is_selected");--> statement-breakpoint
CREATE UNIQUE INDEX "final_videos_task_no_key" ON "final_videos" USING btree ("task_no");--> statement-breakpoint
CREATE INDEX "idx_final_videos_status" ON "final_videos" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_final_videos_product_code" ON "final_videos" USING btree ("product_code");--> statement-breakpoint
CREATE INDEX "idx_final_videos_script_code" ON "final_videos" USING btree ("script_code");--> statement-breakpoint
CREATE INDEX "idx_final_videos_created_at" ON "final_videos" USING btree ("_created_at");--> statement-breakpoint
CREATE INDEX "idx_final_videos_character_id" ON "final_videos" USING btree ("character_id");--> statement-breakpoint
CREATE UNIQUE INDEX "flow_run_shots_run_id_shot_no_key" ON "flow_run_shots" USING btree ("run_id","shot_no");--> statement-breakpoint
CREATE INDEX "idx_flow_run_shots_run_id" ON "flow_run_shots" USING btree ("run_id");--> statement-breakpoint
CREATE INDEX "idx_flow_run_shots_status" ON "flow_run_shots" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_flow_runs_status" ON "flow_runs" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_flow_runs_script_id" ON "flow_runs" USING btree ("script_id");--> statement-breakpoint
CREATE INDEX "idx_hook_test_refs_hook_test_id" ON "hook_test_reference_images" USING btree ("hook_test_id");--> statement-breakpoint
CREATE INDEX "idx_hook_test_refs_category" ON "hook_test_reference_images" USING btree ("category");--> statement-breakpoint
CREATE INDEX "idx_hook_test_refs_order" ON "hook_test_reference_images" USING btree ("display_order");--> statement-breakpoint
CREATE INDEX "idx_htri_source_type" ON "hook_test_reference_images" USING btree ("source_type");--> statement-breakpoint
CREATE INDEX "idx_htri_source_ref" ON "hook_test_reference_images" USING btree ("source_ref_id");--> statement-breakpoint
CREATE INDEX "idx_hook_test_steps_hook_test_id" ON "hook_test_steps" USING btree ("hook_test_id");--> statement-breakpoint
CREATE INDEX "idx_hook_test_steps_stage" ON "hook_test_steps" USING btree ("stage");--> statement-breakpoint
CREATE INDEX "idx_hook_test_steps_status" ON "hook_test_steps" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_hook_tests_product_code" ON "hook_tests" USING btree ("product_code");--> statement-breakpoint
CREATE INDEX "idx_hook_tests_created_at" ON "hook_tests" USING btree ("_created_at");--> statement-breakpoint
CREATE INDEX "idx_hook_tests_status" ON "hook_tests" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_hook_tests_market" ON "hook_tests" USING btree ("market");--> statement-breakpoint
CREATE INDEX "idx_hook_variants_hook_test_id" ON "hook_variants" USING btree ("hook_test_id");--> statement-breakpoint
CREATE INDEX "idx_hook_variants_rank" ON "hook_variants" USING btree ("rank");--> statement-breakpoint
CREATE INDEX "idx_hook_variants_video_task_id" ON "hook_variants" USING btree ("video_task_id");--> statement-breakpoint
CREATE INDEX "idx_operation_logs_created_at" ON "operation_logs" USING btree ("_created_at");--> statement-breakpoint
CREATE INDEX "idx_operation_logs_module" ON "operation_logs" USING btree ("module");--> statement-breakpoint
CREATE INDEX "idx_operation_logs_action" ON "operation_logs" USING btree ("action");--> statement-breakpoint
CREATE INDEX "idx_operation_logs_status" ON "operation_logs" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_operation_logs_target_code" ON "operation_logs" USING btree ("target_code");--> statement-breakpoint
CREATE INDEX "idx_operation_logs_target_name" ON "operation_logs" USING btree ("target_name");--> statement-breakpoint
CREATE INDEX "idx_product_image_set_items_set_id" ON "product_image_set_items" USING btree ("set_id");--> statement-breakpoint
CREATE INDEX "idx_product_image_set_items_status" ON "product_image_set_items" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_product_image_set_items_set_template" ON "product_image_set_items" USING btree ("set_id","template_key");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_product_image_sets_set_no" ON "product_image_sets" USING btree ("set_no");--> statement-breakpoint
CREATE INDEX "idx_product_image_sets_product_code" ON "product_image_sets" USING btree ("product_code");--> statement-breakpoint
CREATE INDEX "idx_product_image_sets_status" ON "product_image_sets" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_product_image_sets_created_at" ON "product_image_sets" USING btree ("_created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_pitd_category_key" ON "product_image_template_defs" USING btree ("category","template_key");--> statement-breakpoint
CREATE INDEX "idx_pitd_category_enabled" ON "product_image_template_defs" USING btree ("category","is_enabled","sort_order");--> statement-breakpoint
CREATE UNIQUE INDEX "products_code_key" ON "products" USING btree ("code");--> statement-breakpoint
CREATE INDEX "idx_products_category" ON "products" USING btree ("category");--> statement-breakpoint
CREATE INDEX "idx_products_created_at" ON "products" USING btree ("_created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_pt_scene_key_prod_cat_market" ON "prompt_templates" USING btree ("scene","template_key","product_code","category","market");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_pt_scene_key_prod_cat_global" ON "prompt_templates" USING btree ("scene","template_key","product_code","category");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_pt_scene_key_prod_market" ON "prompt_templates" USING btree ("scene","template_key","product_code","market");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_pt_scene_key_prod_global" ON "prompt_templates" USING btree ("scene","template_key","product_code");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_pt_scene_key_cat_market" ON "prompt_templates" USING btree ("scene","template_key","category","market");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_pt_scene_key_cat_global" ON "prompt_templates" USING btree ("scene","template_key","category");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_pt_scene_key_global_market" ON "prompt_templates" USING btree ("scene","template_key","market");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_pt_scene_key_global" ON "prompt_templates" USING btree ("scene","template_key");--> statement-breakpoint
CREATE INDEX "idx_pt_category" ON "prompt_templates" USING btree ("category");--> statement-breakpoint
CREATE INDEX "idx_pt_product_code" ON "prompt_templates" USING btree ("product_code");--> statement-breakpoint
CREATE UNIQUE INDEX "scripts_code_key" ON "scripts" USING btree ("code");--> statement-breakpoint
CREATE INDEX "idx_scripts_market" ON "scripts" USING btree ("market");--> statement-breakpoint
CREATE INDEX "idx_scripts_category" ON "scripts" USING btree ("category");--> statement-breakpoint
CREATE INDEX "idx_scripts_source" ON "scripts" USING btree ("source");--> statement-breakpoint
CREATE INDEX "idx_scripts_status" ON "scripts" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_scripts_related_product_code" ON "scripts" USING btree ("related_product_code");--> statement-breakpoint
CREATE INDEX "idx_scripts_created_at" ON "scripts" USING btree ("_created_at");--> statement-breakpoint
CREATE INDEX "idx_scripts_storyboard_gen_status" ON "scripts" USING btree ("storyboard_gen_status");--> statement-breakpoint
CREATE INDEX "idx_scripts_parent_script_id" ON "scripts" USING btree ("parent_script_id");--> statement-breakpoint
CREATE INDEX "idx_scripts_fission_status" ON "scripts" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "system_settings_setting_key_key" ON "system_settings" USING btree ("setting_key");--> statement-breakpoint
CREATE INDEX "idx_system_settings_key" ON "system_settings" USING btree ("setting_key");--> statement-breakpoint
CREATE UNIQUE INDEX "task_bindings_task_type_key" ON "task_bindings" USING btree ("task_type");--> statement-breakpoint
CREATE INDEX "idx_task_bindings_task_type" ON "task_bindings" USING btree ("task_type");--> statement-breakpoint
CREATE INDEX "idx_task_bindings_primary_provider_id" ON "task_bindings" USING btree ("primary_provider_id");--> statement-breakpoint
CREATE UNIQUE INDEX "video_tasks_task_no_key" ON "video_tasks" USING btree ("task_no");--> statement-breakpoint
CREATE INDEX "idx_video_tasks_status" ON "video_tasks" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_video_tasks_task_no" ON "video_tasks" USING btree ("task_no");--> statement-breakpoint
CREATE INDEX "idx_video_tasks_product_code" ON "video_tasks" USING btree ("product_code");--> statement-breakpoint
CREATE INDEX "idx_video_tasks_created_at" ON "video_tasks" USING btree ("_created_at");--> statement-breakpoint
CREATE INDEX "idx_video_tasks_script_code" ON "video_tasks" USING btree ("script_code");--> statement-breakpoint
CREATE INDEX "idx_video_tasks_character_id" ON "video_tasks" USING btree ("character_id");--> statement-breakpoint
CREATE INDEX "idx_video_tasks_provider_config_id" ON "video_tasks" USING btree ("provider_config_id");--> statement-breakpoint
CREATE INDEX "idx_video_tasks_source" ON "video_tasks" USING btree ("source");--> statement-breakpoint
CREATE INDEX "idx_video_tasks_ai_task_type" ON "video_tasks" USING btree ("ai_task_type");--> statement-breakpoint
CREATE INDEX "idx_video_test_batches_status" ON "video_test_batches" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_video_test_batches_created_at" ON "video_test_batches" USING btree ("_created_at");--> statement-breakpoint
CREATE INDEX "idx_video_test_batches_target_model" ON "video_test_batches" USING btree ("target_model");--> statement-breakpoint
CREATE INDEX "idx_video_test_items_batch_id" ON "video_test_items" USING btree ("batch_id");--> statement-breakpoint
CREATE INDEX "idx_video_test_items_status" ON "video_test_items" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_video_test_items_video_task_id" ON "video_test_items" USING btree ("video_task_id");--> statement-breakpoint
CREATE INDEX "idx_viral_recreation_tasks_status" ON "viral_recreation_tasks" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_viral_recreation_tasks_created_at" ON "viral_recreation_tasks" USING btree ("_created_at");