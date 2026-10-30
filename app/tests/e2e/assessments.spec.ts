/**
 * P3 in a real browser (QA_ACCEPTANCE_FA AC-03/04/05/10/11): approve a seeded measure, build
 * and publish a form with a visibility rule, then draft → finalize → amend an assessment.
 */
import { readFileSync } from "node:fs";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

const adminFile = process.env.PLATFORM_ADMIN_FILE;
test.skip(!adminFile, "needs PLATFORM_ADMIN_FILE");
test.describe.configure({ mode: "serial" });

const run = Date.now().toString(36).slice(-6);
const PASS = "Assess-test-pass-1";
const admin = `as.admin.${run}`;
const clinician = `as.dr.${run}`;
let episodeId = "";

async function api(req: APIRequestContext, method: "get" | "post", url: string, data?: unknown) {
  const res = await req[method](url, { data, headers: { origin: test.info().project.use.baseURL! } });
  const body = await res.json();
  if (!res.ok()) throw new Error(`${method} ${url} → ${res.status()} ${JSON.stringify(body)}`);
  return body.data;
}

/** Optional full-page capture for visual review (SHOT_DIR). */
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
    organization: { name: `کلینیک ارزیابی ${run}`, province: "فارس", city: "شیراز", address: "معالی‌آباد", phone: "07136200000", licenseStatus: "establishment", activityAreas: ["pets"] },
    admin: { username: admin, password: PASS, fullName: "مدیر ارزیابی", mobile: "09170000001" },
  });
  const platform = await playwright.request.newContext({ baseURL });
  await api(platform, "post", "/api/v1/auth/login", creds);
  await api(platform, "post", `/api/v1/admin/organizations/${reg.organizationId}/approve`, {});
  await api(orgAdmin, "post", "/api/v1/auth/active-organization", { organizationId: reg.organizationId });
  const clin = await playwright.request.newContext({ baseURL });
  const c = await api(clin, "post", "/api/v1/registrations/clinician", {
    account: { username: clinician, password: PASS, fullName: "دکتر نگار امینی", mobile: "09170000002" },
    profile: { activityAreas: ["pets"] },
    organizationId: reg.organizationId,
  });
  await api(orgAdmin, "post", `/api/v1/memberships/${c.membershipId}/approve`, { roleCode: "clinician" });
  await api(clin, "post", "/api/v1/auth/login", { username: clinician, password: PASS });
  const p = await api(clin, "post", "/api/v1/patients", {
    patient: { name: "رکس", speciesCode: "dog", sexCode: "male" },
    owners: [{ owner: { fullName: "صاحب رکس", mobile: "09170000003" } }],
  });
  episodeId = (await api(clin, "post", `/api/v1/patients/${p.id}/episodes`, { primaryTrack: "orthopedics", diagnosisText: "پارگی رباط صلیبی", startDate: "2026-10-01" })).id;
});

test("admin approves a seeded measure and publishes a form with a visibility rule", async ({ page }) => {
  await login(page, admin);
  await page.goto("/clinical/measures");
  await expect(page.getByText(/معیار پایه منتظر بررسی مسئول بالینی است/)).toBeVisible();
  await shot(page, "p3-measures");
  await page.getByRole("link", { name: "وزن بدن" }).click();
  await page.getByRole("button", { name: "برداشتن برای مرکز (پیش‌نویس)" }).click();
  await expect(page.getByRole("button", { name: "انتشار معیار" })).toBeVisible();
  await page.getByRole("button", { name: "انتشار معیار" }).click();
  await expect(page.locator('[data-field="confirm"] .field-error')).toBeVisible(); // explicit confirmation required
  await page.locator('[data-field="confirm"] label').click();
  await page.getByRole("button", { name: "انتشار معیار" }).click();
  await expect(page.getByText(/منتشرشده در/)).toBeVisible();

  await page.goto("/form-templates");
  await page.getByLabel("نام فرم").fill("ارزیابی ارتوپدی پایه");
  await page.getByLabel("مسیر بالینی").selectOption("orthopedics");
  await page.getByRole("button", { name: "ساخت فرم و نسخه‌ی پیش‌نویس ۱" }).click();
  await expect(page.getByRole("heading", { name: /ارزیابی ارتوپدی پایه/ })).toBeVisible();

  const newField = () => page.locator("form").filter({ has: page.getByRole("button", { name: "افزودن فیلد" }) });
  const fa = (n: number) => n.toLocaleString("fa-IR");
  let count = 0;
  const add = async (fill: (f: ReturnType<typeof newField>) => Promise<void>) => {
    const f = newField();
    await fill(f);
    await f.getByRole("button", { name: "افزودن فیلد" }).click();
    count += 1;
    // The field list itself is the proof (a success message may linger from the previous add).
    await expect(page.getByRole("heading", { name: `فیلدها (${fa(count)})` })).toBeVisible();
  };
  await add(async (f) => {
    await f.getByLabel("کلید پایدار").fill("weight");
    await f.getByLabel("عنوان فارسی").fill("وزن");
    await f.getByLabel("نوع داده").selectOption("measurement");
    const value = await f.locator('select[name="measureDefinitionId"] option', { hasText: "body_weight" }).first().getAttribute("value");
    await f.locator('select[name="measureDefinitionId"]').selectOption(value!);
    await f.getByLabel("الزامی بودن").selectOption("always");
  });
  await add(async (f) => {
    await f.getByLabel("کلید پایدار").fill("pain_present");
    await f.getByLabel("عنوان فارسی").fill("درد دارد؟");
    await f.getByLabel("نوع داده").selectOption("single_select");
    await f.getByLabel("کد گزینه 1").fill("yes");
    await f.getByLabel("متن گزینه 1").fill("بله");
    await f.getByLabel("کد گزینه 2").fill("no");
    await f.getByLabel("متن گزینه 2").fill("خیر");
    await f.getByLabel("الزامی بودن").selectOption("always");
  });
  await add(async (f) => {
    await f.getByLabel("کلید پایدار").fill("pain_notes");
    await f.getByLabel("عنوان فارسی").fill("شرح درد");
    await f.getByLabel("فیلد شرط").first().selectOption("pain_present");
    await f.getByLabel("عملگر شرط").first().selectOption("eq");
    await f.getByLabel("مقدار شرط").first().fill("yes");
    await f.getByLabel("الزامی بودن").selectOption("always");
    await f.getByLabel("مثال داخل فیلد").fill("مثلاً: درد در لمس زانوی راست، بیشتر در اکستنشن");
  });
  await shot(page, "p3-builder");
  await page.locator('[data-field="confirm"] label').click();
  await page.getByRole("button", { name: "انتشار این نسخه" }).click();
  await expect(page.getByText("نسخه منتشر شد")).toBeVisible();
  // The preview renders the frozen form; the conditional field starts hidden.
  await expect(page.locator('textarea[name="a.pain_notes"]')).toBeHidden();
  await expect(page.locator('select[name="a.pain_present"]')).toBeVisible();
});

