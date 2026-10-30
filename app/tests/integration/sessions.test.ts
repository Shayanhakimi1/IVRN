import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { AuthContext } from "@/modules/auth/context";
import { createEpisode, listEpisodes, updateEpisode } from "@/modules/episodes/service";
import { createPatient } from "@/modules/patients/service";
import { listMeasureDefinitions } from "@/modules/measures/service";
import { getEpisodeProgress } from "@/modules/progress/service";
import { listHomeExercises, prescribeHomeExercise, stopHomeExercise } from "@/modules/sessions/home-exercises";
import { listSessionMeasurements, recordSessionMeasurement, withdrawSessionMeasurement } from "@/modules/sessions/measurements";
import { ensureReadyForms } from "@/modules/templates/ready-forms";
import {
  addModality,
  cancelSession,
  deleteModality,
  finalizeSession,
  getSession,
  getSessionActivity,
  listEpisodeSessions,
  listModalityDefinitions,
  listSessions,
  recordSession,
  rescheduleSession,
  scheduleSession,
} from "@/modules/sessions/service";
import { todayIso } from "@/shared/dates/jalali";
import { addDaysIso } from "@/shared/dates/zoned";
import { getPool } from "@/shared/db/client";
import { AppError } from "@/shared/errors/app-error";
import { addMember, closeMigrator, contextFor, createOrganization, newEpisodeInput, newPatientInput, resetDb } from "../support/fixtures";

const err = async (p: Promise<unknown>) => (await p.then(() => null).catch((e) => e)) as AppError | null;
const reasonOf = (e: AppError | null) => (e?.details as { reason?: string } | undefined)?.reason;

let orgId: string;
let admin: AuthContext;
let clin: AuthContext & { uid?: string };
let clinId: string;
let reception: AuthContext;
let episodeId: string;
const tomorrow = () => addDaysIso(todayIso(), 1);
const yesterday = () => addDaysIso(todayIso(), -1);

async function newEpisode() {
  const p = await createPatient(clin, newPatientInput());
  return (await createEpisode(clin, p.id, newEpisodeInput())).id;
}

beforeEach(async () => {
  await resetDb();
  const org = await createOrganization();
  orgId = org.organizationId;
  admin = await contextFor(org.adminUsername);
  const c = await addMember(admin, orgId, "clinician");
  clin = c.ctx;
  clinId = c.userId;
  reception = (await addMember(admin, orgId, "reception")).ctx;
  episodeId = await newEpisode();
});
afterAll(closeMigrator);

const slot = (date: string, startTime: string, endTime: string, extra: Record<string, unknown> = {}) => ({
  date,
  startTime,
  endTime,
  therapistId: clinId,
  ...extra,
});

