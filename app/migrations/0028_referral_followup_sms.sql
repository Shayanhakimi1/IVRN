ALTER TABLE "sms_messages" DROP CONSTRAINT "sms_messages_kind_chk";--> statement-breakpoint
ALTER TABLE "referrals" ADD COLUMN "followup_days" integer;--> statement-breakpoint
ALTER TABLE "referrals" ADD COLUMN "followup_base_date" date;--> statement-breakpoint
ALTER TABLE "referrals" ADD COLUMN "followup_set_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "referrals" ADD COLUMN "followup_set_by" uuid;--> statement-breakpoint
ALTER TABLE "referrals" ADD COLUMN "followup_sent_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "referrals" ADD COLUMN "followup_last_sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "referrals" ADD COLUMN "followup_last_sent_date" date;--> statement-breakpoint
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_followup_set_by_users_id_fk" FOREIGN KEY ("followup_set_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "referrals_followup_idx" ON "referrals" USING btree ("target_organization_id","followup_base_date") WHERE "referrals"."status" = 'submitted' and "referrals"."followup_days" is not null;--> statement-breakpoint
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_followup_days_chk" CHECK ("referrals"."followup_days" is null or "referrals"."followup_days" in (7, 14));--> statement-breakpoint
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_followup_count_chk" CHECK ("referrals"."followup_sent_count" >= 0);--> statement-breakpoint
ALTER TABLE "sms_messages" ADD CONSTRAINT "sms_messages_kind_chk" CHECK ("sms_messages"."kind" in ('appointment_reminder', 'referral_received', 'referral_accepted', 'referral_declined', 'referral_followup'));