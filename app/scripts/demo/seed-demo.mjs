/**
 * Test data («داده‌ی تستی») for a walkthrough of the whole app, created through the public API like
 * a real center would: a physiotherapy center with an admin, two therapists and reception, a
 * referring clinic, five patients in different clinical tracks with eight weeks of sessions,
 * finalized assessments and goals (so every progress chart has data), and two referrals.
 *
 *   node scripts/demo/seed-demo.mjs <baseUrl> <platform-admin-file> <state-file>
 *
 * Every name carries «تستی»; the state file lists what was created so remove-demo can delete it.
 * SMS stay off for both test centers (fake owner numbers must never get a message).
 */
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { request } = require("playwright");

const [BASE, ADMIN_FILE, STATE_FILE] = process.argv.slice(2);
if (!BASE || !ADMIN_FILE || !STATE_FILE) throw new Error("usage: seed-demo.mjs <baseUrl> <platform-admin-file> <state-file>");
if (existsSync(STATE_FILE)) throw new Error(`${STATE_FILE} exists: test data was already created (remove it first).`);

const tag = randomBytes(2).toString("hex");
const PASS = `Test-${randomBytes(6).toString("base64url")}`;
const state = { base: BASE, tag, password: PASS, createdAt: new Date().toISOString(), organizations: [], usernames: [], accounts: [] };
const save = () => writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------
const origin = new URL(BASE).origin;
async function client() {
  return request.newContext({ baseURL: BASE, extraHTTPHeaders: { origin }, ignoreHTTPSErrors: false });
}
async function call(ctx, method, url, data) {
  const res = await ctx[method](url, data === undefined ? {} : { data });
  const text = await res.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  if (!res.ok()) {
    const e = new Error(`${method.toUpperCase()} ${url} → ${res.status()} ${JSON.stringify(body?.error ?? body).slice(0, 600)}`);
    e.body = body;
    throw e;
  }
  return body?.data;
}
const get = (c, u) => call(c, "get", u);
const post = (c, u, d = {}) => call(c, "post", u, d);
const patch = (c, u, d) => call(c, "patch", u, d);

// ---------------------------------------------------------------------------
// Dates (Asia/Tehran local)
// ---------------------------------------------------------------------------
const todayIso = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tehran" }).format(new Date());
const addDays = (iso, n) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const TODAY = todayIso();
const day = (n) => addDays(TODAY, n);
let mobileSeq = Number(String(Date.now()).slice(-4));
const fakeMobile = () => `0990${String(1000000 + (mobileSeq++ % 9000000)).slice(-7)}`;

// ---------------------------------------------------------------------------
// Accounts and centers
// ---------------------------------------------------------------------------
const platformCreds = Object.fromEntries(readFileSync(ADMIN_FILE, "utf8").trim().split(/\r?\n/).map((l) => l.split(/:\s*/)));
const platform = await client();
await post(platform, "/api/v1/auth/login", { username: platformCreds.username, password: platformCreds.password });

async function registerCenter(name, adminUser, adminName) {
  const c = await client();
  const reg = await post(c, "/api/v1/registrations/organization", {
    organization: { name, province: "تهران", city: "تهران", address: "خیابان نمونه، پلاک ۱ (داده‌ی تستی)", phone: "02188776655", licenseStatus: "establishment", activityAreas: ["pets"] },
    admin: { username: adminUser, password: PASS, fullName: adminName, mobile: fakeMobile() },
  });
  state.organizations.push({ id: reg.organizationId, name });
  state.usernames.push(adminUser);
  state.accounts.push({ username: adminUser, role: "مدیر مرکز", center: name });
  save();
  await post(platform, `/api/v1/admin/organizations/${reg.organizationId}/approve`, {});
  await post(c, "/api/v1/auth/active-organization", { organizationId: reg.organizationId });
  return { ctx: c, id: reg.organizationId, userId: reg.userId };
}

async function addMember(admin, orgId, orgName, username, fullName, roleCode, roleFa) {
  const c = await client();
  const r = await post(c, "/api/v1/registrations/clinician", {
    account: { username, password: PASS, fullName, mobile: fakeMobile() },
    profile: { activityAreas: ["pets"] },
    organizationId: orgId,
  });
  state.usernames.push(username);
  state.accounts.push({ username, role: roleFa, center: orgName });
  save();
  await post(admin, `/api/v1/memberships/${r.membershipId}/approve`, { roleCode });
  await post(c, "/api/v1/auth/login", { username, password: PASS });
  return { ctx: c, userId: r.userId };
}

