# پرامپت‌های طراحی تصویر صفحه‌ی نخست «پت فیزیو»

برای ساختن تصویرهای صفحه‌ی نخست با ChatGPT (تولید تصویر). همه‌ی تصویرها **بدون هیچ متن، حرف، عدد یا لوگو** طراحی می‌شوند تا متن‌های صفحه (عنوان‌ها، توضیح‌ها، دکمه‌ها) با HTML و برای سئو نوشته شوند.

## روش استفاده

1. برای همه‌ی تصویرها **یک گفتگوی جدید** در ChatGPT باز کنید و همه را در همان گفتگو بسازید تا سبک یکدست بماند.
2. اول متن «سبک مشترک» (بخش ۰) را بفرستید. بعد پرامپت هر بخش را جداگانه بفرستید.
3. اگر در تصویر متن یا حرف دیده شد، بنویسید: `Regenerate exactly the same image with absolutely no text, letters, numbers or logos.`
4. **ابعاد:** ChatGPT سه قالب دارد: افقی ۱۵۳۶×۱۰۲۴، عمودی ۱۰۲۴×۱۵۳۶ و مربع ۱۰۲۴×۱۰۲۴. قالب هر بخش زیر هر پرامپت آمده است.
5. **پس‌زمینه‌ی شفاف:** برای آیکن‌ها و تصویرهای کارت‌ها، پس‌زمینه‌ی شفاف (PNG) خواسته شده است.
6. **چیدمان راست‌به‌چپ:** صفحه راست‌به‌چپ است و متن فارسی سمت **راست** قرار می‌گیرد. برای همین در تصویرهای پهن، سوژه سمت **چپ** است و سمت راست خالی و آرام می‌ماند.
7. **بعد از ساخت:** تصویرها را با همان نام‌های داخل پرانتز بفرستید، مثلاً `hero-desktop.png`. من آن‌ها را در صفحه می‌گذارم، فشرده و WebP می‌کنم و برای هر کدام متن جایگزین (alt) سئو می‌نویسم.

### رنگ‌های برند (داخل پرامپت‌ها آمده‌اند)
| کاربرد | کد |
|---|---|
| سبز اصلی برند | `#12845F` / `#17A779` |
| سرمه‌ای تیره (منو و پنل‌ها) | `#122744` / `#0D203B` |
| پس‌زمینه‌ی روشن | `#F2F6F9` |
| آبی نمودارها | `#367DA2` |
| فیروزه‌ای | `#21A391` |
| کهربایی (تأکید کم) | `#E4A146` |

---

## ۰. سبک مشترک (اول این را بفرستید)

```
For this whole conversation you will create a consistent set of images for the homepage of a veterinary physiotherapy and rehabilitation software for companion animals (dogs and cats). Follow this style in every image unless I say otherwise:

STYLE: modern, warm, trustworthy healthcare illustration. Clean editorial vector look with soft rounded shapes, gentle gradients, subtle paper grain, soft diffuse shadows. Friendly and professional, not childish, not cartoonish. Animals are anatomically believable and calm. People are diverse, wearing simple clinical scrubs in brand colors, faces friendly and simplified.

PALETTE: primary green #12845F and #17A779, deep navy #122744 and #0D203B, light background #F2F6F9 and white, accent blue #367DA2, teal #21A391, a small touch of amber #E4A146. Mostly light and airy; navy only where I ask.

STRICT RULES:
- Absolutely no text, letters, words, numbers, logos, watermarks, signatures or captions anywhere.
- Any screen, tablet, document, chart or clipboard shows only abstract shapes, bars, lines and blocks — never readable characters.
- No brand names, no real logos, no medical symbols with letters.
- Leave generous calm negative space where I ask, so website text can be placed on top.

Reply "ready" and wait for my first request.
```

---

## ۱. هِرو (بالای صفحه، تصویر اصلی)

اولین چیزی که بازدیدکننده می‌بیند. عنوان و دکمه‌ها سمت راست روی بخش آرام تصویر می‌نشینند. دو نسخه لازم است: دسکتاپ و موبایل.

### ۱-الف. هرو دسکتاپ (`hero-desktop.png`، افقی ۱۵۳۶×۱۰۲۴)
```
Create the homepage hero image, landscape 1536x1024.

SCENE: a bright, modern veterinary rehabilitation room. On the LEFT half: a calm medium-sized dog (golden retriever type) standing on a green inflatable balance disc / peanut ball, supported gently by a physiotherapist in navy scrubs who kneels beside it with one hand under its chest. Soft daylight from a large window, a few rehab tools in soft focus (cavaletti poles, a small hydrotherapy treadmill edge, exercise mat).

COMPOSITION: subject occupies the left 45% of the frame. The RIGHT 55% is calm, uncluttered, softly lit background (pale #F2F6F9 wall with a very subtle green gradient) — empty space reserved for a headline and buttons. Eye level, slight depth of field.

MOOD: hopeful recovery, care, professionalism. No text anywhere.
```
**نسخه‌ی عکس‌گونه (اختیاری):** اگر حالت عکس واقعی می‌خواهید، به جای سبک وکتور این را اضافه کنید: `Photorealistic editorial photography style, 35mm, natural light, shallow depth of field, color graded toward the brand greens.`

