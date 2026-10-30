CREATE TABLE "clinical_images" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"file_id" uuid NOT NULL,
	"referral_id" uuid,
	"patient_id" uuid,
	"episode_id" uuid,
	"kind" text NOT NULL,
	"caption" text,
	"taken_on" date,
	"uploaded_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" uuid,
	CONSTRAINT "clinical_images_file_uq" UNIQUE("file_id"),
	CONSTRAINT "clinical_images_kind_chk" CHECK ("clinical_images"."kind" in ('radiograph', 'ultrasound', 'echocardiography', 'ct', 'mri', 'other')),
	CONSTRAINT "clinical_images_owner_chk" CHECK ("clinical_images"."referral_id" is not null or "clinical_images"."episode_id" is not null)
);
--> statement-breakpoint
CREATE TABLE "referrals" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"source_organization_id" uuid NOT NULL,
	"target_organization_id" uuid NOT NULL,
	"target_facility_id" uuid,
	"target_therapist_id" uuid,
	"status" text DEFAULT 'submitted' NOT NULL,
	"pet_name" text NOT NULL,
	"owner_name" text NOT NULL,
	"payload" jsonb NOT NULL,
	"referrer_note" text,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone,
	"decided_by" uuid,
	"decision_reason" text,
	"accepted_patient_id" uuid,
	"accepted_episode_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "referrals_status_chk" CHECK ("referrals"."status" in ('submitted', 'accepted', 'declined', 'cancelled')),
	CONSTRAINT "referrals_declined_chk" CHECK ("referrals"."status" <> 'declined' or length(trim(coalesce("referrals"."decision_reason", ''))) > 0),
	CONSTRAINT "referrals_accepted_chk" CHECK ("referrals"."status" <> 'accepted' or "referrals"."accepted_episode_id" is not null)
);
--> statement-breakpoint
CREATE TABLE "invoice_items" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"invoice_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"session_modality_id" uuid NOT NULL,
	"amount" bigint NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invoice_items_amount_chk" CHECK ("invoice_items"."amount" >= 0)
);
--> statement-breakpoint
CREATE TABLE "invoices" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"episode_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"status" text DEFAULT 'issued' NOT NULL,
	"issued_at" timestamp with time zone DEFAULT now() NOT NULL,
	"issued_by" uuid NOT NULL,
	"total_amount" bigint NOT NULL,
	"public_token_hash" text NOT NULL,
	"snapshot" jsonb NOT NULL,
	"voided_at" timestamp with time zone,
	"voided_by" uuid,
	"void_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "invoices_token_uq" UNIQUE("public_token_hash"),
	CONSTRAINT "invoices_org_id_uq" UNIQUE("organization_id","id"),
	CONSTRAINT "invoices_org_number_uq" UNIQUE("organization_id","number"),
	CONSTRAINT "invoices_status_chk" CHECK ("invoices"."status" in ('issued', 'void')),
	CONSTRAINT "invoices_total_chk" CHECK ("invoices"."total_amount" >= 0),
	CONSTRAINT "invoices_void_chk" CHECK ("invoices"."status" <> 'void' or ("invoices"."voided_at" is not null and length(trim(coalesce("invoices"."void_reason", ''))) > 0))
);
--> statement-breakpoint
CREATE TABLE "service_prices" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"modality_definition_id" uuid NOT NULL,
	"price" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "service_prices_org_service_uq" UNIQUE("organization_id","modality_definition_id"),
	CONSTRAINT "service_prices_price_chk" CHECK ("service_prices"."price" >= 0)
);
--> statement-breakpoint
ALTER TABLE "memberships" DROP CONSTRAINT "memberships_role_chk";--> statement-breakpoint
ALTER TABLE "files" DROP CONSTRAINT "files_purpose_chk";--> statement-breakpoint
ALTER TABLE "files" DROP CONSTRAINT "files_owner_chk";--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "accepts_referrals" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "clinical_images" ADD CONSTRAINT "clinical_images_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinical_images" ADD CONSTRAINT "clinical_images_file_id_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."files"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinical_images" ADD CONSTRAINT "clinical_images_referral_id_referrals_id_fk" FOREIGN KEY ("referral_id") REFERENCES "public"."referrals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinical_images" ADD CONSTRAINT "clinical_images_patient_fk" FOREIGN KEY ("organization_id","patient_id") REFERENCES "public"."patients"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinical_images" ADD CONSTRAINT "clinical_images_episode_fk" FOREIGN KEY ("organization_id","episode_id") REFERENCES "public"."rehabilitation_episodes"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_source_organization_id_organizations_id_fk" FOREIGN KEY ("source_organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_target_organization_id_organizations_id_fk" FOREIGN KEY ("target_organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_target_therapist_id_users_id_fk" FOREIGN KEY ("target_therapist_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_target_facility_fk" FOREIGN KEY ("target_organization_id","target_facility_id") REFERENCES "public"."facilities"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_patient_fk" FOREIGN KEY ("target_organization_id","accepted_patient_id") REFERENCES "public"."patients"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_episode_fk" FOREIGN KEY ("target_organization_id","accepted_episode_id") REFERENCES "public"."rehabilitation_episodes"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_session_modality_id_session_modalities_id_fk" FOREIGN KEY ("session_modality_id") REFERENCES "public"."session_modalities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_invoice_fk" FOREIGN KEY ("organization_id","invoice_id") REFERENCES "public"."invoices"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_session_fk" FOREIGN KEY ("organization_id","session_id") REFERENCES "public"."treatment_sessions"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_episode_fk" FOREIGN KEY ("organization_id","episode_id") REFERENCES "public"."rehabilitation_episodes"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_patient_fk" FOREIGN KEY ("organization_id","patient_id") REFERENCES "public"."patients"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_org_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_prices" ADD CONSTRAINT "service_prices_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_prices" ADD CONSTRAINT "service_prices_modality_definition_id_modality_definitions_id_fk" FOREIGN KEY ("modality_definition_id") REFERENCES "public"."modality_definitions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "clinical_images_episode_idx" ON "clinical_images" USING btree ("organization_id","episode_id") WHERE "clinical_images"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "clinical_images_referral_idx" ON "clinical_images" USING btree ("referral_id") WHERE "clinical_images"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "referrals_inbox_idx" ON "referrals" USING btree ("target_organization_id","status","submitted_at");--> statement-breakpoint
CREATE INDEX "referrals_sent_idx" ON "referrals" USING btree ("source_organization_id","created_by","submitted_at");--> statement-breakpoint
CREATE UNIQUE INDEX "invoice_items_active_uq" ON "invoice_items" USING btree ("session_modality_id") WHERE "invoice_items"."active";--> statement-breakpoint
CREATE INDEX "invoices_episode_idx" ON "invoices" USING btree ("organization_id","episode_id");--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_role_chk" CHECK ("memberships"."role_code" in ('org_admin', 'branch_manager', 'clinician', 'assistant', 'reception', 'researcher', 'referrer'));--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_purpose_chk" CHECK ("files"."purpose" in ('clinician_document', 'organization_logo', 'clinical_image'));--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_owner_chk" CHECK (("files"."purpose" in ('organization_logo', 'clinical_image')) = ("files"."organization_id" is not null));