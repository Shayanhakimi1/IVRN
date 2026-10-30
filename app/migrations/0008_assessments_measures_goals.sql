CREATE TABLE "assessment_amendments" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"assessment_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"amended_by" uuid NOT NULL,
	"amended_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assessment_amendments_org_id_uq" UNIQUE("organization_id","id"),
	CONSTRAINT "assessment_amendments_reason_chk" CHECK (length(trim("assessment_amendments"."reason")) > 0)
);
--> statement-breakpoint
CREATE TABLE "assessment_answers" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"assessment_id" uuid NOT NULL,
	"field_id" uuid NOT NULL,
	"instance_key" text DEFAULT '' NOT NULL,
	"clinical_measurement_id" uuid,
	"value_numeric" numeric,
	"value_text" text,
	"value_boolean" boolean,
	"value_option_code" text,
	"value_date" date,
	"value_jsonb" jsonb,
	"missing_reason" text,
	"amendment_id" uuid,
	"superseded_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assessment_answers_one_value_chk" CHECK (num_nonnulls("assessment_answers"."clinical_measurement_id", "assessment_answers"."value_numeric", "assessment_answers"."value_text", "assessment_answers"."value_boolean", "assessment_answers"."value_option_code", "assessment_answers"."value_date", "assessment_answers"."value_jsonb", "assessment_answers"."missing_reason") = 1),
	CONSTRAINT "assessment_answers_missing_chk" CHECK ("assessment_answers"."missing_reason" is null or "assessment_answers"."missing_reason" in ('not_assessed', 'not_assessable', 'not_available'))
);
--> statement-breakpoint
CREATE TABLE "assessment_fields" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"template_version_id" uuid NOT NULL,
	"field_key" text NOT NULL,
	"section_key" text NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL,
	"data_type" text NOT NULL,
	"label_fa" text NOT NULL,
	"help_text_fa" text,
	"required_rule" jsonb,
	"unit_code" text,
	"options" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"validation" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"visibility_rule" jsonb,
	"measure_definition_id" uuid,
	"repeat_per" text DEFAULT 'none' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "assessment_fields_key_uq" UNIQUE("template_version_id","field_key"),
	CONSTRAINT "assessment_fields_key_chk" CHECK ("assessment_fields"."field_key" ~ '^[a-z][a-z0-9_]{1,62}$'),
	CONSTRAINT "assessment_fields_type_chk" CHECK ("assessment_fields"."data_type" in ('number', 'integer', 'text', 'boolean', 'single_select', 'multi_select', 'date', 'time', 'measurement')),
	CONSTRAINT "assessment_fields_repeat_chk" CHECK ("assessment_fields"."repeat_per" in ('none', 'limb', 'gait_context')),
	CONSTRAINT "assessment_fields_measure_chk" CHECK (("assessment_fields"."data_type" = 'measurement') = ("assessment_fields"."measure_definition_id" is not null))
);
--> statement-breakpoint
CREATE TABLE "assessment_template_versions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"template_id" uuid NOT NULL,
	"version_number" integer NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"sections" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"schema_snapshot" jsonb,
	"published_at" timestamp with time zone,
	"published_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "template_versions_org_id_uq" UNIQUE("organization_id","id"),
	CONSTRAINT "template_versions_number_uq" UNIQUE("template_id","version_number"),
	CONSTRAINT "template_versions_status_chk" CHECK ("assessment_template_versions"."status" in ('draft', 'published')),
	CONSTRAINT "template_versions_published_chk" CHECK ("assessment_template_versions"."status" <> 'published' or ("assessment_template_versions"."schema_snapshot" is not null and "assessment_template_versions"."published_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "assessment_templates" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"track_code" text NOT NULL,
	"name_fa" text NOT NULL,
	"description_fa" text,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "assessment_templates_org_id_uq" UNIQUE("organization_id","id"),
	CONSTRAINT "assessment_templates_track_chk" CHECK ("assessment_templates"."track_code" in ('common', 'neurology', 'orthopedics', 'weight_management', 'combined')),
	CONSTRAINT "assessment_templates_status_chk" CHECK ("assessment_templates"."status" in ('active', 'inactive'))
);
--> statement-breakpoint
CREATE TABLE "assessments" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"episode_id" uuid NOT NULL,
	"facility_id" uuid NOT NULL,
	"template_version_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"session_id" uuid,
	"status" text DEFAULT 'draft' NOT NULL,
	"assessed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"assessed_by" uuid NOT NULL,
	"finalized_at" timestamp with time zone,
	"finalized_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "assessments_org_id_uq" UNIQUE("organization_id","id"),
	CONSTRAINT "assessments_kind_chk" CHECK ("assessments"."kind" in ('initial', 'progress', 'discharge', 'session_short')),
	CONSTRAINT "assessments_status_chk" CHECK ("assessments"."status" in ('draft', 'finalized')),
	CONSTRAINT "assessments_finalized_chk" CHECK ("assessments"."status" <> 'finalized' or "assessments"."finalized_at" is not null)
);
--> statement-breakpoint
CREATE TABLE "clinical_goal_revisions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"goal_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"changes" jsonb NOT NULL,
	"revised_by" uuid NOT NULL,
	"revised_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "goal_revisions_reason_chk" CHECK (length(trim("clinical_goal_revisions"."reason")) > 0)
);
--> statement-breakpoint
CREATE TABLE "clinical_goals" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"episode_id" uuid NOT NULL,
	"measure_definition_id" uuid NOT NULL,
	"side_code" text,
	"limb_code" text,
	"context_code" text,
	"baseline_value" numeric,
	"target_value" numeric NOT NULL,
	"target_unit" text,
	"direction" text NOT NULL,
	"due_date" date,
	"status" text DEFAULT 'open' NOT NULL,
	"outcome_value" numeric,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "clinical_goals_org_id_uq" UNIQUE("organization_id","id"),
	CONSTRAINT "clinical_goals_status_chk" CHECK ("clinical_goals"."status" in ('open', 'achieved', 'not_achieved', 'cancelled')),
	CONSTRAINT "clinical_goals_direction_chk" CHECK ("clinical_goals"."direction" in ('higher', 'lower', 'target', 'none')),
	CONSTRAINT "clinical_goals_limb_chk" CHECK ("clinical_goals"."limb_code" is null or "clinical_goals"."limb_code" in ('LF', 'RF', 'LH', 'RH')),
	CONSTRAINT "clinical_goals_side_chk" CHECK ("clinical_goals"."side_code" is null or "clinical_goals"."side_code" in ('left', 'right', 'bilateral')),
	CONSTRAINT "clinical_goals_context_chk" CHECK ("clinical_goals"."context_code" is null or "clinical_goals"."context_code" in ('stance', 'walk', 'trot'))
);
--> statement-breakpoint
CREATE TABLE "clinical_measure_definitions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid,
	"measure_code" text NOT NULL,
	"scale_version" integer DEFAULT 1 NOT NULL,
	"label_fa" text NOT NULL,
	"data_type" text NOT NULL,
	"unit_code" text,
	"min" numeric,
	"max" numeric,
	"decimals" integer DEFAULT 0 NOT NULL,
	"options" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"direction_of_betterment" text DEFAULT 'none' NOT NULL,
	"definition_fa" text,
	"is_internal_scale" boolean DEFAULT false NOT NULL,
	"source_reference" text,
	"status" text DEFAULT 'draft' NOT NULL,
	"published_at" timestamp with time zone,
	"published_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "measure_definitions_code_uq" UNIQUE NULLS NOT DISTINCT("organization_id","measure_code","scale_version"),
	CONSTRAINT "measure_definitions_type_chk" CHECK ("clinical_measure_definitions"."data_type" in ('numeric', 'ordinal', 'code')),
	CONSTRAINT "measure_definitions_direction_chk" CHECK ("clinical_measure_definitions"."direction_of_betterment" in ('higher', 'lower', 'target', 'none')),
	CONSTRAINT "measure_definitions_status_chk" CHECK ("clinical_measure_definitions"."status" in ('draft', 'published', 'retired')),
	CONSTRAINT "measure_definitions_code_chk" CHECK ("clinical_measure_definitions"."measure_code" ~ '^[a-z][a-z0-9_]{1,62}$'),
	CONSTRAINT "measure_definitions_range_chk" CHECK ("clinical_measure_definitions"."min" is null or "clinical_measure_definitions"."max" is null or "clinical_measure_definitions"."min" <= "clinical_measure_definitions"."max"),
	CONSTRAINT "measure_definitions_decimals_chk" CHECK ("clinical_measure_definitions"."decimals" between 0 and 4),
	CONSTRAINT "measure_definitions_published_chk" CHECK ("clinical_measure_definitions"."status" <> 'published' or "clinical_measure_definitions"."published_at" is not null)
);
--> statement-breakpoint
CREATE TABLE "clinical_measurements" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"episode_id" uuid NOT NULL,
	"assessment_id" uuid,
	"session_id" uuid,
	"measure_definition_id" uuid NOT NULL,
	"value_numeric" numeric,
	"value_code" text,
	"unit_code" text,
	"side_code" text,
	"limb_code" text,
	"context_code" text,
	"method_code" text,
	"measured_at" timestamp with time zone NOT NULL,
	"measured_by" uuid NOT NULL,
	"superseded_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "clinical_measurements_org_id_uq" UNIQUE("organization_id","id"),
	CONSTRAINT "clinical_measurements_source_chk" CHECK (num_nonnulls("clinical_measurements"."assessment_id", "clinical_measurements"."session_id") = 1),
	CONSTRAINT "clinical_measurements_value_chk" CHECK (num_nonnulls("clinical_measurements"."value_numeric", "clinical_measurements"."value_code") >= 1),
	CONSTRAINT "clinical_measurements_unit_chk" CHECK ("clinical_measurements"."value_numeric" is null or "clinical_measurements"."unit_code" is not null),
	CONSTRAINT "clinical_measurements_limb_chk" CHECK ("clinical_measurements"."limb_code" is null or "clinical_measurements"."limb_code" in ('LF', 'RF', 'LH', 'RH')),
	CONSTRAINT "clinical_measurements_side_chk" CHECK ("clinical_measurements"."side_code" is null or "clinical_measurements"."side_code" in ('left', 'right', 'bilateral')),
	CONSTRAINT "clinical_measurements_context_chk" CHECK ("clinical_measurements"."context_code" is null or "clinical_measurements"."context_code" in ('stance', 'walk', 'trot'))
);
--> statement-breakpoint
ALTER TABLE "assessment_amendments" ADD CONSTRAINT "assessment_amendments_assessment_fk" FOREIGN KEY ("organization_id","assessment_id") REFERENCES "public"."assessments"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_answers" ADD CONSTRAINT "assessment_answers_field_id_assessment_fields_id_fk" FOREIGN KEY ("field_id") REFERENCES "public"."assessment_fields"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_answers" ADD CONSTRAINT "assessment_answers_assessment_fk" FOREIGN KEY ("organization_id","assessment_id") REFERENCES "public"."assessments"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_answers" ADD CONSTRAINT "assessment_answers_measurement_fk" FOREIGN KEY ("organization_id","clinical_measurement_id") REFERENCES "public"."clinical_measurements"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_answers" ADD CONSTRAINT "assessment_answers_amendment_fk" FOREIGN KEY ("organization_id","amendment_id") REFERENCES "public"."assessment_amendments"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_fields" ADD CONSTRAINT "assessment_fields_measure_definition_id_clinical_measure_definitions_id_fk" FOREIGN KEY ("measure_definition_id") REFERENCES "public"."clinical_measure_definitions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_fields" ADD CONSTRAINT "assessment_fields_version_fk" FOREIGN KEY ("organization_id","template_version_id") REFERENCES "public"."assessment_template_versions"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_template_versions" ADD CONSTRAINT "template_versions_template_fk" FOREIGN KEY ("organization_id","template_id") REFERENCES "public"."assessment_templates"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_templates" ADD CONSTRAINT "assessment_templates_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_episode_fk" FOREIGN KEY ("organization_id","episode_id") REFERENCES "public"."rehabilitation_episodes"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_patient_fk" FOREIGN KEY ("organization_id","patient_id") REFERENCES "public"."patients"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_facility_fk" FOREIGN KEY ("organization_id","facility_id") REFERENCES "public"."facilities"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_version_fk" FOREIGN KEY ("organization_id","template_version_id") REFERENCES "public"."assessment_template_versions"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_session_fk" FOREIGN KEY ("organization_id","session_id") REFERENCES "public"."treatment_sessions"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinical_goal_revisions" ADD CONSTRAINT "goal_revisions_goal_fk" FOREIGN KEY ("organization_id","goal_id") REFERENCES "public"."clinical_goals"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinical_goals" ADD CONSTRAINT "clinical_goals_measure_definition_id_clinical_measure_definitions_id_fk" FOREIGN KEY ("measure_definition_id") REFERENCES "public"."clinical_measure_definitions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinical_goals" ADD CONSTRAINT "clinical_goals_episode_fk" FOREIGN KEY ("organization_id","episode_id") REFERENCES "public"."rehabilitation_episodes"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinical_measure_definitions" ADD CONSTRAINT "clinical_measure_definitions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinical_measurements" ADD CONSTRAINT "clinical_measurements_measure_definition_id_clinical_measure_definitions_id_fk" FOREIGN KEY ("measure_definition_id") REFERENCES "public"."clinical_measure_definitions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinical_measurements" ADD CONSTRAINT "clinical_measurements_episode_fk" FOREIGN KEY ("organization_id","episode_id") REFERENCES "public"."rehabilitation_episodes"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinical_measurements" ADD CONSTRAINT "clinical_measurements_patient_fk" FOREIGN KEY ("organization_id","patient_id") REFERENCES "public"."patients"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinical_measurements" ADD CONSTRAINT "clinical_measurements_assessment_fk" FOREIGN KEY ("organization_id","assessment_id") REFERENCES "public"."assessments"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinical_measurements" ADD CONSTRAINT "clinical_measurements_session_fk" FOREIGN KEY ("organization_id","session_id") REFERENCES "public"."treatment_sessions"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_answers_current_uq" ON "assessment_answers" USING btree ("assessment_id","field_id","instance_key") WHERE "assessment_answers"."superseded_at" is null;--> statement-breakpoint
CREATE INDEX "assessments_episode_idx" ON "assessments" USING btree ("organization_id","episode_id","assessed_at");--> statement-breakpoint
CREATE INDEX "clinical_goals_episode_idx" ON "clinical_goals" USING btree ("organization_id","episode_id");--> statement-breakpoint
CREATE INDEX "clinical_measurements_series_idx" ON "clinical_measurements" USING btree ("organization_id","patient_id","measure_definition_id","measured_at");