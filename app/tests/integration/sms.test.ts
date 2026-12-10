/**
 * SMS (ملی پیامک patterns): referral messages to the right people, the owner's appointment
 * reminder the day before, idempotency, retries, and the center's on/off switches. The provider
 * is replaced by a fake; nothing leaves the machine.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthContext } from "@/modules/auth/context";
import { createEpisode } from "@/modules/episodes/service";
import { updateCurrentOrganization } from "@/modules/organizations/service";
import { createPatient } from "@/modules/patients/service";
import { acceptReferral, createReferral, declineReferral, scheduleReferralFollowup } from "@/modules/referrals/service";
import { scheduleSession } from "@/modules/sessions/service";
import { dayText, flushQueue, getOrgSms, getSmsAdmin, normalizeMobile, queueAppointmentReminders, queueReferralFollowups, saveOrgSms, saveSmsTemplates, sendTestSms } from "@/modules/sms/service";
import { todayIso } from "@/shared/dates/jalali";
import { addDaysIso, zonedToUtc } from "@/shared/dates/zoned";
import { AppError } from "@/shared/errors/app-error";
import { addMember, closeMigrator, contextFor, createOrganization, createPlatformAdmin, migratorDb, newEpisodeInput, resetDb } from "../support/fixtures";

const fake = vi.hoisted(() => ({
  configured: true,
  sent: [] as { to: string; bodyId: number; args: string[] }[],
  next: [] as ({ ok: true; providerId: string } | { ok: false; error: string; retry: boolean })[],
}));

vi.mock("@/modules/sms/provider", () => ({
  smsProvider: () => ({ configured: fake.configured, mode: fake.configured ? "rest" : null }),
  getCredit: async () => "125000",
  sendPattern: async (to: string, bodyId: number, args: string[]) => {
    fake.sent.push({ to, bodyId, args });
    return fake.next.shift() ?? { ok: true, providerId: String(1e15 + fake.sent.length) };
  },
}));

const err = async (p: Promise<unknown>) => (await p.then(() => null).catch((e) => e)) as AppError | null;
const BODY = { appointment_reminder: 1001, referral_received: 1002, referral_accepted: 1003, referral_declined: 1004, referral_followup: 1005 } as const;

let platform: AuthContext;
let centerAdmin: AuthContext;
let centerId: string;
let physio: AuthContext;
let physioId: string;
let clinicAdmin: AuthContext;

const mobileOf = async (userId: string) => (await migratorDb().query(`select mobile from users where id = $1`, [userId])).rows[0].mobile as string;
const messages = async () =>
  (await migratorDb().query(`select kind, recipient_mobile, args, status, error, attempts from sms_messages order by created_at, recipient_mobile`)).rows as {
    kind: string;
    recipient_mobile: string;
    args: string[];
    status: string;
    error: string | null;
    attempts: number;
  }[];

const allPatterns = (enabled = true) =>
  Object.fromEntries(Object.entries(BODY).map(([k, v]) => [k, { bodyId: String(v), enabled: enabled ? "on" : undefined }]));

const referral = (over: Record<string, unknown> = {}) => ({
  targetOrganizationId: centerId,
  targetTherapistId: physioId,
  patient: { name: "جکی", speciesCode: "dog", sexCode: "male" },
  owner: { fullName: "رضا کاظمی", mobile: "09121234500" },
  clinical: { diagnosisText: "پارگی رباط صلیبی", targetBodyCode: "RH" },
  ...over,
});

beforeEach(async () => {
  await resetDb();
  fake.configured = true;
  fake.sent = [];
  fake.next = [];
  platform = (await createPlatformAdmin()).ctx;
  const center = await createOrganization({ name: "مرکز فیزیوتراپی آزمایشی", platformAdmin: platform });
  centerId = center.organizationId;
  centerAdmin = await contextFor(center.adminUsername);
  const p = await addMember(centerAdmin, centerId, "clinician");
  physio = p.ctx;
  physioId = p.userId;
  const clinic = await createOrganization({ name: "کلینیک ارجاع‌دهنده", platformAdmin: platform });
  clinicAdmin = await contextFor(clinic.adminUsername);
  await updateCurrentOrganization(clinicAdmin, { acceptsReferrals: false });
  await saveSmsTemplates(platform, allPatterns());
});
afterAll(closeMigrator);

describe("helpers", () => {
  it("normalizes stored mobiles and writes the reminder day in Persian", () => {
    expect(normalizeMobile("۰۹۱۲ ۱۲۳ ۴۵۶۷")).toBe("09121234567");
    expect(normalizeMobile("+989121234567")).toBe("09121234567");
    expect(normalizeMobile("9121234567")).toBe("09121234567");
    expect(normalizeMobile("02188776655")).toBeNull();
    expect(dayText("2026-10-25")).toBe("یکشنبه ۳ آبان");
  });
});

describe("referral messages", () => {
  it("a new referral goes to the center admin and the chosen therapist; acceptance goes back to the referrer", async () => {
    const r = await createReferral(clinicAdmin, referral());
    await flushQueue();
    const received = (await messages()).filter((m) => m.kind === "referral_received");
    expect(received.map((m) => m.recipient_mobile).sort()).toEqual([await mobileOf(centerAdmin.userId), await mobileOf(physioId)].sort());
    expect(received[0].args).toEqual(["جکی", "رضا کاظمی", "کلینیک ارجاع‌دهنده"]);
    expect(received.every((m) => m.status === "sent")).toBe(true);
    expect(fake.sent.filter((s) => s.bodyId === BODY.referral_received)).toHaveLength(2);

    await acceptReferral(physio, r.id, { primaryTrack: "orthopedics" });
    await flushQueue();
    const accepted = (await messages()).filter((m) => m.kind === "referral_accepted");
    expect(accepted).toHaveLength(1); // the clinic admin both referred and administers the clinic: one SMS
    expect(accepted[0]).toMatchObject({ recipient_mobile: await mobileOf(clinicAdmin.userId), args: ["جکی", "رضا کاظمی", "مرکز فیزیوتراپی آزمایشی"], status: "sent" });
  });

  it("without a chosen therapist every therapist of the center hears about it; a decline is reported", async () => {
    const second = await addMember(centerAdmin, centerId, "clinician");
    const r = await createReferral(clinicAdmin, referral({ targetTherapistId: null }));
    await flushQueue();
    const to = (await messages()).filter((m) => m.kind === "referral_received").map((m) => m.recipient_mobile);
    expect(to.sort()).toEqual([await mobileOf(centerAdmin.userId), await mobileOf(physioId), await mobileOf(second.userId)].sort());

    await declineReferral(physio, r.id, { reason: "ظرفیت این هفته تکمیل است" });
    await flushQueue();
    const declined = (await messages()).filter((m) => m.kind === "referral_declined");
    expect(declined).toHaveLength(1);
    expect(declined[0].args).toEqual(["جکی", "مرکز فیزیوتراپی آزمایشی"]);
  });

  it("a center that turns referral SMS off gets none; a missing pattern is logged, never sent", async () => {
    await saveOrgSms(centerAdmin, { smsReminders: "on" }); // referrals unchecked
    expect((await getOrgSms(centerAdmin)).referrals).toBe(false);
    await createReferral(clinicAdmin, referral());
    expect(await messages()).toHaveLength(0);

    await saveOrgSms(centerAdmin, { smsReminders: "on", smsReferrals: "on" });
    await saveSmsTemplates(platform, { ...allPatterns(), referral_received: { bodyId: "", enabled: "on" } });
    await createReferral(clinicAdmin, referral({ patient: { name: "لونا", speciesCode: "cat", sexCode: "female" } }));
    await flushQueue();
    const rows = await messages();
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((m) => m.status === "skipped" && m.error === "کد الگوی این پیامک ثبت نشده است.")).toBe(true);
    expect(fake.sent).toHaveLength(0);
  });
});

describe("appointment reminders", () => {
  async function bookTomorrow(time = "10:00") {
    const p = await createPatient(physio, {
      patient: { name: "رکسی", speciesCode: "dog", sexCode: "female" },
      owners: [{ owner: { fullName: "سارا امیری", mobile: "09127654321" } }],
    });
    const e = await createEpisode(physio, p.id, newEpisodeInput());
    const end = `${String(Number(time.slice(0, 2)) + 1).padStart(2, "0")}${time.slice(2)}`;
    return scheduleSession(physio, e.id, { date: addDaysIso(todayIso(), 1), startTime: time, endTime: end, therapistId: physioId });
  }
  const at = (hhmm: string) => zonedToUtc(todayIso(), hhmm, "Asia/Tehran");

  it("the owner gets one reminder the day before, only in daytime hours", async () => {
    await bookTomorrow("10:30");
    expect(await queueAppointmentReminders(at("07:30"))).toBe(0); // too early
    expect(await queueAppointmentReminders(at("12:00"))).toBe(1);
    expect(await queueAppointmentReminders(at("15:00"))).toBe(0); // already queued
    await flushQueue();
    const [m] = await messages();
    expect(m).toMatchObject({ kind: "appointment_reminder", recipient_mobile: "09127654321", status: "sent" });
    expect(m.args).toEqual(["سارا امیری", "رکسی", dayText(addDaysIso(todayIso(), 1)), "۱۰:۳۰", "مرکز فیزیوتراپی آزمایشی", "۰۲۱۰۰۰۰۰۰۰۰"]);
  });

  it("no reminders when the center turns them off, the pattern is off, or no provider is set", async () => {
    await bookTomorrow();
    await saveOrgSms(centerAdmin, { smsReferrals: "on" });
    expect(await queueAppointmentReminders(at("12:00"))).toBe(0);
    await saveOrgSms(centerAdmin, { smsReminders: "on", smsReferrals: "on" });
    await saveSmsTemplates(platform, allPatterns(false));
    expect(await queueAppointmentReminders(at("12:00"))).toBe(0);
    await saveSmsTemplates(platform, allPatterns());
    fake.configured = false;
    expect(await queueAppointmentReminders(at("12:00"))).toBe(0);
    fake.configured = true;
    expect(await queueAppointmentReminders(at("12:00"))).toBe(1);
  });

  it("a transient provider error is retried; a permanent one fails without retrying", async () => {
    await bookTomorrow();
    await queueAppointmentReminders(at("12:00"));
    fake.next = [{ ok: false, error: "اعتبار حساب پیامک کافی نیست.", retry: true }];
    await flushQueue();
    expect((await messages())[0]).toMatchObject({ status: "queued", attempts: 1, error: "اعتبار حساب پیامک کافی نیست." });
    await migratorDb().query(`update sms_messages set locked_until = now() - interval '1 second'`);
    fake.next = [{ ok: false, error: "کد الگو نادرست است یا الگو هنوز تأیید نشده.", retry: false }];
    await flushQueue();
    expect((await messages())[0]).toMatchObject({ status: "failed", attempts: 2 });
  });
});

describe("administration", () => {
  it("only the platform admin manages patterns; a test message reports the provider's answer", async () => {
    expect((await err(getSmsAdmin(centerAdmin)))?.code).toBe("FORBIDDEN");
    expect((await err(saveSmsTemplates(centerAdmin, allPatterns())))?.code).toBe("FORBIDDEN");
    expect((await err(saveSmsTemplates(platform, { referral_received: { bodyId: "abc" } })))?.code).toBe("VALIDATION_ERROR");

    expect(await sendTestSms(platform, { kind: "referral_accepted", mobile: "۰۹۱۲۱۱۱۲۲۳۳" })).toMatchObject({ status: "sent" });
    expect(fake.sent.at(-1)).toMatchObject({ to: "09121112233", bodyId: BODY.referral_accepted });
    fake.next = [{ ok: false, error: "کد الگو نادرست است یا الگو هنوز تأیید نشده.", retry: false }];
    expect(await sendTestSms(platform, { kind: "referral_received", mobile: "09121112233" })).toMatchObject({ status: "failed" });

    const admin = await getSmsAdmin(platform);
    expect(admin.credit).toBe("125000");
    expect(admin.templates.find((t) => t.kind === "appointment_reminder")).toMatchObject({ bodyId: BODY.appointment_reminder, enabled: true });
    expect(admin.last30).toMatchObject({ sent: 1, failed: 1 });
    expect((await err(saveOrgSms(physio, { smsReminders: "on" })))?.code).toBe("FORBIDDEN");
  });
});

describe("referral follow-up SMS (7/14 days, repeats, therapist selection)", () => {
  const atDay = (dayIso: string, hhmm = "11:00") => zonedToUtc(dayIso, hhmm, "Asia/Tehran");

  it("sends on the chosen 7th day (09:00-21:00) only to admin + target therapist + admin-selected therapists, and repeats until decided", async () => {
    const second = await addMember(centerAdmin, centerId, "clinician");
    await addMember(centerAdmin, centerId, "clinician"); // third clinician (unselected)
    // Admin selects `second` in addition to self (and leaves `third` unselected).
    await saveOrgSms(centerAdmin, {
      smsReminders: "on",
      smsReferrals: "on",
      smsReferralFollowup: "on",
      smsReferralFollowupRepeatDays: "1",
      smsReferralFollowupMaxCount: "3",
      smsReferralFollowupTherapistIds: [second.userId],
    });
    const r = await createReferral(clinicAdmin, referral()); // targetTherapistId = physioId
    await flushQueue();
    fake.sent = [];

    const sched = await scheduleReferralFollowup(physio, r.id, { days: 7 });
    expect(sched.followupDays).toBe(7);
    const base = sched.followupBaseDate!;
    const day6 = addDaysIso(base, 6);
    const day7 = addDaysIso(base, 7);
    const day8 = addDaysIso(base, 8);
    const day9 = addDaysIso(base, 9);
    const day10 = addDaysIso(base, 10);

    // Too early (day 6) or outside daytime hours on day 7 (08:00): nothing queued.
    expect(await queueReferralFollowups(atDay(day6, "12:00"))).toBe(0);
    expect(await queueReferralFollowups(atDay(day7, "08:00"))).toBe(0);

    // Day 7 at 11:00: goes to admin, target therapist (physio), and admin-selected therapist (second), NOT third.
    expect(await queueReferralFollowups(atDay(day7, "11:00"))).toBe(3);
    // Same day again: idempotent, nothing more queued.
    expect(await queueReferralFollowups(atDay(day7, "15:00"))).toBe(0);
    await flushQueue();

    const firstBatch = (await messages()).filter((m) => m.kind === "referral_followup");
    expect(firstBatch.map((m) => m.recipient_mobile).sort()).toEqual(
      [await mobileOf(centerAdmin.userId), await mobileOf(physioId), await mobileOf(second.userId)].sort(),
    );
    expect(firstBatch[0].args).toEqual(["جکی", "رضا کاظمی", "۰۹۱۲۱۲۳۴۵۰۰", "کلینیک ارجاع‌دهنده"]);
    expect(firstBatch.every((m) => m.status === "sent")).toBe(true);
    expect(fake.sent.filter((s) => s.bodyId === BODY.referral_followup)).toHaveLength(3);

    // Day 8 (repeatDays = 1): second batch sent since still submitted.
    expect(await queueReferralFollowups(atDay(day8, "10:00"))).toBe(3);
    await flushQueue();

    // Admin changes repeat interval to 2 days and maxCount to 3: day 9 must wait, day 10 sends 3rd batch.
    await saveOrgSms(centerAdmin, {
      smsReminders: "on",
      smsReferrals: "on",
      smsReferralFollowup: "on",
      smsReferralFollowupRepeatDays: "2",
      smsReferralFollowupMaxCount: "3",
      smsReferralFollowupTherapistIds: [second.userId],
    });
    expect(await queueReferralFollowups(atDay(day9, "10:00"))).toBe(0);
    expect(await queueReferralFollowups(atDay(day10, "10:00"))).toBe(3);
    await flushQueue();

    // Max count (3) reached: day 12 queues nothing.
    expect(await queueReferralFollowups(atDay(addDaysIso(day10, 2), "10:00"))).toBe(0);
    expect((await messages()).filter((m) => m.kind === "referral_followup")).toHaveLength(9);
  });

  it("stops follow-up SMS once accepted or declined, and general referrals never blast all clinicians", async () => {
    await addMember(centerAdmin, centerId, "clinician"); // unselected clinician
    await saveOrgSms(centerAdmin, {
      smsReminders: "on",
      smsReferrals: "on",
      smsReferralFollowup: "on",
      smsReferralFollowupRepeatDays: "1",
      smsReferralFollowupMaxCount: "5",
      smsReferralFollowupTherapistIds: [], // no extra therapists selected
    });
    // General referral (no targetTherapistId); centerAdmin schedules 14-day follow-up.
    const r = await createReferral(clinicAdmin, referral({ targetTherapistId: null }));
    const sched = await scheduleReferralFollowup(centerAdmin, r.id, { days: 14 });
    const day14 = addDaysIso(sched.followupBaseDate!, 14);
    expect(await queueReferralFollowups(atDay(day14, "12:00"))).toBe(1); // only centerAdmin, NOT physio or second!
    await flushQueue();
    const sent = (await messages()).filter((m) => m.kind === "referral_followup");
    expect(sent.map((m) => m.recipient_mobile)).toEqual([await mobileOf(centerAdmin.userId)]);

    // Once accepted, no more repeats are queued and scheduling follow-up is rejected.
    await acceptReferral(physio, r.id, { primaryTrack: "orthopedics" });
    expect((await err(scheduleReferralFollowup(centerAdmin, r.id, { days: 7 })))?.code).toBe("BUSINESS_RULE");
    expect(await queueReferralFollowups(atDay(addDaysIso(day14, 1), "12:00"))).toBe(0);
  });

  it("rejects foreign therapist IDs in org SMS settings and sender scheduling follow-up", async () => {
    const r = await createReferral(clinicAdmin, referral());
    expect((await err(scheduleReferralFollowup(clinicAdmin, r.id, { days: 7 })))?.code).toBe("FORBIDDEN");
    expect((await err(saveOrgSms(centerAdmin, { smsReferralFollowup: "on", smsReferralFollowupTherapistIds: [clinicAdmin.userId] })))?.code).toBe("VALIDATION_ERROR");
  });
});
