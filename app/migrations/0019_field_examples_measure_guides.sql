ALTER TABLE "assessment_fields" ADD COLUMN "example_fa" text;--> statement-breakpoint

-- Guidance for therapists (1 آبان 1405): how to measure each base measure and what every level
-- means, so e.g. BCS 1–9 is scored the same way by everyone. Written for every definition still in
-- DRAFT (the shared seeds and the centers' unpublished copies); the clinical lead reviews it before
-- publishing. Published definitions are immutable: a center gets this text by making a new scale
-- version («نسخه‌ی تازه‌ی مقیاس») of the measure. Codes, values and labels are unchanged.

UPDATE clinical_measure_definitions SET
  definition_fa = coalesce(nullif(definition_fa, ''), 'با نگاه از بالا و پهلو و لمس دنده‌ها، کمر و قاعده‌ی دم نمره دهید. ۵ ایده‌آل است؛ ۱ تا ۴ کمتر از وزن ایده‌آل و ۶ تا ۹ بیشتر از آن. هر نمره بالاتر از ۵ تقریباً ۱۰٪ اضافه‌وزن است. مرجع: نمودار ۹ سطحی WSAVA.'),
  options = '[{"code":"1","value":1,"labelFa":"1","definitionFa":"لاغری شدید: دنده‌ها، مهره‌های کمری، استخوان‌های لگن و همه‌ی برجستگی‌های استخوانی از دور دیده می‌شوند؛ چربی قابل لمس نیست؛ کاهش آشکار توده‌ی عضلانی."},
    {"code":"2","value":2,"labelFa":"2","definitionFa":"خیلی لاغر: دنده‌ها، مهره‌های کمری و استخوان‌های لگن به‌راحتی دیده می‌شوند؛ چربی قابل لمس نیست؛ کاهش اندک توده‌ی عضلانی."},
    {"code":"3","value":3,"labelFa":"3","definitionFa":"لاغر: دنده‌ها به‌راحتی لمس و گاهی دیده می‌شوند و چربی رویشان لمس نمی‌شود؛ بالای مهره‌های کمری دیده می‌شود؛ کمر و تورفتگی شکم آشکار است."},
    {"code":"4","value":4,"labelFa":"4","definitionFa":"کمی کمتر از ایده‌آل: دنده‌ها با پوشش چربی کم به‌راحتی لمس می‌شوند؛ کمر از بالا به‌راحتی و تورفتگی شکم از پهلو دیده می‌شود."},
    {"code":"5","value":5,"labelFa":"5","definitionFa":"ایده‌آل: دنده‌ها بدون پوشش چربی اضافه لمس می‌شوند؛ کمر پشت دنده‌ها از بالا دیده می‌شود؛ شکم از پهلو بالا رفته است."},
    {"code":"6","value":6,"labelFa":"6","definitionFa":"کمی بیشتر از ایده‌آل: دنده‌ها با پوشش چربی کمی زیاد لمس می‌شوند؛ کمر از بالا دیده می‌شود ولی برجسته نیست؛ تورفتگی شکم هست."},
    {"code":"7","value":7,"labelFa":"7","definitionFa":"اضافه‌وزن: دنده‌ها زیر چربی زیاد به‌سختی لمس می‌شوند؛ چربی آشکار روی ناحیه‌ی کمری و قاعده‌ی دم؛ کمر دیده نمی‌شود یا به‌سختی."},
    {"code":"8","value":8,"labelFa":"8","definitionFa":"چاق: دنده‌ها فقط با فشار زیاد لمس می‌شوند؛ چربی زیاد روی کمر و قاعده‌ی دم؛ کمر و تورفتگی شکم دیده نمی‌شود؛ ممکن است شکم آشکارا بزرگ باشد."},
    {"code":"9","value":9,"labelFa":"9","definitionFa":"چاقی شدید: چربی انبوه روی قفسه‌ی سینه، ستون مهره‌ها و قاعده‌ی دم؛ چربی روی گردن و اندام‌ها؛ کمر و تورفتگی شکم وجود ندارد؛ شکم آشکارا بزرگ است."}]'
WHERE status = 'draft' AND measure_code = 'bcs' AND jsonb_array_length(options) = 9 AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(options) x WHERE coalesce(x->>'definitionFa', '') <> '');--> statement-breakpoint

UPDATE clinical_measure_definitions SET
  definition_fa = coalesce(nullif(definition_fa, ''), 'با لمس عضلات دو طرف ستون مهره‌ها، روی کتف، جمجمه و استخوان‌های لگن ارزیابی کنید. مستقل از BCS است: حیوان چاق هم ممکن است کاهش توده‌ی عضلانی داشته باشد. مرجع: نمره‌ی توده‌ی عضلانی WSAVA.'),
  options = '[{"code":"0","value":0,"labelFa":"0","definitionFa":"کاهش شدید: استخوان‌های ستون مهره، کتف، جمجمه و لگن بسیار برجسته‌اند و عضله‌ی رویشان تقریباً لمس نمی‌شود."},
    {"code":"1","value":1,"labelFa":"1","definitionFa":"کاهش متوسط: کاهش عضله در بیشتر این نواحی به‌وضوح لمس می‌شود."},
    {"code":"2","value":2,"labelFa":"2","definitionFa":"کاهش خفیف: کاهش اندک عضله در یک یا چند ناحیه لمس می‌شود."},
    {"code":"3","value":3,"labelFa":"3","definitionFa":"طبیعی: توده‌ی عضلانی در همه‌ی نواحی طبیعی است."}]'
