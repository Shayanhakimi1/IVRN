<div dir="rtl">

# ۴. قرارداد API و مجوزها

> وضعیت: **پیش‌نویس برای تأیید** · مرحله P1 · ۲۶ مهر ۱۴۰۵
> مبنا: سند مطالبات ۴، ۹ و ۱۱. قرارداد نهایی به‌صورت OpenAPI در `docs/api/openapi.yaml` از schemaهای Zod تولید می‌شود.

## ۴.۱ قراردادهای عمومی

| موضوع | قاعده |
|---|---|
| پیشوند | `/api/v1` |
| احراز هویت | کوکی نشست (`HttpOnly`). همه endpointها به‌جز ورود، ثبت‌نام و بازنشانی رمز نیاز به نشست دارند. |
| سازمان جاری | از نشست خوانده می‌شود (`active_organization_id`) و با `POST /auth/active-organization` تغییر می‌کند. **در URL یا body ارسال نمی‌شود.** |
| قالب پاسخ موفق | `{ "data": ..., "meta": { "requestId": "..." } }` |
| قالب خطا | `{ "error": { "code", "message", "details" }, "meta": { "requestId" } }` (سند ۹.۱) |
| تاریخ | ISO 8601 با offset. فیلدهای `date` به شکل `YYYY-MM-DD` (میلادی). تبدیل شمسی فقط در UI انجام می‌شود. |
| فهرست‌ها | `?limit=` (پیش‌فرض ۲۵ و سقف ۱۰۰)، `?cursor=`، `?sort=` از فهرست مجاز، و فیلترهای مجاز هر endpoint. پاسخ شامل `meta.nextCursor` است. |
| Idempotency | سرآیند `Idempotency-Key` برای `POST` ساخت بیمار، دوره، ارزیابی، جلسه و خروجی |
| رکورد سازمان دیگر | همیشه **404** `NOT_FOUND`. وجود رکورد افشا نمی‌شود (سند ۹.۱). |

### کدهای خطا

| HTTP | `error.code` | کاربرد |
|---|---|---|
| 400 | `VALIDATION_ERROR` | ورودی نامعتبر. `details` شامل `[{field, rule}]` |
| 401 | `UNAUTHENTICATED` | نشست وجود ندارد یا منقضی شده است |
| 403 | `FORBIDDEN` | نشست معتبر است اما permission لازم وجود ندارد |
| 404 | `NOT_FOUND` | وجود ندارد یا متعلق به سازمان دیگری است |
| 409 | `CONFLICT` | مثلاً `SCHEDULE_OVERLAP`، `ALREADY_FINALIZED` یا `DUPLICATE_PATIENT_SUSPECTED` در `details.reason` |
| 422 | `BUSINESS_RULE` | قاعده بالینی یا کاری نقض شده است، مثلاً هدف وزن با مخرج صفر |
| 429 | `RATE_LIMITED` | تعداد تلاش ورود یا درخواست بیش از حد مجاز است |

## ۴.۲ نقش‌ها و permissionها

