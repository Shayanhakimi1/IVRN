/**
 * Visual review: captures every main page (desktop + mobile) into SHOT_DIR.
 * Skipped unless SHOT_DIR and PLATFORM_ADMIN_FILE are set. Creates its own demo data.
 *
 *   SHOT_DIR=... PLATFORM_ADMIN_FILE=... E2E_BASE_URL=... npx playwright test visual
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

const dir = process.env.SHOT_DIR;
const adminFile = process.env.PLATFORM_ADMIN_FILE;
test.skip(!dir || !adminFile, "visual capture only on request");

const run = Date.now().toString(36).slice(-5);
const PASS = "Visual-check-pass-1";

async function api(req: APIRequestContext, method: "get" | "post" | "patch", url: string, data?: unknown) {
  const res = await req[method](url, { data, headers: { origin: test.info().project.use.baseURL! } });
  const body = await res.json();
  if (!res.ok()) throw new Error(`${method} ${url} → ${res.status()} ${JSON.stringify(body)}`);
  return body.data;
}

async function login(page: Page, username: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("نام کاربری").fill(username);
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: "ورود" }).click();
  await expect(page).toHaveURL(/dashboard/);
}

/** Waits until streamed content replaced every skeleton, then captures the full page. */
async function shot(page: Page, name: string) {
  await expect(page.locator(".skeleton")).toHaveCount(0, { timeout: 15_000 });
  await page.waitForTimeout(450);
  await page.screenshot({ path: path.join(dir!, `${name}.png`), fullPage: true });
}

