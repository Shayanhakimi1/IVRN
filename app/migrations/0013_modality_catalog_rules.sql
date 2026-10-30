-- Center service catalog (per-center modality editing).
-- Shared system services (organization_id NULL) are seeds: the application can hide them for a
-- center but never change them. A center's own service keeps its code and owner, and once it has
-- been recorded in a session its parameters are frozen: a change creates a new version instead,
-- so earlier sessions keep being read with the schema they were recorded with.
CREATE FUNCTION modality_definitions_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'modality definitions are never deleted; retire it instead' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.organization_id IS NULL AND current_user = 'app_rw' THEN
    RAISE EXCEPTION 'shared modality definitions are read-only' USING ERRCODE = 'check_violation';
  END IF;
  IF (NEW.organization_id, NEW.modality_code, NEW.version) IS DISTINCT FROM (OLD.organization_id, OLD.modality_code, OLD.version) THEN
    RAISE EXCEPTION 'modality code, owner and version cannot change' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.parameter_schema IS DISTINCT FROM OLD.parameter_schema
     AND EXISTS (SELECT 1 FROM session_modalities sm WHERE sm.modality_definition_id = OLD.id) THEN
    RAISE EXCEPTION 'parameters of a modality already used in sessions cannot change; create a new version' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER modality_definitions_guard BEFORE UPDATE OR DELETE ON modality_definitions
  FOR EACH ROW EXECUTE FUNCTION modality_definitions_guard();
