CREATE TABLE "home_exercise_prescriptions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"episode_id" uuid NOT NULL,
	"session_id" uuid,
	"exercise_name" text NOT NULL,
	"instructions" text,
	"sets" integer,
	"repetitions" integer,
	"duration_minutes" integer,
	"times_per_day" integer,
	"start_date" date NOT NULL,
	"end_date" date,
	"status" text DEFAULT 'active' NOT NULL,
	"stopped_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "home_exercises_status_chk" CHECK ("home_exercise_prescriptions"."status" in ('active', 'stopped')),
	CONSTRAINT "home_exercises_stop_chk" CHECK ("home_exercise_prescriptions"."status" <> 'stopped' or "home_exercise_prescriptions"."stopped_reason" is not null),
	CONSTRAINT "home_exercises_dates_chk" CHECK ("home_exercise_prescriptions"."end_date" is null or "home_exercise_prescriptions"."end_date" >= "home_exercise_prescriptions"."start_date"),
	CONSTRAINT "home_exercises_numbers_chk" CHECK (coalesce("home_exercise_prescriptions"."sets", 1) between 1 and 50 and coalesce("home_exercise_prescriptions"."repetitions", 1) between 1 and 500 and coalesce("home_exercise_prescriptions"."duration_minutes", 1) between 1 and 240 and coalesce("home_exercise_prescriptions"."times_per_day", 1) between 1 and 12)
);
--> statement-breakpoint
CREATE TABLE "modality_definitions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid,
	"modality_code" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"label_fa" text NOT NULL,
	"parameter_schema" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"sort_order" integer DEFAULT 100 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "modality_definitions_code_uq" UNIQUE NULLS NOT DISTINCT("organization_id","modality_code","version"),
	CONSTRAINT "modality_definitions_status_chk" CHECK ("modality_definitions"."status" in ('active','retired'))
);
--> statement-breakpoint
CREATE TABLE "session_modalities" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"modality_definition_id" uuid NOT NULL,
	"region_code" text,
	"side_code" text,
	"prescribed_parameters" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"performed_parameters" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"response_code" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "session_modalities_region_chk" CHECK ("session_modalities"."region_code" is null or "session_modalities"."region_code" in ('LF', 'RF', 'LH', 'RH', 'cervical', 'thoracolumbar', 'lumbosacral', 'pelvis', 'whole_body', 'other')),
	CONSTRAINT "session_modalities_side_chk" CHECK ("session_modalities"."side_code" is null or "session_modalities"."side_code" in ('left', 'right', 'bilateral')),
	CONSTRAINT "session_modalities_response_chk" CHECK ("session_modalities"."response_code" is null or "session_modalities"."response_code" in ('good', 'moderate', 'poor'))
);
--> statement-breakpoint
CREATE TABLE "treatment_sessions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"episode_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"facility_id" uuid NOT NULL,
	"therapist_id" uuid NOT NULL,
	"scheduled_start" timestamp with time zone NOT NULL,
	"scheduled_end" timestamp with time zone NOT NULL,
	"started_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	"status" text DEFAULT 'scheduled' NOT NULL,
	"cancel_reason" text,
	"overlap_override_reason" text,
	"pre_session_notes" text,
	"tolerance_code" text,
	"response_notes" text,
	"adverse_event" text,
	"next_plan" text,
	"progress_rating" text,
	"needs_comprehensive_assessment" boolean DEFAULT false NOT NULL,
	"finalized_at" timestamp with time zone,
	"finalized_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "treatment_sessions_org_id_uq" UNIQUE("organization_id","id"),
	CONSTRAINT "treatment_sessions_time_chk" CHECK ("treatment_sessions"."scheduled_end" > "treatment_sessions"."scheduled_start"),
	CONSTRAINT "treatment_sessions_actual_time_chk" CHECK ("treatment_sessions"."ended_at" is null or "treatment_sessions"."started_at" is null or "treatment_sessions"."ended_at" > "treatment_sessions"."started_at"),
	CONSTRAINT "treatment_sessions_status_chk" CHECK ("treatment_sessions"."status" in ('scheduled', 'completed', 'cancelled', 'no_show', 'legacy_unknown')),
	CONSTRAINT "treatment_sessions_cancel_reason_chk" CHECK ("treatment_sessions"."status" not in ('cancelled','no_show') or ("treatment_sessions"."cancel_reason" is not null and length(trim("treatment_sessions"."cancel_reason")) > 0)),
	CONSTRAINT "treatment_sessions_finalized_chk" CHECK ("treatment_sessions"."finalized_at" is null or "treatment_sessions"."status" = 'completed'),
	CONSTRAINT "treatment_sessions_tolerance_chk" CHECK ("treatment_sessions"."tolerance_code" is null or "treatment_sessions"."tolerance_code" in ('good', 'moderate', 'poor')),
	CONSTRAINT "treatment_sessions_progress_chk" CHECK ("treatment_sessions"."progress_rating" is null or "treatment_sessions"."progress_rating" in ('excellent', 'good', 'stable', 'poor'))
);
--> statement-breakpoint
ALTER TABLE "home_exercise_prescriptions" ADD CONSTRAINT "home_exercises_episode_fk" FOREIGN KEY ("organization_id","episode_id") REFERENCES "public"."rehabilitation_episodes"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "home_exercise_prescriptions" ADD CONSTRAINT "home_exercises_session_fk" FOREIGN KEY ("organization_id","session_id") REFERENCES "public"."treatment_sessions"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "modality_definitions" ADD CONSTRAINT "modality_definitions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_modalities" ADD CONSTRAINT "session_modalities_modality_definition_id_modality_definitions_id_fk" FOREIGN KEY ("modality_definition_id") REFERENCES "public"."modality_definitions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_modalities" ADD CONSTRAINT "session_modalities_session_fk" FOREIGN KEY ("organization_id","session_id") REFERENCES "public"."treatment_sessions"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "treatment_sessions" ADD CONSTRAINT "treatment_sessions_therapist_id_users_id_fk" FOREIGN KEY ("therapist_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "treatment_sessions" ADD CONSTRAINT "treatment_sessions_episode_fk" FOREIGN KEY ("organization_id","episode_id") REFERENCES "public"."rehabilitation_episodes"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "treatment_sessions" ADD CONSTRAINT "treatment_sessions_patient_fk" FOREIGN KEY ("organization_id","patient_id") REFERENCES "public"."patients"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "treatment_sessions" ADD CONSTRAINT "treatment_sessions_facility_fk" FOREIGN KEY ("organization_id","facility_id") REFERENCES "public"."facilities"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "home_exercises_episode_idx" ON "home_exercise_prescriptions" USING btree ("organization_id","episode_id");--> statement-breakpoint
CREATE INDEX "session_modalities_session_idx" ON "session_modalities" USING btree ("organization_id","session_id");--> statement-breakpoint
CREATE INDEX "treatment_sessions_calendar_idx" ON "treatment_sessions" USING btree ("organization_id","therapist_id","scheduled_start");--> statement-breakpoint
CREATE INDEX "treatment_sessions_episode_idx" ON "treatment_sessions" USING btree ("organization_id","episode_id","scheduled_start");--> statement-breakpoint
CREATE INDEX "treatment_sessions_day_idx" ON "treatment_sessions" USING btree ("organization_id","scheduled_start");