const CENTER = "مرکز فیزیوتراپی نمونه (داده‌ی تستی)";
const CLINIC = "کلینیک دامپزشکی ارجاع‌دهنده (داده‌ی تستی)";
console.log("== centers and staff");
const center = await registerCenter(CENTER, `test.admin.${tag}`, "مدیر مرکز تستی");
const dr1 = await addMember(center.ctx, center.id, CENTER, `test.dr1.${tag}`, "دکتر سارا تستی", "clinician", "درمانگر");
const dr2 = await addMember(center.ctx, center.id, CENTER, `test.dr2.${tag}`, "دکتر علی تستی", "clinician", "درمانگر");
await addMember(center.ctx, center.id, CENTER, `test.reception.${tag}`, "پذیرش تستی", "reception", "پذیرش");
const clinic = await registerCenter(CLINIC, `test.clinic.${tag}`, "دکتر جراح تستی");
await patch(clinic.ctx, "/api/v1/organization", { acceptsReferrals: false });

// The center's ready forms are installed the first time a clinical page opens.
await center.ctx.get("/form-templates");
const templates = await get(center.ctx, "/api/v1/form-templates");
const templateList = Array.isArray(templates) ? templates : (templates.items ?? []);
const measures = await get(center.ctx, "/api/v1/measure-definitions");
const measureList = Array.isArray(measures) ? measures : (measures.items ?? []);
const modalities = await get(center.ctx, "/api/v1/modality-definitions");
const modalityList = Array.isArray(modalities) ? modalities : (modalities.items ?? []);
console.log(`   ${templateList.length} forms, ${measureList.length} measures, ${modalityList.length} services`);

const templateFor = (re) => {
  const t = templateList.find((x) => re.test(x.nameFa ?? x.name ?? "") && (x.publishedVersionId || x.latestPublishedVersion || x.status !== "draft"));
  if (!t) throw new Error(`no form matches ${re}: ${templateList.map((x) => x.nameFa).join(" | ")}`);
  return t.id;
};
const measureId = (code) => {
  const m = measureList.find((x) => (x.measureCode ?? x.code) === code && (x.status ?? "published") === "published");
  if (!m) throw new Error(`no measure ${code}`);
  return m.id;
};

// ---------------------------------------------------------------------------
// Assessments: explicit values for the measures, sensible defaults for every other required
// field; finalize reports what is still missing, which is filled and retried.
// ---------------------------------------------------------------------------
function defaultValue(f, assessedOn) {
  switch (f.type) {
    case "number":
    case "integer": {
      const min = f.validation?.min ?? 0;
      const max = f.validation?.max ?? min + 10;
      return f.type === "integer" ? Math.round((min + max) / 2) : Math.round(((min + max) / 2) * 10) / 10;
    }
    case "text":
      return "ثبت‌شده در داده‌ی تستی";
    case "time":
      return "10:00";
    case "boolean":
      return "false";
    case "date":
      return assessedOn;
    case "single_select":
      return (f.options.find((o) => !/other|none|not_done|unknown/.test(o.code)) ?? f.options[0])?.code;
    case "multi_select":
      return [(f.options.find((o) => !/other|none/.test(o.code)) ?? f.options[0])?.code];
    case "measurement": {
      const m = f.measure;
      if (m.dataType === "numeric") {
        const min = m.min ?? 0;
        const max = m.max ?? min + 10;
        return Math.round((min + max) / 2);
      }
      return m.options[Math.floor(m.options.length / 2)]?.code;
    }
  }
  return undefined;
}

const instancesOf = (f) => (f.repeatPer === "limb" ? ["LF", "RF", "LH", "RH"] : f.repeatPer === "gait_context" ? ["stance", "walk", "trot"] : [""]);

/**
 * values: { key: value | { instance: value } }. Ordinal measures accept a fraction 0..1 for
 * «how far from the worst level», mapped onto the measure's own levels (direction-aware).
 */
