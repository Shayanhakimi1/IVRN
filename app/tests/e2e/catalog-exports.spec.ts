/**
 * Service catalog, notifications and exports in a real browser: the admin adds a center service
 * with parameters and hides a shared one; a membership request appears in the bell; an Excel
 * export is created and downloaded through the session only.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

const adminFile = process.env.PLATFORM_ADMIN_FILE;
test.skip(!adminFile, "needs PLATFORM_ADMIN_FILE");
test.describe.configure({ mode: "serial" });

const run = Date.now().toString(36).slice(-6);
const PASS = "Catalog-test-pass-1";
const admin = `ct.admin.${run}`;
let orgId = "";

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
    organization: { name: `کلینیک کاتالوگ ${run}`, province: "اصفهان", city: "اصفهان", address: "چهارباغ", phone: "03132000000", licenseStatus: "establishment", activityAreas: ["pets"] },
    admin: { username: admin, password: PASS, fullName: "مدیر کاتالوگ", mobile: "09130000001" },
  });
  orgId = reg.organizationId;
  const platform = await playwright.request.newContext({ baseURL });
  await api(platform, "post", "/api/v1/auth/login", creds);
  await api(platform, "post", `/api/v1/admin/organizations/${orgId}/approve`, {});
});

test("the admin adds a center service with parameters and hides a shared one", async ({ page }) => {
  await login(page, admin);
  await page.goto("/clinical/modalities");
  const form = page.locator("form", { has: page.getByRole("button", { name: "افزودن خدمت" }) });
  await form.getByLabel("نام خدمت").fill("هیدروتراپی در استخر");
  await form.getByRole("button", { name: "افزودن پارامتر" }).click();
  await form.locator('input[name="parameters.0.labelFa"]').fill("دمای آب");
  await form.locator('input[name="parameters.0.unit"]').fill("°C");
  await form.locator('input[name="parameters.0.min"]').fill("34");
  await form.locator('input[name="parameters.0.max"]').fill("25");
  await form.getByRole("button", { name: "افزودن خدمت" }).click();
  await expect(form.locator('[data-field="parameters.0.max"] .field-error')).toBeVisible(); // max ≤ min
  await form.locator('input[name="parameters.0.min"]').fill("25");
  await form.locator('input[name="parameters.0.max"]').fill("34");
  await form.getByRole("button", { name: "افزودن خدمت" }).click();
  await expect(page.getByRole("heading", { name: "هیدروتراپی در استخر" })).toBeVisible();

  const shared = page.locator("section", { has: page.getByRole("heading", { name: "مگنت تراپی" }) });
  await shared.getByRole("button", { name: "این مرکز ارائه نمی‌دهد" }).click();
  await expect(shared.getByText("ارائه نمی‌شود")).toBeVisible();
  await shot(page, "ct-modalities");

  await page.goto("/settings/prices");
  await expect(page.getByText("هیدروتراپی در استخر")).toBeVisible();
  await expect(page.getByText("مگنت تراپی")).toHaveCount(0);
});

test("a membership request shows in the bell; opening it marks it read", async ({ page, playwright, baseURL }) => {
  const clin = await playwright.request.newContext({ baseURL });
  await api(clin, "post", "/api/v1/registrations/clinician", {
    account: { username: `ct.dr.${run}`, password: PASS, fullName: "دکتر آرش نوری", mobile: "09130000002" },
    profile: { activityAreas: ["pets"] },
    organizationId: orgId,
  });
  await login(page, admin);
  await expect(page.locator("summary[aria-label^='اعلان‌ها،']")).toBeVisible(); // has an unread count
  await page.locator("summary[aria-label^='اعلان‌ها']").click();
  await expect(page.getByRole("button", { name: /درخواست عضویت: دکتر آرش نوری/ })).toBeVisible();
  await shot(page, "ct-bell");
  await page.getByRole("button", { name: /درخواست عضویت: دکتر آرش نوری/ }).click();
  await expect(page).toHaveURL(/\/settings\/members/);
  await page.goto("/notifications?filter=unread");
  await expect(page.getByRole("button", { name: /درخواست عضویت: دکتر آرش نوری/ })).toHaveCount(0);
});

test("an Excel export is created and downloaded through the session only", async ({ page, browser }) => {
  await login(page, admin);
  await page.goto("/exports");
  await page.locator("label", { hasText: "فهرست بیماران" }).first().click();
  await page.getByRole("button", { name: "ساخت خروجی" }).click();
  await expect(page.getByText(/خروجی با .* ردیف ساخته شد/)).toBeVisible();
  await shot(page, "ct-exports");
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "دریافت", exact: true }).first().click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^patients-\d{4}-\d{2}-\d{2}\.xlsx$/);
  if (process.env.SHOT_DIR) writeFileSync(`${process.env.SHOT_DIR}/ct-export.xlsx`, readFileSync((await file.path())!));

  // Without the session the link is useless.
  const href = await page.getByRole("link", { name: "دریافت", exact: true }).first().getAttribute("href");
  const anon = await browser.newContext();
  const res = await anon.request.get(href!);
  expect(res.status()).toBe(401);
  await anon.close();
});
