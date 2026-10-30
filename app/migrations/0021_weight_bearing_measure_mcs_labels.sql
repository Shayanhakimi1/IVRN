-- «درصد تحمل وزن» (requirements §6.3 «تحمل وزن: طبقه‌بندی یا درصد اندازه‌گیری‌شده») as a measure,
-- so a measured percentage has a trend and can be a goal (design: «تحمل وزن ۴۰ → ۷۵ ٪»).
INSERT INTO clinical_measure_definitions
  (organization_id, measure_code, scale_version, label_fa, data_type, unit_code, min, max, decimals, options, direction_of_betterment, is_internal_scale, definition_fa, source_reference, status)
SELECT NULL, 'weight_bearing_pct', 1, 'درصد تحمل وزن اندام هدف', 'numeric', 'percent', 0, 100, 0, '[]', 'higher', false,
  'سهم اندام هدف از وزن بدن، با صفحه‌ی نیرو یا ترازوی چهارتایی؛ حیوان ایستاده و آرام، میانگین سه اندازه‌گیری. روش و دستگاه هر بار یکسان باشد؛ مثلاً ۷۵.',
  'روش اندازه‌گیری (دستگاه، وضعیت، تعداد تکرار) در مرکز تعریف و ثابت نگه داشته شود.', 'draft'
WHERE NOT EXISTS (SELECT 1 FROM clinical_measure_definitions WHERE organization_id IS NULL AND measure_code = 'weight_bearing_pct');--> statement-breakpoint

-- MCS levels with the approved prototype's wording (طبیعی / آتروفی خفیف / متوسط / شدید); codes,
-- values and level guides unchanged. Drafts only: published definitions are immutable.
UPDATE clinical_measure_definitions m SET options = (
  SELECT jsonb_agg(o || jsonb_build_object('labelFa', CASE o->>'code' WHEN '3' THEN '3 — طبیعی' WHEN '2' THEN '2 — آتروفی خفیف' WHEN '1' THEN '1 — آتروفی متوسط' WHEN '0' THEN '0 — آتروفی شدید' ELSE o->>'labelFa' END) ORDER BY ord)
  FROM jsonb_array_elements(m.options) WITH ORDINALITY AS e(o, ord)
)
WHERE m.status = 'draft' AND m.measure_code = 'mcs' AND jsonb_array_length(m.options) = 4;