function answerRows(snapshot, values, assessedOn) {
  const rows = [];
  for (const [key, v] of Object.entries(values)) {
    const f = snapshot.fields.find((x) => x.key === key);
    if (!f) throw new Error(`field ${key} is not in ${snapshot.nameFa}`);
    const per = v !== null && typeof v === "object" && !Array.isArray(v) ? v : { [instancesOf(f)[0]]: v };
    for (const [instance, raw] of Object.entries(per)) rows.push({ field: key, instance, value: ordinal(f, raw) });
  }
  return rows;
}

function ordinal(f, raw) {
  if (f.type !== "measurement" || f.measure.dataType === "numeric") return raw;
  // "=7": the level whose value is 7 (e.g. BCS, whose best is a middle level).
  if (typeof raw === "string" && raw.startsWith("=")) return f.measure.options.find((o) => o.value === Number(raw.slice(1)))?.code ?? raw;
  if (typeof raw !== "number" || raw > 1) return raw;
  const opts = [...f.measure.options].sort((a, b) => a.value - b.value);
  const better = measureDirection(f.measure.code);
  const ordered = better === "lower" ? [...opts].reverse() : opts; // worst … best
  return ordered[Math.min(ordered.length - 1, Math.round(raw * (ordered.length - 1)))].code;
}
const measureDirection = (code) => measureList.find((m) => (m.measureCode ?? m.code) === code)?.directionOfBetterment ?? "higher";

async function assessment(ctx, episodeId, templateId, kind, assessedOn, values) {
  if (values.pain_score !== undefined && values.pain_instrument === undefined) values = { pain_instrument: "internal_nrs", ...values };
  const a = await post(ctx, `/api/v1/episodes/${episodeId}/assessments`, { templateId, kind, assessedOn });
  const full = await get(ctx, `/api/v1/assessments/${a.id}`);
  const snap = full.snapshot;
  const answers = answerRows(snap, values, assessedOn);
  const given = new Set(answers.map((r) => `${r.field}:${r.instance}`));
  for (const f of snap.fields) {
    if (f.required === true && !f.visibleWhen) for (const i of instancesOf(f)) if (!given.has(`${f.key}:${i}`)) answers.push({ field: f.key, instance: i, value: defaultValue(f, assessedOn) });
  }
  await patch(ctx, `/api/v1/assessments/${a.id}`, { answers });
  for (let round = 0; round < 6; round++) {
    try {
      await post(ctx, `/api/v1/assessments/${a.id}/finalize`);
      return a.id;
    } catch (e) {
      const details = e.body?.error?.details;
      if (!Array.isArray(details) || details.length === 0) throw e;
      const more = [];
      for (const d of details) {
        const [, key, instance = ""] = /^answers\.([a-z0-9_]+)(?:\.([A-Za-z_]+))?$/.exec(d.field ?? "") ?? [];
        const f = snap.fields.find((x) => x.key === key);
        if (!f) throw e;
        more.push({ field: key, instance, value: defaultValue(f, assessedOn) });
      }
      await patch(ctx, `/api/v1/assessments/${a.id}`, { answers: more });
    }
  }
  throw new Error(`assessment ${a.id} could not be finalized`);
}

// ---------------------------------------------------------------------------
// Sessions: twice a week from the start, completed with services and fees; a few cancellations,
// and the next week's appointments still open.
// ---------------------------------------------------------------------------
const services = modalityList.filter((m) => m.isActive !== false && m.status !== "hidden");
const svc = (re) => services.find((m) => re.test(m.labelFa ?? "")) ?? services[0];
const PRICE = { laser: 1_200_000, hydro: 1_800_000, exercise: 900_000, tens: 700_000, massage: 800_000 };

