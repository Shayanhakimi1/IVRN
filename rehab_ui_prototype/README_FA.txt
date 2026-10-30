پروتوتایپ رابط کاربری سامانه فیزیوتراپی حیوانات خانگی

فایل اصلی: index.html

نحوه مشاهده:
1) فایل index.html را دانلود کنید.
2) با مرورگر به‌روز (Chrome / Edge / Firefox) باز کنید.
3) از منوی سمت راست بین نمای کلی، پرونده بیماران، ارزیابی، جلسات، گزارش و کتابخانه شاخص‌ها جابه‌جا شوید.
4) در بخش ارزیابی، تب‌های مشترک، ارتوپدی، نورولوژی، آرتروز، مدیریت وزن و جلسه درمان را امتحان کنید.

محدودیت‌ها:
- این فقط نمونه رابط کاربری (Front-end prototype) است؛ به سرور Node.js و PostgreSQL متصل نیست.
- اطلاعات بیمارها و نمودارها ساختگی و صرفاً برای نمایش هستند.
- ذخیره پیش‌نویس/ارزیابی در localStorage مرورگر، نمونه نمایشی است و جایگزین API و پایگاه داده امن نیست.
- قبل از استفاده بالینی واقعی، ابزارها و مقیاس‌های معتبر، متن فارسی، گزینه‌ها و قواعد فرم باید توسط مسئول بالینی تأیید شوند.

پیشنهاد اتصال به بک‌اند:
- GET /api/v1/patients/:patientId
- GET /api/v1/patients/:patientId/episodes
- GET /api/v1/assessment-templates?pathway=orthopedic|neurologic|osteoarthritis|weight
- POST /api/v1/episodes/:episodeId/assessments
- POST /api/v1/episodes/:episodeId/sessions
- GET /api/v1/episodes/:episodeId/outcomes?measureId=...
- GET /api/v1/episodes/:episodeId/reports/progress

نکات فنی:
- احراز هویت، نقش‌ها و جداسازی tenant باید روی بک‌اند کنترل شوند.
- تمام شناسه‌ها، واحدها، نسخه فرم، ارزیاب و زمان اندازه‌گیری باید به‌صورت ساختاریافته ذخیره شوند.
- برای تولیدی‌کردن، localStorage به‌عنوان محل نگهداری داده‌های بالینی استفاده نشود.