describe("scheduling and overlap (per therapist)", () => {
  it("rejects an overlap with the conflicting session listed; back-to-back is fine", async () => {
    await scheduleSession(clin, episodeId, slot(tomorrow(), "10:00", "10:30"));
    const other = await newEpisode();
    await scheduleSession(clin, other, slot(tomorrow(), "10:30", "11:00")); // [) ranges: touching is not overlapping
    const e = await err(scheduleSession(clin, await newEpisode(), slot(tomorrow(), "10:15", "10:45")));
    expect(reasonOf(e)).toBe("SCHEDULE_OVERLAP");
    const d = e?.details as { conflicts: { start: string }[]; canOverride: boolean };
    expect(d.conflicts.map((x) => x.start)).toEqual(["10:00", "10:30"]);
    expect(d.canOverride).toBe(true);
  });

  it("override needs the permission and is recorded", async () => {
    await scheduleSession(clin, episodeId, slot(tomorrow(), "09:00", "10:00"));
    const second = await newEpisode();
    // Reception can schedule but not override.
    expect((await err(scheduleSession(reception, second, slot(tomorrow(), "09:30", "10:00", { overrideReason: "دو بیمار هم‌زمان" }))))?.code).toBe("FORBIDDEN");
    const ok = await scheduleSession(clin, second, slot(tomorrow(), "09:30", "10:00", { overrideReason: "دو بیمار هم‌زمان روی دو تخت" }));
    expect(ok.id).toBeTruthy();
  });

  it("the database itself refuses overlapping rows (even bypassing the service)", async () => {
    const s = await scheduleSession(clin, episodeId, slot(tomorrow(), "12:00", "13:00"));
    const err23 = await getPool()
      .query(
        `insert into treatment_sessions (organization_id, episode_id, patient_id, facility_id, therapist_id, scheduled_start, scheduled_end)
         select organization_id, episode_id, patient_id, facility_id, therapist_id, scheduled_start + interval '10 min', scheduled_end
         from treatment_sessions where id = $1`,
        [s.id],
      )
      .catch((e) => e);
    expect(err23.code).toBe("23P01");
  });

  it("warns (not blocks) about a second session of the same patient that day", async () => {
    await scheduleSession(clin, episodeId, slot(tomorrow(), "08:00", "08:30"));
    const e = await err(scheduleSession(clin, episodeId, slot(tomorrow(), "16:00", "16:30")));
    expect(reasonOf(e)).toBe("SAME_DAY_SESSION");
    expect((await scheduleSession(clin, episodeId, slot(tomorrow(), "16:00", "16:30", { confirmSameDay: true }))).id).toBeTruthy();
  });

  it("validates times, therapist and episode state", async () => {
    expect((await err(scheduleSession(clin, episodeId, slot(tomorrow(), "11:00", "10:00"))))?.details).toEqual([expect.objectContaining({ field: "endTime" })]);
    expect((await err(scheduleSession(clin, episodeId, { ...slot(tomorrow(), "10:00", "11:00"), therapistId: admin.userId })))?.details).toEqual([
      expect.objectContaining({ field: "therapistId" }),
    ]);
    await updateEpisode(clin, episodeId, { status: "paused", statusReason: "سفر" });
    expect(reasonOf(await err(scheduleSession(clin, episodeId, slot(tomorrow(), "10:00", "11:00"))))).toBe("EPISODE_NOT_ACTIVE");
  });

  it("stores UTC and shows Tehran local time", async () => {
    await scheduleSession(clin, episodeId, slot(tomorrow(), "09:30", "10:15"));
    const { sessions, timeZone } = await listSessions(reception, { date: tomorrow() });
    expect(timeZone).toBe("Asia/Tehran");
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({ localStart: "09:30", localEnd: "10:15", localDate: tomorrow() });
  });

  it("reschedules only scheduled sessions and re-checks overlap", async () => {
    const a = await scheduleSession(clin, episodeId, slot(tomorrow(), "10:00", "10:30"));
    await scheduleSession(clin, await newEpisode(), slot(tomorrow(), "11:00", "11:30"));
    expect(reasonOf(await err(rescheduleSession(clin, a.id, slot(tomorrow(), "11:00", "11:30"))))).toBe("SCHEDULE_OVERLAP");
    await rescheduleSession(clin, a.id, slot(tomorrow(), "12:00", "12:30"));
    expect((await listEpisodeSessions(clin, episodeId))[0].localStart).toBe("12:00");
  });
});

describe("cancel, no-show and discharge", () => {
  it("requires a reason; no-show only after the start; cancelled sessions free the slot", async () => {
    const s = await scheduleSession(clin, episodeId, slot(tomorrow(), "10:00", "11:00"));
    expect((await err(cancelSession(reception, s.id, { kind: "cancelled", reason: "" })))?.code).toBe("VALIDATION_ERROR");
    expect(reasonOf(await err(cancelSession(reception, s.id, { kind: "no_show", reason: "نیامد" })))).toBe("NO_SHOW_IN_FUTURE");
    await cancelSession(reception, s.id, { kind: "cancelled", reason: "صاحب تماس گرفت" });
    expect((await scheduleSession(clin, await newEpisode(), slot(tomorrow(), "10:00", "11:00"))).id).toBeTruthy();
  });

  it("discharging an episode cancels its future sessions", async () => {
    await scheduleSession(clin, episodeId, slot(tomorrow(), "10:00", "11:00"));
    await updateEpisode(clin, episodeId, { status: "discharged", endDate: todayIso(), dischargeReason: "بهبود" });
    const [s] = await listEpisodeSessions(clin, episodeId);
    expect(s.status).toBe("cancelled");
    expect(s.cancelReason).toBe("ترخیص دوره درمان");
  });
});

