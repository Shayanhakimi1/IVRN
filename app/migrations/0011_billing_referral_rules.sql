-- An issued invoice is a document the owner already received: its number, lines and total
-- never change. The only allowed change is voiding it (with a reason), which also releases its
-- items so the services can be invoiced again. Nothing is deleted.
CREATE FUNCTION invoices_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'invoices are never deleted; void it instead' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.status = 'void'
     OR NEW.status <> 'void'
     OR (NEW.organization_id, NEW.number, NEW.episode_id, NEW.patient_id, NEW.issued_at, NEW.issued_by, NEW.total_amount, NEW.public_token_hash, NEW.snapshot)
        IS DISTINCT FROM
        (OLD.organization_id, OLD.number, OLD.episode_id, OLD.patient_id, OLD.issued_at, OLD.issued_by, OLD.total_amount, OLD.public_token_hash, OLD.snapshot) THEN
    RAISE EXCEPTION 'an issued invoice can only be voided' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER invoices_guard BEFORE UPDATE OR DELETE ON invoices
  FOR EACH ROW EXECUTE FUNCTION invoices_guard();--> statement-breakpoint

CREATE FUNCTION invoice_items_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'invoice items are never deleted' USING ERRCODE = 'check_violation';
  END IF;
  IF NOT OLD.active OR NEW.active
     OR (NEW.invoice_id, NEW.session_id, NEW.session_modality_id, NEW.amount) IS DISTINCT FROM (OLD.invoice_id, OLD.session_id, OLD.session_modality_id, OLD.amount) THEN
    RAISE EXCEPTION 'an invoice item can only be released by voiding its invoice' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER invoice_items_guard BEFORE UPDATE OR DELETE ON invoice_items
  FOR EACH ROW EXECUTE FUNCTION invoice_items_guard();--> statement-breakpoint

-- The fee of an invoiced service is frozen until its invoice is voided.
CREATE FUNCTION session_modalities_fee_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.fee_amount IS DISTINCT FROM OLD.fee_amount
     AND EXISTS (SELECT 1 FROM invoice_items i WHERE i.session_modality_id = OLD.id AND i.active) THEN
    RAISE EXCEPTION 'this service is on an issued invoice; void the invoice before changing its fee' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER session_modalities_fee_guard BEFORE UPDATE ON session_modalities
  FOR EACH ROW EXECUTE FUNCTION session_modalities_fee_guard();--> statement-breakpoint

-- A decided referral (accepted, declined, cancelled) is history and does not change again.
CREATE FUNCTION referrals_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'referrals are never deleted; cancel or decline instead' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.status <> 'submitted' THEN
    RAISE EXCEPTION 'referral % is already %', OLD.id, OLD.status USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER referrals_guard BEFORE UPDATE OR DELETE ON referrals
  FOR EACH ROW EXECUTE FUNCTION referrals_guard();