### ۱-ب. هرو موبایل (`hero-mobile.png`، عمودی ۱۰۲۴×۱۵۳۶)
```
Create the mobile version of the same hero, portrait 1024x1536, same style, same dog and physiotherapist.

COMPOSITION: the dog on the balance ball with the physiotherapist sits in the LOWER 55% of the frame. The UPPER 45% is calm empty background (pale #F2F6F9 with a faint green glow) reserved for a headline. No text.
```

---

## ۲. ویژگی‌ها (۶ کارت)

شش آیکن-تصویر کوچک کنار عنوان هر کارت. همه یک سری‌اند: هم‌سبک، هم‌اندازه و با پس‌زمینه‌ی شفاف.

### ۲-الف. پرامپت سری (اول این)
```
Create a matching set of six small spot illustrations (icons with depth) for feature cards. Each one square 1024x1024, transparent background, the object centered with 15% padding, same isometric-light 3/4 angle, same lighting, same line weight, brand palette. No text, no numbers, no letters on any object.

I will ask for them one by one. Start with #1 when I send it.
```

### ۲-۱. پرونده‌ی یکپارچه‌ی بیمار (`feature-record.png`)
```
#1: a soft rounded patient folder with a paw-print emblem made of simple shapes, a small pet photo frame showing a dog silhouette, and stacked file cards behind it in green and white. Transparent background, no text.
```

### ۲-۲. نوبت‌دهی و جلسات (`feature-schedule.png`)
```
#2: a friendly calendar block with a few highlighted day squares in green and blue (no numbers), a small clock beside it, and a tiny paw marker on one day. Transparent background, no text.
```

### ۲-۳. ارجاع از بخش جراحی (`feature-referral.png`)
```
#3: two soft rounded document cards with an arrow passing between them (from a surgery card with an X-ray of a dog knee drawn as simple abstract bone shapes, to a rehab card with a small balance ball). Transparent background, no text, no letters on the X-ray.
```

### ۲-۴. فاکتور برای صاحب حیوان (`feature-invoice.png`)
```
#4: a clean receipt card with abstract line placeholders (no numbers), a small checkmark badge in green, and a smartphone beside it showing the same receipt as abstract shapes. Transparent background, no text.
```

### ۲-۵. پایش روند درمان (`feature-progress.png`)
```
#5: a small chart card with an upward line in blue #367DA2 and teal #21A391 with soft area fill and round points, plus a tiny target flag at the top of the line. Transparent background, no axis labels, no numbers, no text.
```

### ۲-۶. امنیت و ممیزی (`feature-security.png`)
```
#6: a rounded shield in navy #122744 with a green check shape on it, a small padlock and a subtle list of abstract log lines behind it. Transparent background, no text.
```

---

## ۳. مسیر درمان، از پذیرش تا ترخیص (۴ مرحله)

بخش «از پذیرش تا ترخیص». دو راه دارد: **یک تصویر پهن** که کل مسیر را نشان می‌دهد (پیشنهاد من)، یا چهار تصویر جدا برای هر مرحله.

### ۳-الف. یک تصویر مسیر (`path-journey.png`، افقی ۱۵۳۶×۱۰۲۴)
```
Create one wide illustration of a pet's rehabilitation journey as four connected scenes along a gentle curved path, read from RIGHT to LEFT (the page is right-to-left):
1 (far right) Admission: an owner hands a leash to a receptionist at a calm front desk, a dog wearing a small post-surgery bandage on its hind leg.
2 Scheduling: a physiotherapist and the owner looking at a tablet showing abstract calendar blocks.
3 Treatment sessions: the dog walking on an underwater treadmill while a therapist watches; a laser therapy device in soft focus.
4 (far left) Follow-up to discharge: the healthy dog trotting happily on grass with the owner, a soft sunrise.
The path is a soft green ribbon linking the scenes. Light background #F2F6F9, lots of air. No text, no numbers, no signs.
```

### ۳-ب. چهار تصویر جدا (اختیاری؛ مربع ۱۰۲۴×۱۰۲۴، پس‌زمینه‌ی شفاف)
اگر هر مرحله تصویر جدا بخواهد، از همان چهار صحنه‌ی بالا یکی‌یکی استفاده کنید و آخر هر کدام اضافه کنید: `Square 1024x1024, transparent background, single scene, same style, no text.`
نام‌ها: `step-admission.png`، `step-schedule.png`، `step-sessions.png`، `step-discharge.png`.

---

## ۴. «چرا پت فیزیو؟» (پنل تیره با آمار)

پس‌زمینه‌ی پنل سرمه‌ای که روی آن عددها و توضیح‌ها با HTML نوشته می‌شوند. تصویر فقط بافت و فضاسازی است.

