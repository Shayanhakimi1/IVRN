/** «روند بهبود»: series per side, change from baseline, goal progress; only the center's own data. */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { AuthContext } from "@/modules/auth/context";
import { createEpisode } from "@/modules/episodes/service";
import { createPatient } from "@/modules/patients/service";
import { updateAssessmentPolicy } from "@/modules/organizations/service";
import { getEpisodeProgress, listFollowUps, listProgressOverview } from "@/modules/progress/service";
import { scheduleSession } from "@/modules/sessions/service";
import { todayIso } from "@/shared/dates/jalali";
import { addDaysIso } from "@/shared/dates/zoned";
import type { AppError } from "@/shared/errors/app-error";
import { addMember, closeMigrator, contextFor, createOrganization, migratorDb, newEpisodeInput, newPatientInput, resetDb } from "../support/fixtures";

const err = async (p: Promise<unknown>) => (await p.then(() => null).catch((e) => e)) as AppError | null;

let clinician: AuthContext;
let episodeId: string;

/** Measurements recorded in a session (the assessment path is covered by the assessment tests). */
async function measure(code: string, at: string, value: number | null, extra: { side?: string; code?: string } = {}) {
  const db = migratorDb();
  const { rows } = await db.query(
    `select e.organization_id, e.patient_id, s.id as session_id, m.id as measure_id, m.unit_code
       from rehabilitation_episodes e join treatment_sessions s on s.episode_id = e.id
       join clinical_measure_definitions m on m.measure_code = $2 and m.organization_id is null
      where e.id = $1 limit 1`,
    [episodeId, code],
  );
  const r = rows[0];
  await db.query(
    `insert into clinical_measurements (organization_id, patient_id, episode_id, session_id, measure_definition_id, value_numeric, value_code, unit_code, side_code, measured_at, measured_by)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, (select id from users limit 1))`,
    [r.organization_id, r.patient_id, episodeId, r.session_id, r.measure_id, value, extra.code ?? null, value === null ? null : r.unit_code, extra.side ?? null, at],
  );
}

beforeEach(async () => {
  await resetDb();
  const org = await createOrganization();
  const admin = await contextFor(org.adminUsername);
  const c = await addMember(admin, org.organizationId, "clinician");
  clinician = c.ctx;
  const p = await createPatient(clinician, newPatientInput());
  episodeId = (await createEpisode(clinician, p.id, { ...newEpisodeInput(), responsibleClinicianId: c.userId })).id;
  await scheduleSession(clinician, episodeId, { date: "2026-09-02", startTime: "10:00", endTime: "10:30", therapistId: c.userId });
});
afterAll(closeMigrator);

describe("episode progress", () => {
  it("builds a series per side with the change from the first value", async () => {
    await measure("joint_rom_flexion", "2026-09-02T07:00:00Z", 90, { side: "right" });
    await measure("joint_rom_flexion", "2026-09-02T07:05:00Z", 120, { side: "left" });
    await measure("joint_rom_flexion", "2026-09-16T07:00:00Z", 105, { side: "right" });
    await measure("body_weight", "2026-09-02T07:00:00Z", 34.2);
    await measure("body_weight", "2026-09-30T07:00:00Z", 34.2);

    const progress = await getEpisodeProgress(clinician, episodeId);
    const rom = progress.find((m) => m.code === "joint_rom_flexion")!;
    expect(rom.series.map((s) => s.side).sort()).toEqual(["left", "right"]);
    const right = rom.series.find((s) => s.side === "right")!;
    expect(right.points.map((p) => p.value)).toEqual([90, 105]);
    expect(right.points[0].date).toBe("2026-09-02"); // local date of the center
    expect(right.summary).toMatchObject({ change: 15, points: 2 });
    expect(rom.series.find((s) => s.side === "left")!.summary.verdict).toBe("single");
    const weight = progress.find((m) => m.code === "body_weight")!;
    expect(weight.series[0].summary.verdict).toBe("unchanged");
  });

  it("ordinal answers chart by their option value; goals show progress and order the measures", async () => {
    await measure("legacy_lameness", "2026-09-02T07:00:00Z", null, { code: "3" });
    await measure("legacy_lameness", "2026-09-20T07:00:00Z", null, { code: "1" });
    await measure("muscle_circumference", "2026-09-02T07:00:00Z", 30);
    await measure("muscle_circumference", "2026-09-20T07:00:00Z", 31.5);
    const { rows } = await migratorDb().query(`select id, options from clinical_measure_definitions where measure_code = 'muscle_circumference' and organization_id is null`);
    await migratorDb().query(
      `insert into clinical_goals (organization_id, episode_id, measure_definition_id, baseline_value, target_value, target_unit, direction, due_date)
       select organization_id, id, $2, 30, 33, 'cm', 'higher', '2026-09-10' from rehabilitation_episodes where id = $1`,
      [episodeId, rows[0].id],
    );
    const progress = await getEpisodeProgress(clinician, episodeId);
    expect(progress[0].code).toBe("muscle_circumference"); // the measure with a goal comes first
    expect(progress[0].goals[0].progress).toMatchObject({ baseline: 30, latest: 31.5, percent: 50, reached: false, overdue: true });
    const lameness = progress.find((m) => m.code === "legacy_lameness")!;
    const values = lameness.series[0].points.map((p) => p.value);
    expect(values.every((v) => typeof v === "number")).toBe(true);
    expect(values[1]!).toBeLessThan(values[0]!);

    const [row] = await listProgressOverview(clinician, { mine: true });
    expect(row).toMatchObject({ id: episodeId, goals: 1, goalsReached: 0, goalsOverdue: 1, lastMeasured: "2026-09-20" });
  });

  it("an active episode is due for reassessment after the center's interval", async () => {
    // The center's local date (Tehran), not UTC: right after Tehran midnight the two differ by a day.
    const start = addDaysIso(todayIso(), -20);
    await migratorDb().query(`update rehabilitation_episodes set start_date = $2 where id = $1`, [episodeId, start]);
    const due = await listFollowUps(clinician, { mine: true });
    expect(due).toMatchObject({ interval: 14, total: 1, overdue: 1 });
    expect(due.items[0]).toMatchObject({ id: episodeId, lastAssessed: null, daysLate: 6 });
    const admin = await contextFor((await migratorDb().query(`select username from users u join memberships m on m.user_id = u.id where m.role_code = 'org_admin' limit 1`)).rows[0].username);
    expect((await err(updateAssessmentPolicy(clinician, { reassessmentIntervalDays: 30 })))?.code).toBe("FORBIDDEN");
    expect((await err(updateAssessmentPolicy(admin, { reassessmentIntervalDays: 1 })))?.code).toBe("VALIDATION_ERROR");
    await updateAssessmentPolicy(admin, { reassessmentIntervalDays: 30 });
    expect((await listFollowUps(clinician, { mine: true })).total).toBe(0); // due in 10 days: beyond the 3-day horizon
  });

  it("another center sees nothing", async () => {
    const other = await contextFor((await createOrganization()).adminUsername);
    expect((await err(getEpisodeProgress(other, episodeId)))?.code).toBe("NOT_FOUND");
  });
});
