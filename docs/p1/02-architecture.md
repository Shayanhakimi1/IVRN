<div dir="rtl">

# ۲. معماری و تصمیم‌های فنی

> وضعیت: **پیش‌نویس برای تأیید** · مرحله P1 · ۲۶ مهر ۱۴۰۵
> مبنا: سند مطالبات، بخش‌های ۳، ۸.۲، ۱۱ و ۱۳

## ۲.۱ تصمیم کلان

یک **Modular Monolith** با **Next.js (App Router) فول‌استک** و **TypeScript**.

- رابط کاربری و API نسخه‌دار `/api/v1` در یک برنامه و یک استقرار قرار دارند.
- **منطق کسب‌وکار فقط در لایه ماژول‌ها** (`src/modules/*`) است. صفحه‌ها و Route Handlerها لایه نازک‌اند و هیچ قاعده بالینی یا مجوزی را خودشان پیاده نمی‌کنند (سند ۳.۱).
- صفحه‌های سرور (Server Components / Server Actions) و API هر دو **از یک مسیر** صدا زده می‌شوند: `service(ctx, input)`. بنابراین کنترل مجوز و اعتبارسنجی برای رابط وب و API یکسان است.

```mermaid
flowchart TB
  subgraph Next["Next.js app (one deployment)"]
    UI["UI: Server Components + Client forms (RTL)"]
    SA["Server Actions"]
    API["Route Handlers /api/v1/*"]
    subgraph MOD["src/modules (domain)"]
      AUTHZ["auth + permissions + AuthContext"]
      CORE["clinical core: patients, episodes, assessments, sessions, goals"]
      FORM["form engine: templates, versions, validation"]
      REP["reporting: series, calculations, exports"]
      AUD["audit"]
    end
    SH["src/shared: db, errors, validation, logging"]
  end
  PG[("PostgreSQL 18")]
  FS[("Private file storage")]
  UI --> SA --> MOD
  API --> MOD
  MOD --> SH --> PG
  MOD --> FS
```

## ۲.۲ فناوری‌ها

| حوزه | انتخاب | دلیل / ارجاع سند |
|---|---|---|
| Runtime | **Node.js 24 LTS** و pin در `.nvmrc` و `engines` | طبق سند ۳.۲، نسخه ۲۴ از ۲۰ اکتبر ۲۰۲۶ وارد Maintenance می‌شود و نسخه ۲۶ از ۲۸ اکتبر Active LTS است. **پیش از استقرار تولید به ۲۶ ارتقا داده شود** (D-05). |
| چارچوب | **Next.js** (App Router)، آخرین نسخه پایدار در زمان ساخت اسکلت، با pin دقیق | فول‌استک بودن، Server Components و Route Handler برای API |
| زبان | **TypeScript** با `strict: true` | سند ۳.۲ |
| پایگاه داده | **PostgreSQL 18** | تابع داخلی `uuidv7()`، JSONB، قید `EXCLUDE`، RLS |
| ORM و مهاجرت | **Drizzle ORM** + **drizzle-kit** (فایل‌های SQL مهاجرت نسخه‌دار در مخزن) | سند به composite FK، قید CHECK، ایندکس جزئی و RLS نیاز دارد. Drizzle همه را در schema تعریف می‌کند و SQL تولیدی قابل بازبینی است. Prisma برای CHECK و RLS به SQL دستی نیاز دارد (D-04). |
| اعتبارسنجی | **Zod**. ورودی API، Server Actions و فرم‌ساز از یک منبع schema استفاده می‌کنند. | سند ۷.۲ و ۷.۴: اعتبارسنجی سمت سرور هم‌ارز UI |
| مستند API | تولید **OpenAPI** از schemaهای Zod و نگهداری `docs/api/openapi.yaml` در مخزن | سند ۹ |
| رابط کاربری | **Tailwind CSS** + کامپوننت‌های **Radix/shadcn** با `dir="rtl"` و فونت **Vazirmatn** (self-hosted) | سند NFR-03: RTL و واکنش‌گرایی |
| تاریخ | ذخیره `timestamptz`، API به‌صورت ISO 8601، نمایش شمسی با `Intl.DateTimeFormat('fa-IR-u-ca-persian')` و منطقه زمانی سازمان (پیش‌فرض `Asia/Tehran`) | سند ۸.۲، ۹.۱ و NFR-07 |
| نمودار | پیشنهاد: **Apache ECharts**. پشتیبانی RTL، خط مرجع هدف، نمایش gap برای داده مفقود. | سند ۱۰.۲ (D-10) |
| خروجی | CSV و XLSX با `exceljs`. PDF فارسی با رندر صفحه گزارش HTML در Chromium (Playwright) در یک job جدا. | سند ۱۰.۱ |
| لاگ | **pino** (JSON ساختاریافته) با `requestId` و فهرست redaction برای رمز، توکن و تلفن | سند ۱۱.۳ و NFR-06 |
| آزمون | **Vitest** برای آزمون واحد و یکپارچه روی PostgreSQL واقعی. **Playwright** برای E2E و آزمون‌های امنیتی بین‌مرکزی. | سند ۱۴ |

