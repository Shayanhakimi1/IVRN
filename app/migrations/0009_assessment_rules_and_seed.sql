-- Immutability rules (requirements §5.2, §7.4, docs/p1/03-data-model.md §3.5): a published
-- measure, a published form version and a finalized assessment cannot be changed in place,
-- even with direct SQL. Corrections go through new versions or reasoned amendments.

CREATE FUNCTION measure_definitions_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'draft' THEN
      RAISE EXCEPTION 'measure definition % is %, it cannot be deleted', OLD.id, OLD.status USING ERRCODE = 'check_violation';
    END IF;
    RETURN OLD;
  END IF;
  IF OLD.status <> 'draft' THEN
    IF NEW.status NOT IN ('published', 'retired')
       OR (NEW.organization_id, NEW.measure_code, NEW.scale_version, NEW.label_fa, NEW.data_type, NEW.unit_code,
           NEW.min, NEW.max, NEW.decimals, NEW.options, NEW.direction_of_betterment, NEW.definition_fa,
           NEW.is_internal_scale, NEW.source_reference, NEW.published_at)
          IS DISTINCT FROM
          (OLD.organization_id, OLD.measure_code, OLD.scale_version, OLD.label_fa, OLD.data_type, OLD.unit_code,
           OLD.min, OLD.max, OLD.decimals, OLD.options, OLD.direction_of_betterment, OLD.definition_fa,
           OLD.is_internal_scale, OLD.source_reference, OLD.published_at) THEN
      RAISE EXCEPTION 'measure definition % is %; publish a new scale version instead', OLD.id, OLD.status USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER measure_definitions_guard BEFORE UPDATE OR DELETE ON clinical_measure_definitions
  FOR EACH ROW EXECUTE FUNCTION measure_definitions_guard();--> statement-breakpoint

CREATE FUNCTION template_versions_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'published' THEN
    RAISE EXCEPTION 'form version % is published and immutable', OLD.id USING ERRCODE = 'check_violation';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;--> statement-breakpoint
CREATE TRIGGER template_versions_guard BEFORE UPDATE OR DELETE ON assessment_template_versions
  FOR EACH ROW EXECUTE FUNCTION template_versions_guard();--> statement-breakpoint

CREATE FUNCTION assessment_fields_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_status text;
BEGIN
  SELECT status INTO v_status FROM assessment_template_versions
   WHERE id = CASE WHEN TG_OP = 'DELETE' THEN OLD.template_version_id ELSE NEW.template_version_id END;
  IF v_status = 'published' THEN
    RAISE EXCEPTION 'fields of a published form version cannot change' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.template_version_id <> NEW.template_version_id THEN
    RAISE EXCEPTION 'a field cannot move between versions' USING ERRCODE = 'check_violation';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;--> statement-breakpoint
CREATE TRIGGER assessment_fields_guard BEFORE INSERT OR UPDATE OR DELETE ON assessment_fields
  FOR EACH ROW EXECUTE FUNCTION assessment_fields_guard();--> statement-breakpoint

CREATE FUNCTION assessments_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'finalized' THEN
    RAISE EXCEPTION 'assessment % is finalized; record an amendment instead', OLD.id USING ERRCODE = 'check_violation';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;--> statement-breakpoint
CREATE TRIGGER assessments_guard BEFORE UPDATE OR DELETE ON assessments
  FOR EACH ROW EXECUTE FUNCTION assessments_guard();--> statement-breakpoint

-- Answers of a finalized assessment: only an amendment may add rows, and the only change to
-- an existing row is marking it superseded. Nothing is ever deleted.
CREATE FUNCTION assessment_answers_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_status text;
BEGIN
  SELECT status INTO v_status FROM assessments
   WHERE id = CASE WHEN TG_OP = 'DELETE' THEN OLD.assessment_id ELSE NEW.assessment_id END;
  IF v_status <> 'finalized' THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'answers of a finalized assessment cannot be deleted' USING ERRCODE = 'check_violation';
  ELSIF TG_OP = 'INSERT' THEN
    IF NEW.amendment_id IS NULL THEN
      RAISE EXCEPTION 'a finalized assessment only accepts answers through an amendment' USING ERRCODE = 'check_violation';
    END IF;
  ELSIF OLD.superseded_at IS NOT NULL OR NEW.superseded_at IS NULL
     OR (NEW.assessment_id, NEW.field_id, NEW.instance_key, NEW.clinical_measurement_id, NEW.value_numeric, NEW.value_text,
         NEW.value_boolean, NEW.value_option_code, NEW.value_date, NEW.value_jsonb, NEW.missing_reason, NEW.amendment_id)
        IS DISTINCT FROM
        (OLD.assessment_id, OLD.field_id, OLD.instance_key, OLD.clinical_measurement_id, OLD.value_numeric, OLD.value_text,
         OLD.value_boolean, OLD.value_option_code, OLD.value_date, OLD.value_jsonb, OLD.missing_reason, OLD.amendment_id) THEN
    RAISE EXCEPTION 'an answer of a finalized assessment can only be superseded' USING ERRCODE = 'check_violation';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;--> statement-breakpoint
