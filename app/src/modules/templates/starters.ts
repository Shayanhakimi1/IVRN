import type { Condition } from "@/shared/db/schema/assessments";
import type { FieldType } from "@/shared/db/schema/codes";

// Starter assessment forms. Sources, in order of authority:
// - rehab_ui_full_package/PAGE_SPEC_FA.md («assessmentEditor»: مشترک، ارتوپدی، نورولوژی، مدیریت وزن)
//   and QA_ACCEPTANCE_FA.md AC-03: the common section opens together with the track's own fields,
//   and the combined form shows the primary track and the tracked measures.
// - The approved prototype `index.html` (= rehab_ui_prototype/index.html, approved 2 آبان 1405): its
//   tabs, labels, options, help texts and examples; where §6 adds options or fields, both are kept.
// - The design package prototype (rehab_ui_full_package/prototype): the editor's structure.
// - The previous system's CaseControl scales (docs/p1/01-legacy-logic.md §1.6): lameness, post-op
//   limb use and neurologic deficit in Stance / Walk / Trot; pain on palpation; spinal reflexes.
// Every center gets these forms installed and published automatically (ready-forms.ts); a center
// changes them through new versions in the form builder.
// Assessment date, kind and assessor belong to every assessment record, so they are not fields.

export type StarterField = {
  fieldKey: string;
  sectionKey: string;
  dataType: FieldType;
  labelFa: string;
  helpTextFa?: string;
  /** Shown inside the empty input, e.g. «۲۴٫۵». */
  exampleFa?: string;
  unitCode?: string;
  options?: { code: string; labelFa: string }[];
  validation?: { min?: number; max?: number; decimals?: number; maxLength?: number };
  requiredRule?: true | Condition | null;
  visibilityRule?: Condition | null;
  /** For measurement fields: the stable code of the measure (adopted into the center on import). */
  measureCode?: string;
  repeatPer?: "none" | "limb" | "gait_context";
};

export type StarterTemplate = {
  key: string;
  nameFa: string;
  trackCode: "common" | "orthopedics" | "neurology" | "weight_management" | "combined";
  descriptionFa: string;
  sections: { key: string; labelFa: string }[];
  fields: StarterField[];
};

const opts = (...pairs: [string, string][]) => pairs.map(([code, labelFa]) => ({ code, labelFa }));
const select = (fieldKey: string, sectionKey: string, labelFa: string, options: { code: string; labelFa: string }[], extra: Partial<StarterField> = {}): StarterField => ({
  fieldKey,
  sectionKey,
  dataType: "single_select",
  labelFa,
  options,
  ...extra,
});
const measure = (fieldKey: string, sectionKey: string, labelFa: string, measureCode: string, extra: Partial<StarterField> = {}): StarterField => ({
  fieldKey,
  sectionKey,
  dataType: "measurement",
  labelFa,
  measureCode,
  ...extra,
});
const text = (fieldKey: string, sectionKey: string, labelFa: string, extra: Partial<StarterField> = {}): StarterField => ({
  fieldKey,
  sectionKey,
  dataType: "text",
  labelFa,
  validation: { maxLength: 2000 },
  ...extra,
});
const number = (fieldKey: string, sectionKey: string, labelFa: string, unitCode: string, validation: StarterField["validation"], extra: Partial<StarterField> = {}): StarterField => ({
  fieldKey,
  sectionKey,
  dataType: "number",
  labelFa,
  unitCode,
  validation,
  ...extra,
});
/** Puts a group of fields under a condition (used by the combined form). */
const when = (cond: Condition, fields: StarterField[]) => fields.map((f) => ({ ...f, visibilityRule: f.visibilityRule ? { all: [cond, f.visibilityRule] } : cond }));

/** «سمت درگیر»: the approved prototype's options with §6.3's Axial and N/A. */
const SIDE = opts(["left", "چپ"], ["right", "راست"], ["bilateral", "دوطرفه"], ["axial", "خط میانی / محوری"], ["unknown", "نامشخص"], ["na", "نامرتبط"]);

// ---------------------------------------------------------------------------
// Common section: in every form (PAGE_SPEC «مشترک»)
// ---------------------------------------------------------------------------

const PAIN_TOOLS = opts(
  ["internal_nrs", "مقیاس عددی داخلی ۰ تا ۱۰ (غیر اختصاصی)"],
  ["cbpi", "CBPI (سگ، در صورت تناسب بالینی)"],
  ["fmpi_sf", "FMPI-sf (گربه، در صورت تناسب بالینی)"],
  ["other", "ابزار دیگر"],
);

/**
 * The approved prototype's common tab (index.html «مشترک»), in its order, plus §6.1: weight (> 0
 * kg), BCS 1–9 and MCS 0–3 with their level guides, the pain measure as tool + version/conditions +
 * result, and history/limitations. Weight and BCS are mandatory on the weight track (`weightTrack`:
 * true, or a condition in the combined form). Assessment date and kind are fields of the record.
 */
