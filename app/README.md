<div dir="rtl">

# سامانه فیزیوتراپی حیوانات — برنامه وب

بازطراحی سامانه طبق «سند مطالبات و مشخصات فنی نسخه ۱.۰». طراحی در [`../docs/p1`](../docs/p1/README.md) و وضعیت مرحله‌ها در [`../docs/p2`](../docs/p2/README.md) آمده است.

## پیش‌نیازها

| ابزار | نسخه |
|---|---|
| Node.js | 24 LTS (`.nvmrc`). پیش از استقرار تولید به 26 LTS ارتقا داده شود (D-05). |
| PostgreSQL | 18 |

## راه‌اندازی محیط توسعه

1. **دیتابیس:** با یک کاربر superuser فایل `scripts/db/bootstrap.sql` را یک‌بار اجرا کنید. این اسکریپت نقش‌های `app_migrator` (مالک schema) و `app_rw` (فقط داده) و دیتابیس‌های `webphysio_dev` و `webphysio_test` را می‌سازد:
   ```
   psql -h localhost -U postgres -d postgres -v migrator_pw=... -v rw_pw=... -f scripts/db/bootstrap.sql
   ```
2. **پیکربندی:** فایل `.env.example` را به `.env.local` کپی و رمزها را وارد کنید.
3. **نصب و migration:**
   ```
   npm install
   npm run db:migrate
   ```
4. **مدیر پلتفرم:** دستور زیر حساب را می‌سازد. رمز تصادفی فقط در فایل نوشته می‌شود و هیچ‌جا چاپ نمی‌شود:
   ```
   npm run admin:create -- <username> "<نام>" [password-file]
   ```
5. **اجرا:** `npm run dev`

## دستورها

| دستور | کار |
|---|---|
| `npm run dev` / `build` / `start` | اجرا، ساخت و اجرای نسخه تولیدی |
| `npm test` | آزمون واحد، یکپارچه و امنیتی روی `webphysio_test` |
| `npm run typecheck` / `lint` | بررسی نوع و ESLint |
| `npm run db:generate` | ساخت migration از تغییرات `src/shared/db/schema` |
| `npm run db:migrate` | اعمال migrationها با نقش `app_migrator` |

## ساختار

```
src/
  app/            مسیرهای Next.js: صفحه‌ها، Server Actions و API در /api/v1
  modules/        منطق کسب‌وکار (auth، organizations، memberships، patients، episodes، audit)
  shared/         db (schema و اتصال)، errors، http (لایه API و actions)، validation، dates، logging
  ui/             کامپوننت‌های نمایشی و برچسب‌های فارسی
migrations/       SQL مهاجرت نسخه‌دار
tests/            integration و security (آزمون‌های بین‌مرکزی)
```

قاعده: صفحه‌ها، actionها و Route Handlerها فقط سرویس‌های `src/modules` را صدا می‌زنند. کنترل مجوز و اعتبارسنجی فقط در سرویس انجام می‌شود.

</div>