CREATE TRIGGER assessment_answers_guard BEFORE INSERT OR UPDATE OR DELETE ON assessment_answers
  FOR EACH ROW EXECUTE FUNCTION assessment_answers_guard();--> statement-breakpoint

-- Measurements are clinical history: never deleted, only superseded by a corrected value.
CREATE FUNCTION clinical_measurements_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'clinical measurements are never deleted' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.superseded_at IS NOT NULL OR NEW.superseded_at IS NULL
     OR (NEW.value_numeric, NEW.value_code, NEW.unit_code, NEW.measure_definition_id, NEW.measured_at, NEW.limb_code, NEW.context_code, NEW.side_code)
        IS DISTINCT FROM
        (OLD.value_numeric, OLD.value_code, OLD.unit_code, OLD.measure_definition_id, OLD.measured_at, OLD.limb_code, OLD.context_code, OLD.side_code) THEN
    RAISE EXCEPTION 'a clinical measurement can only be superseded' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER clinical_measurements_guard BEFORE UPDATE OR DELETE ON clinical_measurements
  FOR EACH ROW EXECUTE FUNCTION clinical_measurements_guard();--> statement-breakpoint

-- Seed (docs/p1/01-legacy-logic.md §1.6 and D-01/D-02). Every definition starts as a DRAFT:
-- the clinical lead reviews the source and wording and publishes it before any form can use it.
-- The legacy CaseControl texts are copied verbatim, defects included, so nothing is invented.
INSERT INTO clinical_measure_definitions
  (organization_id, measure_code, scale_version, label_fa, data_type, unit_code, min, max, decimals, options, direction_of_betterment, is_internal_scale, source_reference, status)
