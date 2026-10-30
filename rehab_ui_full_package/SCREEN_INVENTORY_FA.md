# فهرست صفحه‌ها و مسیرهای پیشنهادی

این فهرست نقشه پیشنهادی فرانت‌اند است؛ هنگام پیاده‌سازی، قراردادهای موجود پروژه و API نهایی باید بررسی و حفظ شوند.

| # | شناسه پروتوتایپ | مسیر پیشنهادی | عنوان صفحه | مجوز/نقش اصلی |
|---:|---|---|---|---|
| 1 | `login` | `/login` | ورود کاربران مجاز | کاربر احراز هویت‌شده/نشده |
| 2 | `dashboard` | `/app/dashboard` | داشبورد امروز | وابسته به عضویت و مجوزهای کاربر |
| 3 | `patients` | `/app/patients` | فهرست پرونده‌ها | `patient.read` |
| 4 | `patientNew` | `/app/patients/new` | ایجاد پرونده بیمار | `patient.create` |
| 5 | `patientEdit` | `/app/patients/:patientId/edit` | ویرایش پرونده پایدار | `patient.update` |
| 6 | `patientDetail` | `/app/patients/:patientId` | پرونده بیمار و تب‌ها | `patient.read` + محدوده سازمان/شعبه |
| 7 | `episodes` | `/app/episodes` | فهرست دوره‌های درمان | `episode.read` یا معادل موجود |
| 8 | `episodeNew` | `/app/episodes/new?patientId=` | ایجاد دوره درمان | مجوز ساخت دوره |
| 9 | `episodeDetail` | `/app/episodes/:episodeId` | جزئیات دوره درمان | دسترسی به دوره در سازمان مجاز |
| 10 | `assessments` | `/app/assessments` | فهرست ارزیابی‌ها | `assessment.read` |
| 11 | `assessmentDetail` | `/app/assessments/:assessmentId` | مشاهده ارزیابی ثبت‌شده | `assessment.read` |
| 12 | `assessmentEditor` | `/app/assessments/new?episodeId=` | ثبت ارزیابی/پیش‌نویس | `assessment.create` |
| 13 | `amendment` | `/app/assessments/:assessmentId/amendments/new` | ثبت اصلاحیه با دلیل | `assessment.amend` |
| 14 | `sessions` | `/app/sessions` | فهرست و نمای روز جلسات | `session.read` |
| 15 | `sessionEditor` | `/app/sessions/new?episodeId=` | ثبت/ویرایش جلسه | `session.create` / مجوز ویرایش |
| 16 | `goals` | `/app/goals` | اهداف و معیارها | مجوز اهداف و داده همان دوره |
| 17 | `progress` | `/app/progress` | روند معیارهای طولی | `patient.read` + مجوز معیارها |
| 18 | `reports` | `/app/reports` | گزارش‌ها و تحلیل | مجوز گزارش مربوطه |
| 19 | `exports` | `/app/exports` | درخواست و دریافت خروجی | `report.export` / مجوز صادرات |
| 20 | `forms` | `/app/form-templates` | فهرست فرم‌ها | `form.read` یا `form.manage` |
| 21 | `formVersions` | `/app/form-templates/:templateId/versions` | نسخه‌های فرم و Snapshot | `form.read` |
| 22 | `formBuilder` | `/app/form-templates/:templateId/versions/:versionId/edit` | ساخت/ویرایش نسخه پیش‌نویس | `form.manage` |
| 23 | `modalities` | `/app/clinical/modalities` | کاتالوگ مدالیته‌ها | مدیر بالینی/مجوز پیکربندی |
| 24 | `modalityEdit` | `/app/clinical/modalities/:modalityId/edit` | تعریف پارامتر مدالیته | مجوز مدیریت کاتالوگ |
| 25 | `measureCatalog` | `/app/clinical/measures` | کاتالوگ معیارهای بالینی | مدیر بالینی/مجوز معیارها |
| 26 | `measureEdit` | `/app/clinical/measures/:measureId/edit` | تعریف معیار و مقیاس | مجوز مدیریت معیارها |
| 27 | `facilities` | `/app/organization/facilities` | سازمان و شعبه‌ها | `facility.manage`/مدیر مجاز |
| 28 | `facilityEdit` | `/app/organization/facilities/:facilityId/edit` | تنظیمات شعبه | `facility.manage` |
| 29 | `users` | `/app/organization/users` | کاربران و عضویت‌ها | `membership.manage` یا معادل |
| 30 | `userNew` | `/app/organization/users/new` | ایجاد دعوت/عضویت | `membership.manage` |
| 31 | `userEdit` | `/app/organization/memberships/:membershipId` | نقش و محدوده عضویت | `membership.manage` |
| 32 | `permissions` | `/app/organization/roles` | نقش‌ها و مجوزها | مجوز مدیریت دسترسی |
| 33 | `audit` | `/app/audit` | ممیزی رویدادها | `audit.read` |
| 34 | `settings` | `/app/settings` | تنظیمات سازمان | مجوز تنظیمات سازمان |
| 35 | `profile` | `/app/profile` | حساب و نشست کاربر | کاربر خودش / مجوز مدیریت نشست |
| 36 | `notifications` | `/app/notifications` | اعلان‌ها | اعلان‌های مجاز همان کاربر |

## نقش‌های مرجع و محدودیت مهم

- **مدیر پلتفرم:** مدیریت فنی سازمان‌ها و حساب‌ها؛ دسترسی به پرونده بالینی به طور پیش‌فرض ممنوع است. دسترسی اضطراری باید محدود، دلیل‌دار و ممیزی شود.
- **مدیر سازمان/مرکز:** تنظیم مرکز، شعبه‌ها، کاربران و گزارش‌های مجاز همان سازمان.
- **مدیر شعبه:** عملیات و کاربران شعبه‌های مجاز؛ مشاهده چندشعبه‌ای تنها با مجوز صریح.
- **دامپزشک/تراپیست:** پرونده‌های مجاز، ارزیابی، جلسات، اهداف و گزارش بالینی مجاز.
- **دستیار درمان:** ورود داده واگذارشده و یادداشت مجاز؛ تغییر تشخیص، نهایی‌سازی یا اصلاح سوابق نهایی فقط با مجوز جداگانه.
- **پذیرش:** مشخصات پایه و نوبت/جلسه در صورت وجود؛ جزئیات بالینی غیرضروری نمایش داده نشود.
- **پژوهشگر:** داده خروجی تأییدشده و ترجیحاً ناشناس‌شده؛ شناسه مستقیم صاحب بدون مجوز مشخص نشان داده نشود.

اسم صفحه‌ها و URLهای بالا پیشنهادی‌اند؛ قراردادهای موجود در مخزن و سند اصلی اولویت دارند. مسیرهای API و مجوزها را قبل از کدنویسی نهایی با نسخه جاری backend تطبیق دهید.