async function sessions(ctx, admin, episodeId, therapistId, startOffset, time, plan) {
  const endMin = Number(time.slice(0, 2)) * 60 + Number(time.slice(3)) + 45;
  const endTime = `${String(Math.floor(endMin / 60)).padStart(2, "0")}:${String(endMin % 60).padStart(2, "0")}`;
  let n = 0;
  for (let d = startOffset + 1; d <= 7; d += 3 + (n % 2)) {
    n++;
    const date = day(d);
    const s = await post(ctx, `/api/v1/episodes/${episodeId}/sessions`, { date, startTime: time, endTime, therapistId, confirmSameDay: true });
    if (d > 0) continue; // upcoming: stays booked
    if (n % 9 === 4) {
      await post(ctx, `/api/v1/sessions/${s.id}/${n % 2 ? "no-show" : "cancel"}`, { reason: n % 2 ? "صاحب حیوان حاضر نشد (تستی)" : "درخواست صاحب حیوان (تستی)" });
      continue;
    }
    const progress = Math.min(1, (d - startOffset) / -startOffset);
    await patch(ctx, `/api/v1/sessions/${s.id}`, {
      markCompleted: true,
      startedTime: time,
      endedTime: endTime,
      prePainScore: Math.max(0, Math.round(plan.pain[0] - (plan.pain[0] - plan.pain[1]) * progress)),
      preFunctionStatus: progress < 0.15 ? "same" : "better",
      toleranceCode: progress < 0.2 ? "moderate" : "good",
      overallResponse: progress < 0.2 ? "good_tolerance" : "immediate_improvement",
      postSessionStatus: progress < 0.2 ? "expected_fatigue" : "stable",
      responseNotes: "پاسخ مناسب به درمان (داده‌ی تستی).",
      exerciseNotes: "تمرین‌های خانگی طبق برنامه انجام شده است.",
      nextPlan: "ادامه‌ی برنامه با افزایش تدریجی شدت.",
    });
    for (const k of plan.services) {
      const def = svc(k.re);
      if (!def) continue;
      try {
        await post(admin, `/api/v1/sessions/${s.id}/modalities`, { modalityDefinitionId: def.id, feeAmount: PRICE[k.price], exerciseMinutes: 15, progressRating: progress < 0.3 ? "stable" : "good" });
      } catch (e) {
        if (!/PARAM|VALIDATION|parameters/i.test(String(e.message))) throw e;
        // Services with required parameters are skipped in test data.
      }
    }
    if (d < -3) await post(ctx, `/api/v1/sessions/${s.id}/finalize`).catch(() => {});
  }
}

// ---------------------------------------------------------------------------
// Patients
// ---------------------------------------------------------------------------
async function patient(ctx, name, species, sex, breed, owner) {
  return post(ctx, "/api/v1/patients", { patient: { name, speciesCode: species, sexCode: sex, breed }, owners: [{ owner: { fullName: owner, mobile: fakeMobile() } }] });
}
async function episode(ctx, patientId, track, diagnosis, startOffset, clinicianId) {
  return post(ctx, `/api/v1/patients/${patientId}/episodes`, { primaryTrack: track, diagnosisText: diagnosis, startDate: day(startOffset), responsibleClinicianId: clinicianId });
}
async function goal(ctx, episodeId, code, body) {
  return post(ctx, `/api/v1/episodes/${episodeId}/goals`, { measureDefinitionId: measureId(code), ...body });
}
/** Linear progress from a to b over the visit fractions. */
const lerp = (a, b, t, dec = 0) => Math.round((a + (b - a) * t) * 10 ** dec) / 10 ** dec;
const kindAt = (i, n) => (i === 0 ? "initial" : i === n - 1 ? "progress" : "progress");

const ORTHO = templateFor(/ارتوپدی|ortho/i);
const NEURO = templateFor(/نورولوژی|عصبی|neuro/i);
const WEIGHT = templateFor(/وزن|weight/i);
const OA = templateFor(/آرتروز|استئوآرتریت|osteo/i);

const visits = [-56, -42, -28, -14, -2];

