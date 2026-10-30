# از اینجا شروع کنید

این بسته برای تحویل طراحی رابط سامانه مدیریت فیزیوتراپی حیوانات خانگی به Claude و تیم توسعه آماده شده است.

## اگر هدف کدنویسی با Claude است

1. ZIP را استخراج کنید.
2. مخزن واقعی پروژه (frontend/backend) را نیز در Claude Code باز کنید؛ این بسته باید کنار همان repository در دسترس باشد.
3. به Claude ابتدا بگویید فایل `CLAUDE_IMPLEMENTATION_PROMPT_FA.md` را کامل بخواند و دقیقاً طبق آن پیش برود.
4. فایل `source/rehabilitation_system_requirements_fa.pdf` مرجع اصلی نیازمندی‌هاست؛ `PAGE_SPEC_FA.md` به شرح صفحه‌به‌صفحه تبدیل شده و `DESIGN_SYSTEM_FA.md` قواعد ظاهر را مشخص می‌کند.
5. برای تطبیق تصویری، PDF `UI_SCREENS_ATLAS_FA.pdf` یا عکس هر صفحه در `assets/screenshots/` را بررسی کنید.
6. از Claude بخواهید اول repository audit و فهرست تفاوت APIهای موجود با نیازمندی‌ها را تحویل دهد؛ سپس پیاده‌سازی مرحله‌ای و تست‌شده را آغاز کند.

## فایل‌های مهم

- `prototype/index.html`: پروتوتایپ تعاملی که در مرورگر باز می‌شود.
- `UI_SCREENS_ATLAS_FA.pdf`: اطلس بصری همه ۳۶ صفحه؛ یک صفحه PDF برای هر نمای اصلی به همراه جلد.
- `UI_IMPLEMENTATION_GUIDE_FA.pdf`: راهنمای متنی تجمیع‌شده با مشخصات صفحه‌ها، سیستم طراحی، آزمون‌ها و پرامپت Claude.
- `CLAUDE_IMPLEMENTATION_PROMPT_FA.md`: دستور اصلی و کامل برای Claude.
- `PAGE_SPEC_FA.md`: هدف، فیلدها و رفتار مورد انتظار هر صفحه.
- `SCREEN_INVENTORY_FA.md` و `route-map.json`: فهرست شناسه‌های صفحه و مسیرهای پیشنهادی.
- `DESIGN_SYSTEM_FA.md` و `design-tokens.json`: زبان بصری، توکن‌ها و قواعد اجزای UI.
- `QA_ACCEPTANCE_FA.md`: سناریوهای کنترل کیفیت و معیارهای پذیرش.
- `source/rehabilitation_system_requirements_fa.pdf`: سند اصلی ارائه‌شده.

## محدودیت‌ها

پروتوتایپ صرفاً UI است و به API یا PostgreSQL وصل نیست. داده‌های بیماران و جلسات در تصاویر و HTML نمایشی هستند. مسیرها و permissionهای پیشنهادی باید قبل از استفاده نهایی با کد و API فعلی پروژه تطبیق داده شوند. نقش پیش‌نمایش در هدر تنها کمک بصری است، نه پیاده‌سازی احراز هویت/مجوز.