function shared(weightTrack: true | Condition | null = null): StarterField[] {
  return [
    select("diagnosis_group", "info", "تشخیص اصلی", opts(["arthrosis", "آرتروز"], ["ortho_injury", "آسیب ارتوپدی"], ["neuro", "بیماری نورولوژیک"], ["overweight", "اضافه‌وزن / چاقی"], ["post_surgery", "پس از جراحی"], ["other", "سایر"]), {
      helpTextFa: "گروه تشخیص برای همین ارزیابی؛ تشخیص کامل دامپزشک در دوره‌ی درمان است.",
    }),
    select("assessor", "info", "تراپیست ارزیاب", opts(["current", "درمانگر جاری"], ["referring_vet", "دامپزشک ارجاع‌دهنده"], ["team", "سایر اعضای تیم"]), {
      helpTextFa: "چه کسی معاینه کرد؛ ثبت‌کننده‌ی ارزیابی جدا با نام و زمان ثبت می‌شود.",
    }),
    measure("weight", "shared", "وزن (کیلوگرم)", "body_weight", {
      exampleFa: "مثلاً ۳۱٫۴",
      helpTextFa: "با همان ترازو و ترجیحاً پیش از غذا؛ یک رقم اعشار.",
      requiredRule: weightTrack,
    }),
    measure("bcs", "shared", "امتیاز وضعیت بدنی (BCS)", "bcs", {
      helpTextFa: "مقیاس ۱ تا ۹؛ ۵ ایده‌آل است. معنای هر نمره زیر همان نمره نوشته شده است. در طول دوره همین مقیاس.",
      requiredRule: weightTrack,
    }),
    measure("mcs", "shared", "امتیاز توده عضلانی (MCS)", "mcs", { helpTextFa: "با لمس عضلات کنار ستون مهره‌ها، کتف، جمجمه و لگن؛ مستقل از BCS." }),
    select("general_status", "shared", "وضعیت عمومی", opts(["stable", "پایدار"], ["attention", "نیازمند توجه"], ["vet_review", "نیازمند ارزیابی دامپزشک"])),
    {
      fieldKey: "rehab_goals",
      sectionKey: "shared",
      dataType: "multi_select",
      labelFa: "هدف اصلی توانبخشی",
      options: opts(["pain", "کاهش درد"], ["gait", "بهبود راه رفتن"], ["rom", "افزایش دامنه حرکت"], ["strength", "افزایش قدرت"], ["weight", "کاهش وزن"], ["activity", "بازگشت به فعالیت"]),
      helpTextFa: "هدف قابل اندازه‌گیری (معیار، پایه، هدف، جهت) در «اهداف درمانی» همین صفحه ثبت می‌شود.",
    },
    text("history_limits", "shared", "تاریخچه و محدودیت‌ها", {
      helpTextFa: "بیماری‌های همراه، داروهای جدید، منع یا احتیاط درمانی که از آخرین ارزیابی معلوم شده است.",
      exampleFa: "مثلاً: از هفته‌ی پیش ملوکسیکام؛ قلبی، تردمیل آبی فقط با شدت کم",
    }),
    select("pain_instrument", "pain", "ابزار/مقیاس درد استفاده‌شده", PAIN_TOOLS, { helpTextFa: "ابزارهای معتبر مختلف با هم قابل ادغام نیستند؛ گونه و تشخیص را کنترل کنید." }),
    measure("pain_score", "pain", "امتیاز درد (ابزار عددی)", "pain_nrs_internal", {
      helpTextFa: "۰ = بدون درد طبق تعریف ابزار · ۱۰ = بیشترین شدت در ابزار.",
      visibilityRule: { field: "pain_instrument", op: "eq", value: "internal_nrs" },
    }),
    number("pain_instrument_score", "pain", "نمره‌ی ابزار انتخاب‌شده", "score", { min: 0, max: 1000, decimals: 1 }, {
      helpTextFa: "نمره‌ی همان ابزار؛ با ابزار دیگر مقایسه یا ترکیب نمی‌شود.",
      exampleFa: "مثلاً ۲۳",
      visibilityRule: { field: "pain_instrument", op: "in", value: ["cbpi", "fmpi_sf", "other"] },
    }),
    text("pain_instrument_detail", "pain", "نام و نسخه‌ی ابزار و شرایط کاربرد", {
      exampleFa: "مثلاً CBPI؛ پاسخ صاحب حیوان درباره‌ی ۷ روز اخیر",
      validation: { maxLength: 300 },
      visibilityRule: { field: "pain_instrument", op: "in", value: ["cbpi", "fmpi_sf", "other"] },
    }),
    measure("activity_tolerance", "pain", "تحمل فعالیت در فعالیت هدف", "activity_tolerance"),
    select("after_activity", "pain", "علائم پس از فعالیت", opts(["no_change", "بدون تغییر قابل توجه"], ["more_pain", "افزایش درد یا لنگش"], ["fatigue", "خستگی غیرمنتظره"], ["stopped", "توقف به دلیل عدم تحمل"])),
    text("common_notes", "pain", "یادداشت کوتاه تراپیست", {
      helpTextFa: "نکته بالینی مهم، شرایط انجام آزمون یا محدودیت اندازه‌گیری.",
      exampleFa: "مثلاً: پس از ۱۰ دقیقه راه رفتن لنگش اندام عقب راست بیشتر شد؛ وزن‌گیری با ترازوی دیگر انجام شد.",
    }),
  ];
}

const SHARED_SECTIONS = [
  { key: "info", labelFa: "اطلاعات ارزیابی" },
  { key: "shared", labelFa: "شاخص‌های مشترک بیمار" },
  { key: "pain", labelFa: "درد و تحمل فعالیت" },
];

// ---------------------------------------------------------------------------
// Orthopedics (PAGE_SPEC «ارتوپدی» + CaseControl lameness / limb use / pain on palpation)
// ---------------------------------------------------------------------------

const ORTHO_SECTIONS = [
  { key: "ortho_lesion", labelFa: "ضایعه، لنگش و تحمل وزن" },
  { key: "ortho_rom", labelFa: "دامنه حرکت و توده عضلانی" },
  { key: "ortho_function", labelFa: "درد، ادم و آزمون عملکردی" },
];