### `why-background.png` (افقی ۱۵۳۶×۱۰۲۴)
```
Create an abstract background panel, landscape 1536x1024, deep navy #0D203B to #122744 gradient. Subtle decorative elements only along the LEFT and BOTTOM edges: faint line-art of a dog in motion made of a single continuous thin line in teal #21A391 at 25% opacity, a few soft glowing rounded shapes in green #17A779, and a faint grid of dots. The center and RIGHT side stay dark, calm and empty for white text and statistics. No text, no numbers, no icons with letters.
```

---

## ۵. کارت‌های مخاطبان (سه کارت دعوت)

سه کارت جدا: «مرکز درمانی هستید؟»، «درمانگر یا فیزیوتراپیست هستید؟»، «کلینیک یا بیمارستانی که ارجاع می‌دهد». هر کارت یک تصویر کوچک کنار متن دارد.

### ۵-۱. مرکز درمانی (`audience-center.png`، مربع ۱۰۲۴×۱۰۲۴، پس‌زمینه‌ی شفاف)
```
Square 1024x1024, transparent background: a friendly modern veterinary rehabilitation clinic building in soft 3/4 view, large windows, a small green canopy, a paw emblem made of shapes above the door (no letters), a dog and owner walking toward the entrance, two small trees. No text, no signage with letters.
```

### ۵-۲. درمانگر یا فیزیوتراپیست (`audience-therapist.png`، مربع ۱۰۲۴×۱۰۲۴، پس‌زمینه‌ی شفاف)
```
Square 1024x1024, transparent background: a physiotherapist in green scrubs gently measuring a dog's knee range of motion with a goniometer, a tablet on a stand beside them showing an abstract upward chart. Calm, competent, caring. No text, no numbers on the tablet.
```

### ۵-۳. کلینیک ارجاع‌دهنده (`audience-referral.png`، مربع ۱۰۲۴×۱۰۲۴، پس‌زمینه‌ی شفاف)
```
Square 1024x1024, transparent background: a veterinary surgeon in navy scrubs on the right handing a soft folder with an abstract X-ray image to a physiotherapist in green scrubs on the left, a small cat in a carrier between them, a gentle curved arrow above showing the handoff. No text, no letters on the folder or X-ray.
```

---

## ۶. دعوت پایانی (نوار پایین صفحه)

نوار «با هم، سلامت بهتر برای حیوانات خانگی». عنوان و دکمه روی بخش آرام تصویر قرار می‌گیرند.

### `cta-final.png` (افقی ۱۵۳۶×۱۰۲۴)
```
Landscape 1536x1024: a warm, hopeful scene of a healthy dog and a cat resting together on a soft mat in a sunlit rehab room, a balance ball and a small exercise ladder nearby, plants by the window. Subjects placed on the LEFT third. The RIGHT two-thirds is a soft, light, almost empty wall with a gentle green-to-white gradient, reserved for a headline and a button. No text.
```

---

## ۷. تصویر اشتراک‌گذاری در شبکه‌های اجتماعی (Open Graph)

تصویری که وقتی لینک سایت در تلگرام، واتساپ یا لینکدین فرستاده می‌شود نمایش داده می‌شود. اندازه‌ی نهایی ۱۲۰۰×۶۳۰ است و من آن را از نسخه‌ی افقی برش می‌دهم.

### `og-image.png` (افقی ۱۵۳۶×۱۰۲۴)
```
Landscape 1536x1024 social sharing image: centered composition of a dog on a green balance ball with a physiotherapist's supporting hands, on a clean light #F2F6F9 background with a soft green circular glow behind them. Keep all important content inside the central 1200x630 area. No text, no logo.
```

---

## ۸. نشان برند بدون نوشته (اختیاری)

اگر نشان فعلی (پنجه در مربع سبز) را می‌خواهید زیباتر شود. فقط علامت ساخته می‌شود؛ نام «پت فیزیو» با فونت سایت نوشته می‌شود.

### `brand-mark.png` (مربع ۱۰۲۴×۱۰۲۴، پس‌زمینه‌ی شفاف)
```
Square 1024x1024, transparent background: a simple, memorable app icon mark — a rounded square in green gradient #17A779 to #12845F containing a white paw print whose largest pad subtly forms a heart or a plus shape, suggesting care and rehabilitation. Flat, geometric, works at 32px. No letters, no text.
```

---

## چک‌لیست قبل از فرستادن تصویرها

- در هیچ تصویری حرف، عدد یا لوگو نباشد. صفحه‌های تبلت، نمودارها و کاغذها هم فقط شکل باشند.
- در تصویرهای پهن، سمت راست خالی و آرام باشد، چون متن فارسی آنجا می‌نشیند.
- آیکن‌ها و تصویرهای کارت‌ها پس‌زمینه‌ی شفاف داشته باشند.
- همه‌ی تصویرها در یک گفتگو ساخته شده باشند تا سبکشان یکی باشد.
- نام فایل‌ها مطابق همین فهرست باشد.