describe("recording, modalities and finalization", () => {
  it("records a past session, adds modalities with validated parameters and finalizes", async () => {
    const s = await scheduleSession(clin, episodeId, slot(yesterday(), "10:00", "10:45"));
    const defs = await listModalityDefinitions(clin);
    expect(defs.map((d) => d.modalityCode)).toContain("therapeutic_ultrasound");
    const us = defs.find((d) => d.modalityCode === "therapeutic_ultrasound")!;

    const bad = await err(addModality(clin, s.id, { modalityDefinitionId: us.id, parameters: { intensity_w_cm2: 9, nope: 1 } }));
    expect((bad?.details as { field: string }[]).map((d) => d.field).sort()).toEqual(["parameters.intensity_w_cm2", "parameters.nope"]);
    await addModality(clin, s.id, { modalityDefinitionId: us.id, regionCode: "RH", sideCode: "right", parameters: { frequency_mhz: "1", intensity_w_cm2: "۱.۵" } });

    // Finalizing needs a completed session with tolerance recorded.
    expect(reasonOf(await err(finalizeSession(clin, s.id)))).toBe("SESSION_NOT_COMPLETED");
    await recordSession(clin, s.id, { markCompleted: true, responseNotes: "لنگش کمتر", endedTime: "10:40" });
    expect((await err(finalizeSession(clin, s.id)))?.details).toEqual([expect.objectContaining({ field: "toleranceCode" })]);
    await recordSession(clin, s.id, { toleranceCode: "good" });
    await finalizeSession(clin, s.id);

    const full = await getSession(clin, s.id);
    expect(full.session.status).toBe("completed");
    expect(full.session.responseNotes).toBe("لنگش کمتر"); // not cleared by the later partial update
    expect(full.local).toMatchObject({ startedTime: "10:00", endedTime: "10:40" });
    expect(full.modalities[0].performedParameters).toEqual({ frequency_mhz: "1", intensity_w_cm2: 1.5 });

    // After finalization: edits need a reason, modality rows cannot be deleted.
    expect((await err(recordSession(clin, s.id, { nextPlan: "x" })))?.details).toEqual([expect.objectContaining({ field: "amendReason" })]);
    await recordSession(clin, s.id, { nextPlan: "ادامه تردمیل", amendReason: "جاافتادگی در ثبت" });
    expect(reasonOf(await err(deleteModality(clin, full.modalities[0].id)))).toBe("SESSION_FINALIZED");
  });

  it("records §6.5 in full: before treatment, response, exercises, next plan; prescribed apart from performed", async () => {
    const s = await scheduleSession(clin, episodeId, slot(yesterday(), "11:00", "11:45"));
    const us = (await listModalityDefinitions(clin)).find((d) => d.modalityCode === "therapeutic_ultrasound")!;
    // Prescribed parameters are validated like the performed ones, each error on its own field.
    const bad = await err(addModality(clin, s.id, { modalityDefinitionId: us.id, prescribed: { intensity_w_cm2: 9 }, parameters: { intensity_w_cm2: 9 } }));
    expect((bad?.details as { field: string }[]).map((d) => d.field).sort()).toEqual(["parameters.intensity_w_cm2", "prescribed.intensity_w_cm2"]);
    await addModality(clin, s.id, { modalityDefinitionId: us.id, prescribed: { intensity_w_cm2: "1.5" }, parameters: { intensity_w_cm2: "1.2" } });
    const full = await getSession(clin, s.id);
    expect(full.modalities[0]).toMatchObject({ prescribedParameters: { intensity_w_cm2: 1.5 }, performedParameters: { intensity_w_cm2: 1.2 } });

    expect((await err(recordSession(clin, s.id, { followUpDate: addDaysIso(yesterday(), -1) })))?.details).toEqual([expect.objectContaining({ field: "followUpDate" })]);
    await recordSession(clin, s.id, {
      markCompleted: true,
      preNewSymptoms: "لنگش صبحگاهی کمتر",
      preFunctionStatus: "better",
      prePainScore: "۳",
      overallResponse: "immediate_improvement",
      toleranceCode: "good",
      postSessionStatus: "expected_fatigue",
      protocolChange: "شدت اولتراسوند از ۱٫۵ به ۱٫۲ کم شد",
      exerciseNotes: "نشستن و برخاستن ۳×۸",
      followUpDate: addDaysIso(todayIso(), 7),
    });
    expect((await getSession(clin, s.id)).session).toMatchObject({
      preFunctionStatus: "better",
      prePainScore: 3,
      overallResponse: "immediate_improvement",
      postSessionStatus: "expected_fatigue",
      exerciseNotes: "نشستن و برخاستن ۳×۸",
      followUpDate: addDaysIso(todayIso(), 7),
    });

    // The next session starts from this prescription.
    const next = await scheduleSession(clin, episodeId, slot(todayIso(), "08:00", "08:30"));
    expect((await getSession(clin, next.id)).lastPrescribed[us.id]).toEqual({ intensity_w_cm2: 1.5 });
  });

  it("a session's selected measurements join the progress series; a withdrawn one leaves it", async () => {
    await ensureReadyForms(admin); // the center's measures, published
    const gait = (await listMeasureDefinitions(clin, { status: "published" })).find((m) => m.measureCode === "gait_time")!;
    const lameness = (await listMeasureDefinitions(clin, { status: "published" })).find((m) => m.measureCode === "legacy_lameness")!;
    const s = await scheduleSession(clin, episodeId, slot(yesterday(), "13:00", "13:30"));
    expect((await err(recordSessionMeasurement(clin, s.id, { measureDefinitionId: gait.id, value: "900" })))?.details).toEqual([expect.objectContaining({ field: "value" })]);
    const m = await recordSessionMeasurement(clin, s.id, { measureDefinitionId: gait.id, value: "۱۲.۵" });
    await recordSessionMeasurement(clin, s.id, { measureDefinitionId: lameness.id, value: "2", contextCode: "walk" });
    const series = (await getEpisodeProgress(clin, episodeId)).find((x) => x.code === "gait_time")!.series[0];
    expect(series.points).toEqual([expect.objectContaining({ value: 12.5, source: "session" })]);
    expect((await getEpisodeProgress(clin, episodeId)).find((x) => x.code === "legacy_lameness")!.series[0]).toMatchObject({ context: "walk" });
    expect(await listSessionMeasurements(clin, s.id)).toHaveLength(2);
    await withdrawSessionMeasurement(clin, m.id);
    expect((await getEpisodeProgress(clin, episodeId)).find((x) => x.code === "gait_time")).toBeUndefined();
    expect((await err(recordSessionMeasurement(reception, s.id, { measureDefinitionId: gait.id, value: "10" })))?.code).toBe("FORBIDDEN");
  });

  it("a future session cannot be marked completed; reception cannot record", async () => {
    const s = await scheduleSession(clin, episodeId, slot(addDaysIso(todayIso(), 3), "10:00", "10:30"));
    expect(reasonOf(await err(recordSession(clin, s.id, { markCompleted: true })))).toBe("SESSION_IN_FUTURE");
    expect((await err(recordSession(reception, s.id, { responseNotes: "x" })))?.code).toBe("FORBIDDEN");
    expect((await err(getSession(reception, s.id)))?.code).toBe("FORBIDDEN");
  });
});

