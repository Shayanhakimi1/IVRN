CREATE TABLE "sms_messages" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid,
	"kind" text NOT NULL,
	"recipient_mobile" text NOT NULL,
	"recipient_user_id" uuid,
	"recipient_name" text,
	"args" jsonb NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"dedupe_key" text NOT NULL,
	"subject" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"provider_id" text,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sent_at" timestamp with time zone,
	"locked_until" timestamp with time zone,
	"created_by" uuid,
	CONSTRAINT "sms_messages_dedupe_uq" UNIQUE("dedupe_key"),
	CONSTRAINT "sms_messages_kind_chk" CHECK ("sms_messages"."kind" in ('appointment_reminder', 'referral_received', 'referral_accepted', 'referral_declined')),
	CONSTRAINT "sms_messages_status_chk" CHECK ("sms_messages"."status" in ('queued', 'sent', 'failed', 'skipped')),
	CONSTRAINT "sms_messages_mobile_chk" CHECK ("sms_messages"."recipient_mobile" ~ '^09[0-9]{9}$')
);
--> statement-breakpoint
CREATE TABLE "sms_templates" (
	"kind" text PRIMARY KEY NOT NULL,
	"body_id" integer,
	"enabled" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid
);
--> statement-breakpoint
ALTER TABLE "sms_messages" ADD CONSTRAINT "sms_messages_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sms_messages" ADD CONSTRAINT "sms_messages_recipient_user_id_users_id_fk" FOREIGN KEY ("recipient_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sms_messages_queue_idx" ON "sms_messages" USING btree ("created_at") WHERE "sms_messages"."status" = 'queued';--> statement-breakpoint
CREATE INDEX "sms_messages_org_idx" ON "sms_messages" USING btree ("organization_id","created_at" DESC NULLS LAST);