| permission | مدیر پلتفرم | مدیر سازمان | مدیر شعبه | دامپزشک/تراپیست | دستیار درمان | پذیرش | پژوهشگر |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| `platform.org.approve` | ✔ | | | | | | |
| `org.manage` (تنظیمات و شعبه‌ها) | | ✔ | | | | | |
| `member.manage` (تأیید عضویت و نقش) | | ✔ | ✔¹ | | | | |
| `owner.read` / `owner.write` | | ✔ | ✔ | ✔ | ✔ | ✔ | |
| `patient.read` | | ✔² | ✔ | ✔ | ✔ | ✔³ | |
| `patient.write` | | ✔ | ✔ | ✔ | | ✔³ | |
| `episode.read` | | ✔² | ✔ | ✔ | ✔ | | |
| `episode.manage` | | ✔⁵ | | ✔ | | | |
| `assessment.create` | | ✔⁵ | | ✔ | ✔ | | |
| `assessment.finalize` | | ✔⁵ | | ✔ | | | |
| `assessment.amend` | | ✔⁵ | | ✔ | | | |
| `session.schedule` | | ✔ | ✔ | ✔⁶ | ✔⁶ | ✔ | |
| `session.schedule_others` (نوبت برای درمانگر دیگر) | | ✔ | ✔ | | | ✔ | |
| `session.record` (مدالیته و پاسخ) | | ✔⁵ | | ✔ | ✔ | | |
| `session.finalize` | | ✔⁵ | | ✔ | | | |
| `session.override_overlap` | | ✔ | ✔ | ✔ | | | |
| `goal.manage` | | ✔⁵ | | ✔ | | | |
| `home_exercise.manage` | | ✔⁵ | | ✔ | ✔ | | |
| `exercise_library.manage` (فیلم‌های آموزشی) | | ✔ | | ✔ | | | |
| `file.upload` / `file.read` | | ✔ | ✔ | ✔ | ✔ | | |
| `report.view` | | ✔ | ✔ | ✔ | ✔ | | |
| `report.export` | | ✔ | ✔ | ✔ | | | |
| `export.research` (ناشناس‌شده) | | ✔ | | | | | ✔ |
| `template.manage` / `template.publish` | | ✔⁴ | | | | | |
| `audit.read` | | ✔ | | | | | |

¹ فقط برای شعبه‌های خود · ² طبق سیاست بالینی مرکز (D-09) · ³ فقط مشخصات پایه، بدون جزئیات بالینی (سند ۴) · ⁴ معادل «مدیر بالینی». در صورت نیاز یک نقش جدا `clinical_lead` اضافه می‌شود. · ⁵ از ۱ آبان ۱۴۰۵ به درخواست مالک محصول: مدیر مرکز هر کاری که درمانگر انجام می‌دهد را هم انجام می‌دهد. · ⁶ فقط به نام خود؛ نوبت یا جابه‌جایی برای درمانگر دیگر در سرور رد می‌شود (`own_schedule`).

> **مدیر پلتفرم** به‌طور پیش‌فرض هیچ دسترسی بالینی ندارد. دسترسی اضطراری فقط با دلیل، زمان‌دار و ثبت در audit داده می‌شود (سند ۴ و ۱۱.۱). در نسخه ۱ پیاده‌سازی نمی‌شود.

## ۴.۳ Endpointها

### احراز هویت و ثبت‌نام

| روش و مسیر | عملکرد | مجوز / نکته |
|---|---|---|
| `POST /auth/login` | ورود | عمومی. محدودیت نرخ دارد و خطای آن عمومی است («نام کاربری یا رمز اشتباه است»). |
| `POST /auth/logout` | خروج | نشست را باطل می‌کند |
| `GET /me` | کاربر، عضویت‌ها و سازمان جاری | — |
| `POST /auth/active-organization` | انتخاب سازمان جاری | فقط از میان عضویت‌های `active` |
| `POST /auth/password-reset/request` | درخواست بازنشانی | پاسخ همیشه یکسان است و وجود حساب را افشا نمی‌کند |
| `POST /auth/password-reset/confirm` | ثبت رمز جدید | توکن یک‌بارمصرف |
| `POST /registrations/organization` ⊕ | ثبت‌نام مرکز جدید | عمومی. سازمان `pending` و کاربر `org_admin` می‌سازد. |
| `POST /registrations/clinician` ⊕ | ثبت‌نام درمانگر | عمومی. کاربر و پروفایل درمانگر می‌سازد. |
| `POST /me/membership-requests` ⊕ | درخواست عضویت در یک مرکز تأییدشده | عضویت `pending` می‌سازد |
| `GET /organizations/directory` ⊕ | فهرست مراکز تأییدشده برای انتخاب | فقط نام و شهر |

