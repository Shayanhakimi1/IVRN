/**
 * Settings, documents and password reset in a real browser against a running server.
 * Needs PLATFORM_ADMIN_FILE (credentials of the platform admin) to approve the test center.
 */
import { readFileSync } from "node:fs";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

const adminFile = process.env.PLATFORM_ADMIN_FILE;
test.skip(!adminFile, "needs PLATFORM_ADMIN_FILE");

const run = Date.now().toString(36).slice(-6);
const PASS = "Settings-test-pass-1";
let orgAdmin = "";
let clinician = "";

async function api(req: APIRequestContext, method: "get" | "post", url: string, data?: unknown) {
  const res = await req[method](url, { data, headers: { origin: test.info().project.use.baseURL! } });
  const body = await res.json();
  if (!res.ok()) throw new Error(`${method} ${url} → ${res.status()} ${JSON.stringify(body)}`);
  return body.data;
}

async function login(page: Page, username: string, password = PASS) {
  await page.goto("/login");
  await page.getByLabel("نام کاربری").fill(username);
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: "ورود" }).click();
  await expect(page).toHaveURL(/dashboard/);
}

test.beforeAll(async ({ playwright, baseURL }) => {
  const creds = Object.fromEntries(readFileSync(adminFile!, "utf8").trim().split(/\r?\n/).map((l) => l.split(": "))) as {
    username: string;
    password: string;
  };
  orgAdmin = `set.admin.${run}`;
  clinician = `set.dr.${run}`;
  const admin = await playwright.request.newContext({ baseURL });
  const reg = await api(admin, "post", "/api/v1/registrations/organization", {
    organization: { name: `مرکز تنظیمات ${run}`, province: "فارس", city: "شیراز", address: "خیابان زند", phone: "07132221100", licenseStatus: "partner", activityAreas: ["pets", "wildlife"] },
    admin: { username: orgAdmin, password: PASS, fullName: "پریسا نادری", mobile: "09171234567" },
  });
  const platform = await playwright.request.newContext({ baseURL });
  await api(platform, "post", "/api/v1/auth/login", creds);
  await api(platform, "post", `/api/v1/admin/organizations/${reg.organizationId}/approve`, {});
  await api(admin, "post", "/api/v1/auth/active-organization", { organizationId: reg.organizationId });
  const clin = await playwright.request.newContext({ baseURL });
  const c = await api(clin, "post", "/api/v1/registrations/clinician", {
    account: { username: clinician, password: PASS, fullName: "دکتر امید فرهادی", mobile: "09177654321" },
    profile: { activityAreas: ["pets"] },
    organizationId: reg.organizationId,
  });
  await api(admin, "post", `/api/v1/memberships/${c.membershipId}/approve`, { roleCode: "clinician" });
});

test("a clinician uploads a document and opens it through a signed, private link", async ({ page }) => {
  await login(page, clinician);
  await page.goto("/settings/account");

  // A text file disguised as PDF is rejected under the file field; the chosen kind stays.
  await page.getByLabel("نوع مدرک").selectOption("degree");
  await page.locator('input[type="file"]').setInputFiles({ name: "fake.pdf", mimeType: "application/pdf", buffer: Buffer.from("not really a pdf") });
  await page.getByRole("button", { name: "بارگذاری مدرک" }).click();
  await expect(page.locator('[data-field="file"] .field-error')).toContainText("نوع فایل پذیرفته نیست");
  await expect(page.getByLabel("نوع مدرک")).toHaveValue("degree");

  await page.locator('input[type="file"]').setInputFiles({ name: "مدرک.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7\n1 0 obj<<>>endobj\n%%EOF") });
  await page.getByRole("button", { name: "بارگذاری مدرک" }).click();
  await expect(page.getByText("مدرک بارگذاری شد.")).toBeVisible();
  await expect(page.getByText("مدرک.pdf")).toBeVisible();

  const href = await page.getByRole("link", { name: "مشاهده" }).first().getAttribute("href");
  const ok = await page.request.get(href!);
  expect(ok.status()).toBe(200);
  expect(ok.headers()["content-type"]).toBe("application/pdf");
  expect(ok.headers()["content-security-policy"]).toContain("sandbox");
  expect(ok.headers()["cache-control"]).toContain("no-store");
  // A tampered link reveals nothing.
  const tampered = await page.request.get(href!.replace(/s=[^&]+/, "s=forged"));
  expect(tampered.status()).toBe(404);
});

test("a center admin issues a one-time reset link that the clinician uses", async ({ page, browser }) => {
  await login(page, orgAdmin);
  await page.goto("/settings/members");
  const card = page.locator("article", { hasText: "دکتر امید فرهادی" });
  await expect(card.getByText("مدارک")).toBeVisible(); // the uploaded document is visible to the admin
  await card.getByRole("button", { name: "لینک بازنشانی رمز" }).click();
  const link = await card.locator('input[readonly]').inputValue();
  expect(link).toContain("/reset-password/");

  const other = await browser.newPage();
  await other.goto(link);
  await expect(other.getByText("دکتر امید فرهادی")).toBeVisible();
  await other.locator('input[name="newPassword"]').fill("New-clinic-pass-77");
  await other.getByLabel("تکرار رمز جدید").fill("different-pass-0000");
  await other.getByRole("button", { name: "ذخیره رمز و ورود" }).click();
  await expect(other.locator('[data-field="passwordRepeat"] .field-error')).toBeVisible();
  await expect(other.locator('input[name="newPassword"]')).toHaveValue("New-clinic-pass-77");
  await other.getByLabel("تکرار رمز جدید").fill("New-clinic-pass-77");
  await other.getByRole("button", { name: "ذخیره رمز و ورود" }).click();
  await expect(other).toHaveURL(/login\?reset=1/);
  await expect(other.getByText("رمز جدید ذخیره شد")).toBeVisible();
  await login(other, clinician, "New-clinic-pass-77");

  // The link is single use.
  await other.goto(link);
  await expect(other.getByText("لینک معتبر نیست")).toBeVisible();
  await other.close();
});

test("center settings keep values and flag only the wrong field", async ({ page }) => {
  await login(page, orgAdmin);
  await page.goto("/settings/organization");
  await page.getByLabel("وب‌سایت").fill("");
  await page.getByLabel("شهر").fill("مرودشت");
  await page.locator("label.choice-chip", { hasText: "حیوانات خانگی" }).click();
  await page.locator("label.choice-chip", { hasText: "حیات وحش" }).click();
  await page.getByRole("button", { name: "ذخیره تغییرات" }).click();
  await expect(page.locator(".field-error")).toHaveCount(1);
  await expect(page.locator('[data-field="organization.activityAreas"] .field-error')).toBeVisible();
  await expect(page.getByLabel("شهر")).toHaveValue("مرودشت");

  await page.locator("label.choice-chip", { hasText: "حیوانات خانگی" }).click();
  await page.getByRole("button", { name: "ذخیره تغییرات" }).click();
  await expect(page.getByText("مشخصات مرکز ذخیره شد.")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("شهر")).toHaveValue("مرودشت");
});
