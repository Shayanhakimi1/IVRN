/**
 * Referrals (D-23) and billing (D-24) in a real browser: the center admin creates a surgery
 * referrer account; the surgeon refers a patient with a radiograph; the physiotherapist accepts
 * it into an episode; the center sets prices; booking fills the fee; the invoice link opens
 * without signing in and saves as an image.
 */
import { readFileSync } from "node:fs";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

const adminFile = process.env.PLATFORM_ADMIN_FILE;
test.skip(!adminFile, "needs PLATFORM_ADMIN_FILE");
test.describe.configure({ mode: "serial" });

const run = Date.now().toString(36).slice(-6);
const PASS = "Refer-test-pass-1";
const admin = `rf.admin.${run}`;
const clinician = `rf.dr.${run}`;
const surgeon = `rf.surgeon.${run}`;
const center = `بیمارستان دامپزشکی ارجاع ${run}`;
let referralUrl = "";
let invoiceUrl = "";

// 1×1 PNG: a stand-in radiograph.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");

async function api(req: APIRequestContext, method: "get" | "post", url: string, data?: unknown) {
  const res = await req[method](url, { data, headers: { origin: test.info().project.use.baseURL! } });
  const body = await res.json();
  if (!res.ok()) throw new Error(`${method} ${url} → ${res.status()} ${JSON.stringify(body)}`);
  return body.data;
}