console.log("== رکسی (ارتوپدی)");
{
  const p = await patient(dr1.ctx, "رکسی", "dog", "male", "ژرمن شپرد", "سارا امیری (تستی)");
  const e = await episode(dr1.ctx, p.id, "orthopedics", "پارگی رباط صلیبی قدامی زانوی راست، پس از جراحی TPLO", -58, dr1.userId);
  for (const [i, d] of visits.entries()) {
    const t = i / (visits.length - 1);
    await assessment(dr1.ctx, e.id, ORTHO, kindAt(i, visits.length), day(d), {
      weight: lerp(34.2, 32.6, t, 1),
      bcs: `=${Math.round(lerp(7, 5, t))}`,
      activity_tolerance: 0.15 + 0.75 * t,
      mcs: 0.2 + 0.6 * t,
      pain_score: lerp(7, 2, t),
      ortho_side: "right",
      weight_bearing: "instrument",
      weight_bearing_pct: lerp(38, 86, t),
      weight_bearing_method: "ترازوی دوکفه‌ای، ایستاده، میانگین سه بار",
      rom_side: "right",
      rom_flexion: lerp(78, 46, t),
      rom_extension: lerp(122, 156, t),
      muscle_girth: lerp(24.0, 27.6, t, 1),
      lameness: { stance: t, walk: t * 0.9, trot: t * 0.8 },
    });
  }
  await goal(dr1.ctx, e.id, "joint_rom_extension", { baselineValue: 122, targetValue: 160, direction: "higher", dueDate: day(20) });
  await goal(dr1.ctx, e.id, "weight_bearing_pct", { baselineValue: 38, targetValue: 95, direction: "higher", dueDate: day(25) });
  await goal(dr1.ctx, e.id, "pain_nrs_internal", { baselineValue: 7, targetValue: 1, direction: "lower", dueDate: day(10) });
  await goal(dr1.ctx, e.id, "muscle_circumference", { baselineValue: 24, targetValue: 28.5, direction: "higher", dueDate: day(30) });
  await sessions(dr1.ctx, center.ctx, e.id, dr1.userId, -56, "09:00", { pain: [7, 2], services: [{ re: /لیزر/, price: "laser" }, { re: /تمرین/, price: "exercise" }] });
}

console.log("== لونا (نورولوژی)");
{
  const p = await patient(dr2.ctx, "لونا", "dog", "female", "داکسهوند", "مهدی رضایی (تستی)");
  const e = await episode(dr2.ctx, p.id, "neurology", "فتق دیسک T13-L1 (IVDD)، پس از همی‌لامینکتومی", -57, dr2.userId);
  for (const [i, d] of visits.entries()) {
    const t = i / (visits.length - 1);
    await assessment(dr2.ctx, e.id, NEURO, kindAt(i, visits.length), day(d), {
      weight: lerp(8.4, 8.1, t, 1),
      bcs: "=5",
      mcs: 0.2 + 0.5 * t,
      pain_score: lerp(5, 1, t),
      neuro_gait_test: "fixed_distance",
      gait_test_protocol: "۱۰ متر روی کفپوش ثابت، با هارنس در صورت نیاز",
      gait_distance: lerp(5, 120, t),
      gait_time: lerp(40, 12, t, 1),
      stand_count: lerp(0, 8, t),
      neuro_deficit: { stance: t, walk: t * 0.9, trot: t * 0.7 },
      limb_function: { LH: 0.1 + 0.8 * t, RH: 0.2 + 0.75 * t },
    });
  }
  await goal(dr2.ctx, e.id, "gait_distance", { baselineValue: 5, targetValue: 150, direction: "higher", dueDate: day(21) });
  await goal(dr2.ctx, e.id, "sit_to_stand_count", { baselineValue: 0, targetValue: 10, direction: "higher", dueDate: day(28) });
  await goal(dr2.ctx, e.id, "gait_time", { baselineValue: 40, targetValue: 10, direction: "lower", dueDate: day(21) });
  await sessions(dr2.ctx, center.ctx, e.id, dr2.userId, -55, "10:00", { pain: [5, 1], services: [{ re: /هیدرو|آب/, price: "hydro" }, { re: /تمرین/, price: "exercise" }] });
}

console.log("== میشا (مدیریت وزن)");
{
  const p = await patient(dr1.ctx, "میشا", "dog", "female", "لابرادور", "نرگس محمدی (تستی)");
  const e = await episode(dr1.ctx, p.id, "weight_management", "چاقی (BCS ۸ از ۹) و کاهش تحمل فعالیت", -57, dr1.userId);
  for (const [i, d] of visits.entries()) {
    const t = i / (visits.length - 1);
    await assessment(dr1.ctx, e.id, WEIGHT, kindAt(i, visits.length), day(d), {
      weight: lerp(38.6, 33.9, t, 1),
      initial_weight: 38.6,
      target_weight: 32,
      bcs: `=${Math.round(lerp(8, 6, t))}`,
      activity_tolerance: 0.1 + 0.7 * t,
      pain_score: lerp(3, 1, t),
      activity_minutes: lerp(10, 40, t),
    });
  }
  await goal(dr1.ctx, e.id, "body_weight", { baselineValue: 38.6, targetValue: 32, direction: "lower", dueDate: day(56), vetApproved: true });
  await sessions(dr1.ctx, center.ctx, e.id, dr1.userId, -55, "11:00", { pain: [3, 1], services: [{ re: /هیدرو|آب/, price: "hydro" }, { re: /تمرین/, price: "exercise" }] });
}

