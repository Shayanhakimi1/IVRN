CREATE TABLE "exercise_guide_media" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"guide_id" uuid NOT NULL,
	"file_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"caption" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	CONSTRAINT "exercise_guide_media_kind_chk" CHECK ("exercise_guide_media"."kind" in ('video', 'image'))
);
--> statement-breakpoint
CREATE TABLE "exercise_guides" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "exercise_guides_org_id_uq" UNIQUE("organization_id","id"),
	CONSTRAINT "exercise_guides_title_chk" CHECK (length(trim("exercise_guides"."title")) > 0),
	CONSTRAINT "exercise_guides_status_chk" CHECK ("exercise_guides"."status" in ('active', 'archived'))
);
--> statement-breakpoint
CREATE TABLE "owner_program_links" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"episode_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	"revoked_at" timestamp with time zone,
	"revoked_by" uuid,
	"last_opened_at" timestamp with time zone,
	CONSTRAINT "owner_program_links_token_uq" UNIQUE("token_hash")
);
--> statement-breakpoint
ALTER TABLE "files" DROP CONSTRAINT "files_purpose_chk";--> statement-breakpoint
ALTER TABLE "files" DROP CONSTRAINT "files_owner_chk";--> statement-breakpoint
ALTER TABLE "home_exercise_prescriptions" ADD COLUMN "guide_id" uuid;--> statement-breakpoint
ALTER TABLE "treatment_sessions" ADD COLUMN "series_id" uuid;--> statement-breakpoint
ALTER TABLE "exercise_guide_media" ADD CONSTRAINT "exercise_guide_media_file_id_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."files"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exercise_guide_media" ADD CONSTRAINT "exercise_guide_media_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exercise_guide_media" ADD CONSTRAINT "exercise_guide_media_guide_fk" FOREIGN KEY ("organization_id","guide_id") REFERENCES "public"."exercise_guides"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exercise_guides" ADD CONSTRAINT "exercise_guides_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "owner_program_links" ADD CONSTRAINT "owner_program_links_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "owner_program_links" ADD CONSTRAINT "owner_program_links_episode_fk" FOREIGN KEY ("organization_id","episode_id") REFERENCES "public"."rehabilitation_episodes"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "exercise_guide_media_guide_idx" ON "exercise_guide_media" USING btree ("organization_id","guide_id","sort_order");--> statement-breakpoint
CREATE INDEX "exercise_guides_org_idx" ON "exercise_guides" USING btree ("organization_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "owner_program_links_live_uq" ON "owner_program_links" USING btree ("episode_id") WHERE "owner_program_links"."revoked_at" is null;--> statement-breakpoint
ALTER TABLE "home_exercise_prescriptions" ADD CONSTRAINT "home_exercises_guide_fk" FOREIGN KEY ("organization_id","guide_id") REFERENCES "public"."exercise_guides"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "treatment_sessions_series_idx" ON "treatment_sessions" USING btree ("organization_id","series_id") WHERE "treatment_sessions"."series_id" is not null;--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_purpose_chk" CHECK ("files"."purpose" in ('clinician_document', 'organization_logo', 'clinical_image', 'exercise_media'));--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_owner_chk" CHECK (("files"."purpose" in ('organization_logo', 'clinical_image', 'exercise_media')) = ("files"."organization_id" is not null));