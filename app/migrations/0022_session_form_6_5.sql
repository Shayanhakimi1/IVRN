ALTER TABLE "treatment_sessions" ADD COLUMN "pre_new_symptoms" text;--> statement-breakpoint
ALTER TABLE "treatment_sessions" ADD COLUMN "pre_function_status" text;--> statement-breakpoint
ALTER TABLE "treatment_sessions" ADD COLUMN "pre_pain_score" integer;--> statement-breakpoint
ALTER TABLE "treatment_sessions" ADD COLUMN "overall_response" text;--> statement-breakpoint
ALTER TABLE "treatment_sessions" ADD COLUMN "post_session_status" text;--> statement-breakpoint
ALTER TABLE "treatment_sessions" ADD COLUMN "protocol_change" text;--> statement-breakpoint
ALTER TABLE "treatment_sessions" ADD COLUMN "exercise_notes" text;--> statement-breakpoint
ALTER TABLE "treatment_sessions" ADD COLUMN "follow_up_date" date;--> statement-breakpoint
ALTER TABLE "treatment_sessions" ADD CONSTRAINT "treatment_sessions_response_chk" CHECK ("treatment_sessions"."overall_response" is null or "treatment_sessions"."overall_response" in ('good_tolerance', 'immediate_improvement', 'no_change', 'worse', 'stopped_intolerance'));--> statement-breakpoint
ALTER TABLE "treatment_sessions" ADD CONSTRAINT "treatment_sessions_post_status_chk" CHECK ("treatment_sessions"."post_session_status" is null or "treatment_sessions"."post_session_status" in ('stable', 'expected_fatigue', 'more_pain', 'complication'));--> statement-breakpoint
ALTER TABLE "treatment_sessions" ADD CONSTRAINT "treatment_sessions_function_chk" CHECK ("treatment_sessions"."pre_function_status" is null or "treatment_sessions"."pre_function_status" in ('better', 'same', 'worse'));--> statement-breakpoint
ALTER TABLE "treatment_sessions" ADD CONSTRAINT "treatment_sessions_pre_pain_chk" CHECK ("treatment_sessions"."pre_pain_score" is null or "treatment_sessions"."pre_pain_score" between 0 and 10);