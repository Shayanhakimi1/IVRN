-- Extensions required by the schema (both are "trusted", so the database owner can create them).
CREATE EXTENSION IF NOT EXISTS citext;--> statement-breakpoint
-- btree_gist is needed for the treatment-session overlap EXCLUDE constraint (P4).
CREATE EXTENSION IF NOT EXISTS btree_gist;