console.log("== کوکو (آرتروز)");
{
  const p = await patient(dr2.ctx, "کوکو", "dog", "male", "گلدن رتریور", "حسین کریمی (تستی)");
  const e = await episode(dr2.ctx, p.id, "orthopedics", "استئوآرتریت دوطرفه‌ی آرنج، سالمند", -50, dr2.userId);
  const v = [-49, -35, -21, -7];
  for (const [i, d] of v.entries()) {
    const t = i / (v.length - 1);
    await assessment(dr2.ctx, e.id, OA, kindAt(i, v.length), day(d), {
      weight: lerp(36.5, 35.2, t, 1),
      pain_score: lerp(6, 3, t),
      rise_difficulty: 0.2 + 0.6 * t,
      walk_tolerance: 0.2 + 0.6 * t,
    });
  }
  await goal(dr2.ctx, e.id, "pain_nrs_internal", { baselineValue: 6, targetValue: 2, direction: "lower", dueDate: day(30) });
  await sessions(dr2.ctx, center.ctx, e.id, dr2.userId, -49, "12:00", { pain: [6, 3], services: [{ re: /لیزر/, price: "laser" }, { re: /ماساژ|TENS|تنس/i, price: "massage" }] });
}

console.log("== ارجاع‌ها");
{
  const targets = await get(clinic.ctx, "/api/v1/referral-targets");
  const target = (Array.isArray(targets) ? targets : targets.items).find((t) => t.id === center.id);
  if (!target) throw new Error("the test center is not a referral target");
  const r1 = await post(clinic.ctx, "/api/v1/referrals", {
    targetOrganizationId: center.id,
    targetTherapistId: dr1.userId,
    patient: { name: "پیشی", speciesCode: "cat", sexCode: "female", breed: "پرشین" },
    owner: { fullName: "لیلا احمدی (تستی)", mobile: fakeMobile() },
    clinical: { diagnosisText: "شکستگی دیافیز فمور چپ، پس از پین‌گذاری داخل استخوان", surgeryPerformed: "پین‌گذاری داخل کانال", targetBodyCode: "LH", weightKg: "4.2" },
    referrerNote: "از هفته‌ی دوم پس از جراحی، تمرین‌های غیرفعال (داده‌ی تستی).",
  });
  const acc = await post(dr1.ctx, `/api/v1/referrals/${r1.id}/accept`, { primaryTrack: "orthopedics", startDate: day(-20) });
  for (const [i, d] of [-18, -4].entries()) {
    await assessment(dr1.ctx, acc.episodeId, ORTHO, i === 0 ? "initial" : "progress", day(d), {
      weight: lerp(4.2, 4.3, i, 1),
      pain_score: i ? 3 : 6,
      ortho_side: "left",
      rom_side: "left",
      rom_flexion: i ? 58 : 80,
      rom_extension: i ? 140 : 115,
      weight_bearing: "partial",
    });
  }
  await sessions(dr1.ctx, center.ctx, acc.episodeId, dr1.userId, -18, "13:00", { pain: [6, 3], services: [{ re: /تمرین/, price: "exercise" }] });

  await post(clinic.ctx, "/api/v1/referrals", {
    targetOrganizationId: center.id,
    targetTherapistId: dr2.userId,
    patient: { name: "بلا", speciesCode: "dog", sexCode: "female", breed: "شیتزو" },
    owner: { fullName: "زهرا نوری (تستی)", mobile: fakeMobile() },
    clinical: { diagnosisText: "جابه‌جایی کشکک داخلی زانوی چپ، پس از جراحی اصلاحی", surgeryPerformed: "ترکلئوپلاستی", targetBodyCode: "LH", weightKg: "6" },
    referrerNote: "منتظر پذیرش (داده‌ی تستی).",
  });
}

state.done = true;
save();
console.log(`done. state: ${STATE_FILE}`);