VALUES
  (NULL, 'legacy_lameness', 1, 'درجه لنگش (Orthopedic lameness)', 'ordinal', 'score', 0, 4, 0,
   '[{"code":"0","value":0,"labelFa":"0= No lameness/weight-bearing on all strides observed"},
     {"code":"1","value":1,"labelFa":"1= Mild subtle lameness with partial weight-bearing"},
     {"code":"2","value":2,"labelFa":"2= Obvious lameness with partial weight-bearing"},
     {"code":"3","value":3,"labelFa":"3= Obvious lameness with intermittent weight-bearing"},
     {"code":"4","value":4,"labelFa":"4= Full non-weight-bearing lame"}]',
   'lower', true, 'CaseControl.aspx «Orthopedic Lameness». در نسخه‌ی قبلی گزینه‌های trot متن مقیاس stance را داشتند؛ اینجا متن stance/walk آمده است. منبع، ترجمه و نسخه باید تأیید شود (D-01).', 'draft'),
  (NULL, 'legacy_limb_use', 1, 'استفاده از اندام پس از جراحی (Post-operative limb use)', 'ordinal', 'score', 0, 4, 0,
   '[{"code":"0","value":0,"labelFa":"0= No lameness"},
     {"code":"1","value":1,"labelFa":"1= Lame but weight-bearing on >95% of strides"},
     {"code":"2","value":2,"labelFa":"2= Lame but weight-bearing on >50% and <95% of strides"},
     {"code":"3","value":3,"labelFa":"3= Lame but weight-bearing on"},
     {"code":"4","value":4,"labelFa":"4= Non-weight-bearing lame or weight-bearing on <5% of strides"}]',
   'lower', true, 'CaseControl.aspx «Post Operative Limb Use». متن سطح ۳ در نسخه‌ی قبلی ناقص است و باید کامل شود (D-01).', 'draft'),
  (NULL, 'legacy_neuro_deficit', 1, 'درجه نقص حرکتی (Involved limbs, degree of deficit)', 'ordinal', 'score', 0, 5, 0,
   '[{"code":"0","value":0,"labelFa":"0= Absence of purposeful movement; paraplegia or tetraplegia"},
     {"code":"1","value":1,"labelFa":"1= Unable to stand to support; slight movement when supported; severe paraparesis"},
     {"code":"2","value":2,"labelFa":"2= Unable to stand to support; when assisted, moves"},
     {"code":"3","value":3,"labelFa":"3= Can stand to support but frequently stumbles and falls"},
     {"code":"4","value":4,"labelFa":"4= Can stand to support"},
     {"code":"5","value":5,"labelFa":"5= Normal strength and coordination"}]',
   'higher', true, 'CaseControl.aspx «Involved limb(s)». متن سطح‌های ۲، ۳ و ۴ در نسخه‌ی قبلی کوتاه شده است (D-01).', 'draft'),
  (NULL, 'legacy_pain_palpation', 1, 'درد در لمس مفصل (Pain score, visual inspection)', 'ordinal', 'score', 0, 4, 0,
   '[{"code":"0","value":0,"labelFa":"0= No pain on palpation of joint"},
     {"code":"1","value":1,"labelFa":"1= Mild pain; palpation completed"},
     {"code":"2","value":2,"labelFa":"2= Moderate pain; palpation completed with obvious discomfort noted"},
     {"code":"3","value":3,"labelFa":"3= Severe pain; palpation not completed"},
     {"code":"4","value":4,"labelFa":"4= Pain too severe; restraint/sedation needed to palpate"}]',
   'lower', true, 'CaseControl.aspx «pain score». منبع و نسخه باید تأیید شود (D-01).', 'draft'),
  (NULL, 'legacy_spinal_reflex', 1, 'رفلکس نخاعی (Proprioception, spinal reflexes)', 'ordinal', 'score', 0, 4, 0,
   '[{"code":"0","value":0,"labelFa":"0=absent"},
     {"code":"1","value":1,"labelFa":"1=depressed"},
     {"code":"2","value":2,"labelFa":"2=normal"},
     {"code":"3","value":3,"labelFa":"3=exaggerated"},
     {"code":"4","value":4,"labelFa":"4=clonus"}]',
   'none', true, 'CaseControl.aspx «Proprioception». گزینه‌ی NE (not examined) در نسخه‌ی جدید «ارزیابی نشده» است، نه یک سطح مقیاس. این مقیاس ترتیبی بهتر یا بدتر ندارد (سطح ۲ طبیعی است) (D-01).', 'draft'),
  (NULL, 'body_weight', 1, 'وزن بدن', 'numeric', 'kg', 0.1, 150, 1, '[]', 'target', false, 'هدف وزن را دامپزشک تعیین می‌کند (سند ۶.۴).', 'draft'),
  (NULL, 'bcs', 1, 'نمره وضعیت بدنی (BCS)', 'ordinal', 'score', 1, 9, 0,
   '[{"code":"1","value":1,"labelFa":"1"},{"code":"2","value":2,"labelFa":"2"},{"code":"3","value":3,"labelFa":"3"},
     {"code":"4","value":4,"labelFa":"4"},{"code":"5","value":5,"labelFa":"5"},{"code":"6","value":6,"labelFa":"6"},
     {"code":"7","value":7,"labelFa":"7"},{"code":"8","value":8,"labelFa":"8"},{"code":"9","value":9,"labelFa":"9"}]',
   'target', false, 'مقیاس ۹ سطحی. متن راهنمای هر سطح را مسئول بالینی پیش از انتشار می‌نویسد (D-02).', 'draft'),
  (NULL, 'mcs', 1, 'نمره وضعیت عضلانی (MCS)', 'ordinal', 'score', 0, 3, 0,
   '[{"code":"0","value":0,"labelFa":"0"},{"code":"1","value":1,"labelFa":"1"},{"code":"2","value":2,"labelFa":"2"},{"code":"3","value":3,"labelFa":"3"}]',
   'higher', false, 'مقیاس ۰ تا ۳. متن راهنمای هر سطح را مسئول بالینی پیش از انتشار می‌نویسد (D-02).', 'draft'),
  (NULL, 'joint_rom_flexion', 1, 'دامنه حرکتی فلکشن مفصل', 'numeric', 'deg', 0, 180, 0, '[]', 'none', false, 'روش اندازه‌گیری (گونیامتر) و مفصل در فرم مشخص می‌شود.', 'draft'),
  (NULL, 'joint_rom_extension', 1, 'دامنه حرکتی اکستنشن مفصل', 'numeric', 'deg', 0, 180, 0, '[]', 'none', false, 'روش اندازه‌گیری (گونیامتر) و مفصل در فرم مشخص می‌شود.', 'draft'),
  (NULL, 'muscle_circumference', 1, 'محیط عضله', 'numeric', 'cm', 1, 100, 1, '[]', 'higher', false, 'محل ثابت اندازه‌گیری در فرم مشخص می‌شود.', 'draft');
