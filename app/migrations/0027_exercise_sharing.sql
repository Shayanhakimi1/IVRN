ALTER TABLE "organizations" ADD COLUMN "exercise_upload_allowed" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "exercise_guides" ADD COLUMN "shared" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "exercise_guides" ADD COLUMN "source_guide_id" uuid;--> statement-breakpoint
CREATE INDEX "exercise_guides_shared_idx" ON "exercise_guides" USING btree ("shared") WHERE "exercise_guides"."shared";--> statement-breakpoint
CREATE UNIQUE INDEX "exercise_guides_adopted_uq" ON "exercise_guides" USING btree ("organization_id","source_guide_id");