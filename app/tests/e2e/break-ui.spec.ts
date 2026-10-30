/**
 * break-ui: worst realistic data through the real API, captured at the real widths.
 * Dev-only (SHOT_DIR + PLATFORM_ADMIN_FILE); it never runs in production.
 *
 *   SHOT_DIR=... PLATFORM_ADMIN_FILE=... E2E_BASE_URL=... npx playwright test break-ui
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

const dir = process.env.SHOT_DIR;
const adminFile = process.env.PLATFORM_ADMIN_FILE;
test.skip(!dir || !adminFile, "worst-case capture only on request");

const run = Date.now().toString(36).slice(-5);
const PASS = "Break-ui-pass-1";

// Plausible worst cases (real naming patterns), within the schema limits.
const ORG = `بیمارستان تخصصی و فوق تخصصی دامپزشکی و توان‌بخشی حیوانات خانگی دکتر حمیدرضا فتاحیان شعبه‌ی مرکزی ${run}`; // faText(200)
const ADMIN = "سیده فاطمه‌الزهرا حسینی‌نژاد طباطبایی‌فرد"; // faText(200)
const CLIN = "دکتر محمدحسین عبدالرحیم‌زاده اصفهانی‌پور";
const LONG_DX =
  "پارگی کامل رباط صلیبی قدامی پای راست همراه با آسیب منیسک داخلی و استئوآرتریت ثانویه‌ی زانو؛ جراحی TPLO با پلاک قفل‌شونده‌ی ۳٫۵ میلی‌متری و پیگیری لنگش درجه‌ی ۳ از ۵ پس از عمل";
const animals = [
  { name: "شاهزاده کوچولوی خانواده‌ی رحیمی (بابی)", breed: "ژرمن شپرد خط کاری چکسلواکی (دورگه با مالینویز بلژیکی)", owner: "عبدالحسین میرزاآقاسی‌ نیک‌پور اصفهانی", species: "dog" },
  { name: "مو", breed: "", owner: "جو", species: "cat" }, // one-letter-ish names, missing breed
  { name: "Luna", breed: "Maine Coon", owner: "Aleksandra Wiśniewska-Kowalczyk", species: "cat" }, // Latin text in an RTL UI
];

async function api(req: APIRequestContext, method: "get" | "post" | "patch", url: string, data?: unknown) {
  const res = await req[method](url, { data, headers: { origin: test.info().project.use.baseURL! } });
  const body = await res.json();
  if (!res.ok()) throw new Error(`${method} ${url} → ${res.status()} ${JSON.stringify(body)}`);
  return body.data;
}

async function shot(page: Page, name: string) {
  await expect(page.locator(".skeleton")).toHaveCount(0, { timeout: 15_000 });
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(dir!, `${name}.png`), fullPage: true });
}

test("worst-case data at real widths", async ({ page, playwright, baseURL }) => {
  test.setTimeout(180_000);
  const creds = Object.fromEntries(readFileSync(adminFile!, "utf8").trim().split(/\r?\n/).map((l) => l.split(": "))) as {
    username: string;
    password: string;
  };
  const orgAdmin = await playwright.request.newContext({ baseURL });
  const reg = await api(orgAdmin, "post", "/api/v1/registrations/organization", {
    organization: { name: ORG, province: "تهران", city: "تهران", address: "الهیه", phone: "02122003344", licenseStatus: "establishment", activityAreas: ["pets"] },
    admin: { username: `brk.admin.${run}`, password: PASS, fullName: ADMIN, mobile: "09124443322" },
  });
  const platform = await playwright.request.newContext({ baseURL });
  await api(platform, "post", "/api/v1/auth/login", creds);
  await api(platform, "post", `/api/v1/admin/organizations/${reg.organizationId}/approve`, {});
  await api(orgAdmin, "post", "/api/v1/auth/active-organization", { organizationId: reg.organizationId });
  const clin = await playwright.request.newContext({ baseURL });
  const c = await api(clin, "post", "/api/v1/registrations/clinician", {
    account: { username: `brk.dr.${run}`, password: PASS, fullName: CLIN, mobile: "09357778899" },
    profile: { degreeCode: "specialist", activityAreas: ["pets"] },
    organizationId: reg.organizationId,
  });
  await api(orgAdmin, "post", `/api/v1/memberships/${c.membershipId}/approve`, { roleCode: "clinician" });
  await api(clin, "post", "/api/v1/auth/login", { username: `brk.dr.${run}`, password: PASS });

  let patientId = "";
  for (const [i, a] of animals.entries()) {
    const p = await api(clin, "post", "/api/v1/patients", {
      patient: { name: a.name, speciesCode: a.species, breed: a.breed || undefined, sexCode: "male" },
      owners: [{ owner: { fullName: a.owner, mobile: `0912${String(7000000 + i * 13 + Number.parseInt(run, 36) % 1000).padStart(7, "0")}` } }],
      confirmNew: true,
    });
    if (i === 0) patientId = p.id;
    const e = await api(clin, "post", `/api/v1/patients/${p.id}/episodes`, {
      primaryTrack: ["orthopedics", "neurology", "combined"][i],
      diagnosisText: i === 0 ? LONG_DX : "ضعف",
      startDate: "2026-10-12",
      affectedLimbs: ["RH"],
    });
    const today = new Date().toISOString().slice(0, 10);
    await api(clin, "post", `/api/v1/episodes/${e.id}/sessions`, { date: today, startTime: `${10 + i}:00`, endTime: `${10 + i}:30`, therapistId: c.userId });
  }

  const login = async (u: string) => {
    await page.goto("/login");
    await page.getByLabel("نام کاربری").fill(u);
    await page.locator('input[name="password"]').fill(PASS);
    await page.getByRole("button", { name: "ورود" }).click();
    await expect(page).toHaveURL(/dashboard/);
  };

  for (const [w, tag] of [
    [1366, "desk"],
    [683, "zoom200"],
    [320, "w320"],
  ] as const) {
    await page.context().clearCookies();
    await page.setViewportSize({ width: w, height: 900 });
    await login(`brk.dr.${run}`);
    await shot(page, `brk-${tag}-dashboard`);
    await page.goto("/episodes");
    await shot(page, `brk-${tag}-episodes`);
    await page.goto(`/patients/${patientId}`);
    await shot(page, `brk-${tag}-patient`);
    await page.goto("/patients");
    await shot(page, `brk-${tag}-patients`);
    if (w < 1024) {
      await page.getByRole("button", { name: "منو" }).click();
      await page.waitForTimeout(400);
      await page.screenshot({ path: path.join(dir!, `brk-${tag}-drawer.png`) });
    }
  }
});