const ORTHO_FIELDS: StarterField[] = [
  {
    fieldKey: "ortho_region",
    sectionKey: "ortho_lesion",
    dataType: "multi_select",
    labelFa: "ناحیه اصلی",
    options: opts(["hip", "مفصل ران"], ["stifle", "زانو"], ["carpus_tarsus", "کارپوس / تارسوس"], ["shoulder", "شانه"], ["elbow", "آرنج"], ["spine", "ستون مهره‌ها"], ["other", "سایر"]),
    requiredRule: true,
    helpTextFa: "یک دوره می‌تواند چند ناحیه‌ی درگیر داشته باشد؛ همه را انتخاب کنید.",
  },
  text("lesion_detail", "ortho_lesion", "تشخیص / ضایعه (کد و شرح)", {
    helpTextFa: "همان تشخیص ثبت‌شده‌ی دامپزشک؛ سامانه تشخیص نمی‌سازد.",
    exampleFa: "مثلاً CCL rupture — پارگی رباط صلیبی قدامی زانوی راست؛ ۶ هفته پس از TPLO",
    validation: { maxLength: 300 },
  }),
  select("ortho_side", "ortho_lesion", "سمت درگیر", SIDE, { helpTextFa: "برای هر اندازه‌گیری یا ضایعه، سمت جدا ثبت می‌شود." }),
  select("gait_method", "ortho_lesion", "روش بررسی", opts(["straight", "راه رفتن خط مستقیم"], ["turning", "راه رفتن و چرخش"], ["video", "ویدئو"], ["force_plate", "صفحه نیرو / ابزار اندازه‌گیری"], ["other", "سایر"])),
  measure("lameness", "ortho_lesion", "لنگش مشاهده‌شده", "legacy_lameness", {
    repeatPer: "gait_context",
    helpTextFa: "درجه‌بندی داخلی است و تعریف هر درجه زیر آن آمده؛ در هر سه حالت ایستاده، راه رفتن و یورتمه جدا ثبت کنید. حالتی که انجام نشد «ارزیابی نشده» است.",
  }),
  measure("limb_use", "ortho_lesion", "استفاده از اندام پس از جراحی", "legacy_limb_use", {
    repeatPer: "gait_context",
    helpTextFa: "فقط برای بیمار پس از جراحی؛ در غیر این صورت خالی بماند.",
  }),
  select("weight_bearing", "ortho_lesion", "تحمل وزن در اندام هدف", opts(["full", "کامل"], ["partial", "ناقص"], ["none", "بدون تحمل وزن"], ["instrument", "با ابزار اندازه‌گیری ثبت می‌شود (درصد)"]), {
    helpTextFa: "روش کیفی و درصد اندازه‌گیری‌شده با هم مخلوط نمی‌شوند؛ یکی را انتخاب کنید.",
  }),
  measure("weight_bearing_pct", "ortho_lesion", "درصد تحمل وزن اندازه‌گیری‌شده", "weight_bearing_pct", {
    exampleFa: "مثلاً ۷۵",
    helpTextFa: "سهم اندام هدف از وزن بدن؛ روند و هدف دارد.",
    requiredRule: { field: "weight_bearing", op: "eq", value: "instrument" },
    visibilityRule: { field: "weight_bearing", op: "eq", value: "instrument" },
  }),
  text("weight_bearing_method", "ortho_lesion", "روش / دستگاه اندازه‌گیری تحمل وزن", {
    exampleFa: "مثلاً صفحه‌ی نیرو؛ یا ترازوی چهارتایی، ایستاده، میانگین ۳ بار",
    validation: { maxLength: 200 },
    requiredRule: { field: "weight_bearing", op: "eq", value: "instrument" },
    visibilityRule: { field: "weight_bearing", op: "eq", value: "instrument" },
  }),
  select("rom_joint", "ortho_rom", "مفصل اندازه‌گیری‌شده", opts(["hip", "ران"], ["stifle", "زانو"], ["tarsus", "تارسوس"], ["shoulder", "شانه"], ["elbow", "آرنج"], ["carpus", "کارپوس"], ["other", "سایر"])),
  select("rom_side", "ortho_rom", "سمت مفصل", opts(["right", "راست"], ["left", "چپ"])),
  select("rom_position", "ortho_rom", "وضعیت حیوان", opts(["lateral", "خوابیده به پهلو"], ["standing", "ایستاده"], ["other", "سایر"])),
  select("rom_method", "ortho_rom", "روش اندازه‌گیری ROM", opts(["goniometer", "گونیامتر"], ["photo", "عکس / ویدئو با نرم‌افزار"], ["visual", "تخمین چشمی"]), {
    helpTextFa: "در مراجعات بعدی همان مفصل، سمت، وضعیت و روش؛ نتیجه‌ی روش‌های مختلف با هم مقایسه نمی‌شود.",
  }),
  measure("rom_flexion", "ortho_rom", "ROM فلکشن", "joint_rom_flexion", {
    exampleFa: "مثلاً ۴۵",
    helpTextFa: "ثبت زاویه بر حسب درجه؛ وضعیت حیوان، محل مفصل و روش اندازه‌گیری در مراجعات بعدی باید تا حد امکان ثابت بماند.",
  }),
  measure("rom_extension", "ortho_rom", "ROM اکستنشن", "joint_rom_extension", { exampleFa: "مثلاً ۱۶۰", helpTextFa: "بیشترین باز شدن مفصل بدون درد، با همان روش فلکشن." }),
  measure("muscle_girth", "ortho_rom", "محیط عضله", "muscle_circumference", { exampleFa: "مثلاً ۲۸٫۵", helpTextFa: "متر نواری بدون کشش، در محل ثابت؛ میانگین سه اندازه‌گیری." }),
  text("girth_site", "ortho_rom", "محل اندازه‌گیری محیط", { helpTextFa: "همان نقطه در همه‌ی مراجعات اندازه‌گیری شود.", exampleFa: "مثلاً ۱۰ سانتی‌متر بالای کشکک، ران راست", validation: { maxLength: 200 } }),
  measure("palpation_pain", "ortho_function", "درد / حساسیت در لمس", "legacy_pain_palpation", { helpTextFa: "مقیاس و محل جدا ثبت می‌شوند؛ با لمس و حرکت دادن آرام مفصل درگیر." }),
  text("pain_site", "ortho_function", "محل درد / حساسیت", { exampleFa: "مثلاً لمس کپسول مفصلی زانوی راست، بیشتر در اکستنشن کامل", validation: { maxLength: 300 } }),
  select("edema", "ortho_function", "تورم / ادم", opts(["present", "وجود دارد"], ["absent", "وجود ندارد"]), { helpTextFa: "اگر قابل ارزیابی نیست، از «بدون مقدار» انتخاب کنید." }),
  text("edema_site", "ortho_function", "محل ادم", {
    exampleFa: "مثلاً اطراف مفصل تارسوس چپ",
    validation: { maxLength: 200 },
    visibilityRule: { field: "edema", op: "eq", value: "present" },
  }),
  number("edema_size", "ortho_function", "اندازه‌ی ادم (محیط)", "cm", { min: 1, max: 100, decimals: 1 }, {
    exampleFa: "مثلاً ۱۸٫۵",
    helpTextFa: "در صورت نیاز؛ با متر نواری در همان محل و روش هر بار.",
    visibilityRule: { field: "edema", op: "eq", value: "present" },
  }),
  select("ortho_test", "ortho_function", "آزمون عملکردی انتخابی", opts(["sit_stand", "نشستن و برخاستن"], ["fixed_distance", "راه رفتن در مسافت ثابت"], ["stairs", "بالا/پایین آمدن از پله (در صورت ایمن بودن)"], ["center_test", "آزمون اختصاصی مرکز"], ["not_done", "انجام نشد"])),
  text("test_protocol", "ortho_function", "پروتکل و نتیجه‌ی آزمون", {
    helpTextFa: "نام آزمون، زمان یا تکرار، سطح کمک و نتیجه؛ هر بار همان پروتکل.",
    exampleFa: "مثلاً نشستن و برخاستن، ۳۰ ثانیه، بدون کمک: ۸ بار",
    visibilityRule: { field: "ortho_test", op: "neq", value: "not_done" },
  }),
  select("exercise_tolerance", "ortho_function", "تحمل تمرین", opts(["completed", "کامل انجام شد"], ["partial", "ناقص"], ["stopped", "متوقف شد"])),
  text("tolerance_note", "ortho_function", "رخداد نامطلوب یا علت توقف", {
    exampleFa: "مثلاً پس از ۵ دقیقه لنگش بیشتر شد و تمرین متوقف شد",
    visibilityRule: { field: "exercise_tolerance", op: "in", value: ["partial", "stopped"] },
  }),
  select("ortho_limitation", "ortho_function", "محدودیت اصلی مشاهده‌شده", opts(["pain", "درد"], ["rom", "کاهش ROM"], ["weakness", "ضعف عضلانی"], ["lameness", "لنگش / کاهش تحمل وزن"], ["endurance", "کاهش استقامت"], ["combined", "ترکیبی"])),
];