describe("who books for whom (1 آبان 1405)", () => {
  it("a therapist books and moves only their own appointments; admin and reception book for any therapist", async () => {
    const other = await addMember(admin, orgId, "clinician");
    const ownOnly = await err(scheduleSession(clin, episodeId, { ...slot(tomorrow(), "10:00", "10:30"), therapistId: other.userId }));
    expect(ownOnly?.details).toEqual([expect.objectContaining({ field: "therapistId", rule: "own_schedule" })]);
    const assistant = await addMember(admin, orgId, "assistant");
    expect((await err(scheduleSession(assistant.ctx, episodeId, slot(tomorrow(), "11:00", "11:30"))))?.details).toEqual([
      expect.objectContaining({ rule: "own_schedule" }),
    ]);

    // The center admin and reception choose the therapist.
    const byAdmin = await scheduleSession(admin, episodeId, { ...slot(tomorrow(), "12:00", "12:30"), therapistId: other.userId });
    await scheduleSession(reception, await newEpisode(), slot(tomorrow(), "13:00", "13:30"));
    // A therapist cannot take over or move another therapist's appointment.
    expect((await err(rescheduleSession(clin, byAdmin.id, slot(tomorrow(), "14:00", "14:30"))))?.code).toBe("FORBIDDEN");
    expect((await err(rescheduleSession(other.ctx, byAdmin.id, { ...slot(tomorrow(), "14:00", "14:30"), therapistId: clinId })))?.details).toEqual([
      expect.objectContaining({ rule: "own_schedule" }),
    ]);
    await rescheduleSession(other.ctx, byAdmin.id, { ...slot(tomorrow(), "14:00", "14:30"), therapistId: other.userId });
  });

  it("the center admin does what a therapist does: records, finalizes and manages the episode", async () => {
    const s = await scheduleSession(admin, episodeId, slot(yesterday(), "09:00", "09:30"));
    await recordSession(admin, s.id, { markCompleted: true, toleranceCode: "good" });
    await finalizeSession(admin, s.id);
    expect((await getSession(admin, s.id)).session.finalizedAt).not.toBeNull();
    await prescribeHomeExercise(admin, episodeId, { exerciseName: "راه رفتن آرام", startDate: todayIso() });
    await updateEpisode(admin, episodeId, { status: "paused", statusReason: "سفر صاحب" });
  });
});

