/**
 * Form behavior in a real browser: after a failed submit every entered value stays,
 * and each error appears only under its own field.
 */
import { expect, test, type Page } from "@playwright/test";

const run = Date.now().toString(36);

async function fillOrganizationForm(page: Page, overrides: Record<string, string> = {}) {
  const v = {
    name: `کلینیک آزمون ${run}`,
    founder: "دکتر سهرابی",
    province: "اصفهان",
    city: "اصفهان",
    phone: "03132223344",
    founded: "1398/04/12",
    address: "خیابان چهارباغ، کوچه ۱۲",
    fullName: "مریم سهرابی",
    mobile: "09131234567",
    username: `e2e.org.${run}`,
    password: "Long-enough-pass-1",
    repeat: "Long-enough-pass-1",
    ...overrides,
  };
  await page.getByLabel("نام مرکز").fill(v.name);
  await page.getByLabel("مؤسس مرکز").fill(v.founder);
  await page.getByLabel("استان").fill(v.province);
  await page.getByLabel("شهر").fill(v.city);
  await page.getByLabel("تلفن").fill(v.phone);
  await page.getByLabel("تاریخ تأسیس").fill(v.founded);
  await page.getByLabel("وضعیت پروانه").selectOption("partner");
  await page.locator("label.choice-chip", { hasText: "حیوانات خانگی" }).click();
  await page.getByLabel("آدرس").fill(v.address);
  await page.getByLabel("نام و نام خانوادگی").fill(v.fullName);
  await page.getByLabel("موبایل").fill(v.mobile);
  await page.getByLabel("نام کاربری").fill(v.username);
  await page.locator('input[name="account.password"]').fill(v.password);
  await page.getByLabel("تکرار رمز عبور").fill(v.repeat);
  return v;
}

test("organization form keeps every value and flags only the wrong fields", async ({ page }) => {
  await page.goto("/register/organization");
  const v = await fillOrganizationForm(page, { mobile: "123", repeat: "something-else-1" });
  await page.getByRole("button", { name: "ثبت مرکز" }).click();

  // Exactly the two wrong fields show errors.
  await expect(page.locator(".field-error")).toHaveCount(2);
  await expect(page.locator('[data-field="account.mobile"] .field-error')).toContainText("۰۹");
  await expect(page.locator('[data-field="passwordRepeat"] .field-error')).toBeVisible();
  // The result is a red toast that counts the fields; each error itself stays under its field.
  await expect(page.getByRole("alert").filter({ hasText: "۲ مورد از فرم را اصلاح کنید." })).toBeVisible();

  // Everything else is still there.
  await expect(page.getByLabel("نام مرکز")).toHaveValue(v.name);
  await expect(page.getByLabel("مؤسس مرکز")).toHaveValue(v.founder);
  await expect(page.getByLabel("تاریخ تأسیس")).toHaveValue(v.founded);
  await expect(page.getByLabel("وضعیت پروانه")).toHaveValue("partner");
  await expect(page.locator('input[value="pets"]')).toBeChecked();
  await expect(page.getByLabel("آدرس")).toHaveValue(v.address);
  await expect(page.getByLabel("نام کاربری")).toHaveValue(v.username);
  await expect(page.locator('input[name="account.password"]')).toHaveValue(v.password);

  // Focus moves to the first wrong field; editing it clears only its error.
  await expect(page.getByLabel("موبایل")).toBeFocused();
  await page.getByLabel("موبایل").fill("09131234567");
  await expect(page.locator(".field-error")).toHaveCount(1);

  // Fix the last one and submit: the account is created and lands on the dashboard.
  await page.getByLabel("تکرار رمز عبور").fill(v.password);
  await page.getByRole("button", { name: "ثبت مرکز" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByText("در انتظار تأیید است")).toBeVisible();
});

test("a taken username is reported under the username field", async ({ page }) => {
  await page.goto("/register/organization");
  await fillOrganizationForm(page, { username: "platform.admin", name: `کلینیک دوم ${run}` });
  await page.getByRole("button", { name: "ثبت مرکز" }).click();
  await expect(page.locator('[data-field="account.username"] .field-error')).toContainText("قبلاً ثبت شده");
  await expect(page.locator(".field-error")).toHaveCount(1);
  await expect(page.getByLabel("نام مرکز")).toHaveValue(`کلینیک دوم ${run}`);
});

test("required fields left empty are flagged individually, in Persian", async ({ page }) => {
  await page.goto("/register/clinician");
  await page.getByLabel("نام و نام خانوادگی").fill("رضا کاظمی");
  await page.getByRole("button", { name: "ثبت‌نام" }).click();
  await expect(page.locator('[data-field="account.mobile"] .field-error')).toBeVisible();
  await expect(page.locator('[data-field="account.username"] .field-error')).toContainText("الزامی");
  await expect(page.locator('[data-field="account.fullName"] .field-error')).toHaveCount(0);
  await expect(page.getByLabel("نام و نام خانوادگی")).toHaveValue("رضا کاظمی");
});

test("wrong login keeps the username and shows one message", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("نام کاربری").fill("someone");
  await page.getByLabel("رمز عبور").fill("wrong-password");
  await page.getByRole("button", { name: "ورود" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "اشتباه" })).toBeVisible(); // a toast, no field to attach it to
  await expect(page.getByLabel("نام کاربری")).toHaveValue("someone");
});