WHERE status = 'draft' AND measure_code = 'mcs' AND jsonb_array_length(options) = 4 AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(options) x WHERE coalesce(x->>'definitionFa', '') <> '');--> statement-breakpoint

UPDATE clinical_measure_definitions SET definition_fa = CASE measure_code
  WHEN 'body_weight' THEN 'با یک ترازوی ثابت، ترجیحاً در همان ساعت روز و پیش از غذا وزن کنید. بر حسب کیلوگرم با یک رقم اعشار بنویسید؛ مثلاً ۲۴٫۵.'
  WHEN 'joint_rom_flexion' THEN 'با گونیامتر، حیوان خوابیده به پهلو و اندام آرام. بازوهای گونیامتر روی محور استخوان‌های دو طرف مفصل. زاویه را در بیشترین خم شدن بدون درد، بر حسب درجه بنویسید؛ مثلاً ۴۵. هر بار همان مفصل، همان سمت و همان وضعیت.'
  WHEN 'joint_rom_extension' THEN 'با گونیامتر و همان روش فلکشن، زاویه را در بیشترین باز شدن بدون درد بنویسید؛ مثلاً ۱۶۰.'
  WHEN 'muscle_circumference' THEN 'با متر نواری بدون کشش، در فاصله‌ی ثابتی از یک نقطه‌ی استخوانی و در همان وضعیت بدن اندازه بگیرید (مثلاً ران در ۷۰٪ طول ران از تروکانتر بزرگ). میانگین سه اندازه‌گیری را با یک رقم اعشار بنویسید؛ مثلاً ۲۸٫۵.'
  WHEN 'pain_nrs_internal' THEN '۰: نشانه‌ای از درد نیست. ۱ تا ۳: درد خفیف (حساسیت در لمس، رفتار تقریباً عادی). ۴ تا ۶: درد متوسط (لنگش یا محافظت از اندام، بی‌قراری). ۷ تا ۱۰: درد شدید (ناله، واکنش شدید به لمس، تحمل نکردن وزن).'
  WHEN 'activity_tolerance' THEN 'در فعالیت هدف همین دوره (مثلاً ۱۰ دقیقه راه رفتن) و در همان شرایط هر بار قضاوت کنید.'
  WHEN 'gait_distance' THEN 'مسافتی که در زمان ثابت آزمون (مثلاً ۶ دقیقه) طی می‌شود، به متر. همان مسیر، سطح و میزان کمک در هر بار.'
  WHEN 'gait_time' THEN 'زمان طی کردن مسافت ثابت (مثلاً ۱۰ متر)، به ثانیه با یک رقم اعشار؛ مثلاً ۱۲٫۵. کمتر بهتر است.'
  WHEN 'sit_to_stand_count' THEN 'تعداد نشستن و برخاستن کامل در زمان ثابت (مثلاً ۳۰ ثانیه)؛ مثلاً ۸.'
  WHEN 'limb_neuro_function' THEN 'هر اندام جدا ارزیابی می‌شود. اندامی که قابل ارزیابی نیست صفر نمی‌گیرد؛ «قابل ارزیابی نیست» را بزنید.'
  WHEN 'oa_rise_difficulty' THEN 'برخاستن از حالت خوابیده پس از استراحت، با مشاهده‌ی تراپیست یا گزارش صاحب حیوان.'
  WHEN 'oa_walk_tolerance' THEN 'مقایسه با پیاده‌روی معمول همین حیوان پیش از بیماری، طبق گزارش صاحب حیوان یا مشاهده.'
  WHEN 'legacy_lameness' THEN 'در راه رفتن آرام روی خط مستقیم و سطح صاف قضاوت کنید.'
  WHEN 'legacy_limb_use' THEN 'سهم گام‌هایی که اندام عمل‌شده وزن تحمل می‌کند، در راه رفتن آرام.'
  WHEN 'legacy_neuro_deficit' THEN 'برای اندام‌های درگیر؛ بالاترین سطحی که حیوان به‌طور پایدار نشان می‌دهد.'
  WHEN 'legacy_pain_palpation' THEN 'با لمس و حرکت دادن آرام مفصل درگیر.'
  WHEN 'legacy_spinal_reflex' THEN '۲ طبیعی است؛ کمتر یا بیشتر از ۲ هر دو غیرطبیعی‌اند.'
  ELSE definition_fa END
