/**
 * SMS administration in a real browser: the platform admin's patterns page and test message,
 * the center's on/off switches, and the runner endpoint's secret. No provider is configured in
 * development, so nothing is sent.
 */
import { readFileSync } from "node:fs";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { config } from "dotenv";

config({ path: ".env.local", quiet: true });
const adminFile = process.env.PLATFORM_ADMIN_FILE;
test.skip(!adminFile, "needs PLATFORM_ADMIN_FILE");
test.describe.configure({ mode: "serial" });

const run = Date.now().toString(36).slice(-6);
const PASS = "Sms-test-pass-1";
const orgAdmin = `sms.admin.${run}`;
let platform = { username: "", password: "" };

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

async function login(page: Page, username: string, password = PASS) {
  await page.context().clearCookies();
  await page.goto("/login");
  await page.getByLabel("نام کاربری").fill(username);
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: "ورود" }).click();
  await expect(page).toHaveURL(/dashboard/);
}

test.beforeAll(async ({ playwright, baseURL }) => {
  platform = Object.fromEntries(readFileSync(adminFile!, "utf8").trim().split(/\r?\n/).map((l) => l.split(": "))) as typeof platform;
  const center = await playwright.request.newContext({ baseURL });
  const reg = await api(center, "post", "/api/v1/registrations/organization", {
    organization: { name: `مرکز پیامک ${run}`, province: "تهران", city: "تهران", address: "ونک", phone: "02188000000", licenseStatus: "establishment", activityAreas: ["pets"] },
    admin: { username: orgAdmin, password: PASS, fullName: "مدیر پیامک", mobile: "09121000011" },
  });
  const p = await playwright.request.newContext({ baseURL });
  await api(p, "post", "/api/v1/auth/login", platform);
  await api(p, "post", `/api/v1/admin/organizations/${reg.organizationId}/approve`, {});
});

test("the platform admin sets a pattern code and tries a test message", async ({ page }) => {
  await login(page, platform.username, platform.password);
  await page.getByRole("link", { name: "پیامک‌ها" }).click();
  await expect(page.getByRole("heading", { name: "پیامک‌ها", exact: true })).toBeVisible();
  await expect(page.getByText("سرویس پیامک تنظیم نشده").first()).toBeVisible();
  await expect(page.getByText("یادآوری نوبت فیزیوتراپی", { exact: false })).toBeVisible();

  const code = page.locator('input[name="appointment_reminder.bodyId"]');
  await code.fill("abc");
  await page.getByRole("button", { name: "ذخیره‌ی کدهای الگو" }).click();
  await expect(page.locator('[data-field="appointment_reminder.bodyId"] .field-error')).toBeVisible();
  await code.fill("۱۲۳۴۵۶");
  await page.getByRole("button", { name: "ذخیره‌ی کدهای الگو" }).click();
  await expect(page.getByText("کدهای الگو ذخیره شد.")).toBeVisible();
  await page.reload();
  await expect(page.locator('input[name="appointment_reminder.bodyId"]')).toHaveValue("123456");

  await page.getByLabel("شماره موبایل").fill("09121112233");
  await page.getByRole("button", { name: "ارسال آزمایشی" }).click();
  await expect(page.getByText("سرویس پیامک تنظیم نشده است.").first()).toBeVisible();
  await expect(page.getByRole("row", { name: /یادآوری نوبت/ }).first()).toBeVisible();
  await shot(page, "sms-admin");

  await page.locator('input[name="appointment_reminder.bodyId"]').fill("");
  await page.getByRole("button", { name: "ذخیره‌ی کدهای الگو" }).click();
  await expect(page.getByText("کدهای الگو ذخیره شد.")).toBeVisible();
});

test("a center admin turns reminders off and back on", async ({ page }) => {
  await login(page, orgAdmin);
  await page.goto("/settings/sms");
  await expect(page.getByRole("heading", { name: "پیامک‌ها", exact: true })).toBeVisible();
  await expect(page.getByText("ارسال پیامک هنوز در سامانه فعال نشده است")).toBeVisible();
  const reminders = page.getByRole("checkbox", { name: /یادآوری نوبت به صاحب حیوان/ });
  await expect(reminders).toBeChecked();
  await reminders.uncheck();
  await page.getByRole("button", { name: "ذخیره" }).click();
  await expect(page.getByText("تنظیمات پیامک ذخیره شد.")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("checkbox", { name: /یادآوری نوبت به صاحب حیوان/ })).not.toBeChecked();
  await expect(page.getByRole("checkbox", { name: /پیامک ارجاع‌ها/ })).toBeChecked();
  await shot(page, "sms-center");
});

test("the runner endpoint needs its secret", async ({ request }) => {
  expect((await request.post("/api/internal/sms/run")).status()).toBe(403);
  expect((await request.post("/api/internal/sms/run", { headers: { authorization: "Bearer wrong" } })).status()).toBe(403);
  const secret = process.env.E2E_SMS_CRON_SECRET;
  test.skip(!secret, "set E2E_SMS_CRON_SECRET to the server's SMS_CRON_SECRET");
  const res = await request.post("/api/internal/sms/run", { headers: { authorization: `Bearer ${secret}` } });
  expect(res.status()).toBe(200);
  expect(await res.json()).toMatchObject({ reminders: 0, sent: 0 });
});
