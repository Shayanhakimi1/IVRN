CREATE TABLE "auth_sessions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"active_organization_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"ip" text,
	"user_agent" text,
	CONSTRAINT "auth_sessions_token_hash_uq" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "clinician_profiles" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"national_id" text,
	"vet_council_number" text,
	"birth_date" date,
	"degree_code" text,
	"employment_type_code" text,
	"work_mobile" text,
	"experience_text" text,
	"activity_areas" text[] DEFAULT '{}'::text[] NOT NULL,
	"training_courses" text,
	"onboarding_step" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "clinician_profiles_degree_chk" CHECK ("clinician_profiles"."degree_code" is null or "clinician_profiles"."degree_code" in ('vet_student', 'specialty_resident', 'dvm', 'specialist', 'associate', 'bachelor', 'master', 'other')),
	CONSTRAINT "clinician_profiles_employment_chk" CHECK ("clinician_profiles"."employment_type_code" is null or "clinician_profiles"."employment_type_code" in ('resident', 'non_resident', 'mobile', 'other')),
	CONSTRAINT "clinician_profiles_areas_chk" CHECK ("clinician_profiles"."activity_areas" <@ array['pets', 'large_animals', 'wildlife', 'other']::text[])
);
--> statement-breakpoint
CREATE TABLE "facilities" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"city" text,
	"address" text,
	"phone" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "facilities_org_id_uq" UNIQUE("organization_id","id"),
	CONSTRAINT "facilities_org_code_uq" UNIQUE("organization_id","code"),
	CONSTRAINT "facilities_status_chk" CHECK ("facilities"."status" in ('active','inactive'))
);
--> statement-breakpoint
CREATE TABLE "login_attempts" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"key_type" text NOT NULL,
	"key_value" text NOT NULL,
	"success" boolean NOT NULL,
	"attempted_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "login_attempts_key_type_chk" CHECK ("login_attempts"."key_type" in ('username','ip'))
);
--> statement-breakpoint
CREATE TABLE "membership_facilities" (
	"organization_id" uuid NOT NULL,
	"membership_id" uuid NOT NULL,
	"facility_id" uuid NOT NULL,
	CONSTRAINT "membership_facilities_pk" PRIMARY KEY("membership_id","facility_id")
);
--> statement-breakpoint
CREATE TABLE "memberships" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role_code" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone,
	"decided_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "memberships_org_id_uq" UNIQUE("organization_id","id"),
	CONSTRAINT "memberships_org_user_uq" UNIQUE("organization_id","user_id"),
	CONSTRAINT "memberships_role_chk" CHECK ("memberships"."role_code" in ('org_admin', 'branch_manager', 'clinician', 'assistant', 'reception', 'researcher')),
	CONSTRAINT "memberships_status_chk" CHECK ("memberships"."status" in ('pending', 'active', 'disabled'))
);
--> statement-breakpoint
CREATE TABLE "organization_counters" (
	"organization_id" uuid NOT NULL,
	"counter_key" text NOT NULL,
	"value" bigint DEFAULT 0 NOT NULL,
	CONSTRAINT "organization_counters_pk" PRIMARY KEY("organization_id","counter_key")
);
--> statement-breakpoint
CREATE TABLE "organizations" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"kind" text DEFAULT 'clinic' NOT NULL,
	"name" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"approval_status" text DEFAULT 'pending' NOT NULL,
	"approval_note" text,
	"approved_at" timestamp with time zone,
	"approved_by" uuid,
	"timezone" text DEFAULT 'Asia/Tehran' NOT NULL,
	"province" text,
	"city" text,
	"address" text,
	"phone" text,
	"website" text,
	"social_url" text,
	"founder_name" text,
	"founded_on" date,
	"license_status" text,
	"activity_areas" text[] DEFAULT '{}'::text[] NOT NULL,
	"public_message" text,
	"settings" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "organizations_kind_chk" CHECK ("organizations"."kind" in ('clinic', 'solo')),
	CONSTRAINT "organizations_status_chk" CHECK ("organizations"."status" in ('active', 'inactive')),
	CONSTRAINT "organizations_approval_chk" CHECK ("organizations"."approval_status" in ('pending', 'approved', 'rejected', 'suspended')),
	CONSTRAINT "organizations_license_chk" CHECK ("organizations"."license_status" is null or "organizations"."license_status" in ('establishment', 'partner', 'technical_director', 'none')),
	CONSTRAINT "organizations_areas_chk" CHECK ("organizations"."activity_areas" <@ array['pets', 'large_animals', 'wildlife', 'other']::text[])
);
--> statement-breakpoint
CREATE TABLE "password_reset_tokens" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "password_reset_tokens_hash_uq" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"username" "citext" NOT NULL,
	"email" "citext",
	"mobile" text,
	"full_name" text NOT NULL,
	"password_hash" text,
	"must_reset_password" boolean DEFAULT false NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"is_platform_admin" boolean DEFAULT false NOT NULL,
	"last_login_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "users_username_uq" UNIQUE("username"),
	CONSTRAINT "users_email_uq" UNIQUE("email"),
	CONSTRAINT "users_status_chk" CHECK ("users"."status" in ('active', 'disabled'))
);
--> statement-breakpoint
CREATE TABLE "owners" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"full_name" text NOT NULL,
	"mobile" text NOT NULL,
	"phone" text,
	"address" text,
	"contact_preferences" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"notes" text,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "owners_org_id_uq" UNIQUE("organization_id","id")
);
--> statement-breakpoint
CREATE TABLE "patient_owners" (
	"organization_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"owner_id" uuid NOT NULL,
	"relation_code" text DEFAULT 'owner' NOT NULL,
	"is_primary" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "patient_owners_pk" PRIMARY KEY("patient_id","owner_id"),
	CONSTRAINT "patient_owners_relation_chk" CHECK ("patient_owners"."relation_code" in ('owner', 'guardian', 'contact'))
);
--> statement-breakpoint
CREATE TABLE "patients" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"local_patient_code" text NOT NULL,
	"name" text NOT NULL,
	"species_code" text NOT NULL,
	"species_other" text,
	"breed" text,
	"sex_code" text DEFAULT 'unknown' NOT NULL,
	"neuter_status" text DEFAULT 'unknown' NOT NULL,
	"birth_date" date,
	"birth_date_precision" text DEFAULT 'unknown' NOT NULL,
	"estimated_age_months" integer,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "patients_org_id_uq" UNIQUE("organization_id","id"),
	CONSTRAINT "patients_org_code_uq" UNIQUE("organization_id","local_patient_code"),
	CONSTRAINT "patients_species_chk" CHECK ("patients"."species_code" in ('dog', 'cat', 'other')),
	CONSTRAINT "patients_species_other_chk" CHECK (("patients"."species_code" = 'other') = ("patients"."species_other" is not null and length(trim("patients"."species_other")) > 0)),
	CONSTRAINT "patients_sex_chk" CHECK ("patients"."sex_code" in ('male', 'female', 'unknown')),
	CONSTRAINT "patients_neuter_chk" CHECK ("patients"."neuter_status" in ('intact', 'neutered', 'unknown')),
	CONSTRAINT "patients_birth_precision_chk" CHECK ("patients"."birth_date_precision" in ('exact', 'estimated', 'unknown')),
	CONSTRAINT "patients_birth_date_chk" CHECK (("patients"."birth_date_precision" = 'unknown') = ("patients"."birth_date" is null)),
	CONSTRAINT "patients_age_months_chk" CHECK ("patients"."estimated_age_months" is null or "patients"."estimated_age_months" between 0 and 600)
);
--> statement-breakpoint
CREATE TABLE "rehabilitation_episodes" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"facility_id" uuid NOT NULL,
	"primary_track" text NOT NULL,
	"diagnosis_text" text NOT NULL,
	"diagnosis_code" text,
	"referral_source" text,
	"affected_limbs" text[] DEFAULT '{}'::text[] NOT NULL,
	"start_date" date NOT NULL,
	"onset_date" date,
	"surgery_date" date,
	"surgery_description" text,
	"history_text" text,
	"findings_text" text,
	"comorbidities" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"medications" text,
	"precautions" text,
	"notes" text,
	"status" text DEFAULT 'active' NOT NULL,
	"end_date" date,
	"discharge_reason" text,
	"responsible_clinician_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "rehabilitation_episodes_org_id_uq" UNIQUE("organization_id","id"),
	CONSTRAINT "rehabilitation_episodes_track_chk" CHECK ("rehabilitation_episodes"."primary_track" in ('neurology', 'orthopedics', 'weight_management', 'combined')),
	CONSTRAINT "rehabilitation_episodes_status_chk" CHECK ("rehabilitation_episodes"."status" in ('active', 'paused', 'discharged')),
	CONSTRAINT "rehabilitation_episodes_referral_chk" CHECK ("rehabilitation_episodes"."referral_source" is null or "rehabilitation_episodes"."referral_source" in ('surgery_ward', 'surgery_clinic', 'internal_medicine', 'other')),
	CONSTRAINT "rehabilitation_episodes_limbs_chk" CHECK ("rehabilitation_episodes"."affected_limbs" <@ array['LF', 'RF', 'LH', 'RH']::text[]),
	CONSTRAINT "rehabilitation_episodes_dates_chk" CHECK ("rehabilitation_episodes"."end_date" is null or "rehabilitation_episodes"."end_date" >= "rehabilitation_episodes"."start_date"),
	CONSTRAINT "rehabilitation_episodes_discharge_chk" CHECK ("rehabilitation_episodes"."status" <> 'discharged' or ("rehabilitation_episodes"."end_date" is not null and "rehabilitation_episodes"."discharge_reason" is not null)),
	CONSTRAINT "rehabilitation_episodes_diagnosis_chk" CHECK (length(trim("rehabilitation_episodes"."diagnosis_text")) > 0)
);
--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"organization_id" uuid,
	"actor_user_id" uuid,
	"action" text NOT NULL,
	"entity_type" text,
	"entity_id" uuid,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"outcome" text DEFAULT 'success' NOT NULL,
	"reason" text,
	"request_id" text,
	"ip" text,
	"metadata_redacted" jsonb DEFAULT '{}'::jsonb NOT NULL,
	CONSTRAINT "audit_logs_outcome_chk" CHECK ("audit_logs"."outcome" in ('success', 'denied', 'failure'))
);
--> statement-breakpoint
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_active_organization_id_organizations_id_fk" FOREIGN KEY ("active_organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinician_profiles" ADD CONSTRAINT "clinician_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "facilities" ADD CONSTRAINT "facilities_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership_facilities" ADD CONSTRAINT "membership_facilities_membership_fk" FOREIGN KEY ("organization_id","membership_id") REFERENCES "public"."memberships"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership_facilities" ADD CONSTRAINT "membership_facilities_facility_fk" FOREIGN KEY ("organization_id","facility_id") REFERENCES "public"."facilities"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_counters" ADD CONSTRAINT "organization_counters_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "password_reset_tokens" ADD CONSTRAINT "password_reset_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "owners" ADD CONSTRAINT "owners_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_owners" ADD CONSTRAINT "patient_owners_patient_fk" FOREIGN KEY ("organization_id","patient_id") REFERENCES "public"."patients"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_owners" ADD CONSTRAINT "patient_owners_owner_fk" FOREIGN KEY ("organization_id","owner_id") REFERENCES "public"."owners"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patients" ADD CONSTRAINT "patients_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rehabilitation_episodes" ADD CONSTRAINT "rehabilitation_episodes_responsible_clinician_id_users_id_fk" FOREIGN KEY ("responsible_clinician_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rehabilitation_episodes" ADD CONSTRAINT "rehabilitation_episodes_patient_fk" FOREIGN KEY ("organization_id","patient_id") REFERENCES "public"."patients"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rehabilitation_episodes" ADD CONSTRAINT "rehabilitation_episodes_facility_fk" FOREIGN KEY ("organization_id","facility_id") REFERENCES "public"."facilities"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "auth_sessions_user_live_idx" ON "auth_sessions" USING btree ("user_id") WHERE "auth_sessions"."revoked_at" is null;--> statement-breakpoint
CREATE INDEX "login_attempts_lookup_idx" ON "login_attempts" USING btree ("key_type","key_value","attempted_at");--> statement-breakpoint
CREATE INDEX "memberships_user_active_idx" ON "memberships" USING btree ("user_id") WHERE "memberships"."status" = 'active';--> statement-breakpoint
CREATE INDEX "organizations_approval_idx" ON "organizations" USING btree ("approval_status");--> statement-breakpoint
CREATE INDEX "owners_org_mobile_idx" ON "owners" USING btree ("organization_id","mobile");--> statement-breakpoint
CREATE UNIQUE INDEX "patient_owners_one_primary_uq" ON "patient_owners" USING btree ("patient_id") WHERE "patient_owners"."is_primary";--> statement-breakpoint
CREATE INDEX "patient_owners_owner_idx" ON "patient_owners" USING btree ("organization_id","owner_id");--> statement-breakpoint
CREATE INDEX "patients_dup_lookup_idx" ON "patients" USING btree ("organization_id",lower("name"),"species_code");--> statement-breakpoint
CREATE INDEX "rehabilitation_episodes_lookup_idx" ON "rehabilitation_episodes" USING btree ("organization_id","patient_id","status","start_date");--> statement-breakpoint
CREATE INDEX "rehabilitation_episodes_active_idx" ON "rehabilitation_episodes" USING btree ("organization_id","status","facility_id");--> statement-breakpoint
CREATE INDEX "audit_logs_lookup_idx" ON "audit_logs" USING btree ("organization_id","occurred_at" DESC NULLS LAST,"entity_type","entity_id");