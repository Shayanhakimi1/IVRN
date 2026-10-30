CREATE TABLE "organization_hidden_modalities" (
	"organization_id" uuid NOT NULL,
	"modality_definition_id" uuid NOT NULL,
	"hidden_at" timestamp with time zone DEFAULT now() NOT NULL,
	"hidden_by" uuid NOT NULL,
	CONSTRAINT "organization_hidden_modalities_pk" PRIMARY KEY("organization_id","modality_definition_id")
);
--> statement-breakpoint
ALTER TABLE "organization_hidden_modalities" ADD CONSTRAINT "organization_hidden_modalities_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_hidden_modalities" ADD CONSTRAINT "organization_hidden_modalities_modality_definition_id_modality_definitions_id_fk" FOREIGN KEY ("modality_definition_id") REFERENCES "public"."modality_definitions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_hidden_modalities" ADD CONSTRAINT "organization_hidden_modalities_hidden_by_users_id_fk" FOREIGN KEY ("hidden_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;