// ---------------------------------------------------------------------------
// Neurology (PAGE_SPEC «نورولوژی» + CaseControl deficit / spinal reflexes)
// ---------------------------------------------------------------------------

const NEURO_SECTIONS = [
  { key: "neuro_lesion", labelFa: "یافته‌ی ضایعه و وضعیت حرکتی" },
  { key: "neuro_limbs", labelFa: "عملکرد اندام‌ها و یافته عصبی" },
  { key: "neuro_measures", labelFa: "اندازه‌گیری قابل تکرار" },
];

const NEURO_FIELDS: StarterField[] = [
  text("lesion_location", "neuro_lesion", "محل / سطح ضایعه", {
    helpTextFa: "یافته‌ی ثبت‌شده‌ی دامپزشک یا تصویربرداری؛ نامشخص هم مجاز است.",
    exampleFa: "مثلاً T3–L3 طبق MRI؛ یا نامشخص",
    validation: { maxLength: 300 },
  }),
  // The approved prototype's six levels; §6.2's four (مستقل در سطح هدف / مستقل با اختلال / حرکت با
  // کمک / غیرمتحرک) are the groups they fall into.
  select("mobility", "neuro_lesion", "توانایی جابه‌جایی", opts(["independent", "راه رفتن مستقل"], ["limited", "راه رفتن با محدودیت"], ["assisted", "راه رفتن با کمک"], ["stand_assisted", "ایستادن با کمک"], ["cannot_stand", "قادر به ایستادن نیست"], ["immobile", "غیرمتحرک"]), {
    requiredRule: true,
    helpTextFa: "اگر قابل ارزیابی نبود، از «بدون مقدار» انتخاب کنید.",
  }),
  select("gait_pattern", "neuro_lesion", "الگوی حرکت غالب", opts(["normal", "طبیعی"], ["ataxia", "آتاکسی"], ["paresis", "پارزی"], ["plegia", "پلژی"], ["asymmetric", "حرکت نامتقارن"], ["unable", "عدم توانایی راه رفتن"], ["other", "سایر"]), {
    helpTextFa: "یافته‌ی توصیفی است، نه تشخیص.",
  }),
  measure("neuro_deficit", "neuro_lesion", "درجه نقص حرکتی", "legacy_neuro_deficit", {
    repeatPer: "gait_context",
    helpTextFa: "برای اندام‌های درگیر، در حالت‌های ایستاده، راه رفتن و یورتمه؛ حالتی که ممکن نیست «قابل ارزیابی نیست».",
  }),
  measure("limb_function", "neuro_limbs", "عملکرد هر اندام", "limb_neuro_function", {
    repeatPer: "limb",
    helpTextFa: "یافته‌های عصبی را با قضاوت دامپزشک ثبت کنید. گزینه «قابل ارزیابی نیست» جایگزین ثبت امتیاز صفر شود.",
  }),
  text("limb_note", "neuro_limbs", "یادداشت عملکرد اندام", {
    repeatPer: "limb",
    exampleFa: "مثلاً قدم برمی‌دارد ولی پشت پنجه می‌کشد",
    validation: { maxLength: 300 },
  }),
  select("proprioception", "neuro_limbs", "حس عمقی", opts(["normal", "طبیعی"], ["delayed", "تأخیر"], ["absent", "فقدان پاسخ"]), {
    repeatPer: "limb",
    helpTextFa: "برای هر اندام جدا؛ اندامی که آزمون نشد «ارزیابی نشده» و اندامی که ممکن نبود «قابل ارزیابی نیست» است.",
  }),
  select("muscle_tone", "neuro_limbs", "تون عضلانی", opts(["decreased", "کاهش‌یافته"], ["normal", "طبیعی"], ["increased", "افزایش‌یافته"]), {
    repeatPer: "limb",
    helpTextFa: "به تفکیک اندام، در صورت نیاز؛ بقیه خالی بمانند.",
  }),
  measure("spinal_reflex", "neuro_limbs", "رفلکس نخاعی", "legacy_spinal_reflex", {
    repeatPer: "limb",
    helpTextFa: "۲ طبیعی است؛ «NE» را با «ارزیابی نشده» ثبت کنید، نه با یک سطح. همه‌ی آزمون‌ها برای همه‌ی بیماران لازم نیست.",
  }),
  text("reflex_tests", "neuro_limbs", "نام آزمون‌ها و روش معاینه‌ی رفلکس", {
    exampleFa: "مثلاً پاتلار و عقب‌کشیدن اندام عقب؛ با چکش رفلکس، خوابیده به پهلو",
    validation: { maxLength: 300 },
  }),
  select("balance", "neuro_limbs", "تعادل و کنترل تنه", opts(["stable", "مستقل و پایدار"], ["mild", "اختلال خفیف"], ["moderate", "اختلال متوسط"], ["severe", "اختلال شدید"]), {
    helpTextFa: "یافته‌ی مشاهده‌ای است، نه نمره‌ی یک ابزار معتبر؛ شرایط آزمون را در فیلد بعدی بنویسید.",
  }),
  text("balance_note", "neuro_limbs", "شرح آزمون تعادل", {
    exampleFa: "مثلاً روی سطح صاف بدون کمک ۳۰ ثانیه می‌ایستد؛ در چرخش به چپ تعادلش را از دست می‌دهد",
    validation: { maxLength: 500 },
  }),
  select("continence", "neuro_limbs", "کنترل ادرار/مدفوع", opts(["voluntary", "طبق گزارش/معاینه، کنترل دارد"], ["needs_help", "نیاز به کمک"], ["incontinent", "بی‌اختیاری گزارش‌شده"], ["unknown", "نامشخص"]), {
    helpTextFa: "فقط در صورت ارتباط بالینی.",
  }),
  select("assistance", "neuro_measures", "میزان کمک مورد نیاز", opts(["none", "بدون کمک"], ["mild", "کمک خفیف"], ["moderate", "کمک متوسط"], ["full", "کمک کامل"], ["not_possible", "قابل انجام نیست"])),
  select("assistive_device", "neuro_measures", "وسیله‌ی کمکی", opts(["none", "ندارد"], ["harness", "هارنس / بند حمایتی"], ["sling", "حوله یا بند زیر شکم"], ["cart", "ویلچر / گاری"], ["other", "سایر"])),
  select("neuro_gait_test", "neuro_measures", "نوع آزمون راه رفتن", opts(["fixed_distance", "مسافت ثابت"], ["timed_distance", "زمان طی‌کردن مسافت ثابت"], ["video", "ویدئو با شرایط ثابت"], ["validated", "آزمون استاندارد/اعتبارسنجی‌شده متناسب با تشخیص"], ["not_done", "انجام نشد"])),
  text("gait_test_protocol", "neuro_measures", "پروتکل آزمون", {
    helpTextFa: "پروتکل، سطح کمک و وسیله‌ی کمکی ثبت شود تا مقایسه‌ی بعدی معنادار بماند.",
    exampleFa: "مثلاً ۱۰ متر روی موکت، با هارنس و کمک خفیف",
    validation: { maxLength: 300 },
    visibilityRule: { field: "neuro_gait_test", op: "neq", value: "not_done" },
  }),
  measure("gait_distance", "neuro_measures", "مسافت راه رفتن", "gait_distance", { exampleFa: "مثلاً ۱۲۰", helpTextFa: "مسافت طی‌شده در زمان ثابت آزمون، به متر." }),
  measure("gait_time", "neuro_measures", "زمان آزمون", "gait_time", { exampleFa: "مثلاً ۱۲٫۵", helpTextFa: "زمان طی کردن مسافت ثابت، به ثانیه؛ کمتر بهتر است." }),
  measure("stand_count", "neuro_measures", "تعداد برخاستن در زمان ثابت", "sit_to_stand_count", { exampleFa: "مثلاً ۸", helpTextFa: "تعداد نشستن و برخاستن کامل در زمان ثابت (مثلاً ۳۰ ثانیه)." }),
  measure("neuro_rom_flexion", "neuro_measures", "ROM فلکشن", "joint_rom_flexion", {
    repeatPer: "limb",
    exampleFa: "مثلاً ۵۰",
    helpTextFa: "به تفکیک اندام، در صورت ارتباط؛ مفصل و روش در فیلد بعدی.",
  }),
  measure("neuro_girth", "neuro_measures", "محیط عضله", "muscle_circumference", { repeatPer: "limb", exampleFa: "مثلاً ۲۲٫۰", helpTextFa: "به تفکیک اندام، در صورت ارتباط." }),
  text("neuro_girth_site", "neuro_measures", "مفصل، محل و روش اندازه‌گیری", { exampleFa: "مثلاً زانو، گونیامتر، خوابیده به پهلو؛ ران ۱۰ سانتی‌متر بالای کشکک", validation: { maxLength: 300 } }),
  select("neuro_scale", "neuro_measures", "شاخص اختصاصی تشخیص", opts(["none", "انتخاب نشده"], ["published", "مقیاس منتشرشده مناسب تشخیص و گونه"], ["internal", "مقیاس داخلی مرکز (نیازمند اعتبارسنجی)"]), {
    helpTextFa: "امتیاز کلی نورولوژی فقط با یک مقیاس مشخص و نسخه‌دار؛ امتیاز آزمون‌های مختلف جمع نمی‌شود.",
  }),
];

