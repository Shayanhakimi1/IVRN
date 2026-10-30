ALTER TABLE "home_exercise_prescriptions" DROP CONSTRAINT "home_exercises_numbers_chk";--> statement-breakpoint
ALTER TABLE "session_modalities" DROP CONSTRAINT "session_modalities_region_chk";--> statement-breakpoint
ALTER TABLE "owners" ADD COLUMN "education" text;--> statement-breakpoint
ALTER TABLE "rehabilitation_episodes" ADD COLUMN "target_body_code" text;--> statement-breakpoint
ALTER TABLE "rehabilitation_episodes" ADD COLUMN "weight_kg" numeric(5, 2);--> statement-breakpoint
ALTER TABLE "rehabilitation_episodes" ADD COLUMN "surgery_performed" text;--> statement-breakpoint
ALTER TABLE "rehabilitation_episodes" ADD COLUMN "prescription" text;--> statement-breakpoint
ALTER TABLE "home_exercise_prescriptions" ADD COLUMN "sessions_count" integer;--> statement-breakpoint
ALTER TABLE "session_modalities" ADD COLUMN "progress_rating" text;--> statement-breakpoint
ALTER TABLE "session_modalities" ADD COLUMN "exercise_minutes" integer;--> statement-breakpoint
ALTER TABLE "session_modalities" ADD COLUMN "fee_amount" bigint;--> statement-breakpoint
ALTER TABLE "rehabilitation_episodes" ADD CONSTRAINT "rehabilitation_episodes_target_chk" CHECK ("rehabilitation_episodes"."target_body_code" is null or "rehabilitation_episodes"."target_body_code" in ('forelimbs_both', 'hindlimbs_both', 'RF', 'LF', 'RH', 'LH', 'weight_loss'));--> statement-breakpoint
ALTER TABLE "rehabilitation_episodes" ADD CONSTRAINT "rehabilitation_episodes_weight_chk" CHECK ("rehabilitation_episodes"."weight_kg" is null or ("rehabilitation_episodes"."weight_kg" > 0 and "rehabilitation_episodes"."weight_kg" < 1000));--> statement-breakpoint
ALTER TABLE "home_exercise_prescriptions" ADD CONSTRAINT "home_exercises_numbers_chk" CHECK (coalesce("home_exercise_prescriptions"."sets", 1) between 1 and 50 and coalesce("home_exercise_prescriptions"."repetitions", 1) between 1 and 500 and coalesce("home_exercise_prescriptions"."duration_minutes", 1) between 1 and 240 and coalesce("home_exercise_prescriptions"."times_per_day", 1) between 1 and 12 and coalesce("home_exercise_prescriptions"."sessions_count", 1) between 1 and 365);--> statement-breakpoint
ALTER TABLE "session_modalities" ADD CONSTRAINT "session_modalities_progress_chk" CHECK ("session_modalities"."progress_rating" is null or "session_modalities"."progress_rating" in ('excellent', 'good', 'stable', 'poor'));--> statement-breakpoint
ALTER TABLE "session_modalities" ADD CONSTRAINT "session_modalities_minutes_chk" CHECK ("session_modalities"."exercise_minutes" is null or "session_modalities"."exercise_minutes" between 1 and 600);--> statement-breakpoint
ALTER TABLE "session_modalities" ADD CONSTRAINT "session_modalities_fee_chk" CHECK ("session_modalities"."fee_amount" is null or "session_modalities"."fee_amount" >= 0);--> statement-breakpoint
-- Region codes outside the legacy «عضو هدف» list are cleared before the new check.
UPDATE "session_modalities" SET "region_code" = NULL
  WHERE "region_code" IS NOT NULL AND "region_code" NOT IN ('forelimbs_both', 'hindlimbs_both', 'RF', 'LF', 'RH', 'LH', 'weight_loss');--> statement-breakpoint
-- Backfill «عضو هدف» of existing episodes from the limbs / track already recorded.
UPDATE "rehabilitation_episodes" SET "target_body_code" = CASE
    WHEN "primary_track" = 'weight_management' THEN 'weight_loss'
    WHEN "affected_limbs" @> ARRAY['LF','RF']::text[] AND cardinality("affected_limbs") = 2 THEN 'forelimbs_both'
    WHEN "affected_limbs" @> ARRAY['LH','RH']::text[] AND cardinality("affected_limbs") = 2 THEN 'hindlimbs_both'
    WHEN cardinality("affected_limbs") = 1 THEN "affected_limbs"[1]
  END
  WHERE "target_body_code" IS NULL;--> statement-breakpoint
ALTER TABLE "session_modalities" ADD CONSTRAINT "session_modalities_region_chk" CHECK ("session_modalities"."region_code" is null or "session_modalities"."region_code" in ('forelimbs_both', 'hindlimbs_both', 'RF', 'LF', 'RH', 'LH', 'weight_loss'));