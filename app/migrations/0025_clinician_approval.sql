ALTER TABLE "notifications" DROP CONSTRAINT "notifications_kind_chk";--> statement-breakpoint
ALTER TABLE "clinician_profiles" ADD COLUMN "approval_status" text DEFAULT 'pending' NOT NULL;--> statement-breakpoint
ALTER TABLE "clinician_profiles" ADD COLUMN "approval_note" text;--> statement-breakpoint
ALTER TABLE "clinician_profiles" ADD COLUMN "approved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "clinician_profiles" ADD COLUMN "approved_by" uuid;--> statement-breakpoint
CREATE INDEX "clinician_profiles_approval_idx" ON "clinician_profiles" USING btree ("approval_status");--> statement-breakpoint
ALTER TABLE "clinician_profiles" ADD CONSTRAINT "clinician_profiles_approval_chk" CHECK ("clinician_profiles"."approval_status" in ('pending', 'approved', 'rejected', 'suspended'));--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_kind_chk" CHECK ("notifications"."kind" in ('referral_received', 'referral_accepted', 'referral_declined', 'referral_cancelled', 'membership_requested', 'organization_registered', 'organization_decided', 'export_ready', 'clinician_registered', 'clinician_decided'));--> statement-breakpoint

-- Therapists who signed up before approval was required keep working: they count as approved.
UPDATE clinician_profiles SET approval_status = 'approved', approved_at = now();