test("capture pages", async ({ page, playwright, baseURL }) => {
  test.setTimeout(180_000);
  const creds = Object.fromEntries(
    readFileSync(adminFile!, "utf8").trim().split(/\r?\n/).map((l) => l.split(": ")),
  ) as { username: string; password: string };

  // --- demo data through the public API ---------------------------------------------
  const orgAdmin = await playwright.request.newContext({ baseURL });
  const reg = await api(orgAdmin, "post", "/api/v1/registrations/organization", {
    organization: {
      name: `بیمارستان دامپزشکی آرین ${run}`,
      province: "تهران",
      city: "تهران",
      address: "خیابان ولیعصر",
      phone: "02188776655",
      licenseStatus: "establishment",
      activityAreas: ["pets"],
    },
    admin: { username: `vis.admin.${run}`, password: PASS, fullName: "نسرین افشار", mobile: "09127654321" },
  });
  const platform = await playwright.request.newContext({ baseURL });
  await api(platform, "post", "/api/v1/auth/login", creds);
  await api(platform, "post", `/api/v1/admin/organizations/${reg.organizationId}/approve`, {});
  await api(orgAdmin, "post", "/api/v1/auth/active-organization", { organizationId: reg.organizationId });

  const clin = await playwright.request.newContext({ baseURL });
  const c = await api(clin, "post", "/api/v1/registrations/clinician", {
    account: { username: `vis.dr.${run}`, password: PASS, fullName: "دکتر کاوه رستمی", mobile: "09351112233" },
    profile: { degreeCode: "specialist", activityAreas: ["pets"] },
    organizationId: reg.organizationId,
  });
  await api(orgAdmin, "post", `/api/v1/memberships/${c.membershipId}/approve`, { roleCode: "clinician" });
  // A second applicant stays pending so the members page and banner have something to show.
  const pendingClin = await playwright.request.newContext({ baseURL });
  await api(pendingClin, "post", "/api/v1/registrations/clinician", {
    account: { username: `vis.new.${run}`, password: PASS, fullName: "سارا مقدم", mobile: "09361234567" },
    profile: { degreeCode: "dvm", activityAreas: ["pets"], vetCouncilNumber: "12873" },
    organizationId: reg.organizationId,
  });
  await api(clin, "post", "/api/v1/auth/login", { username: `vis.dr.${run}`, password: PASS });

  const animals = [
    { name: "پاپی", speciesCode: "dog", breed: "ژرمن شپرد", track: "orthopedics", dx: "پارگی رباط صلیبی قدامی پای راست؛ جراحی TPLO", limbs: ["RH"] },
    { name: "ملوس", speciesCode: "cat", breed: "پرشین", track: "neurology", dx: "دیسک بین‌مهره‌ای T13-L1 پس از همی‌لامینکتومی", limbs: ["LH", "RH"] },
    { name: "راکی", speciesCode: "dog", breed: "گلدن رتریور", track: "weight_management", dx: "چاقی (BCS ۸ از ۹) با استئوآرتریت آرنج", limbs: ["LF", "RF"] },
  ];
  let episodeId = "";
  let patientId = "";
  for (const [i, a] of animals.entries()) {
    const p = await api(clin, "post", "/api/v1/patients", {
      patient: { name: a.name, speciesCode: a.speciesCode, breed: a.breed, sexCode: i % 2 ? "female" : "male" },
      owners: [{ owner: { fullName: ["علی محمدی", "زهرا کریمی", "حمید نوری"][i], mobile: `0912${run.length}00${i}${run.slice(0, 4).replace(/\D/g, "1").padEnd(4, "7")}`.slice(0, 11) } }],
      confirmNew: true,
    });
    const e = await api(clin, "post", `/api/v1/patients/${p.id}/episodes`, {
      primaryTrack: a.track,
      diagnosisText: a.dx,
      startDate: `2026-10-${String(10 + i * 2).padStart(2, "0")}`,
      affectedLimbs: a.limbs,
      surgeryDate: i === 0 ? "2026-10-02" : undefined,
      surgeryDescription: i === 0 ? "استئوتومی سطح تیبیا (TPLO) با پلاک قفل‌شونده." : undefined,
      historyText: "لنگش ناگهانی پس از دویدن در پارک؛ بدون سابقه بیماری قبلی.",
    });
    if (i === 0) episodeId = e.id;
    if (i === 0) patientId = p.id;
    for (const [k, back] of [3, 2, 1, 0].entries()) {
      const d = new Date(Date.now() - back * 86_400_000).toISOString().slice(0, 10);
      const slot = `${String(9 + i * 2 + (k % 2)).padStart(2, "0")}:00`;
      const end = `${String(9 + i * 2 + (k % 2)).padStart(2, "0")}:45`;
      const s = await api(clin, "post", `/api/v1/episodes/${e.id}/sessions`, { date: d, startTime: slot, endTime: end, therapistId: c.userId });
      if (back > 0 && k !== 1) await api(clin, "patch", `/api/v1/sessions/${s.id}`, { markCompleted: true, toleranceCode: "good" });
    }
  }

  // --- public pages ------------------------------------------------------------------
  await page.setViewportSize({ width: 1366, height: 860 });
  await page.goto("/");
  await page.waitForTimeout(1800);
  await shot(page, "01-home");
  await page.goto("/login");
  await shot(page, "02-login");
  await page.goto("/register");
  await shot(page, "03-register-choice");
  await page.goto("/register/organization");
  await page.getByLabel("نام مرکز").fill("کلینیک نمونه");
  await page.getByLabel("موبایل").fill("123");
  await page.getByRole("button", { name: "ثبت مرکز" }).click();
  await expect(page.locator(".field-error").first()).toBeVisible();
  await page.waitForTimeout(600);
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(page, "04-register-org-errors");

  // --- clinician ------------------------------------------------------------------------
  await login(page, `vis.dr.${run}`, PASS);
  await page.waitForTimeout(500);
  await shot(page, "05-dashboard-clinician");
  await page.goto("/patients");
  await shot(page, "06-patients");
  await page.goto(`/episodes/${episodeId}`);
  await shot(page, "07-episode");
  await page.goto("/patients/new");
  await shot(page, "08-patient-new");
  await page.goto(`/patients/${patientId}`);
  await shot(page, "08c-patient-detail");
  await page.goto(`/patients/${patientId}?tab=sessions`);
  await shot(page, "08d-patient-sessions");
  await page.goto(`/patients/${patientId}/edit`);
  await shot(page, "08e-patient-edit");
  await page.goto("/episodes");
  await shot(page, "08f-episodes");
  await page.goto("/sessions");
  await shot(page, "08g-sessions");
  await page.goto("/clinical/modalities");
  await shot(page, "08h-modalities");
  await page.goto("/settings/account");
  await shot(page, "08b-settings-account");

  // --- org admin --------------------------------------------------------------------
  await page.context().clearCookies();
  await login(page, `vis.admin.${run}`, PASS);
  await shot(page, "09-dashboard-org-admin");
  await page.goto("/settings/members");
  await shot(page, "10-members");
  await page.goto("/settings/organization");
  await shot(page, "10b-settings-organization");
  await page.goto("/settings/facilities");
  await shot(page, "10c-settings-facilities");
  await page.goto("/settings/roles");
  await shot(page, "10d-roles");
  await page.goto("/audit");
  await shot(page, "10e-audit");

  // --- platform admin ---------------------------------------------------------------
  await page.context().clearCookies();
  await login(page, creds.username, creds.password);
  await shot(page, "11-dashboard-platform");
  await page.goto("/admin/organizations?status=approved");
  await shot(page, "12-admin-orgs");

  // --- mobile -----------------------------------------------------------------------
  await page.context().clearCookies();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.waitForTimeout(1800);
  await shot(page, "13-home-mobile");
  await login(page, `vis.dr.${run}`, PASS);
  await shot(page, "14-dashboard-mobile");
  await page.getByRole("button", { name: "منو" }).click();
  await expect(page.getByRole("link", { name: "پرونده بیماران" })).toBeVisible();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(dir!, "15-drawer-mobile.png") });
  await page.getByRole("link", { name: "پرونده بیماران" }).click();
  await expect(page).toHaveURL(/patients/);
  await shot(page, "16-patients-mobile");
});