### نسخه‌های پایه (بررسی‌شده در ۲۶ مهر ۱۴۰۵)

این نسخه‌ها هنگام ساخت اسکلت در `package.json` به‌صورت دقیق pin می‌شوند:

| بسته | نسخه | | بسته | نسخه |
|---|---|---|---|---|
| Node.js | 24.20.0 (LTS) | | PostgreSQL | 18.6 |
| next | 16.4.2 | | react | 19.3.1 |
| drizzle-orm / drizzle-kit | 0.45.4 / 0.31.11 | | zod | 4.6.7 |
| tailwindcss | 4.3.3 | | echarts | 6.1.0 |
| @node-rs/argon2 | 2.2.2 | | pino | 10.4.0 |
| vitest | 5.0.5 | | @playwright/test | 1.64.1 |

## ۲.۳ احراز هویت و نشست (D-06)

پیشنهاد: **پیاده‌سازی داخلی و ساده** با الگوی شناخته‌شده session، به‌جای کتابخانه آماده. دلیل: مدل عضویت چندسازمانی، audit و permission سند باید کاملاً در اختیار خود ما باشد.

- رمز با **argon2id** هش می‌شود (`@node-rs/argon2`). رمز خام هرگز ذخیره یا لاگ نمی‌شود.
- نشست: توکن تصادفی ۲۵۶ بیتی در کوکی `HttpOnly; Secure; SameSite=Lax`. در دیتابیس فقط **هش توکن** ذخیره می‌شود (جدول `sessions`).
- نشست‌ها انقضای مطلق (مثلاً ۱۲ ساعت) و انقضای عدم فعالیت (مثلاً ۳۰ دقیقه) دارند و خروج نشست را باطل می‌کند.
- CSRF: درخواست‌های تغییردهنده با کوکی فقط با بررسی سرآیند `Origin` و `SameSite` پذیرفته می‌شوند. Server Actions بررسی Origin داخلی دارند.
- محدودیت تلاش ورود به ازای حساب و IP در PostgreSQL ذخیره می‌شود تا با چند نمونه برنامه هم کار کند.
- بازنشانی رمز با توکن یک‌بارمصرف زمان‌دار انجام می‌شود. کاربران منتقل‌شده از نسخه قدیم الزاماً رمز را بازنشانی می‌کنند (سند ۱۲.۱).
- MFA (TOTP) برای نقش‌های مدیریتی در مرحله P7.
- **سازمان جاری** از عضویت فعال کاربر انتخاب و در نشست نگه داشته می‌شود. `organization_id` ارسالی از مرورگر هرگز مبنای مجوز نیست (سند ۱۱.۱).

## ۲.۴ مجوزها

- مجوزها به‌صورت **permission** تعریف می‌شوند (مثل `patient.read` و `assessment.finalize`). نقش مجموعه‌ای از permissionهاست (سند ۴). فهرست کامل در `04-api-contract.md` آمده است.
- نسخه ۱: نگاشت نقش به permission در **کد** تعریف می‌شود و آزمون واحد دارد. نقش‌های سفارشی هر سازمان برای نسخه‌های بعد است.
- هر سرویس با `AuthContext = { userId, organizationId, facilityIds, permissions, requestId }` صدا زده می‌شود. اولین خط هر سرویس `requirePermission(ctx, '...')` است.
- **مجوز سطح شیء:** همه کوئری‌ها روی جداول سازمانی شرط `organization_id = ctx.organizationId` دارند. این شرط در helper لایه داده اجباری است، نه در هر کوئری به‌صورت دستی. رکورد سازمان دیگر همیشه **404** برمی‌گرداند (سند ۹.۱).

## ۲.۵ جداسازی چندمرکزی (سند ۱۱.۱)

سه لایه دفاع در نظر گرفته شده است:

1. **لایه برنامه:** `AuthContext` و helper داده‌ای که فیلتر سازمان را اجباری می‌کند
2. **لایه دیتابیس، قیدها:** هر جدول سازمانی `UNIQUE (organization_id, id)` دارد و فرزندان با **composite FK** به `(organization_id, parent_id)` ارجاع می‌دهند. اتصال بیمار سازمان A به جلسه سازمان B از نظر دیتابیس ناممکن است.
3. **لایه دیتابیس، RLS (مرحله P7):** سیاست `organization_id = current_setting('app.org_id')::uuid` همراه `FORCE ROW LEVEL SECURITY`. مقدار فقط با `SET LOCAL` داخل تراکنش تنظیم می‌شود تا در connection pool باقی نماند.

