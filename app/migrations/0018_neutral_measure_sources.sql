-- The users asked that on-screen text no longer refer to the previous system or the prototype
-- (1 آبان 1405). Measure notes are rewritten for every definition still in draft — the shared
-- seeds and the centers' unpublished copies. Published definitions are immutable by design
-- (measure_definitions_guard) and keep the text they were published with.
UPDATE clinical_measure_definitions SET source_reference = CASE measure_code
  WHEN 'legacy_lameness' THEN 'گزینه‌های trot متن مقیاس stance/walk را دارند. منبع، ترجمه و نسخه باید تأیید شود.'
  WHEN 'legacy_limb_use' THEN 'متن سطح ۳ ناقص است و باید کامل شود.'
  WHEN 'legacy_neuro_deficit' THEN 'متن سطح‌های ۲، ۳ و ۴ کوتاه شده است و باید کامل شود.'
  WHEN 'legacy_pain_palpation' THEN 'منبع و نسخه باید تأیید شود.'
  WHEN 'legacy_spinal_reflex' THEN 'NE (not examined) «ارزیابی نشده» است، نه یک سطح مقیاس. این مقیاس ترتیبی بهتر یا بدتر ندارد (سطح ۲ طبیعی است).'
  WHEN 'pain_nrs_internal' THEN 'مقیاس عددی غیر اختصاصی؛ با ابزارهای معتبر (CBPI، FMPI-sf) قابل ادغام نیست. تعریف صفر و ده باید تأیید شود.'
  WHEN 'activity_tolerance' THEN 'مقیاس داخلی؛ تعریف هر سطح باید استاندارد شود.'
  WHEN 'gait_distance' THEN 'پروتکل آزمون (زمان ثابت، سطح، کمک) در مرکز تعریف و ثابت نگه داشته شود.'
  WHEN 'gait_time' THEN 'مسافت و شرایط آزمون باید ثابت باشد تا مقادیر قابل مقایسه بمانند.'
  WHEN 'sit_to_stand_count' THEN 'مدت آزمون در پروتکل مرکز تعریف شود.'
  WHEN 'limb_neuro_function' THEN 'برای هر اندام جدا ثبت می‌شود؛ «قابل ارزیابی نیست» صفر نیست. آزمون مبنا باید تعریف شود.'
  WHEN 'oa_rise_difficulty' THEN 'مشاهده‌ی تراپیست یا گزارش صاحب حیوان؛ منبع در فرم ثبت می‌شود.'
  WHEN 'oa_walk_tolerance' THEN 'مقیاس داخلی؛ تعریف هر سطح باید استاندارد شود.'
  ELSE source_reference END
WHERE status = 'draft'
  AND measure_code IN ('legacy_lameness', 'legacy_limb_use', 'legacy_neuro_deficit', 'legacy_pain_palpation', 'legacy_spinal_reflex',
                       'pain_nrs_internal', 'activity_tolerance', 'gait_distance', 'gait_time', 'sit_to_stand_count',
                       'limb_neuro_function', 'oa_rise_difficulty', 'oa_walk_tolerance');--> statement-breakpoint
-- Remaining internal references, e.g. «(D-01)» or «(سند ۶.۴)», in any draft note.
UPDATE clinical_measure_definitions SET source_reference = trim(regexp_replace(source_reference, '\s*\((D-\d+|سند [۰-۹0-9.]+)\)', '', 'g'))
WHERE status = 'draft' AND source_reference ~ '\((D-\d+|سند [۰-۹0-9.]+)\)';--> statement-breakpoint
-- Draft template descriptions imported from the starter forms.
UPDATE assessment_templates SET description_fa = trim(replace(description_fa, ' از پروتوتایپ مالک محصول؛ پیش از انتشار، مسئول بالینی بررسی کند.', ' پیش از انتشار، مسئول بالینی بررسی کند.'))
WHERE description_fa LIKE '%پروتوتایپ%';