### مدیریت پلتفرم و سازمان

| روش و مسیر | عملکرد | مجوز |
|---|---|---|
| `GET /admin/organizations?approvalStatus=pending` | صف تأیید مراکز | `platform.org.approve` |
| `POST /admin/organizations/{id}/approve` · `/reject` | تأیید یا رد با دلیل | `platform.org.approve` + audit |
| `GET` · `PATCH /organization` | مشخصات سازمان جاری | `org.manage` برای تغییر |
| `GET` · `POST /facilities`، `PATCH /facilities/{id}` | شعبه‌ها | `org.manage` |
| `GET /memberships?status=pending` | درخواست‌های عضویت | `member.manage` |
| `POST /memberships/{id}/approve` · `/disable`، `PATCH /memberships/{id}` | تأیید، نقش و شعبه | `member.manage` + audit |
| `GET /members/{userId}/clinician-profile` | پروفایل و مدارک درمانگر برای تصمیم | `member.manage` |

### صاحب و بیمار

| روش و مسیر | عملکرد | مجوز / نکته |
|---|---|---|
| `GET` · `POST /owners`، `GET` · `PATCH /owners/{id}` | صاحبان | `owner.read` / `owner.write` |
| `GET /patients?q=&species=&ownerMobile=` | جست‌وجو | `patient.read` |
| `POST /patients` | ایجاد بیمار و صاحب یا صاحبان | `patient.write`. اگر مشابه پیدا شود `409 DUPLICATE_PATIENT_SUSPECTED` همراه با موارد مشابه برمی‌گردد و با `?confirmNew=true` تأیید دستی ممکن است (سند ۵.۱). |
| `GET` · `PATCH /patients/{patientId}` | مشخصات پایه | object-level authorization |
| `GET /patients/{patientId}/episodes` | دوره‌های بیمار | `episode.read` |

### دوره درمان، ارزیابی و فرم

| روش و مسیر | عملکرد | مجوز / نکته |
|---|---|---|
| `POST /patients/{patientId}/episodes` | ایجاد دوره | `episode.manage` |
| `GET /episodes?status=active` ⊕ | فهرست کیس‌های فعال مرکز (جایگزین `CaseList`) | `episode.read` |
| `GET /clinicians` ⊕ | درمانگران فعال مرکز برای انتخاب «درمانگر مسئول» | `episode.read` |
| `GET` · `PATCH /episodes/{episodeId}` | مشاهده و ویرایش. وضعیت `paused` و `discharged` با دلیل. | `episode.manage` برای تغییر |
| `GET /form-templates?track=` | فرم‌های منتشرشده | — |
| `POST /form-templates/{id}/versions` | ساخت draft جدید | `template.manage` |
| `PATCH /form-template-versions/{id}` | ویرایش فیلدهای draft | `template.manage`. نسخه منتشرشده `409` برمی‌گرداند. |
| `POST /form-template-versions/{id}/publish` | انتشار | `template.publish`. schema اعتبارسنجی، snapshot ساخته و audit ثبت می‌شود. |
| `GET /form-template-versions/{id}` | snapshot برای رندر فرم | — |
| `POST /episodes/{episodeId}/assessments` | ایجاد ارزیابی draft | `assessment.create` |
| `GET /episodes/{episodeId}/assessments` | فهرست ارزیابی‌ها | `episode.read` |
| `GET` · `PATCH /assessments/{id}` | خواندن و ذخیره draft | `assessment.create`. ذخیره ناقص مجاز است. |
| `POST /assessments/{id}/finalize` | نهایی‌سازی | `assessment.finalize`. اعتبارسنجی کامل و قفل. |
| `POST /assessments/{id}/amendments` | اصلاحیه با دلیل | `assessment.amend` + audit |
| `GET /measure-definitions` | کاتالوگ معیارها | — |

### جلسه، مدالیته، تمرین و هدف