// ---------------------------------------------------------------------------
// Weight management (PAGE_SPEC «مدیریت وزن»)
// ---------------------------------------------------------------------------

const WEIGHT_SECTIONS = [
  { key: "weight_target", labelFa: "وزن و هدف" },
  { key: "weight_diet", labelFa: "رژیم و دریافت غذا" },
  { key: "weight_activity", labelFa: "فعالیت و تمرین" },
];

const WEIGHT_FIELDS: StarterField[] = [
  number("initial_weight", "weight_target", "وزن شروع برنامه", "kg", { min: 0.1, max: 150, decimals: 1 }, {
    helpTextFa: "وزن پایه‌ی برنامه؛ تغییر و درصد آن نسبت به وزن فعلی همین‌جا نمایش داده می‌شود. در «روند بهبود»، اولین وزن ثبت‌شده‌ی دوره پایه است.",
    exampleFa: "مثلاً ۳۴٫۰",
  }),
  { fieldKey: "weight_program_start", sectionKey: "weight_target", dataType: "date", labelFa: "تاریخ شروع برنامه" },
  number("target_weight", "weight_target", "وزن هدف", "kg", { min: 0.1, max: 150, decimals: 1 }, {
    helpTextFa: "با تأیید دامپزشک؛ تا تعیین هدف خالی بماند و از BCS حساب نمی‌شود. برای پیگیری پیشرفت، همین را «هدف درمان» هم ثبت کنید.",
    exampleFa: "مثلاً ۲۹٫۰",
  }),
  text("scale_used", "weight_target", "ترازو", {
    helpTextFa: "نرخ کاهش هفتگی در «روند بهبود» حساب می‌شود؛ با یک ترازو مقایسه‌پذیر می‌ماند.",
    exampleFa: "مثلاً ترازوی دیجیتال اتاق ۲",
    validation: { maxLength: 100 },
  }),
  select("diet_type", "weight_diet", "نوع غذا", opts(["dry", "غذای خشک تجاری"], ["wet", "غذای مرطوب تجاری"], ["weight_loss", "غذای رژیمی کاهش وزن"], ["home", "غذای خانگی"], ["mixed", "ترکیبی"])),
  number("diet_amount", "weight_diet", "مقدار غذای روزانه", "g", { min: 1, max: 5000, decimals: 0 }, { exampleFa: "مثلاً ۳۲۰", helpTextFa: "جمع وعده‌های روز به گرم، طبق ترازوی خانه یا پیمانه‌ی تعریف‌شده." }),
  { fieldKey: "meals_per_day", sectionKey: "weight_diet", dataType: "integer", labelFa: "تعداد وعده در روز", validation: { min: 1, max: 12 }, exampleFa: "مثلاً ۲" },
  select("extra_food", "weight_diet", "تشویقی / غذای اضافه", opts(["not_reported", "گزارش نشده"], ["controlled", "ندارد / کنترل‌شده"], ["low", "کم"], ["medium", "متوسط"], ["high", "زیاد"])),
  select("diet_adherence", "weight_diet", "تغذیه و برنامه", opts(["full", "رعایت کامل گزارش شده"], ["partial", "رعایت نسبی"], ["none", "عدم رعایت"], ["no_plan", "هنوز برنامه ثبت نشده"])),
  { fieldKey: "diet_plan_reviewed", sectionKey: "weight_diet", dataType: "date", labelFa: "تاریخ بازبینی برنامه غذایی", helpTextFa: "آخرین باری که برنامه یا نسخه‌ی آن تغییر کرد یا بازبینی شد." },
  text("diet_note", "weight_diet", "یادداشت رژیم", { exampleFa: "مثلاً نصف وعده‌ی شب با هویج پخته جایگزین شد", validation: { maxLength: 500 } }),
  select("daily_activity", "weight_activity", "فعالیت روزانه گزارش‌شده", opts(["very_low", "بسیار کم"], ["low", "کم"], ["medium", "متوسط"], ["high", "زیاد"])),
  select("weight_exercise", "weight_activity", "برنامه تمرینی", opts(["walk", "پیاده‌روی کنترل‌شده"], ["water", "تمرین داخل آب"], ["functional", "تمرین عملکردی"], ["combined", "ترکیبی"], ["restricted", "فعلاً محدودیت فعالیت"]), {
    helpTextFa: "برنامه را متخصص تعیین می‌کند.",
  }),
  number("activity_minutes", "weight_activity", "مدت هر نوبت فعالیت", "min", { min: 1, max: 300, decimals: 0 }, { exampleFa: "مثلاً ۲۰" }),
  { fieldKey: "activity_per_week", sectionKey: "weight_activity", dataType: "integer", labelFa: "تعداد نوبت در هفته", validation: { min: 1, max: 50 }, exampleFa: "مثلاً ۱۰" },
  text("activity_limit", "weight_activity", "محدودیت حرکتی و درد", { exampleFa: "مثلاً به دلیل آرتروز آرنج، پیاده‌روی بیش از ۱۵ دقیقه ممنوع", validation: { maxLength: 300 } }),
  select("home_exercise_adherence", "weight_activity", "پایبندی به تمرین خانگی", opts(["good", "خوب"], ["medium", "متوسط"], ["poor", "ضعیف"], ["none", "برنامه داده نشده"])),
];