برنامه با یک **نقش دیتابیس کم‌دسترسی** (`app_rw`) متصل می‌شود. مهاجرت‌ها با نقش جدا (`app_migrator`) اجرا می‌شوند. برنامه در حالت عادی اجازه DDL ندارد، برخلاف نسخه فعلی.

## ۲.۶ فایل‌ها (سند ۱۱.۳)

- فایل‌ها در پوشه **خصوصی** بیرون از `public/` ذخیره می‌شوند (`storage/`، و در آینده S3-compatible). نام فایل روی دیسک یک UUID است، نه شناسه قابل‌حدس.
- آپلود: نوع واقعی فایل از محتوا تشخیص داده می‌شود (magic bytes). فهرست مجاز PDF، JPEG، PNG و WebP است. سقف حجم دارد و checksum (SHA-256) ذخیره می‌شود.
- دانلود: `GET /api/v1/files/{id}/download-url` بعد از بررسی مجوز یک لینک امضاشده با عمر کوتاه (مثلاً ۵ دقیقه) می‌دهد.

## ۲.۷ ساختار پوشه‌ها

نگاشت ساختار پیشنهادی سند ۳.۳ به Next.js:

```
D:\webphysio\
  legacy/                 کد ASPX قبلی (فقط مرجع؛ فایل‌های دارای رمز در git نیستند)
  docs/                   گزارش ممیزی، اسناد P1، OpenAPI
  app/                    پروژه Next.js
    src/
      app/                مسیرهای Next.js
        (auth)/           ورود، ثبت‌نام، بازنشانی رمز
        (clinic)/         داشبورد، بیماران، دوره، ارزیابی، جلسات، گزارش
        (admin)/          مدیریت سازمان و پلتفرم
        api/v1/           Route Handlers (لایه نازک روی ماژول‌ها)
      modules/
        auth/  organizations/  users/  patients/  rehabilitation-episodes/
        clinical-measures/  form-templates/  assessments/  treatment-sessions/
        clinical-goals/  home-exercises/  files/  reports/  audit/
          └─ هر ماژول: schema.ts, service.ts, validators.ts, permissions.ts, *.test.ts
      shared/
        db/  errors/  validation/  logging/  auth-context/  dates/
    migrations/           SQL مهاجرت نسخه‌دار (drizzle-kit)
    tests/
      integration/  security/  e2e/
    storage/              فایل‌های خصوصی محیط توسعه (در git نیست)
```

> **به‌روزرسانی پس از P2:** تعریف جدول‌های Drizzle به‌جای `modules/*/schema.ts` در `src/shared/db/schema/` قرار گرفت. migration از یک نقطه ساخته می‌شود و ماژول‌ها به هم وابستگی دوری پیدا نمی‌کنند. لایه‌های `src/shared/http` (API و Server Actions) و `src/ui` (کامپوننت‌ها و برچسب‌ها) هم اضافه شدند.

قاعده وابستگی: `app/` به `modules/` وابسته است و `modules/` به `shared/`. ماژول‌ها فقط از راه `service.ts` ماژول دیگر از هم استفاده می‌کنند، نه مستقیم از جدول‌های آن‌ها. وابستگی دوری ممنوع است و با ESLint (`import/no-cycle`) کنترل می‌شود.

## ۲.۸ محیط‌ها و پیکربندی

- سه محیط `development`، `test` و `production`. اسرار فقط در متغیرهای محیطی ذخیره می‌شوند. `.env.example` بدون مقدار واقعی در مخزن قرار می‌گیرد (سند ۳.۲).
- پیکربندی با Zod اعتبارسنجی می‌شود و برنامه با پیکربندی ناقص اجرا نمی‌شود.
- در مخزن به‌جای `README` تنها، `docs/` نسخه دقیق Node، Next.js، PostgreSQL و Drizzle را ثبت می‌کند (NFR-10).

## ۲.۹ ریسک‌ها

| ریسک | کاهش |
|---|---|
| تغییرات سریع نسخه‌های Next.js | pin دقیق نسخه و ارتقای برنامه‌ریزی‌شده با آزمون E2E |
| PDF فارسی | رندر HTML با Chromium به‌جای کتابخانه PDF مستقیم، که شکل‌دهی حروف فارسی را درست انجام نمی‌دهد |
| پیچیدگی فرم‌ساز | انواع فیلد محدود به فهرست سند ۷.۲. نسخه ۱ فرم‌ساز فقط **ویرایشگر ساختاریافته** دارد و drag & drop ندارد. |
| مهاجرت از SQL Server | اسکریپت جدا در `app/scripts/migrate-legacy/` با اتصال فقط‌خواندنی به نسخه پشتیبان دیتابیس قدیم |

</div>