| روش و مسیر | عملکرد | مجوز / نکته |
|---|---|---|
| `GET /sessions?from=&to=&therapistId=&facilityId=` ⊕ | تقویم نوبت‌ها (جایگزین نمای روزانه `DateReg`) | `session.schedule` |
| `POST /episodes/{episodeId}/sessions` | ثبت نوبت یا جلسه | `session.schedule`. در صورت تداخل `409 SCHEDULE_OVERLAP` همراه نوبت‌های متداخل برمی‌گردد. دورزدن با `overrideReason` و مجوز `session.override_overlap`. |
| `GET /episodes/{episodeId}/sessions` | جلسات دوره | `episode.read` |
| `PATCH /sessions/{id}` | ویرایش، تغییر زمان، یادداشت و پاسخ | `session.schedule` / `session.record`. بعد از نهایی‌سازی audit دارد. |
| `POST /sessions/{id}/cancel` · `/no-show` | لغو یا عدم مراجعه با علت | `session.schedule` |
| `POST /sessions/{id}/finalize` | نهایی‌سازی جلسه | `session.finalize` |
| `POST /sessions/{id}/reschedule` ⊕ | تغییر زمان یا درمانگر نوبت (همان کنترل تداخل) | `session.schedule` |
| `GET /therapists` ⊕ | درمانگران و دستیاران فعال | `session.schedule` |
| `GET /modality-definitions` | کاتالوگ مدالیته | — |
| `POST /sessions/{id}/modalities`، `PATCH` · `DELETE /session-modalities/{id}` | ردیف‌های مدالیته | `session.record`. حذف فقط پیش از نهایی‌سازی مجاز است. |
| `GET` · `POST /episodes/{id}/home-exercises`، `PATCH /home-exercises/{id}` ⊕ | تمرین در منزل | `home_exercise.manage` |
| `GET` · `POST /episodes/{id}/goals`، `PATCH /goals/{id}` | اهداف. تغییر با `reason` اجباری. | `goal.manage` |

### گزارش، فایل، خروجی و ممیزی

| روش و مسیر | عملکرد | مجوز / نکته |
|---|---|---|
| `GET /patients/{patientId}/progress?episodeId=&measureCode=&from=&to=&side=&limb=&context=` | سری زمانی یک معیار | `report.view`. داده مفقود صفر نمی‌شود. نسخه‌های مختلف مقیاس ادغام نمی‌شوند. |
| `GET /reports/episodes/{episodeId}/summary` | خلاصه دوره | `report.view` |
| `GET /reports/episodes/{episodeId}/weight` ⊕ | گزارش مدیریت وزن با محاسبات سند ۱۰.۳ | `report.view` |
| `GET /reports/organization/operations?from=&to=&facilityId=` | داشبورد عملیاتی | `report.view` + نقش مدیریتی |
| `POST /exports`، `GET /exports/{id}` | درخواست و وضعیت خروجی PDF، CSV یا XLSX | `report.export` یا `export.research` + audit |
| `POST /files` (multipart) | آپلود | `file.upload`. نوع واقعی و حجم فایل بررسی می‌شود. |
| `GET /files/{id}/download-url` | لینک امضاشده کوتاه‌مدت | `file.read` + audit |
| `GET /audit-logs?entityType=&entityId=&from=&to=` | مشاهده ممیزی | `audit.read` |

## ۴.۴ رویدادهایی که audit می‌شوند

ورود موفق و ناموفق، خروج، تأیید یا رد سازمان و عضویت، تغییر نقش، مشاهده پرونده بالینی، ایجاد یا تغییر یا نهایی‌سازی یا اصلاح ارزیابی، نهایی‌سازی جلسه، دورزدن تداخل، تغییر هدف، انتشار فرم، دانلود فایل و هر خروجی‌گیری (سند ۱۱.۳). متادیتا بدون رمز، توکن، شماره تماس کامل یا متن پرونده ذخیره می‌شود.

</div>