test("clinician drafts, finalizes with a conditional required field, then amends with a reason", async ({ page }) => {
  await login(page, clinician);
  await page.goto(`/episodes/${episodeId}`);
  await page.getByRole("link", { name: "ارزیابی جدید" }).click();
  await page.getByRole("radio", { name: /^ارزیابی ارتوپدی پایه/ }).check(); // the form built above
  await page.getByLabel("نوع ارزیابی").selectOption("initial");
  await page.getByRole("button", { name: "شروع ارزیابی (پیش‌نویس)" }).click();
  await expect(page.getByText("پیش‌نویس", { exact: true }).first()).toBeVisible();

  await expect(page.locator('textarea[name="a.pain_notes"]')).toBeHidden();
  await page.locator('input[name="a.weight"]').fill("200"); // above the measure's range
  await page.locator('select[name="a.pain_present"]').selectOption("yes");
  await expect(page.locator('textarea[name="a.pain_notes"]')).toBeVisible(); // visibility rule runs live
  // Guidance inside the form: the measure's method and the field's example.
  await expect(page.locator('[data-field="answers.weight"]').getByText(/با یک ترازوی ثابت/)).toBeVisible();
  await expect(page.locator('textarea[name="a.pain_notes"]')).toHaveAttribute("placeholder", "مثلاً: درد در لمس زانوی راست، بیشتر در اکستنشن");
  await shot(page, "p3-assessment-guides");
  await page.getByRole("button", { name: "ذخیره پیش‌نویس" }).click();
  await expect(page.locator('[data-field="answers.weight"] .field-error')).toBeVisible();
  await shot(page, "p3-assessment-draft-error");
  await expect(page.locator('select[name="a.pain_present"]')).toHaveValue("yes"); // nothing was cleared

  await page.locator('input[name="a.weight"]').fill("24.5");
  await page.getByRole("button", { name: "ذخیره پیش‌نویس" }).click();
  await expect(page.getByText(/پیش‌نویس ذخیره شد/)).toBeVisible();

  await page.locator('[data-field="confirm"] label').click();
  await page.getByRole("button", { name: "نهایی‌سازی ارزیابی" }).click();
  await expect(page.locator('[data-field="answers.pain_notes"] .field-error')).toBeVisible(); // required once visible
  await page.locator('textarea[name="a.pain_notes"]').fill("درد در لمس زانوی راست");
  await page.locator('[data-field="confirm"] input').check({ force: true });
  await page.getByRole("button", { name: "نهایی‌سازی ارزیابی" }).click();
  await expect(page.getByText("ارزیابی نهایی شد")).toBeVisible();
  await expect(page.getByText("۲۴٫۵")).toBeVisible();

  await page.getByRole("link", { name: "ثبت اصلاحیه" }).click();
  await page.getByLabel("دلیل اصلاح").fill("ترازو کالیبره نبود");
  await page.locator('input[name="a.weight"]').fill("25.1");
  await page.getByRole("button", { name: "ثبت اصلاحیه" }).click();
  await expect(page.getByText("اصلاحیه ثبت شد")).toBeVisible();
  const history = page.locator("li").filter({ hasText: "ترازو کالیبره نبود" });
  await expect(history.getByText("۲۴٫۵")).toBeVisible(); // the original value is kept
  await expect(history.getByText("۲۵٫۱")).toBeVisible();
  await shot(page, "p3-assessment-amended");
  await page.goto(`/episodes/${episodeId}`);
  await shot(page, "p3-episode");
  await page.goto("/assessments");
  await shot(page, "p3-assessments");
});