WHERE status = 'draft' AND (definition_fa IS NULL OR definition_fa = '')
  AND measure_code IN ('body_weight', 'joint_rom_flexion', 'joint_rom_extension', 'muscle_circumference', 'pain_nrs_internal', 'activity_tolerance',
                       'gait_distance', 'gait_time', 'sit_to_stand_count', 'limb_neuro_function', 'oa_rise_difficulty', 'oa_walk_tolerance',
                       'legacy_lameness', 'legacy_limb_use', 'legacy_neuro_deficit', 'legacy_pain_palpation', 'legacy_spinal_reflex');--> statement-breakpoint

-- Persian meaning of each level of the English-worded scales (labels stay as they are).
UPDATE clinical_measure_definitions m SET options = (
  -- LEFT JOIN: a level without a text here is kept unchanged, never dropped.
  SELECT jsonb_agg(CASE WHEN d.text IS NULL THEN o ELSE o || jsonb_build_object('definitionFa', d.text) END ORDER BY ord)
  FROM jsonb_array_elements(m.options) WITH ORDINALITY AS e(o, ord)
  LEFT JOIN (VALUES
    ('legacy_lameness', '0', 'بدون لنگش؛ در همه‌ی گام‌ها وزن تحمل می‌کند.'),
    ('legacy_lameness', '1', 'لنگش خفیف و نامحسوس با تحمل وزن ناقص.'),
    ('legacy_lameness', '2', 'لنگش آشکار با تحمل وزن ناقص.'),
    ('legacy_lameness', '3', 'لنگش آشکار؛ فقط گاه‌به‌گاه وزن تحمل می‌کند.'),
    ('legacy_lameness', '4', 'هیچ وزنی روی اندام نمی‌گذارد.'),
    ('legacy_limb_use', '0', 'بدون لنگش.'),
    ('legacy_limb_use', '1', 'لنگش دارد ولی در بیش از ۹۵٪ گام‌ها وزن تحمل می‌کند.'),
    ('legacy_limb_use', '2', 'در ۵۰ تا ۹۵٪ گام‌ها وزن تحمل می‌کند.'),
    ('legacy_limb_use', '3', 'در ۵ تا ۵۰٪ گام‌ها وزن تحمل می‌کند (متن انگلیسی این سطح ناقص است؛ با مسئول بالینی تأیید شود).'),
    ('legacy_limb_use', '4', 'وزن تحمل نمی‌کند یا در کمتر از ۵٪ گام‌ها.'),
    ('legacy_neuro_deficit', '0', 'حرکت ارادی ندارد (پاراپلژی یا تتراپلژی).'),
    ('legacy_neuro_deficit', '1', 'بدون حمایت نمی‌ایستد؛ با حمایت حرکت اندکی دارد.'),
    ('legacy_neuro_deficit', '2', 'بدون حمایت نمی‌ایستد؛ با کمک قدم برمی‌دارد.'),
    ('legacy_neuro_deficit', '3', 'بدون کمک می‌ایستد ولی مکرر سکندری می‌خورد و می‌افتد.'),
    ('legacy_neuro_deficit', '4', 'بدون کمک می‌ایستد و راه می‌رود، با ضعف یا ناهماهنگی خفیف.'),
    ('legacy_neuro_deficit', '5', 'قدرت و هماهنگی طبیعی.'),
    ('legacy_pain_palpation', '0', 'در لمس مفصل دردی نشان نمی‌دهد.'),
    ('legacy_pain_palpation', '1', 'درد خفیف؛ لمس کامل انجام شد.'),
    ('legacy_pain_palpation', '2', 'درد متوسط؛ لمس با ناراحتی آشکار کامل شد.'),
    ('legacy_pain_palpation', '3', 'درد شدید؛ لمس کامل نشد.'),
    ('legacy_pain_palpation', '4', 'درد آن‌قدر شدید است که لمس فقط با مهار یا آرام‌بخشی ممکن است.'),
    ('legacy_spinal_reflex', '0', 'غایب.'),
    ('legacy_spinal_reflex', '1', 'کاهش‌یافته.'),
    ('legacy_spinal_reflex', '2', 'طبیعی.'),
    ('legacy_spinal_reflex', '3', 'تشدیدشده.'),
    ('legacy_spinal_reflex', '4', 'کلونوس.'),
    ('limb_neuro_function', '0', 'حرکت ارادی و حس عمقی در آزمون انتخابی طبیعی است.'),
    ('limb_neuro_function', '1', 'حرکت ارادی با تحمل وزن؛ تأخیر خفیف حس عمقی یا لغزش گاه‌به‌گاه.'),
    ('limb_neuro_function', '2', 'حرکت ارادی بدون تحمل وزن کامل، یا لغزش و زمین خوردن مکرر.'),
    ('limb_neuro_function', '3', 'حرکت ارادی ندارد یا بسیار ناچیز است.')
  ) AS d(code, level, text) ON d.code = m.measure_code AND d.level = o->>'code'
)
WHERE m.status = 'draft'
  AND m.measure_code IN ('legacy_lameness', 'legacy_limb_use', 'legacy_neuro_deficit', 'legacy_pain_palpation', 'legacy_spinal_reflex', 'limb_neuro_function')
  -- Only where the center has not written its own level texts yet.
  AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(m.options) x WHERE coalesce(x->>'definitionFa', '') <> '');