// ---------------------------------------------------------------------------
// Osteoarthritis follow-up (rehab_ui_prototype «پایش آرتروز»)
// ---------------------------------------------------------------------------

const OA_FIELDS: StarterField[] = [
  select("oa_species", "oa", "گونه", opts(["dog", "سگ"], ["cat", "گربه"]), {
    helpTextFa: "فرم آرتروز یافته‌های معاینه‌ی تراپیست را با گزارش صاحب حیوان ترکیب می‌کند؛ گونه، ابزار مناسب را تعیین می‌کند.",
  }),
  select(
    "oa_instrument",
    "oa",
    "ابزار گزارش صاحب حیوان",
    opts(["cbpi", "CBPI — در سگ، در صورت اندیکاسیون"], ["load", "LOAD — در سگ، در صورت اندیکاسیون"], ["fmpi_sf", "FMPI-sf — در گربه، در صورت تناسب"], ["other", "ابزار دیگرِ انتخاب‌شده توسط دامپزشک"], ["none", "ثبت نشده"]),
    { helpTextFa: "ابزار صاحب‌حیوان باید متناسب با گونه انتخاب شود؛ نمرات ابزارهای متفاوت با هم ترکیب نمی‌شوند." },
  ),
  number("oa_instrument_score", "oa", "نمره‌ی ابزار صاحب حیوان", "score", { min: 0, max: 1000, decimals: 1 }, {
    helpTextFa: "نمره‌ی همان ابزار؛ با ابزار دیگر مقایسه نمی‌شود.",
    exampleFa: "مثلاً ۳۵",
    visibilityRule: { field: "oa_instrument", op: "not_in", value: ["none"] },
  }),
  select("oa_activity", "oa", "مهم‌ترین فعالیت مشکل‌دار", opts(["rising", "برخاستن از خواب"], ["walking", "راه رفتن"], ["stairs", "بالا رفتن از پله"], ["jumping", "پریدن (متناسب با گونه)"], ["play", "بازی / فعالیت روزمره"], ["long_activity", "تحمل فعالیت طولانی"], ["other", "سایر"])),
  select("oa_owner_impression", "oa", "شدت مشکل از دید صاحب حیوان", opts(["none", "بدون مشکل قابل مشاهده"], ["mild", "خفیف"], ["moderate", "متوسط"], ["severe", "شدید"])),
  measure("rise_difficulty", "oa", "سختی برخاستن", "oa_rise_difficulty"),
  measure("walk_tolerance", "oa", "تحمل پیاده‌روی / فعالیت", "oa_walk_tolerance"),
  select("start_lameness", "oa", "لنگش در شروع حرکت", [...opts(["none", "مشاهده نشد"], ["mild", "خفیف"], ["moderate", "متوسط"], ["severe", "شدید"]), { code: "variable", labelFa: "متغیر / نامشخص" }]),
  select("oa_goal", "oa", "هدف اصلی این دوره", opts(["pain", "کاهش درد"], ["rising", "بهبود برخاستن"], ["tolerance", "افزایش تحمل فعالیت"], ["maintain", "حفظ عملکرد"], ["combined", "ترکیبی"])),
  text("oa_owner_notes", "oa", "نکته صاحب حیوان / تغییر از آخرین مراجعه", {
    helpTextFa: "آنچه صاحب حیوان از آخرین مراجعه دیده است.",
    exampleFa: "مثلاً: صبح‌ها راحت‌تر بلند می‌شود؛ هنوز از پله بالا نمی‌رود.",
  }),
];

