/** Persian labels for stored codes (codes are stable; labels may change — requirements §7.2). */

import { toFaDigits } from "@/shared/dates/jalali";

export const LABELS = {
  role: {
    org_admin: "مدیر مرکز",
    branch_manager: "مدیر شعبه",
    clinician: "دامپزشک / تراپیست",
    assistant: "دستیار درمان",
    reception: "پذیرش",
    researcher: "پژوهشگر",
    referrer: "ارجاع‌دهنده (بخش جراحی)",
  },
  membershipStatus: { pending: "در انتظار تأیید", active: "فعال", disabled: "غیرفعال" },
  approval: { pending: "در انتظار تأیید", approved: "تأییدشده", rejected: "ردشده", suspended: "تعلیق‌شده" },
  licenseStatus: {
    establishment: "دارای پروانه تأسیس",
    partner: "دارای پروانه همکار",
    technical_director: "دارای پروانه مسئول فنی",
    none: "فاقد پروانه",
  },
  activityArea: { pets: "حیوانات خانگی", large_animals: "اسب و دام بزرگ", wildlife: "حیات وحش", other: "غیره" },
  degree: {
    vet_student: "دانشجوی دکتری دامپزشکی",
    specialty_resident: "دستیار تخصصی دامپزشکی",
    dvm: "فارغ‌التحصیل دامپزشکی",
    specialist: "متخصص دامپزشکی",
    associate: "کاردان دامپزشکی",
    bachelor: "کارشناس دامپزشکی",
    master: "کارشناس ارشد دامپزشکی",
    other: "غیره",
  },
  employment: { resident: "مقیم مرکز", non_resident: "غیرمقیم مرکز", mobile: "سیار", other: "غیره" },
  species: { dog: "سگ", cat: "گربه", other: "سایر" },
  sex: { male: "نر", female: "ماده", unknown: "نامشخص" },
  // Legacy «عقیم شده: Yes / No».
  neuter: { neutered: "بله", intact: "خیر", unknown: "نامشخص" },
  track: {
    neurology: "نورولوژی",
    orthopedics: "ارتوپدی",
    weight_management: "مدیریت وزن",
    combined: "ترکیبی",
  },
  episodeStatus: { active: "فعال", paused: "متوقف موقت", discharged: "ترخیص‌شده" },
  referral: {
    surgery_ward: "بخش جراحی",
    surgery_clinic: "درمانگاه جراحی",
    internal_medicine: "داخلی",
    other: "سایر",
  },
  limb: { LF: "دست چپ", RF: "دست راست", LH: "پای چپ", RH: "پای راست" },
  relation: { owner: "صاحب", guardian: "سرپرست", contact: "رابط" },
  sessionStatus: {
    scheduled: "نوبت",
    completed: "انجام‌شده",
    cancelled: "لغوشده",
    no_show: "عدم مراجعه",
    legacy_unknown: "نامشخص",
  },
  tolerance: { good: "خوب تحمل کرد", moderate: "با ناراحتی متوسط", poor: "تحمل ضعیف" },
  progress: { excellent: "عالی", good: "خوب", stable: "ثابت", poor: "بد" },
  sessionResponse: {
    good_tolerance: "تحمل مناسب",
    immediate_improvement: "بهبود عملکرد بلافاصله بعد از جلسه",
    no_change: "بدون تغییر مشهود",
    worse: "علائم افزایش یافت",
    stopped_intolerance: "توقف به دلیل عدم تحمل",
  },
  postSessionStatus: { stable: "پایدار", expected_fatigue: "خستگی مورد انتظار", more_pain: "افزایش درد / لنگش", complication: "عارضه یا نگرانی؛ نیازمند پیگیری" },
  functionTrend: { better: "بهتر از جلسه‌ی قبل", same: "بدون تغییر", worse: "بدتر از جلسه‌ی قبل" },
  // Legacy «عضو هدف» options, same order as Admission.aspx / MedServiceReg.aspx.
  targetBody: {
    forelimbs_both: "دست راست و چپ",
    hindlimbs_both: "پای راست و چپ",
    RF: "دست راست",
    LF: "دست چپ",
    RH: "پای راست",
    LH: "پای چپ",
    pelvis: "لگن",
    spine: "ستون مهره",
    weight_loss: "کاهش وزن",
  },
  side: { left: "چپ", right: "راست", bilateral: "دوطرفه" },
  exerciseStatus: { active: "فعال", stopped: "متوقف" },
  documentKind: {
    degree: "مدرک تحصیلی",
    vet_license: "کارت نظام دامپزشکی",
    training_certificate: "گواهی دوره توانبخشی",
    other: "سایر مدارک",
  },
  gait: { stance: "ایستاده", walk: "راه رفتن", trot: "یورتمه" },
  missing: { not_assessed: "ارزیابی نشده", not_assessable: "قابل ارزیابی نیست", not_available: "داده موجود نیست" },
  assessmentKind: { initial: "ارزیابی اولیه", progress: "ارزیابی دوره‌ای", discharge: "ارزیابی ترخیص", session_short: "ارزیابی کوتاه جلسه" },
  assessmentStatus: { draft: "پیش‌نویس", finalized: "نهایی‌شده" },
  templateTrack: { common: "مشترک همه‌ی مسیرها", neurology: "نورولوژی", orthopedics: "ارتوپدی", weight_management: "مدیریت وزن", combined: "ترکیبی" },
  fieldType: {
    number: "عددی با واحد",
    integer: "عدد صحیح",
    text: "متن",
    boolean: "بله / خیر",
    single_select: "انتخاب تکی",
    multi_select: "انتخاب چندتایی",
    date: "تاریخ",
    time: "ساعت",
    measurement: "اندازه‌گیری (معیار بالینی)",
  },
  repeatPer: { none: "یک‌بار", limb: "برای هر اندام (RF, LF, RH, LH)", gait_context: "ایستاده، راه رفتن و یورتمه" },
  measureType: { numeric: "عددی", ordinal: "ترتیبی (سطح‌بندی)", code: "کدی" },
  direction: { higher: "هرچه بیشتر، بهتر (افزایش = بهبود)", lower: "هرچه کمتر، بهتر (کاهش = بهبود)", target: "نزدیک‌تر به مقدار هدف، بهتر", none: "بدون جهت بهبود (فقط تغییر)" },
  definitionStatus: { draft: "پیش‌نویس", published: "منتشرشده", retired: "بازنشسته" },
  versionStatus: { draft: "پیش‌نویس", published: "منتشرشده" },
  templateStatus: { active: "فعال", inactive: "غیرفعال" },
  goalStatus: { open: "در جریان", achieved: "محقق شد", not_achieved: "محقق نشد", cancelled: "لغو شد" },
  conditionOp: {
    eq: "برابر است با",
    neq: "برابر نیست با",
    in: "یکی از این‌هاست",
    not_in: "هیچ‌کدام از این‌ها نیست",
    gt: "بزرگ‌تر از",
    gte: "بزرگ‌تر یا مساوی",
    lt: "کوچک‌تر از",
    lte: "کوچک‌تر یا مساوی",
    filled: "پر شده است",
    empty: "خالی است",
  },
  smsKind: {
    appointment_reminder: "یادآوری نوبت",
    referral_received: "ارجاع جدید",
    referral_accepted: "پذیرش ارجاع",
    referral_declined: "رد ارجاع",
    referral_followup: "پیگیری ارجاع",
  },
  smsStatus: {
    queued: "در صف",
    sent: "ارسال شد",
    failed: "ناموفق",
    skipped: "ارسال نشد",
  },
  permission: {
    "platform.org.approve": "تأیید مراکز درمانی",
    "platform.sms.manage": "مدیریت پیامک‌های سامانه",
    "platform.account.review": "بررسی حساب‌ها و تأیید درمانگران",
    "platform.exercise.manage": "مدیریت فیلم‌های آموزشی همه‌ی مراکز",
    "org.manage": "مدیریت مشخصات مرکز و شعبه‌ها",
    "member.manage": "مدیریت عضویت و نقش کاربران",
    "owner.read": "مشاهده‌ی سرپرست حیوان",
    "owner.write": "ثبت و ویرایش سرپرست",
    "patient.read": "مشاهده‌ی پرونده‌ی بیمار",
    "patient.write": "پذیرش و ویرایش بیمار",
    "episode.read": "مشاهده‌ی دوره‌ی درمان و جزئیات بالینی",
    "episode.manage": "ایجاد، توقف، ترخیص و بازگشایی دوره",
    "record.delete": "حذف پرونده و دوره درمان",
    "assessment.create": "ثبت ارزیابی",
    "assessment.finalize": "نهایی‌سازی ارزیابی",
    "assessment.amend": "ثبت اصلاحیه‌ی ارزیابی نهایی",
    "session.schedule": "نوبت‌دهی، تغییر زمان و لغو",
    "session.schedule_others": "نوبت‌دهی برای درمانگران دیگر",
    "session.record": "ثبت محتوای جلسه و خدمات",
    "session.finalize": "نهایی‌سازی و اصلاح جلسه",
    "session.override_overlap": "تأیید تداخل زمان نوبت",
    "goal.manage": "مدیریت اهداف درمان",
    "home_exercise.manage": "تجویز تمرین در منزل",
    "exercise_library.manage": "ثبت فیلم‌ها و عکس‌های آموزشی تمرین",
    "file.upload": "بارگذاری فایل",
    "file.read": "دریافت فایل",
    "report.view": "مشاهده‌ی گزارش‌ها",
    "report.export": "خروجی گزارش",
    "export.research": "خروجی پژوهشی ناشناس‌شده",
    "template.manage": "ویرایش فرم‌ها و کاتالوگ‌ها",
    "template.publish": "انتشار نسخه‌ی فرم",
    "audit.read": "مشاهده‌ی ممیزی",
    "referral.create": "ثبت ارجاع برای فیزیوتراپی",
    "referral.receive": "صندوق ارجاع‌های مرکز",
    "billing.manage": "تعرفه و ابطال فاکتور",
    "billing.issue": "صدور فاکتور برای صاحب حیوان",
  },
  referralStatus: { submitted: "در انتظار بررسی", accepted: "پذیرفته شد", declined: "رد شد", cancelled: "لغو شد" },
  imagingKind: { radiograph: "رادیوگرافی", ultrasound: "سونوگرافی", echocardiography: "اکوکاردیوگرافی", ct: "سی‌تی‌اسکن", mri: "ام‌آر‌آی", other: "سایر" },
  /** Measure units: codes stay stable; Persian names keep mixed-direction text readable. */
  unit: { deg: "درجه", kg: "کیلوگرم", g: "گرم", cm: "سانتی‌متر", mm: "میلی‌متر", score: "امتیاز", percent: "درصد", s: "ثانیه", min: "دقیقه", m: "متر", count: "بار" },
  invoiceStatus: { issued: "صادرشده", void: "باطل‌شده" },
  acceptsReferrals: { true: "بله؛ فیزیوتراپی انجام می‌دهد و ارجاع می‌پذیرد", false: "خیر؛ فقط بیمار ارجاع می‌دهد" },
} as const;

