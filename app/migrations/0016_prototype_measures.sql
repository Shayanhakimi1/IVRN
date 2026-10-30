-- Measures used by the starter assessment forms from the product owner's UI prototype
-- (rehab_ui_prototype, Mehr 1405). Like the 0009 seed, every definition is a shared DRAFT: the
-- clinical lead adopts it, completes the wording and thresholds, and publishes it before use.
-- Internal ordinal scales are marked is_internal_scale; validated owner instruments (CBPI, LOAD,
-- FMPI-sf) are not reproduced: the forms only record which instrument was used.
INSERT INTO clinical_measure_definitions
  (organization_id, measure_code, scale_version, label_fa, data_type, unit_code, min, max, decimals, options, direction_of_betterment, is_internal_scale, source_reference, status)
VALUES
  (NULL, 'pain_nrs_internal', 1, 'نمره درد (مقیاس عددی داخلی ۰ تا ۱۰)', 'numeric', 'score', 0, 10, 0, '[]', 'lower', true,
   'پروتوتایپ مالک محصول. مقیاس عددی غیر اختصاصی؛ با ابزارهای معتبر (CBPI، FMPI-sf) قابل ادغام نیست. تعریف صفر و ده باید تأیید شود.', 'draft'),
  (NULL, 'activity_tolerance', 1, 'تحمل فعالیت در فعالیت هدف', 'ordinal', 'score', 0, 4, 0,
   '[{"code":"0","value":0,"labelFa":"مستقل و بدون محدودیت مشاهده‌شده"},
     {"code":"1","value":1,"labelFa":"مستقل با محدودیت"},
     {"code":"2","value":2,"labelFa":"با کمک نسبی"},
     {"code":"3","value":3,"labelFa":"با کمک کامل"},
     {"code":"4","value":4,"labelFa":"فعالیت قابل انجام نیست"}]',
   'lower', true, 'پروتوتایپ مالک محصول. مقیاس داخلی؛ تعریف هر سطح باید استاندارد شود.', 'draft'),
  (NULL, 'gait_distance', 1, 'مسافت آزمون راه رفتن', 'numeric', 'm', 0, 2000, 1, '[]', 'higher', false,
   'پروتوتایپ مالک محصول. پروتکل آزمون (زمان ثابت، سطح، کمک) در مرکز تعریف و ثابت نگه داشته شود.', 'draft'),
  (NULL, 'gait_time', 1, 'زمان آزمون راه رفتن در مسافت ثابت', 'numeric', 's', 0, 600, 1, '[]', 'lower', false,
   'پروتوتایپ مالک محصول. مسافت و شرایط آزمون باید ثابت باشد تا مقادیر قابل مقایسه بمانند.', 'draft'),
  (NULL, 'sit_to_stand_count', 1, 'تعداد برخاستن در زمان ثابت', 'numeric', 'count', 0, 100, 0, '[]', 'higher', false,
   'پروتوتایپ مالک محصول. مدت آزمون در پروتکل مرکز تعریف شود.', 'draft'),
  (NULL, 'limb_neuro_function', 1, 'عملکرد عصبی اندام', 'ordinal', 'score', 0, 3, 0,
   '[{"code":"0","value":0,"labelFa":"طبیعی در آزمون انتخابی"},
     {"code":"1","value":1,"labelFa":"اختلال خفیف"},
     {"code":"2","value":2,"labelFa":"اختلال متوسط"},
     {"code":"3","value":3,"labelFa":"اختلال شدید"}]',
   'lower', true, 'پروتوتایپ مالک محصول. برای هر اندام جدا ثبت می‌شود؛ «قابل ارزیابی نیست» صفر نیست. آزمون مبنا باید تعریف شود.', 'draft'),
  (NULL, 'oa_rise_difficulty', 1, 'سختی برخاستن (آرتروز)', 'ordinal', 'score', 0, 3, 0,
   '[{"code":"0","value":0,"labelFa":"بدون مشکل"},
     {"code":"1","value":1,"labelFa":"خفیف"},
     {"code":"2","value":2,"labelFa":"متوسط"},
     {"code":"3","value":3,"labelFa":"شدید"}]',
   'lower', true, 'پروتوتایپ مالک محصول. مشاهده‌ی تراپیست یا گزارش صاحب حیوان؛ منبع در فرم ثبت می‌شود.', 'draft'),
  (NULL, 'oa_walk_tolerance', 1, 'کاهش تحمل پیاده‌روی (آرتروز)', 'ordinal', 'score', 0, 3, 0,
   '[{"code":"0","value":0,"labelFa":"بدون محدودیت مشهود"},
     {"code":"1","value":1,"labelFa":"کاهش خفیف"},
     {"code":"2","value":2,"labelFa":"کاهش متوسط"},
     {"code":"3","value":3,"labelFa":"کاهش شدید"}]',
   'lower', true, 'پروتوتایپ مالک محصول. مقیاس داخلی؛ تعریف هر سطح باید استاندارد شود.', 'draft');
