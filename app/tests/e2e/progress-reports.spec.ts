/**
 * «روند بهبود» and «گزارش‌ها» in a real browser. The center, patient, episode and sessions are
 * created through the API; the measurements and a goal are written straight to the database
 * (the assessment flow that normally produces them has its own e2e test).
 */
import { readFileSync } from "node:fs";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { config } from "dotenv";
import { Client } from "pg";

config({ path: ".env.local", quiet: true });
const adminFile = process.env.PLATFORM_ADMIN_FILE;
test.skip(!adminFile || !process.env.DATABASE_MIGRATOR_URL, "needs PLATFORM_ADMIN_FILE and the dev database");
test.describe.configure({ mode: "serial" });

const run = Date.now().toString(36).slice(-6);
const PASS = "Progress-test-pass-1";
const admin = `pg.admin.${run}`;
const clinician = `pg.dr.${run}`;
let episodeId = "";

async function api(req: APIRequestContext, method: "get" | "post" | "put", url: string, data?: unknown) {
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

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

test.beforeAll(async ({ playwright, baseURL }) => {
  const creds = Object.fromEntries(readFileSync(adminFile!, "utf8").trim().split(/\r?\n/).map((l) => l.split(": "))) as { username: string; password: string };
  const orgAdmin = await playwright.request.newContext({ baseURL });
  const reg = await api(orgAdmin, "post", "/api/v1/registrations/organization", {
    organization: { name: `مرکز روند ${run}`, province: "تهران", city: "تهران", address: "ونک", phone: "02188000000", licenseStatus: "establishment", activityAreas: ["pets"] },
    admin: { username: admin, password: PASS, fullName: "مدیر روند", mobile: "09121000001" },
  });
  const platform = await playwright.request.newContext({ baseURL });
  await api(platform, "post", "/api/v1/auth/login", creds);
  await api(platform, "post", `/api/v1/admin/organizations/${reg.organizationId}/approve`, {});
  await api(orgAdmin, "post", "/api/v1/auth/active-organization", { organizationId: reg.organizationId });
  const clin = await playwright.request.newContext({ baseURL });
  const c = await api(clin, "post", "/api/v1/registrations/clinician", {
    account: { username: clinician, password: PASS, fullName: "دکتر مینا راد", mobile: "09121000002" },
    profile: { activityAreas: ["pets"] },
    organizationId: reg.organizationId,
  });
  await api(orgAdmin, "post", `/api/v1/memberships/${c.membershipId}/approve`, { roleCode: "clinician" });
  await api(clin, "post", "/api/v1/auth/login", { username: clinician, password: PASS });
  const p = await api(clin, "post", "/api/v1/patients", {
    patient: { name: "رکسی", speciesCode: "dog", sexCode: "female" },
    owners: [{ owner: { fullName: "سارا امیری", mobile: "09121000003" } }],
  });
  episodeId = (await api(clin, "post", `/api/v1/patients/${p.id}/episodes`, { primaryTrack: "orthopedics", diagnosisText: "پس از TPLO", startDate: daysAgo(40), responsibleClinicianId: c.userId })).id;
  const sessions = [];
  for (const d of [35, 21, 7]) {
    sessions.push(await api(clin, "post", `/api/v1/episodes/${episodeId}/sessions`, { date: daysAgo(d), startTime: "10:00", endTime: "10:30", therapistId: c.userId }));
  }

  const db = new Client({ connectionString: process.env.DATABASE_MIGRATOR_URL });
  await db.connect();
  try {
    await db.query(`update treatment_sessions set status = 'completed' where id = any($1)`, [sessions.slice(0, 2).map((s) => s.id)]);
    const rom = (await db.query(`select id from clinical_measure_definitions where measure_code = 'joint_rom_flexion' and organization_id is null`)).rows[0].id;
    const insert = (sessionId: string, side: string, value: number, at: string) =>
      db.query(
        `insert into clinical_measurements (organization_id, patient_id, episode_id, session_id, measure_definition_id, value_numeric, unit_code, side_code, measured_at, measured_by)
         select e.organization_id, e.patient_id, e.id, $2, $3, $4, 'deg', $5, $6, $7 from rehabilitation_episodes e where e.id = $1`,
        [episodeId, sessionId, rom, value, side, `${at}T07:00:00Z`, c.userId],
      );
    await insert(sessions[0].id, "right", 88, daysAgo(35));
    await insert(sessions[0].id, "left", 118, daysAgo(35));
    await insert(sessions[1].id, "right", 101, daysAgo(21));
    await insert(sessions[1].id, "left", 120, daysAgo(21));
    await insert(sessions[2].id, "right", 112, daysAgo(7));
    await db.query(
      `insert into clinical_goals (organization_id, episode_id, measure_definition_id, side_code, baseline_value, target_value, target_unit, direction, due_date)
       select organization_id, id, $2, 'right', 88, 125, 'deg', 'higher', $3 from rehabilitation_episodes where id = $1`,
      [episodeId, rom, daysAgo(-20)],
    );
  } finally {
    await db.end();
  }
});

test("the episode shows each side's series, the change from baseline and the goal's progress", async ({ page }) => {
  await login(page, clinician);
  await page.goto(`/episodes/${episodeId}#progress`);
  const card = page.locator("#progress");
  await expect(card.getByRole("heading", { name: "دامنه حرکتی فلکشن مفصل" })).toBeVisible();
  // The seeded ROM measure has no direction of betterment yet (D-01): a change, not «بهبود».
  await expect(card.getByText("تغییر", { exact: true }).first()).toBeVisible();
  await expect(card.getByText("۸۸ درجه ← ۱۱۲ درجه", { exact: true })).toBeVisible(); // under the goal
  await expect(card.getByText("۶۵٪ مسیر")).toBeVisible(); // (112 − 88) / (125 − 88) = 65%
  const chart = card.getByRole("img", { name: /روند دامنه حرکتی فلکشن مفصل/ });
  await chart.hover({ position: { x: 40, y: 80 } });
  await expect(card.getByRole("status")).toBeVisible(); // crosshair readout
  await chart.focus();
  await page.keyboard.press("ArrowRight");
  await expect(card.getByRole("status")).toBeVisible();
  await card.getByText("جدول مقادیر").first().click();
  await expect(card.getByRole("cell", { name: "۱۱۲", exact: true })).toBeVisible();
  await card.scrollIntoViewIfNeeded();
  if (process.env.SHOT_DIR) await card.screenshot({ path: `${process.env.SHOT_DIR}/pg-episode-progress.png` });

  await page.goto("/progress");
  await expect(page.getByRole("link", { name: "رکسی" })).toBeVisible();
  await expect(page.getByText("۰ از ۱ رسیده")).toBeVisible();
  await shot(page, "pg-progress");
});

test("baseline/current/change per side, «جلسه X از Y» and the printable patient summary", async ({ page }) => {
  await login(page, clinician);
  await page.goto(`/episodes/${episodeId}`);
  // Two sessions done out of three booked.
  await expect(page.getByText(/جلسه ۲ از ۳/).first()).toBeVisible();
  const card = page.locator("#progress");
  const right = card.getByRole("row", { name: /^راست/ });
  await expect(right.getByRole("cell", { name: "۸۸ درجه", exact: true })).toBeVisible(); // baseline
  await expect(right.getByRole("cell", { name: "۱۱۲ درجه", exact: true })).toBeVisible(); // current
  await expect(right.getByText("+۲۴ درجه")).toBeVisible(); // change from baseline

  await page.getByRole("link", { name: "گزارش خلاصه بیمار" }).click();
  await expect(page).toHaveURL(new RegExp(`/episodes/${episodeId}/summary$`));
  // The episode page may stay mounted (hidden) behind a client navigation: look inside the report.
  const report = page.getByRole("article");
  await expect(report.getByRole("heading", { name: "گزارش خلاصه بیمار", level: 1 })).toBeVisible();
  await expect(report.getByText("سارا امیری")).toBeVisible();
  const goals = report.locator("section", { has: page.getByRole("heading", { name: "اهداف درمان" }) });
  await expect(goals.getByRole("cell", { name: "۸۸ درجه ← ۱۱۲ درجه" })).toBeVisible();
  await expect(goals.getByText("۶۵٪")).toBeVisible();
  await expect(report.getByRole("img", { name: /روند دامنه حرکتی فلکشن مفصل/ })).toBeVisible();
  await expect(report.getByText("هنوز ارزیابی نهایی‌شده‌ای برای این دوره ثبت نشده است.")).toBeVisible();
  await expect(report.getByRole("button", { name: "چاپ یا PDF" })).toBeVisible();
  // Printed: no sidebar, top bar or print button.
  await page.emulateMedia({ media: "print" });
  await expect(page.locator("#app-sidebar")).toBeHidden();
  await expect(report.getByRole("button", { name: "چاپ یا PDF" })).toBeHidden();
  await expect(report.getByRole("heading", { name: "گزارش خلاصه بیمار", level: 1 })).toBeVisible();
  await shot(page, "pg-summary-print");
  await page.emulateMedia({ media: "screen" });
  await shot(page, "pg-summary");

  await page.goto("/episodes");
  await expect(page.getByRole("row", { name: /رکسی/ }).getByRole("cell", { name: "۲ از ۳" })).toBeVisible();
});

test("the sessions page shows today, the documentation backlog, tolerance and cancellations", async ({ page }) => {
  await login(page, clinician);
  await page.goto("/sessions");
  const kpis = page.getByRole("region", { name: "شاخص‌های جلسات" });
  // Backlog: the session 7 days ago was never recorded; the two performed ones are not finalized.
  await expect(kpis.getByRole("link", { name: /در انتظار ثبت گزارش\s*۳/ })).toBeVisible();
  await expect(kpis.getByText("۱ ثبت‌نشده · ۲ نهایی‌نشده")).toBeVisible();
  await expect(kpis.getByText("تحملی ثبت نشده · ۷ روز اخیر")).toBeVisible();
  const recent = page.locator("#recent");
  await expect(recent.getByRole("heading", { name: "جلسات اخیر" })).toBeVisible();
  await expect(recent.getByText("در این بازه جلسه‌ای نبوده است.")).toBeVisible(); // the last one was 7 days ago
  await recent.getByRole("link", { name: "۳۰ روز اخیر" }).click();
  await expect(page.locator("#recent").getByRole("row", { name: /رکسی/ })).toHaveCount(2); // 21 and 7 days ago
  await expect(page.locator("#recent").getByText("نیازمند ثبت", { exact: true })).toBeVisible();
  await kpis.getByRole("link", { name: /در انتظار ثبت گزارش/ }).click();
  await expect(page.locator("#recent").getByRole("heading", { name: "جلسات در انتظار ثبت گزارش" })).toBeVisible();
  await expect(page.locator("#recent").getByRole("row", { name: /رکسی/ })).toHaveCount(3);
  await expect(page.locator("#recent").getByText("نیازمند نهایی‌سازی")).toHaveCount(2);
  await shot(page, "pg-sessions-activity");
});

test("the center report counts the sessions and shows them per week", async ({ page }) => {
  await login(page, admin);
  await page.goto("/reports?days=90");
  await expect(page.getByRole("heading", { name: "گزارش‌ها و تحلیل" })).toBeVisible();
  await expect(page.getByText("جلسه‌های انجام‌شده").first()).toBeVisible();
  await expect(page.getByText(/حضور ۱۰۰٪/)).toBeVisible();
  const work = page.locator("section", { has: page.getByRole("heading", { name: "کار درمانگران" }) });
  await expect(work.getByRole("cell", { name: "دکتر مینا راد" })).toBeVisible();
  await page.getByRole("img", { name: /^[^:]+: انجام‌شده ۱/ }).first().hover();
  await expect(page.getByRole("status").first()).toBeVisible();
  // «پیامد درمان»: the seeded ROM has no direction of betterment (D-01), so no «بهبود» verdict —
  // only the median change (+24 right, +2 left → +13).
  const outcomes = page.locator("section", { has: page.getByRole("heading", { name: "پیامد درمان" }) });
  const rom = outcomes.getByRole("row", { name: /دامنه حرکتی فلکشن مفصل/ });
  await expect(rom.getByText("این معیار جهت بهبود ندارد")).toBeVisible();
  await expect(rom.getByRole("cell", { name: "+۱۳ درجه" })).toBeVisible();
  // «درآمد جلسه‌ها» comes from completed sessions (paid at the center), not invoices.
  await expect(page.getByRole("heading", { name: "درآمد جلسه‌ها" })).toBeVisible();
  await expect(page.getByText("درآمد این بازه")).toBeVisible();
  await shot(page, "pg-reports");
});

test("the dashboard charts completed sessions and assessments by period", async ({ page }) => {
  await login(page, clinician);
  await page.goto("/dashboard");
  const chart = page.locator("section", { has: page.getByRole("heading", { name: "روند جلسات و ارزیابی‌ها" }) });
  await expect(chart.getByText("کار خود شما · ۲ جلسه‌ی انجام‌شده در ۶ ماه اخیر")).toBeVisible();
  await chart.getByLabel("بازه‌ی نمودار").selectOption("12w");
  await expect(chart.getByText(/۲ جلسه‌ی انجام‌شده در ۱۲ هفته اخیر/)).toBeVisible();
  await chart.getByLabel("بازه‌ی نمودار").selectOption("6m");
  await shot(page, "pg-dashboard");
});