test("the ready orthopedic form: installed for the center, common + track sections, gait-dependent scales, guides, goals and steps", async ({ page }) => {
  // Nothing to import or publish: the ready forms are installed for every center.
  await login(page, clinician);
  await page.goto(`/assessments/new?episodeId=${episodeId}`);
  await expect(page.getByRole("list", { name: "مراحل ثبت ارزیابی" })).toBeVisible();
  await page.getByRole("radio", { name: /^ارزیابی ارتوپدی ارتوپدی/ }).check(); // the ready form, not «… پایه»
  await shot(page, "p6-assessment-new");
  await page.getByRole("button", { name: "شروع ارزیابی (پیش‌نویس)" }).click();
  await expect(page.getByText(/فرم: ارزیابی ارتوپدی · نسخه‌ی منتشرشده/)).toBeVisible();

  // The common section opens together with the track (AC-03); a section index for the long form.
  const index = page.getByRole("navigation", { name: "بخش‌های فرم" });
  await expect(index.getByRole("link", { name: /شاخص‌های مشترک بیمار/ })).toBeVisible();
  await expect(index.getByRole("link", { name: /ضایعه، لنگش و تحمل وزن/ })).toBeVisible();
  // BCS shows what each score means; lameness is recorded per Stance / Walk / Trot.
  await expect(page.getByText(/^ایده‌آل: دنده‌ها بدون پوشش چربی اضافه/)).toBeVisible();
  const lameness = page.locator('[data-field^="answers.lameness"]');
  await expect(lameness).toHaveCount(3);
  // Weight bearing: the measured percentage and its method appear only when chosen.
  await expect(page.locator('input[name="a.weight_bearing_pct"]')).toBeHidden();
  await page.locator('select[name="a.weight_bearing"]').selectOption("instrument");
  await expect(page.locator('input[name="a.weight_bearing_pct"]')).toBeVisible();
  await expect(page.locator('textarea[name="a.weight_bearing_method"]')).toHaveAttribute("placeholder", /صفحه‌ی نیرو/);
  // The approved prototype's common tab: assessor, pain 0–10 as buttons, MCS wording.
  await expect(page.locator('select[name="a.assessor"]')).toBeVisible();
  await page.locator('select[name="a.pain_instrument"]').selectOption("internal_nrs");
  await expect(page.getByRole("radio", { name: "۱۰" })).toBeVisible();
  await expect(page.getByText("3 — طبیعی")).toBeVisible();
  // Goals of the episode inside the assessment (step ۳), with suggestions for the track.
  await expect(page.getByRole("heading", { name: "اهداف درمانی" })).toBeVisible();
  await page.getByText("＋ افزودن هدف").click();
  await page.getByRole("button", { name: "افزایش درصد تحمل وزن" }).click();
  await expect(page.locator("#goal-measure")).toHaveValue(/.+/);
  await page.getByLabel(/^مقدار هدف/).fill("75");
  await page.getByRole("button", { name: "ثبت هدف" }).click();
  await expect(page.getByRole("rowheader", { name: /درصد تحمل وزن اندام هدف/ })).toBeVisible();
  await shot(page, "p6-assessment-ortho");

  // Finalize with a measured value: «روند بهبود» draws it with the goal line of the same measure.
  await page.locator('label.choice-chip:has(input[name="a.ortho_region[]"][value="stifle"])').click();
  await page.locator('select[name="a.weight_bearing"]').selectOption("instrument");
  await page.locator('input[name="a.weight_bearing_pct"]').fill("40");
  await page.locator('textarea[name="a.weight_bearing_method"]').fill("صفحه‌ی نیرو");
  await page.locator('[data-field="confirm"] input').check({ force: true });
  await page.getByRole("button", { name: "نهایی‌سازی ارزیابی" }).click();
  await expect(page.getByText("ارزیابی نهایی شد")).toBeVisible();
  await page.goto(`/episodes/${episodeId}#progress`);
  const progress = page.locator("#progress");
  await expect(progress.getByRole("heading", { name: "درصد تحمل وزن اندام هدف" })).toBeVisible();
  await expect(progress.getByRole("img", { name: /روند درصد تحمل وزن اندام هدف/ })).toBeVisible();
  await expect(progress.getByText(/هدف ۷۵/).first()).toBeVisible();
  await progress.scrollIntoViewIfNeeded();
  if (process.env.SHOT_DIR) await progress.screenshot({ path: `${process.env.SHOT_DIR}/p6-progress-goal.png` });
});