export function label<G extends keyof typeof LABELS>(group: G, code: string | null | undefined): string {
  if (!code) return "—";
  return (LABELS[group] as Record<string, string>)[code] ?? code;
}

export function options<G extends keyof typeof LABELS>(group: G) {
  return Object.entries(LABELS[group]).map(([value, text]) => ({ value, label: text as string }));
}

/** A unit code as shown to people: its Persian name when known, else the code itself. */
export const unitLabel = (code: string | null | undefined) => (code ? ((LABELS.unit as Record<string, string>)[code] ?? code) : null);

/** Several codes of one group, e.g. the ticked tracks «نورولوژی و ارتوپدی». */
export function labels<G extends keyof typeof LABELS>(group: G, codes: readonly string[] | null | undefined, fallback?: string | null): string {
  if (codes?.length) return codes.map((c) => label(group, c)).join(" و ");
  return label(group, fallback);
}

/** «مسیر بالینی» of an episode: the ticked tracks, or its primary track for older episodes. */
export const trackText = (e: { tracks?: readonly string[] | null; primaryTrack: string }) => labels("track", e.tracks, e.primaryTrack);

/** «سن» as typed: a bare number means years («۳» → «۳ سال»), anything else is shown as written. */
export function ageText(value: string | null | undefined): string | null {
  const v = value?.trim();
  if (!v) return null;
  const latin = v.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  return /^\d+([.,/٫]\d+)?$/.test(latin) ? `${toFaDigits(v)} سال` : v;
}