async function shot(page: Page, name: string) {
  if (!process.env.SHOT_DIR) return;
  await expect(page.locator(".skeleton")).toHaveCount(0, { timeout: 15_000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png`, fullPage: true });
}

async function login(page: Page, username: string) {
  await page.context().clearCookies();
  await page.goto("/login");
  await page.getByLabel("نام کاربری").fill(username);
  await page.locator('input[name="password"]').fill(PASS);
  await page.getByRole("button", { name: "ورود" }).click();
  await expect(page).toHaveURL(/dashboard/);
}

test.beforeAll(async ({ playwright, baseURL }) => {
  const creds = Object.fromEntries(readFileSync(adminFile!, "utf8").trim().split(/\r?\n/).map((l) => l.split(": "))) as { username: string; password: string };
  const orgAdmin = await playwright.request.newContext({ baseURL });
  const reg = await api(orgAdmin, "post", "/api/v1/registrations/organization", {
    organization: { name: center, province: "تهران", city: "تهران", address: "خیابان آزادی", phone: "02166000000", licenseStatus: "establishment", activityAreas: ["pets"] },
    admin: { username: admin, password: PASS, fullName: "مدیر بیمارستان", mobile: "09120000011" },
  });
  const platform = await playwright.request.newContext({ baseURL });
  await api(platform, "post", "/api/v1/auth/login", creds);
  await api(platform, "post", `/api/v1/admin/organizations/${reg.organizationId}/approve`, {});
  await api(orgAdmin, "post", "/api/v1/auth/active-organization", { organizationId: reg.organizationId });
  const clin = await playwright.request.newContext({ baseURL });
  const c = await api(clin, "post", "/api/v1/registrations/clinician", {
    account: { username: clinician, password: PASS, fullName: "دکتر سارا فیزیو", mobile: "09120000012" },
    profile: { activityAreas: ["pets"] },
    organizationId: reg.organizationId,
  });
  await api(orgAdmin, "post", `/api/v1/memberships/${c.membershipId}/approve`, { roleCode: "clinician" });
});

test("the center admin creates a surgery referrer account; the surgeon sets a password with the link", async ({ page }) => {
  await login(page, admin);
  await page.goto("/settings/members");
  const form = page.locator("form", { has: page.getByRole("button", { name: "ساخت حساب" }) });
  await form.getByLabel("نام و نام خانوادگی").fill("دکتر کاوه جراح");
  await form.getByLabel("نام کاربری").fill(surgeon);
  await form.getByLabel("شماره همراه").fill("09120000013");
  await expect(form.getByLabel("نقش")).toHaveValue("referrer");
  await form.getByRole("button", { name: "ساخت حساب" }).click();
  const link = form.locator('input[aria-label="لینک"]');
  await expect(link).toBeVisible();
  const url = await link.inputValue();

  await page.context().clearCookies();
  await page.goto(url);
  await page.locator('input[name="newPassword"]').fill(PASS);
  await page.locator('input[name="passwordRepeat"]').fill(PASS);
  await page.getByRole("button", { name: "ذخیره رمز و ورود" }).click();
  await expect(page).toHaveURL(/login/);
  await login(page, surgeon);
  await expect(page.getByRole("heading", { name: /صبح بخیر|روز بخیر|عصر بخیر/ })).toBeVisible();
  await expect(page.getByText("ارجاع بیمار برای فیزیوتراپی")).toBeVisible();
  await shot(page, "rf-referrer-dashboard");
  // No clinical records for a referrer.
  await page.goto("/patients");
  await expect(page).toHaveURL(/dashboard/);
});

test("the surgeon refers a patient with a radiograph; errors keep the entered values", async ({ page }) => {
  await login(page, surgeon);
  await page.goto("/referrals/new");
  await expect(page.getByLabel("مرکز فیزیوتراپی")).toHaveValue(/.+/); // own hospital by default
  await page.getByLabel("فیزیوتراپیست").selectOption({ label: "دکتر سارا فیزیو" });
  await page.getByLabel("نام حیوان").fill("جکی");
  await page.getByLabel("گونه حیوان").selectOption("dog");
  await page.getByLabel("جنسیت").selectOption("male");
  await page.getByLabel("نام و نام خانوادگی سرپرست بیمار").fill("رضا کاظمی");
  await page.getByLabel("عمل جراحی انجام شده").fill("TPLO پای راست");
  // Diagnosis and owner mobile are missing: both errors are reported, nothing is lost.
  await page.getByRole("button", { name: "ارسال ارجاع" }).click();
  await expect(page.locator('[data-field="owner.mobile"] .field-error')).toBeVisible();
  await expect(page.locator('[data-field="clinical.diagnosisText"] .field-error')).toBeVisible();
  await expect(page.getByLabel("نام حیوان")).toHaveValue("جکی");

  await page.getByLabel("شماره همراه").fill("09121234500");
  await page.getByLabel("تشخیص").fill("پارگی رباط صلیبی قدامی پای راست");
  await page.locator('input[name="images.0.file"]').setInputFiles({ name: "stifle-lateral.png", mimeType: "image/png", buffer: PNG });
  await page.locator('select[name="images.0.kind"]').selectOption("radiograph");
  await page.locator('input[name="images.0.caption"]').fill("زانوی راست، نمای جانبی");
  await shot(page, "rf-referral-form");
  await page.getByRole("button", { name: "ارسال ارجاع" }).click();
  await expect(page).toHaveURL(/\/referrals\/[0-9a-f-]+\?sent=1/);
  referralUrl = new URL(page.url()).pathname;
  await expect(page.getByText("ارجاع فرستاده شد")).toBeVisible();
  await expect(page.getByRole("img", { name: "زانوی راست، نمای جانبی" })).toBeVisible();
  await shot(page, "rf-referral-sent");
});

test("the physiotherapist accepts the referral into a new episode with its imaging", async ({ page }) => {
  await login(page, clinician);
  await expect(page.getByText(/ارجاع برای فیزیوتراپی در انتظار بررسی است/)).toBeVisible();
  await page.goto("/referrals");
  await expect(page.getByRole("link", { name: "جکی" })).toBeVisible();
  await shot(page, "rf-inbox");
  await page.goto(referralUrl);
  await page.locator('label.choice-chip:has(input[name="tracks[]"][value="orthopedics"])').click();
  await expect(page.getByLabel("درمانگر مسئول")).toHaveValue(/.+/);
  await shot(page, "rf-referral-accept");
  await page.getByRole("button", { name: "پذیرش و تشکیل پرونده" }).click();
  await expect(page).toHaveURL(/\/episodes\/[0-9a-f-]+#booking/);
  // The previous route stays mounted (hidden) after navigation; check what is on screen.
  await expect(page.getByText("TPLO پای راست").filter({ visible: true })).toBeVisible();
  await expect(page.getByRole("img", { name: "زانوی راست، نمای جانبی" }).filter({ visible: true })).toBeVisible();
});

test("prices fill the booking fee; after the session its day invoice is sent as a link", async ({ page, browser }) => {
  await login(page, admin);
  await page.goto("/settings/prices");
  const first = page.locator('input[name^="prices."]').first();
  const serviceName = (await page.locator('label[for^="price-"]').first().textContent())!.trim();
  await first.fill("850000");
  await page.getByRole("button", { name: "ذخیره تعرفه‌ها" }).click();
  await expect(page.getByText("تعرفه‌ها ذخیره شد.")).toBeVisible();

  await login(page, clinician);
  await page.goto(referralUrl);
  await page.getByRole("link", { name: "رفتن به دوره‌ی درمان" }).click();
  await expect(page).toHaveURL(/\/episodes\//);
  const booking = page.locator("#booking");
  // Legacy DateReg: day / month / year selects. Yesterday's session (already held) can be invoiced.
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US-u-ca-persian-nu-latn", { timeZone: "Asia/Tehran", year: "numeric", month: "2-digit", day: "2-digit" })
      .formatToParts(new Date(Date.now() - 86_400_000))
      .map((x) => [x.type, x.value.replace(/\D/g, "")]),
  );
  await booking.getByRole("combobox", { name: "روز", exact: true }).selectOption(parts.day);
  await booking.getByRole("combobox", { name: "ماه", exact: true }).selectOption(parts.month);
  await booking.getByRole("combobox", { name: "سال", exact: true }).selectOption(parts.year);
  await booking.getByLabel("از ساعت").selectOption("10:00");
  await booking.getByLabel("تا ساعت").selectOption("10:30");
  await booking.locator("label.choice-chip", { hasText: serviceName }).click();
  const fee = booking.locator('input[id^="fee-"]');
  await expect(fee).toHaveValue("850000");
  await expect(fee).toHaveAttribute("readonly", ""); // the center sets fees by default
  await expect(booking.getByText("جمع هزینه‌ها")).toBeVisible();
  await booking.getByRole("button", { name: "ثبت نوبت" }).click();
  await expect(page.getByRole("status").filter({ hasText: "نوبت ثبت شد." })).toBeVisible(); // success toast

  // The session page shows that day's invoice: services, fee of each and total.
  await page.reload();
  await page.locator('a[href^="/sessions/"]').filter({ visible: true }).first().click();
  const card = page.locator("#invoice");
  await expect(card.getByRole("heading", { name: /فاکتور جلسه‌ی/ })).toBeVisible();
  await expect(card.getByText(serviceName)).toBeVisible();
  await expect(card.getByText(/جمع هزینه‌ی جلسه‌ی/)).toBeVisible();
  await card.getByRole("button", { name: "صدور فاکتور و ساخت لینک" }).click();
  const link = card.locator('input[aria-label="لینک"]');
  await expect(link).toBeVisible();
  invoiceUrl = await link.inputValue();
  await shot(page, "rf-session-invoice");

  // The owner: no session, the link alone.
  const owner = await browser.newContext({ locale: "fa-IR" });
  const op = await owner.newPage();
  await op.goto(invoiceUrl);
  await expect(op.getByRole("heading", { name: center })).toBeVisible();
  await expect(op.getByText("۸۵۰٬۰۰۰ ریال").first()).toBeVisible();
  await expect(op.getByText("جکی")).toBeVisible();
  const download = op.waitForEvent("download");
  await op.getByRole("button", { name: "ذخیره به‌صورت تصویر" }).click();
  expect((await download).suggestedFilename()).toMatch(/^factor-\d+\.png$/);
  if (process.env.SHOT_DIR) await op.screenshot({ path: `${process.env.SHOT_DIR}/rf-invoice-public.png`, fullPage: true });
  const res = await op.request.get(invoiceUrl);
  expect(res.headers()["referrer-policy"]).toBe("no-referrer");
  expect(res.headers()["x-robots-tag"]).toContain("noindex");
  await owner.close();
});
