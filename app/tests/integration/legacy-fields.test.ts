/**
 * Fields and behaviors carried over from the legacy ASPX forms
 * (Admission, DateReg, MedServiceReg, HomeExercises).
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { AuthContext } from "@/modules/auth/context";
import { updateBillingSettings } from "@/modules/billing/service";
import { createEpisode, getEpisode, updateEpisode } from "@/modules/episodes/service";
import { createPatient, getPatient } from "@/modules/patients/service";
import { deleteHomeExercise, listHomeExercises, prescribeHomeExercise } from "@/modules/sessions/home-exercises";
import { getSession, listDayBookings, listModalityDefinitions, scheduleSession, updateModality } from "@/modules/sessions/service";
import { todayIso } from "@/shared/dates/jalali";
import { addDaysIso } from "@/shared/dates/zoned";
import { AppError } from "@/shared/errors/app-error";
import { addMember, closeMigrator, contextFor, createOrganization, migratorDb, newEpisodeInput, newPatientInput, resetDb } from "../support/fixtures";

const err = async (p: Promise<unknown>) => (await p.then(() => null).catch((e) => e)) as AppError | null;

let clin: AuthContext;
let clinId: string;
let orgAdmin: AuthContext;

beforeEach(async () => {
  await resetDb();
  const org = await createOrganization();
  const admin = await contextFor(org.adminUsername);
  orgAdmin = admin;
  const c = await addMember(admin, org.organizationId, "clinician");
  clin = c.ctx;
  clinId = c.userId;
});
afterAll(closeMigrator);

describe("service catalog = the legacy dropdown", () => {
  it("lists exactly the eight legacy services, in legacy order", async () => {
    const defs = await listModalityDefinitions(clin);
    expect(defs.map((d) => d.labelFa)).toEqual([
      "اولتراسوند تراپی",
      "تحریک الکتریکی عضله",
      "لیزر تراپی",
      "شاک ویو تراپی",
      "آب درمانی",
      "تمرینات استقامتی",
      "تمرینات عصب- عضله(تعادلی)",
      "مگنت تراپی",
    ]);
  });
});

describe("admission (Admission.aspx)", () => {
  it("stores weight, target body, surgery performed and prescription; guardian «تحصیلات» is no longer kept", async () => {
    const p = await createPatient(clin, {
      patient: { name: "تارا", speciesCode: "dog", sexCode: "female" },
      owners: [{ owner: { fullName: "نیلوفر صدری", mobile: "09121110000", education: "کارشناسی" } }],
    });
    expect((await getPatient(clin, p.id)).owners[0]).not.toHaveProperty("education");
    const { rows } = await migratorDb().query(`select education from owners`);
    expect(rows[0].education).toBeNull(); // removed from the form (1 آبان 1405): an old client's value is ignored

    const e = await createEpisode(clin, p.id, {
      ...newEpisodeInput({ affectedLimbs: [] }),
      targetBodyCode: "hindlimbs_both",
      weightKg: "۲۴.۵",
      surgeryPerformed: "TPLO",
      prescription: "ترامادول ۲ میلی‌گرم",
    });
    const { episode } = await getEpisode(clin, e.id);
    expect(episode).toMatchObject({ targetBodyCode: "hindlimbs_both", weightKg: "24.50", surgeryPerformed: "TPLO", prescription: "ترامادول ۲ میلی‌گرم" });
    expect(episode.affectedLimbs).toEqual(["LH", "RH"]); // derived from «عضو هدف»

    await updateEpisode(clin, e.id, { targetBodyCode: "RF" });
    expect((await getEpisode(clin, e.id)).episode.affectedLimbs).toEqual(["RF"]);
    expect((await err(createEpisode(clin, p.id, { ...newEpisodeInput(), weightKg: "-3" })))?.code).toBe("VALIDATION_ERROR");
  });
});

describe("booking (DateReg.aspx)", () => {
  it("books with services chosen at booking time and shows the day's bookings with the guardian", async () => {
    const p = await createPatient(clin, newPatientInput());
    const e = await createEpisode(clin, p.id, newEpisodeInput());
    const defs = await listModalityDefinitions(clin);
    const day = addDaysIso(todayIso(), 2);
    const s = await scheduleSession(clin, e.id, {
      date: day,
      startTime: "00:00",
      endTime: "00:30",
      therapistId: clinId,
      modalityDefinitionIds: [defs[0].id, defs[4].id],
    });
    const other = await createEpisode(clin, (await createPatient(clin, newPatientInput())).id, newEpisodeInput());
    await scheduleSession(clin, other.id, { date: day, startTime: "23:00", endTime: "23:30", therapistId: clinId });

    const board = await listDayBookings(clin, e.id, day);
    expect(board.sessions.map((x) => [x.localStart, x.localEnd, x.isThisPatient])).toEqual([
      ["00:00", "00:30", true],
      ["23:00", "23:30", false],
    ]);
    expect(board.sessions[0].ownerName).toBe("مالک آزمایشی");
    expect(board.patientServices.map((x) => x.labelFa).sort()).toEqual(["آب درمانی", "اولتراسوند تراپی"]);

    // Services chosen at booking appear as rows to fill in later (MedServiceReg fields).
    const full = await getSession(clin, s.id);
    expect(full.modalities).toHaveLength(2);
    // Fees belong to the center (D-24); this center lets its therapists enter them.
    await updateBillingSettings(orgAdmin, { therapistCanEditFees: "true" });
    await updateModality(clin, full.modalities[0].id, { regionCode: "weight_loss", progressRating: "excellent", exerciseMinutes: "۱۵", feeAmount: "1,500,000" });
    const row = (await getSession(clin, s.id)).modalities[0];
    expect(row).toMatchObject({ regionCode: "weight_loss", progressRating: "excellent", exerciseMinutes: 15, feeAmount: 1500000 });
  });
});

describe("home exercises (HomeExercises.aspx)", () => {
  it("records type, reps per day, time per exercise and number of sessions; deletes only on the same day", async () => {
    const p = await createPatient(clin, newPatientInput());
    const e = await createEpisode(clin, p.id, newEpisodeInput());
    const x = await prescribeHomeExercise(clin, e.id, { exerciseName: "پیاده‌روی آرام", repetitions: "3", durationMinutes: "10", sessionsCount: "14" });
    const [row] = await listHomeExercises(clin, e.id);
    expect(row).toMatchObject({ exerciseName: "پیاده‌روی آرام", repetitions: 3, durationMinutes: 10, sessionsCount: 14, startDate: todayIso() });

    const old = await prescribeHomeExercise(clin, e.id, { exerciseName: "دیروزی" });
    await migratorDb().query(`update home_exercise_prescriptions set created_at = now() - interval '2 days' where id = $1`, [old.id]);
    expect(((await err(deleteHomeExercise(clin, old.id)))?.details as { reason: string }).reason).toBe("DELETE_ONLY_SAME_DAY");
    await deleteHomeExercise(clin, x.id);
    expect((await listHomeExercises(clin, e.id)).map((r) => r.exerciseName)).toEqual(["دیروزی"]);
  });
});