describe("«جلسه X از Y» and the sessions page indicators", () => {
  it("counts done out of booked, numbers a session in its plan, and summarizes recent activity", async () => {
    const day = (n: number) => addDaysIso(todayIso(), n);
    const us = (await listModalityDefinitions(clin)).find((d) => d.modalityCode === "therapeutic_ultrasound")!;
    const s1 = await scheduleSession(clin, episodeId, slot(day(-3), "10:00", "10:30"));
    const s2 = await scheduleSession(clin, episodeId, slot(day(-2), "10:00", "10:30"));
    const s3 = await scheduleSession(clin, episodeId, slot(day(-1), "10:00", "10:30"));
    await scheduleSession(clin, episodeId, slot(day(1), "10:00", "10:30"));
    const future = await scheduleSession(clin, episodeId, slot(day(5), "10:00", "10:30"));
    await addModality(clin, s1.id, { modalityDefinitionId: us.id, parameters: {} });
    await recordSession(clin, s1.id, { markCompleted: true, toleranceCode: "good" });
    await finalizeSession(clin, s1.id);
    await recordSession(clin, s2.id, { markCompleted: true, toleranceCode: "poor" });
    await cancelSession(reception, future.id, { kind: "cancelled", reason: "سفر" });
    const other = await newEpisode();
    const missed = await scheduleSession(clin, other, slot(day(-2), "12:00", "12:30"));
    await cancelSession(reception, missed.id, { kind: "no_show", reason: "نیامد" });
    const called = await scheduleSession(clin, other, slot(day(-3), "14:00", "14:30"));
    await cancelSession(reception, called.id, { kind: "cancelled", reason: "تماس گرفت" });

    // The plan is what was booked: cancelled and no-show appointments are not part of it.
    const { items } = await listEpisodes(clin, {});
    expect(items.find((e) => e.id === episodeId)).toMatchObject({ sessionsDone: 2, sessionsPlanned: 4, lastAssessed: null });
    expect(items.find((e) => e.id === other)).toMatchObject({ sessionsDone: 0, sessionsPlanned: 0 });
    expect(await getSession(clin, s2.id)).toMatchObject({ ordinal: 2, planned: 4 });

    const a = await getSessionActivity(clin, { days: 7 });
    expect(a.indicators).toEqual({
      today: 0,
      todayDone: 0,
      awaitingRecord: 1, // s3: its time has passed, not recorded
      awaitingFinalize: 1, // s2: performed, not finalized
      toleranceRecorded: 2,
      toleranceGood: 1,
      cancelled: 1, // the future cancellation is outside the window
      noShow: 1,
    });
    expect(a.recent.map((s) => s.id)).toEqual([s3.id, missed.id, s2.id, called.id, s1.id]);
    expect(a.recent.find((s) => s.id === s1.id)?.services).toEqual([us.labelFa]);
    expect(a.recent.find((s) => s.id === s2.id)?.services).toEqual([]);

    const pending = await getSessionActivity(clin, { pending: "true" });
    expect(pending.recent.map((s) => s.id)).toEqual([s3.id, s2.id]);
    // Scoped to one therapist; tolerance is clinical, so reception does not get it.
    expect((await getSessionActivity(clin, { therapistId: admin.userId })).indicators.toleranceRecorded).toBe(0);
    expect((await err(getSessionActivity(reception, {})))?.code).toBe("FORBIDDEN");
  });
});

