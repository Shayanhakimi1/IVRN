/** Center report: counts from recorded data, Persian weeks and Jalali months, income for managers only. */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { AuthContext } from "@/modules/auth/context";
import { updateBillingSettings, issueInvoice } from "@/modules/billing/service";
import { createEpisode } from "@/modules/episodes/service";
import { createPatient } from "@/modules/patients/service";
import { getCenterReport } from "@/modules/reports/service";
import { listModalityDefinitions, scheduleSession } from "@/modules/sessions/service";
import type { AppError } from "@/shared/errors/app-error";
import { addMember, closeMigrator, contextFor, createOrganization, migratorDb, newEpisodeInput, newPatientInput, resetDb } from "../support/fixtures";

const err = async (p: Promise<unknown>) => (await p.then(() => null).catch((e) => e)) as AppError | null;

let admin: AuthContext;
let clinician: AuthContext;
let clinicianId: string;

beforeEach(async () => {
  await resetDb();
  const org = await createOrganization();
  admin = await contextFor(org.adminUsername);
  const c = await addMember(admin, org.organizationId, "clinician");
  clinician = c.ctx;
  clinicianId = c.userId;
});
afterAll(closeMigrator);

describe("center report", () => {
  it("counts sessions per Persian week, attendance, new episodes per Jalali month and revenue", async () => {
    const [svc] = await listModalityDefinitions(admin);
    await updateBillingSettings(admin, { prices: { [svc.id]: "500000" } });
    const p = await createPatient(clinician, newPatientInput());
    const e = await createEpisode(clinician, p.id, { ...newEpisodeInput(), primaryTrack: "neurology", startDate: "2026-09-23" }); // 1 Mehr 1405
    const book = (date: string, time: string) => scheduleSession(clinician, e.id, { date, startTime: time, endTime: time.replace(":00", ":30"), therapistId: clinicianId, modalityDefinitionIds: [svc.id] });
    const a = await book("2026-09-26", "10:00"); // Saturday
    const b = await book("2026-10-02", "10:00"); // Friday, same Persian week
    const c = await book("2026-10-03", "10:00"); // next Saturday
    await migratorDb().query(`update treatment_sessions set status = 'completed' where id = any($1)`, [[a.id, b.id]]);
    await migratorDb().query(`update treatment_sessions set status = 'no_show', cancel_reason = 'نیامد' where id = $1`, [c.id]);
    await issueInvoice(clinician, a.id); // view-only for the owner: does not change income

    const today = new Date().toISOString().slice(0, 10);
    const r = await getCenterReport(admin, { from: "2026-09-23", to: today });
    expect(r.kpi).toMatchObject({ newEpisodes: 1, sessionsCompleted: 2, sessionsMissed: 1, attendanceRate: 67 });
    // Income = fees of the services of completed sessions (paid at the center after each session).
    expect(r.income).toMatchObject({ total: 1_000_000, sessions: 2, cases: 1, perSession: 500_000, unpricedSessions: 0 });
    expect(r.income?.byTherapist[0]).toMatchObject({ id: clinicianId, sessions: 2, total: 1_000_000 });
    expect(r.income?.byService[0]).toMatchObject({ label: svc.labelFa, count: 2, total: 1_000_000 });
    expect(r.income?.byCase[0]).toMatchObject({ episodeId: e.id, sessions: 2, total: 1_000_000 });
    expect(r.income?.byMonth.find((m) => m.label === "مهر ۱۴۰۵")?.total).toBe(1_000_000);
    const week = (start: string) => r.weeks.find((w) => w.start === start);
    expect(week("2026-09-26")).toMatchObject({ completed: 2, missed: 0 });
    expect(week("2026-10-03")).toMatchObject({ completed: 0, missed: 1 });
    expect(r.months[0].label).toBe("مهر ۱۴۰۵");
    expect(r.months[0].byTrack.neurology).toBe(1);
    expect(r.therapists[0]).toMatchObject({ completed: 2, missed: 1, patients: 1 });

    // A clinician sees the report but not the money.
    expect((await getCenterReport(clinician, { from: "2026-09-23", to: "2026-10-10" })).income).toBeNull();
    expect((await err(getCenterReport(clinician, { from: "2026-10-10", to: "2026-09-23" })))?.code).toBe("VALIDATION_ERROR");
  });
});
