CREATE TABLE "files" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"purpose" text NOT NULL,
	"organization_id" uuid,
	"owner_user_id" uuid,
	"document_kind" text,
	"original_name" text NOT NULL,
	"mime_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"sha256" text NOT NULL,
	"storage_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"deleted_at" timestamp with time zone,
	"deleted_by" uuid,
	CONSTRAINT "files_storage_key_uq" UNIQUE("storage_key"),
	CONSTRAINT "files_purpose_chk" CHECK ("files"."purpose" in ('clinician_document', 'organization_logo')),
	CONSTRAINT "files_owner_chk" CHECK (("files"."purpose" = 'organization_logo') = ("files"."organization_id" is not null)),
	CONSTRAINT "files_user_owner_chk" CHECK (("files"."purpose" = 'clinician_document') = ("files"."owner_user_id" is not null)),
	CONSTRAINT "files_kind_chk" CHECK (("files"."purpose" = 'clinician_document') = ("files"."document_kind" is not null) and ("files"."document_kind" is null or "files"."document_kind" in ('degree', 'vet_license', 'training_certificate', 'other'))),
	CONSTRAINT "files_size_chk" CHECK ("files"."size_bytes" > 0)
);
--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "files_owner_user_idx" ON "files" USING btree ("owner_user_id") WHERE "files"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "files_org_idx" ON "files" USING btree ("organization_id","purpose") WHERE "files"."deleted_at" is null;