// ---------------------------------------------------------------------------
// Closing notes: every form ends with them
// ---------------------------------------------------------------------------

const NOTES_SECTION = { key: "notes", labelFa: "یادداشت تکمیلی" };
const notes = (labelFa: string, helpTextFa: string, exampleFa: string): StarterField =>
  text("notes", "notes", labelFa, { helpTextFa: `${helpTextFa} فقط مکمل است و جای فیلدهای ساختاریافته را نمی‌گیرد.`, exampleFa });

// ---------------------------------------------------------------------------
// Combined: the primary track and the tracks this assessment covers (AC-03)
// ---------------------------------------------------------------------------

const TRACK_OPTIONS = opts(["orthopedics", "ارتوپدی"], ["neurology", "نورولوژی"], ["weight_management", "مدیریت وزن"]);
const covers = (track: string): Condition => ({ field: "tracks", op: "in", value: [track] });

export const STARTER_TEMPLATES: StarterTemplate[] = [
  {
    key: "common",
    nameFa: "ارزیابی مشترک",
    trackCode: "common",
    descriptionFa: "فقط بخش مشترک: تشخیص، ارزیاب، وزن، BCS، MCS، وضعیت عمومی، هدف توانبخشی، درد، تحمل فعالیت و یادداشت. برای ارزیابی کوتاه جلسه یا پیگیری عمومی.",
    sections: SHARED_SECTIONS,
    fields: shared(),
  },
  {
    key: "orthopedic",
    nameFa: "ارزیابی ارتوپدی",
    trackCode: "orthopedics",
    descriptionFa: "بخش مشترک به‌همراه ناحیه و سمت، لنگش و استفاده از اندام پس از جراحی در ایستاده/راه رفتن/یورتمه، تحمل وزن، ROM با مفصل و روش، محیط عضله، درد در لمس، ادم، آزمون عملکردی و تحمل تمرین.",
    sections: [...SHARED_SECTIONS, ...ORTHO_SECTIONS, NOTES_SECTION],
    fields: [...shared(), ...ORTHO_FIELDS, notes("توضیحات تکمیلی", "یافته‌ای که در فیلدهای بالا جا نشد.", "مثلاً: کریپیتوس در فلکشن زانوی راست؛ صاحب حیوان از لغزش روی سرامیک گفت.")],
  },
  {
    key: "neurologic",
    nameFa: "ارزیابی نورولوژی",
    trackCode: "neurology",
    descriptionFa: "بخش مشترک به‌همراه محل ضایعه، توانایی جابه‌جایی، الگوی حرکت، نقص حرکتی در ایستاده/راه رفتن/یورتمه، عملکرد، حس عمقی، تون و رفلکس هر اندام، تعادل، کنترل ادرار و اندازه‌گیری‌های قابل تکرار راه رفتن.",
    sections: [...SHARED_SECTIONS, ...NEURO_SECTIONS, NOTES_SECTION],
    fields: [...shared(), ...NEURO_FIELDS, notes("یادداشت نورولوژی", "یافته‌ی عصبی یا شرایط آزمونی که در فیلدهای بالا جا نشد.", "مثلاً: پاسخ درد عمقی اندام عقب چپ حاضر؛ ادرار با فشار دستی تخلیه شد.")],
  },
  {
    key: "weight",
    nameFa: "مدیریت وزن",
    trackCode: "weight_management",
    descriptionFa: "بخش مشترک (وزن و BCS الزامی) به‌همراه وزن شروع و هدف، تاریخ شروع برنامه، ترازو، نوع، مقدار و وعده‌ی غذا، تشویقی، پایبندی و بازبینی برنامه، فعالیت و تمرین. تغییر وزن و درصد آن در خود فرم و نرخ کاهش هفتگی در «روند بهبود» نمایش داده می‌شود.",
    sections: [...SHARED_SECTIONS, ...WEIGHT_SECTIONS, NOTES_SECTION],
    fields: [
      ...shared(true),
      ...WEIGHT_FIELDS,
      notes("یادداشت درباره رژیم، فعالیت و پاسخ بیمار", "تغییر برنامه غذایی، سطح فعالیت و موانع رعایت.", "مثلاً: جیره ۱۰٪ کم شد؛ پیاده‌روی روزانه ۲ بار ۱۵ دقیقه؛ تشویقی را حذف نکرده‌اند."),
    ],
  },
  {
    key: "osteoarthritis",
    nameFa: "پایش آرتروز",
    trackCode: "orthopedics",
    descriptionFa: "بخش مشترک به‌همراه گونه، ابزار گزارش صاحب حیوان، مهم‌ترین فعالیت مشکل‌دار، سختی برخاستن، تحمل پیاده‌روی، لنگش شروع حرکت و هدف دوره.",
    sections: [...SHARED_SECTIONS, { key: "oa", labelFa: "پایش آرتروز و عملکرد روزمره" }, NOTES_SECTION],
    fields: [...shared(), ...OA_FIELDS, notes("یادداشت تراپیست", "یافته‌ی معاینه درباره‌ی مفاصل درگیر.", "مثلاً: لمس آرنج چپ دردناک‌تر از هفته‌ی پیش.")],
  },
  {
    key: "combined",
    nameFa: "ارزیابی ترکیبی",
    trackCode: "combined",
    descriptionFa: "برای دوره‌ی ترکیبی: مسیر اصلی، مسیرهای این ارزیابی و معیارهای پیگیری انتخاب می‌شوند و فقط بخش همان مسیرها (ارتوپدی، نورولوژی، مدیریت وزن) نمایش داده می‌شود؛ داده‌ی هر مسیر جدا می‌ماند.",
    sections: [
      { key: "tracks", labelFa: "مسیرهای این ارزیابی" },
      ...SHARED_SECTIONS,
      ...ORTHO_SECTIONS.map((s) => ({ ...s, labelFa: `ارتوپدی: ${s.labelFa}` })),
      ...NEURO_SECTIONS.map((s) => ({ ...s, labelFa: `نورولوژی: ${s.labelFa}` })),
      ...WEIGHT_SECTIONS.map((s) => ({ ...s, labelFa: `مدیریت وزن: ${s.labelFa}` })),
      NOTES_SECTION,
    ],
    fields: [
      select("primary_track", "tracks", "مسیر اصلی", TRACK_OPTIONS, { requiredRule: true, helpTextFa: "مسیری که تصمیم‌های اصلی درمان بر اساس آن است." }),
      {
        fieldKey: "tracks",
        sectionKey: "tracks",
        dataType: "multi_select",
        labelFa: "مسیرهای ثبت‌شده در این ارزیابی",
        options: TRACK_OPTIONS,
        requiredRule: true,
        helpTextFa: "بخش هر مسیر فقط وقتی انتخاب شود نمایش داده می‌شود.",
      },
      text("tracked_measures", "tracks", "معیارهای پیگیری این دوره", {
        helpTextFa: "معیارهایی که روند دوره با آن‌ها سنجیده می‌شود.",
        exampleFa: "مثلاً ROM زانوی راست، زمان آزمون راه رفتن، وزن",
        validation: { maxLength: 300 },
      }),
      ...shared(covers("weight_management")),
      // A track's required field is required only when that track is covered (it is hidden otherwise).
      ...when(covers("orthopedics"), ORTHO_FIELDS).map((f) => (f.requiredRule === true ? { ...f, requiredRule: covers("orthopedics") } : f)),
      ...when(covers("neurology"), NEURO_FIELDS).map((f) => (f.requiredRule === true ? { ...f, requiredRule: covers("neurology") } : f)),
      ...when(covers("weight_management"), WEIGHT_FIELDS),
      notes("یادداشت تکمیلی", "یافته‌ای که در فیلدهای بالا جا نشد.", "مثلاً: لنگش اندام عقب راست با ضعف اندام عقب چپ همراه است."),
    ],
  },
];

/** Measure codes the starter forms rely on (all seeded as shared drafts). */
export const STARTER_MEASURE_CODES = [...new Set(STARTER_TEMPLATES.flatMap((t) => t.fields.map((f) => f.measureCode).filter((c): c is string => Boolean(c))))];