describe("home exercises", () => {
  it("prescribes, lists and stops with a reason", async () => {
    const x = await prescribeHomeExercise(clin, episodeId, {
      exerciseName: "نشستن و بلند شدن",
      sets: "3",
      repetitions: "10",
      timesPerDay: "2",
      startDate: todayIso(),
    });
    expect((await err(prescribeHomeExercise(clin, episodeId, { exerciseName: "x", startDate: todayIso(), endDate: yesterday() })))?.code).toBe("VALIDATION_ERROR");
    expect((await err(stopHomeExercise(clin, x.id, { reason: "" })))?.code).toBe("VALIDATION_ERROR");
    await stopHomeExercise(clin, x.id, { reason: "درد" });
    const [row] = await listHomeExercises(clin, episodeId);
    expect(row).toMatchObject({ status: "stopped", stoppedReason: "درد", sets: 3, repetitions: 10 });
    expect((await err(prescribeHomeExercise(reception, episodeId, { exerciseName: "x", startDate: todayIso() })))?.code).toBe("FORBIDDEN");
  });
});

describe("isolation", () => {
  it("another center cannot see, book on or change these sessions", async () => {
    const s = await scheduleSession(clin, episodeId, slot(tomorrow(), "10:00", "10:30"));
    const other = await createOrganization();
    const otherAdmin = await contextFor(other.adminUsername);
    const otherClin = await addMember(otherAdmin, other.organizationId, "clinician");
    expect((await err(getSession(otherClin.ctx, s.id)))?.code).toBe("NOT_FOUND");
    expect((await err(scheduleSession(otherClin.ctx, episodeId, { ...slot(tomorrow(), "15:00", "15:30"), therapistId: otherClin.userId })))?.code).toBe("NOT_FOUND");
    expect((await err(cancelSession(otherClin.ctx, s.id, { kind: "cancelled", reason: "x" })))?.code).toBe("NOT_FOUND");
    expect((await listSessions(otherClin.ctx, { date: tomorrow() })).sessions).toHaveLength(0);
  });
});
