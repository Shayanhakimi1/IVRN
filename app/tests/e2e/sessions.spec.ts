/**
 * P4 in a real browser: booking with overlap override, recording a session with a
 * validated modality, finalizing, and the day calendar.
 */
import { readFileSync } from "node:fs";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

const adminFile = process.env.PLATFORM_ADMIN_FILE;
test.skip(!adminFile, "needs PLATFORM_ADMIN_FILE");

const run = Date.now().toString(36).slice(-6);
const PASS = "Sessions-test-pass-1";
const clinician = `ses.dr.${run}`;
let episodeA = "";
let episodeB = "";
let pastSession = "";

const tehranToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tehran", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const shift = (iso: string, days: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

async function api(req: APIRequestContext, method: "get" | "post" | "put", url: string, data?: unknown) {
  const res = await req[method](url, { data, headers: { origin: test.info().project.use.baseURL! } });
  const body = await res.json();
  if (!res.ok()) throw new Error(`${method} ${url} → ${res.status()} ${JSON.stringify(body)}`);
  return body.data;
}

/** Optional full-page capture for visual review (SHOT_DIR). */
async function shot(page: Page, name: string) {
  if (!process.env.SHOT_DIR) return;
  await expect(page.locator(".skeleton")).toHaveCount(0, { timeout: 15_000 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png`, fullPage: true });
}

async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel("نام کاربری").fill(clinician);
  await page.locator('input[name="password"]').fill(PASS);
  await page.getByRole("button", { name: "ورود" }).click();
  await expect(page).toHaveURL(/dashboard/);
}

test.beforeAll(async ({ playwright, baseURL }) => {
  const creds = Object.fromEntries(readFileSync(adminFile!, "utf8").trim().split(/\r?\n/).map((l) => l.split(": "))) as { username: string; password: string };
  const admin = await playwright.request.newContext({ baseURL });
  const reg = await api(admin, "post", "/api/v1/registrations/organization", {
    organization: { name: `کلینیک نوبت ${run}`, province: "گیلان", city: "رشت", address: "گلسار", phone: "01333221100", licenseStatus: "establishment", activityAreas: ["pets"] },
    admin: { username: `ses.admin.${run}`, password: PASS, fullName: "مدیر نوبت", mobile: "09111234567" },
  });
  const platform = await playwright.request.newContext({ baseURL });
  await api(platform, "post", "/api/v1/auth/login", creds);
  await api(platform, "post", `/api/v1/admin/organizations/${reg.organizationId}/approve`, {});
  await api(admin, "post", "/api/v1/auth/active-organization", { organizationId: reg.organizationId });
  const clin = await playwright.request.newContext({ baseURL });
  const c = await api(clin, "post", "/api/v1/registrations/clinician", {
    account: { username: clinician, password: PASS, fullName: "دکتر سینا مرادی", mobile: "09117654321" },
    profile: { activityAreas: ["pets"] },
    organizationId: reg.organizationId,
  });
  await api(admin, "post", `/api/v1/memberships/${c.membershipId}/approve`, { roleCode: "clinician" });
  // D-24: fees follow the center's price list unless the center lets therapists change them.
  await api(admin, "put", "/api/v1/billing/settings", { therapistCanEditFees: true });
  await api(clin, "post", "/api/v1/auth/login", { username: clinician, password: PASS });
  for (const [i, name] of ["بادی", "کوکو"].entries()) {
    const p = await api(clin, "post", "/api/v1/patients", {
      patient: { name, speciesCode: "dog", sexCode: "male" },
      owners: [{ owner: { fullName: `صاحب ${name}`, mobile: `0912555000${i}` } }],
    });
    const e = await api(clin, "post", `/api/v1/patients/${p.id}/episodes`, {
      primaryTrack: "orthopedics",
      diagnosisText: "استئوآرتریت آرنج",
      startDate: shift(tehranToday(), -10),
      precautions: i === 0 ? "از شدت بالای اولتراسوند روی پلاک فلزی پرهیز شود." : undefined,
    });
    if (i === 0) episodeA = e.id;
    else episodeB = e.id;
  }
  const s = await api(clin, "post", `/api/v1/episodes/${episodeA}/sessions`, {
    date: shift(tehranToday(), -1),
    startTime: "09:00",
    endTime: "09:45",
    therapistId: c.userId,
  });
  pastSession = s.id;
});

test("booking (legacy DateReg): day/month/year, the day's bookings, services, and an approved overlap", async ({ page }) => {
  await login(page);
  const tomorrow = shift(tehranToday(), 1);
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US-u-ca-persian-nu-latn", { timeZone: "UTC", year: "numeric", month: "2-digit", day: "2-digit" })
      .formatToParts(new Date(`${tomorrow}T12:00:00Z`))
      .map((p) => [p.type, p.value.replace(/\D/g, "")]),
  );
  const pickDate = async () => {
    await page.getByRole("combobox", { name: "روز", exact: true }).selectOption(parts.day);
    await page.getByRole("combobox", { name: "ماه", exact: true }).selectOption(parts.month);
    await page.getByRole("combobox", { name: "سال", exact: true }).selectOption(parts.year);
  };

  await page.goto(`/episodes/${episodeA}`);
  await expect(page.getByLabel("سرپرست")).toHaveValue("صاحب بادی");
  // A therapist books only for themselves: their own name, not a choice.
  const therapist = page.getByLabel("درمانگر", { exact: true });
  await expect(therapist).toHaveValue("دکتر سینا مرادی");
  await expect(therapist).toBeDisabled();
  await pickDate();
  await expect(page.getByText(/وقت‌های ثبت‌شده در تاریخ/)).toBeVisible();
  await expect(page.getByText("در این تاریخ وقتی ثبت نشده است.")).toBeVisible();
  await page.getByLabel("از ساعت").selectOption("10:00");
  await page.getByLabel("تا ساعت").selectOption("10:30");
  await page.locator("label.choice-chip", { hasText: "اولتراسوند تراپی" }).click();
  await page.getByRole("button", { name: "ثبت نوبت" }).click();
  await expect(page.getByText("نوبت ثبت شد.")).toBeVisible();
  // The day's table refreshes and now lists this booking with its service.
  await expect(page.getByText(/این بیمار در این روز وقت دارد · خدمات: اولتراسوند تراپی/)).toBeVisible();

  await page.goto(`/episodes/${episodeB}`);
  await pickDate();
  const dayTable = page.locator("table").filter({ hasText: "سرپرست" });
  await expect(dayTable.getByText("صاحب بادی")).toBeVisible(); // legacy column «سرپرست»
  // 30-minute steps: 10:00–11:00 overlaps the 10:00–10:30 booking above.
  await page.getByLabel("از ساعت").selectOption("10:00");
  await page.getByLabel("تا ساعت").selectOption("11:00");
  await page.getByRole("button", { name: "ثبت نوبت" }).click();
  await expect(page.getByText("این زمان قبلاً برای همین درمانگر رزرو شده")).toBeVisible();
  await expect(page.getByLabel("تا ساعت")).toHaveValue("11:00"); // nothing was cleared
  await page.locator("label.choice-chip", { hasText: "تداخل زمان مورد تایید است" }).click();
  await page.getByRole("button", { name: "ثبت نوبت" }).click();
  await expect(page.getByText("نوبت ثبت شد.")).toBeVisible();
  await expect(page.getByText("تداخل تأییدشده")).toBeVisible();
  await shot(page, "p4-episode");
});

test("the center admin picks the therapist when booking; the guide opens on the viewer's role", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("نام کاربری").fill(`ses.admin.${run}`);
  await page.locator('input[name="password"]').fill(PASS);
  await page.getByRole("button", { name: "ورود" }).click();
  await expect(page).toHaveURL(/dashboard/);
  await page.goto(`/episodes/${episodeA}`);
  const therapist = page.getByRole("combobox", { name: "درمانگر" });
  await expect(therapist).toBeEnabled();
  await expect(therapist.locator("option", { hasText: "دکتر سینا مرادی" })).toHaveCount(1);
  // The admin also has the therapist's clinical actions (assessments wait for the next release).
  await expect(page.getByRole("heading", { name: "تغییر وضعیت دوره" })).toBeVisible();
  await expect(page.getByText("حذف این دوره درمان")).toBeVisible();

  // Series booking sits next to single booking.
  await page.getByRole("radio", { name: "نوبت‌دهی سری" }).click();
  await page.getByRole("combobox", { name: "درمانگر" }).selectOption({ label: "دکتر سینا مرادی (دامپزشک / تراپیست)" });
  // Tomorrow's weekday (بادی already has an appointment then) and the day after: a conflict on any day.
  const WEEK = ["شنبه", "یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه"];
  const weekdayOf = (iso: string) => WEEK[(new Date(`${iso}T12:00:00Z`).getUTCDay() + 1) % 7];
  for (const d of [shift(tehranToday(), 1), shift(tehranToday(), 2)]) {
    await page.locator("label.choice-chip", { hasText: new RegExp(`^\\s*${weekdayOf(d)}\\s*$`) }).click();
  }
  await page.getByLabel("تعداد جلسه‌ها").selectOption("4");
  await page.getByLabel("از ساعت").selectOption("15:00");
  await page.getByLabel("تا ساعت").selectOption("15:30");
  await page.getByRole("button", { name: "ثبت نوبت‌های سری" }).click();
  // بادی already has an appointment tomorrow (Saturday): the series lists the conflicting date.
  await expect(page.getByText("این تاریخ‌ها تداخل دارند")).toBeVisible();
  await expect(page.getByText(/بیمار در این روز نوبت دیگری دارد/)).toBeVisible();
  await page.locator("label.choice-chip", { hasText: "رد کردن تاریخ‌های دارای تداخل" }).click();
  await page.getByRole("button", { name: "ثبت نوبت‌های سری" }).click();
  await expect(page.getByRole("status").filter({ hasText: /۴ نوبت ثبت شد/ })).toBeVisible();
  await expect(page.getByText("سری", { exact: true }).first()).toBeVisible();
  await shot(page, "series-booking");

  // The guide shows only the viewer's own role.
  await page.getByRole("link", { name: "راهنما" }).click();
  await expect(page.getByRole("heading", { name: "راهنمای مدیر مرکز", level: 1 })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "راهنمای نقش‌ها" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "نوبت دادن برای خودتان" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: /نوبت‌دهی سری/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "باز کردن صفحه" }).first()).toBeVisible();
  await shot(page, "help-admin");

  // The training-video library.
  await page.getByRole("link", { name: "فیلم‌های آموزشی", exact: true }).click();
  await page.getByLabel("نام تمرین").fill("نشستن و بلند شدن");
  await page.getByLabel("توضیحات و روش اجرا").fill("۱۰ بار، آرام؛ پشت صاف بماند.");
  await page.getByRole("button", { name: "افزودن تمرین" }).click();
  await expect(page.getByRole("heading", { name: "نشستن و بلند شدن", level: 2 })).toBeVisible();
  await expect(page.getByText("هنوز فیلم یا عکسی بارگذاری نشده است.")).toBeVisible();
  await shot(page, "exercise-library");
});

test("reception books from the patient's file without the clinical record", async ({ page, playwright, baseURL }) => {
  const admin = await playwright.request.newContext({ baseURL });
  await api(admin, "post", "/api/v1/auth/login", { username: `ses.admin.${run}`, password: PASS });
  const me = await api(admin, "get", "/api/v1/me");
  const anon = await playwright.request.newContext({ baseURL });
  const r = await api(anon, "post", "/api/v1/registrations/clinician", {
    account: { username: `ses.rec.${run}`, password: PASS, fullName: "مینا پذیرش", mobile: "09113334455" },
    profile: { activityAreas: ["pets"] },
    organizationId: me.memberships[0].organizationId,
  });
  await api(admin, "post", `/api/v1/memberships/${r.membershipId}/approve`, { roleCode: "reception" });

  await page.goto("/login");
  await page.getByLabel("نام کاربری").fill(`ses.rec.${run}`);
  await page.locator('input[name="password"]').fill(PASS);
  await page.getByRole("button", { name: "ورود" }).click();
  await expect(page).toHaveURL(/dashboard/);
  await page.goto("/patients");
  await page.getByRole("link", { name: "کوکو" }).first().click();
  await page.getByRole("link", { name: "نوبت دهی" }).click();
  await expect(page.getByRole("heading", { name: "نوبت‌دهی: کوکو" })).toBeVisible();
  await expect(page.getByText("استئوآرتریت آرنج")).toHaveCount(0); // no diagnosis
  await page.getByRole("combobox", { name: "درمانگر" }).selectOption({ label: "دکتر سینا مرادی (دامپزشک / تراپیست)" });
  const day = Object.fromEntries(
    new Intl.DateTimeFormat("en-US-u-ca-persian-nu-latn", { timeZone: "UTC", year: "numeric", month: "2-digit", day: "2-digit" })
      .formatToParts(new Date(`${shift(tehranToday(), 3)}T12:00:00Z`))
      .map((p) => [p.type, p.value.replace(/\D/g, "")]),
  );
  await page.getByRole("combobox", { name: "روز", exact: true }).selectOption(day.day);
  await page.getByRole("combobox", { name: "ماه", exact: true }).selectOption(day.month);
  await page.getByRole("combobox", { name: "سال", exact: true }).selectOption(day.year);
  await page.getByLabel("از ساعت").selectOption("18:00");
  await page.getByLabel("تا ساعت").selectOption("18:30");
  await page.getByRole("button", { name: "ثبت نوبت" }).click();
  await expect(page.getByRole("status").filter({ hasText: "نوبت ثبت شد." })).toBeVisible();
  await page.getByRole("link", { name: "راهنما" }).click();
  await expect(page.getByRole("heading", { name: "راهنمای پذیرش", level: 1 })).toBeVisible();
  await shot(page, "reception-book");
});

test("recording a session: modality parameters validated, then finalize locks it", async ({ page }) => {
  await login(page);
  await page.goto(`/sessions/${pastSession}`);
  await expect(page.getByText("موارد احتیاط این دوره", { exact: true })).toBeVisible();

  // Legacy MedServiceReg fields, with the technical parameters as an optional section.
  await page.getByLabel("ثبت سرویس").selectOption({ label: "اولتراسوند تراپی" });
  await page.getByLabel("عضو هدف").selectOption("LF");
  await page.getByLabel("ارزیابی پیشرفت").selectOption("good");
  await page.getByLabel("زمان تمرین (دقیقه)").fill("8");
  await page.getByLabel("هزینه (ریال)").fill("1,200,000");
  // §6.6: prescribed and performed parameters side by side; both are validated.
  await page.getByLabel("شدت (W/cm²) — تجویزشده").fill("1.5");
  await page.getByLabel("شدت (W/cm²) — اجراشده").fill("9");
  await page.getByRole("button", { name: "ثبت اطلاعات" }).click();
  await expect(page.locator('[data-field="parameters.intensity_w_cm2"] .field-error')).toBeVisible();
  await expect(page.getByLabel("هزینه (ریال)")).toHaveValue("1,200,000"); // kept
  await page.getByLabel("شدت (W/cm²) — اجراشده").fill("1.2");
  await page.getByRole("button", { name: "ثبت اطلاعات" }).click();
  await expect(page.getByText("خدمت اضافه شد.")).toBeVisible();
  await expect(page.getByText(/عضو هدف: دست چپ · ارزیابی پیشرفت: خوب · زمان تمرین: ۸ دقیقه · هزینه: ۱٬۲۰۰٬۰۰۰ ریال/)).toBeVisible();
  await expect(page.getByText(/اجراشده: شدت: ۱\.۲ W\/cm²/)).toBeVisible();
  await expect(page.getByText(/تجویزشده: شدت: ۱\.۵ W\/cm²/)).toBeVisible();

  // §6.5 and the approved prototype's session tab.
  await page.locator("label.choice-chip", { hasText: "جلسه انجام شد" }).click();
  await page.getByLabel("علائم جدید").fill("از دیروز لنگش کمتر شده است.");
  await page.locator('fieldset[data-field="prePainScore"] label', { hasText: /^۳$/ }).click();
  await page.locator("label.choice-chip", { hasText: "تحمل مناسب" }).click();
  await page.locator("label.choice-chip", { hasText: "خوب تحمل کرد" }).click();
  await page.locator("label.choice-chip", { hasText: "خستگی مورد انتظار" }).click();
  await page.getByLabel("تمرین‌ها و دوز تمرین").fill("نشستن و برخاستن ۳ ست ۸ تکرار");
  await page.getByLabel("پاسخ بیمار").fill("بار بیشتری روی اندام گذاشت.");
  await page.getByRole("button", { name: "ذخیره جلسه" }).click();
  await expect(page.getByText("جلسه ذخیره شد.")).toBeVisible();

  await page.getByRole("button", { name: "نهایی‌سازی جلسه" }).click();
  await expect(page.getByText(/نهایی‌شده در/)).toBeVisible();
  await expect(page.getByRole("button", { name: "حذف" })).toHaveCount(0); // modality rows are locked
  await expect(page.getByLabel("دلیل اصلاح جلسه‌ی نهایی‌شده").filter({ visible: true })).toHaveCount(1); // the session form asks for an amendment reason
  await shot(page, "p4-session");
});

test("the week table shows the therapist's own appointments; the center sees every therapist", async ({ page }) => {
  await login(page);
  const day = shift(tehranToday(), 1);
  // A therapist lands on their own week: seven days side by side, appointments in place.
  await page.goto(`/sessions?date=${day}`);
  const week = page.getByRole("table", { name: /برنامه‌ی هفتگی نوبت‌ها/ });
  await expect(week.getByRole("columnheader")).toHaveCount(8); // hour column + 7 days
  // The admin's series (above) may add more «بادی» appointments to this week.
  await expect(week.getByText("بادی").first()).toBeVisible();
  await expect(week.getByText("کوکو").first()).toBeVisible();
  await shot(page, "p4-week");
  // The center view: therapists × days.
  await page.goto(`/sessions?date=${day}&therapist=all`);
  const matrix = page.getByRole("table", { name: /برنامه‌ی هفتگی مرکز/ });
  await expect(matrix.getByRole("rowheader", { name: "دکتر سینا مرادی" })).toBeVisible();
  await expect(matrix.getByText("بادی").first()).toBeVisible();
});

test("the day calendar shows the booked sessions per therapist", async ({ page }) => {
  await login(page);
  await page.goto(`/sessions?view=day&therapist=all&date=${shift(tehranToday(), 1)}`);
  await expect(page.getByRole("heading", { name: "جلسات درمان", exact: true })).toBeVisible();
  const list = page.locator("ul").filter({ hasText: "کوکو" });
  await expect(list.getByText("بادی").first()).toBeVisible();
  await expect(list.getByText("کوکو").first()).toBeVisible();
  await shot(page, "p4-schedule");
  await page.goto("/dashboard");
  await shot(page, "p4-dashboard");
});

test("a new episode takes several tracks and target parts; booking keeps one «عضو هدف»", async ({ page }) => {
  await login(page);
  await page.goto(`/episodes/${episodeA}`);
  await page.getByRole("link", { name: /بازگشت به پرونده/ }).click();
  await page.getByRole("link", { name: "دوره درمان جدید" }).first().click();
  const chip = (name: string, value: string) => page.locator(`label.choice-chip:has(input[name="${name}[]"][value="${value}"])`);
  await chip("targetBodyCodes", "pelvis").click();
  await chip("targetBodyCodes", "spine").click();
  await chip("tracks", "neurology").click();
  await chip("tracks", "orthopedics").click();
  await page.locator("textarea[name=diagnosisText]").fill("فتق دیسک و دیسپلازی لگن");
  await page.getByRole("button", { name: "ثبت و تعیین وقت" }).click();
  await expect(page).toHaveURL(/\/episodes\/[0-9a-f-]+#booking/);
  await expect(page.getByRole("heading", { name: /نورولوژی و ارتوپدی: بادی/ }).filter({ visible: true })).toBeVisible();
  await expect(page.getByText("لگن و ستون مهره").filter({ visible: true })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "عضو هدف" }).first()).toBeVisible();
  // A therapist without the admin's permission sees no delete.
  await expect(page.getByText("حذف این دوره درمان")).toHaveCount(0);
});
