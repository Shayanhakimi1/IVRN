ALTER TABLE "rehabilitation_episodes" DROP CONSTRAINT "rehabilitation_episodes_target_chk";--> statement-breakpoint
ALTER TABLE "session_modalities" DROP CONSTRAINT "session_modalities_region_chk";--> statement-breakpoint
ALTER TABLE "memberships" ADD COLUMN "can_delete_records" boolean;--> statement-breakpoint
ALTER TABLE "patients" ADD COLUMN "age_text" text;--> statement-breakpoint
ALTER TABLE "patients" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "patients" ADD COLUMN "deleted_by" uuid;--> statement-breakpoint
ALTER TABLE "rehabilitation_episodes" ADD COLUMN "tracks" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "rehabilitation_episodes" ADD COLUMN "target_body_codes" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "rehabilitation_episodes" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "rehabilitation_episodes" ADD COLUMN "deleted_by" uuid;--> statement-breakpoint
ALTER TABLE "treatment_sessions" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "treatment_sessions" ADD COLUMN "deleted_by" uuid;--> statement-breakpoint
ALTER TABLE "rehabilitation_episodes" ADD CONSTRAINT "rehabilitation_episodes_targets_chk" CHECK ("rehabilitation_episodes"."target_body_codes" <@ array['forelimbs_both', 'hindlimbs_both', 'RF', 'LF', 'RH', 'LH', 'pelvis', 'spine', 'weight_loss']::text[]);--> statement-breakpoint
ALTER TABLE "rehabilitation_episodes" ADD CONSTRAINT "rehabilitation_episodes_tracks_chk" CHECK ("rehabilitation_episodes"."tracks" <@ array['neurology', 'orthopedics', 'weight_management']::text[]);--> statement-breakpoint
ALTER TABLE "rehabilitation_episodes" ADD CONSTRAINT "rehabilitation_episodes_target_chk" CHECK ("rehabilitation_episodes"."target_body_code" is null or "rehabilitation_episodes"."target_body_code" in ('forelimbs_both', 'hindlimbs_both', 'RF', 'LF', 'RH', 'LH', 'pelvis', 'spine', 'weight_loss'));--> statement-breakpoint
ALTER TABLE "session_modalities" ADD CONSTRAINT "session_modalities_region_chk" CHECK ("session_modalities"."region_code" is null or "session_modalities"."region_code" in ('forelimbs_both', 'hindlimbs_both', 'RF', 'LF', 'RH', 'LH', 'pelvis', 'spine', 'weight_loss'));--> statement-breakpoint

-- Episodes recorded before multiple choice: «ترکیبی» was neurology together with orthopedics.
UPDATE rehabilitation_episodes SET tracks = CASE primary_track WHEN 'combined' THEN array['neurology', 'orthopedics'] ELSE array[primary_track] END;--> statement-breakpoint
UPDATE rehabilitation_episodes SET target_body_codes = array[target_body_code] WHERE target_body_code IS NOT NULL;--> statement-breakpoint
-- «سن» becomes free text; an old estimate in months keeps its unit.
UPDATE patients SET age_text = estimated_age_months || ' ماه' WHERE estimated_age_months IS NOT NULL;--> statement-breakpoint

-- A deleted session no longer holds the therapist's time.
ALTER TABLE treatment_sessions DROP CONSTRAINT treatment_sessions_no_overlap;--> statement-breakpoint
ALTER TABLE treatment_sessions
  ADD CONSTRAINT treatment_sessions_no_overlap
  EXCLUDE USING gist (
    therapist_id WITH =,
    tstzrange(scheduled_start, scheduled_end, '[)') WITH &&
  ) WHERE (status IN ('scheduled', 'completed') AND overlap_override_reason IS NULL AND deleted_at IS NULL);--> statement-breakpoint

-- Deleted patients, episodes and sessions are invisible to the application role on every query
-- (the schema owner, which runs migrations and backups, still sees them). Rows are never removed:
-- clinical history stays restorable by an operator (UPDATE ... SET deleted_at = NULL as owner).
ALTER TABLE patients ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY patients_visible ON patients FOR SELECT USING (deleted_at IS NULL);--> statement-breakpoint
CREATE POLICY patients_insert ON patients FOR INSERT WITH CHECK (deleted_at IS NULL);--> statement-breakpoint
CREATE POLICY patients_update ON patients FOR UPDATE USING (deleted_at IS NULL) WITH CHECK (true);--> statement-breakpoint
ALTER TABLE rehabilitation_episodes ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY rehabilitation_episodes_visible ON rehabilitation_episodes FOR SELECT USING (deleted_at IS NULL);--> statement-breakpoint
CREATE POLICY rehabilitation_episodes_insert ON rehabilitation_episodes FOR INSERT WITH CHECK (deleted_at IS NULL);--> statement-breakpoint
CREATE POLICY rehabilitation_episodes_update ON rehabilitation_episodes FOR UPDATE USING (deleted_at IS NULL) WITH CHECK (true);--> statement-breakpoint
ALTER TABLE treatment_sessions ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY treatment_sessions_visible ON treatment_sessions FOR SELECT USING (deleted_at IS NULL);--> statement-breakpoint
CREATE POLICY treatment_sessions_insert ON treatment_sessions FOR INSERT WITH CHECK (deleted_at IS NULL);--> statement-breakpoint
CREATE POLICY treatment_sessions_update ON treatment_sessions FOR UPDATE USING (deleted_at IS NULL) WITH CHECK (true);
--> statement-breakpoint

-- The application role cannot hide a row itself (the new row would fail its own SELECT policy),
-- so deleting goes through these owner functions, always scoped to one organization.
CREATE FUNCTION soft_delete_episode(p_org uuid, p_episode uuid, p_actor uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE found_rows integer;
BEGIN
  UPDATE rehabilitation_episodes SET deleted_at = now(), deleted_by = p_actor
  WHERE organization_id = p_org AND id = p_episode AND deleted_at IS NULL;
  GET DIAGNOSTICS found_rows = ROW_COUNT;
  UPDATE treatment_sessions SET deleted_at = now(), deleted_by = p_actor
  WHERE organization_id = p_org AND episode_id = p_episode AND deleted_at IS NULL;
  RETURN found_rows > 0;
END $$;--> statement-breakpoint
CREATE FUNCTION soft_delete_patient(p_org uuid, p_patient uuid, p_actor uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE found_rows integer;
BEGIN
  UPDATE patients SET deleted_at = now(), deleted_by = p_actor
  WHERE organization_id = p_org AND id = p_patient AND deleted_at IS NULL;
  GET DIAGNOSTICS found_rows = ROW_COUNT;
  UPDATE rehabilitation_episodes SET deleted_at = now(), deleted_by = p_actor
  WHERE organization_id = p_org AND patient_id = p_patient AND deleted_at IS NULL;
  UPDATE treatment_sessions SET deleted_at = now(), deleted_by = p_actor
  WHERE organization_id = p_org AND patient_id = p_patient AND deleted_at IS NULL;
  RETURN found_rows > 0;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION soft_delete_episode(uuid, uuid, uuid), soft_delete_patient(uuid, uuid, uuid) FROM PUBLIC;
