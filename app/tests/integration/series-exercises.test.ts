/**
 * 1 آبان 1405 (third round): series booking next to single booking, booking for reception without
 * the clinical record, the center's training videos and the owner's program link, the assessment
 * comparison and the outcome summary.
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { compareAssessments } from "@/modules/assessments/compare";
import { createAssessment, finalizeAssessment, saveDraft } from "@/modules/assessments/service";
import type { AuthContext } from "@/modules/auth/context";
import { createEpisode } from "@/modules/episodes/service";
import { addGuideMedia, createGuide, createOwnerLink, getOwnerLink, listGuides, loadOwnerProgram, removeGuideMedia, revokeOwnerLink, setGuideStatus } from "@/modules/exercises/service";
import { listMeasureDefinitions, publishMeasureDefinition } from "@/modules/measures/service";
import { createPatient } from "@/modules/patients/service";
import { getOutcomes } from "@/modules/progress/service";
import { listHomeExercises, prescribeHomeExercise } from "@/modules/sessions/home-exercises";
import { cancelSession, getBookingTarget, listEpisodeSessions, persianWeekday, scheduleSeries, scheduleSession } from "@/modules/sessions/service";
import { getTemplate, importStarterTemplate, publishVersion } from "@/modules/templates/service";
import { todayIso } from "@/shared/dates/jalali";
import { addDaysIso } from "@/shared/dates/zoned";
import type { AppError } from "@/shared/errors/app-error";
import { addMember, closeMigrator, contextFor, createOrganization, newEpisodeInput, newPatientInput, resetDb } from "../support/fixtures";

const err = async (p: Promise<unknown>) => (await p.then(() => null).catch((e) => e)) as AppError | null;

let orgId: string;
let admin: AuthContext;
let clin: AuthContext;
let clinId: string;
let reception: AuthContext;
let episodeId: string;
let patientId: string;

beforeEach(async () => {
  await resetDb();
  const org = await createOrganization();
  orgId = org.organizationId;
  admin = await contextFor(org.adminUsername);
  const c = await addMember(admin, orgId, "clinician");
  clin = c.ctx;
  clinId = c.userId;
  reception = (await addMember(admin, orgId, "reception")).ctx;
  const p = await createPatient(clin, newPatientInput());
  patientId = p.id;
  episodeId = (await createEpisode(clin, p.id, newEpisodeInput())).id;
});
afterAll(closeMigrator);

/** The next date (from tomorrow) that falls on the Persian weekday (0 = شنبه). */
const nextWeekday = (wd: number) => {
  let d = addDaysIso(todayIso(), 1);
  while (persianWeekday(d) !== wd) d = addDaysIso(d, 1);
  return d;
};

const series = (extra: Record<string, unknown> = {}) => ({
  startDate: nextWeekday(0),
  weekdays: [0, 3], // شنبه و سه‌شنبه
  count: 4,
  startTime: "10:00",
  endTime: "10:30",
  therapistId: clinId,
  ...extra,
});

describe("نوبت‌دهی سری", () => {
  it("books N sessions on the chosen weekdays with one series id; single booking still works", async () => {
    expect(persianWeekday("2026-10-24")).toBe(0); // a Saturday is شنبه
    const r = await scheduleSeries(clin, episodeId, series());
    expect(r.dates).toHaveLength(4);
    expect(r.dates.map(persianWeekday)).toEqual([0, 3, 0, 3]);
    const sessions = (await listEpisodeSessions(clin, episodeId)).filter((s) => s.status === "scheduled");
    expect(sessions).toHaveLength(4);
    expect(new Set(sessions.map((s) => s.seriesId))).toEqual(new Set([r.seriesId]));
    // A single appointment on another day is still a single booking.
    const single = await scheduleSession(clin, episodeId, { date: nextWeekday(1), startTime: "11:00", endTime: "11:30", therapistId: clinId });
    expect((await listEpisodeSessions(clin, episodeId)).find((s) => s.id === single.id)?.seriesId).toBeNull();
  });

  it("refuses a series with conflicts (listing them), or skips them on request and keeps the count", async () => {
    const first = nextWeekday(0);
    await scheduleSession(admin, episodeId, { date: first, startTime: "10:00", endTime: "10:30", therapistId: clinId });
    const refused = await err(scheduleSeries(clin, episodeId, series()));
    expect(refused?.code).toBe("CONFLICT");
    const details = refused?.details as { reason: string; conflicts: { date: string; reason: string }[] };
    expect(details.reason).toBe("SERIES_CONFLICTS");
    expect(details.conflicts.map((c) => c.date)).toEqual([first]);

    const r = await scheduleSeries(clin, episodeId, series({ skipConflicts: "on" }));
    expect(r.dates).toHaveLength(4);
    expect(r.dates).not.toContain(first);
    expect(r.skipped.map((s) => s.date)).toEqual([first]);
  });

  it("a therapist books a series only for themselves; reception books for any therapist", async () => {
    const other = await addMember(admin, orgId, "clinician");
    expect((await err(scheduleSeries(clin, episodeId, series({ therapistId: other.userId }))))?.details).toEqual([expect.objectContaining({ rule: "own_schedule" })]);
    const r = await scheduleSeries(reception, episodeId, series({ therapistId: other.userId, weekdays: [1], count: 3 }));
    expect(r.dates.map(persianWeekday)).toEqual([1, 1, 1]);
    expect((await err(scheduleSeries(clin, episodeId, series({ weekdays: [] }))))?.code).toBe("VALIDATION_ERROR");
  });

  it("«لغو باقی‌مانده‌ی سری» cancels the later open sessions of the series only", async () => {
    const r = await scheduleSeries(clin, episodeId, series());
    const sessions = (await listEpisodeSessions(clin, episodeId)).sort((a, b) => +new Date(a.scheduledStart) - +new Date(b.scheduledStart));
    await cancelSession(clin, sessions[1].id, { kind: "cancelled", reason: "سفر صاحب", wholeSeries: "on" });
    const after = await listEpisodeSessions(clin, episodeId);
    const statusOf = (id: string) => after.find((s) => s.id === id)?.status;
    expect(statusOf(sessions[0].id)).toBe("scheduled");
    expect([1, 2, 3].map((i) => statusOf(sessions[i].id))).toEqual(["cancelled", "cancelled", "cancelled"]);
    expect(r.seriesId).toBeTruthy();
  });

  it("reception's booking page shows who treats the patient and the upcoming sessions, nothing clinical", async () => {
    await scheduleSeries(reception, episodeId, series());
    const t = await getBookingTarget(reception, patientId);
    expect(t.episode).toMatchObject({ id: episodeId });
    expect(t.episode).not.toHaveProperty("diagnosisText");
    expect(t.upcoming).toHaveLength(4);
    expect(t.upcoming[0]).toHaveProperty("localDate");
  });
});

// A minimal MP4 header: a box whose type at offset 4 is «ftyp».
const mp4 = () => ({ name: "sit-stand.mp4", bytes: new Uint8Array([0, 0, 0, 0x18, ...Buffer.from("ftypisom"), 0, 0, 2, 0, ...Buffer.from("isomiso2"), 0, 0, 0, 8]) });
const exe = () => ({ name: "x.mp4", bytes: new Uint8Array([77, 90, 0, 0, 1, 2, 3, 4]) });

describe("فیلم‌های آموزشی and the owner's program link", () => {
  it("the admin or a therapist records a guide with a video; reception cannot", async () => {
    expect((await err(createGuide(reception, { title: "نشستن و بلند شدن" })))?.code).toBe("FORBIDDEN");
    const g = await createGuide(clin, { title: "نشستن و بلند شدن", description: "۱۰ بار، آرام." });
    const v = await addGuideMedia(admin, g.id, mp4(), { caption: "نمای از کنار" });
    expect(v.kind).toBe("video");
    expect((await err(addGuideMedia(clin, g.id, exe(), {})))?.code).toBe("VALIDATION_ERROR");
    const [listed] = await listGuides(clin);
    expect(listed.media).toHaveLength(1);
    expect(listed.media[0].url).toMatch(/^\/api\/v1\/files\//);
    expect(listed.media[0].fileId).toBe(v.id);
    await removeGuideMedia(clin, listed.media[0].id);
    expect((await listGuides(clin))[0].media).toHaveLength(0);
  });

  it("the owner opens the program by link: active exercises with the guide's video and the next sessions", async () => {
    const g = await createGuide(clin, { title: "نشستن و بلند شدن", description: "پشت صاف بماند." });
    await addGuideMedia(clin, g.id, mp4(), {});
    await prescribeHomeExercise(clin, episodeId, { exerciseName: "Sit to stand", repetitions: "10", guideId: g.id });
    expect((await listHomeExercises(clin, episodeId))[0].guideTitle).toBe("نشستن و بلند شدن");
    await scheduleSeries(clin, episodeId, series({ count: 2 }));

    // Another center's guide is refused.
    const other = await createOrganization({ name: "مرکز دیگر" });
    const otherAdmin = await contextFor(other.adminUsername);
    const foreign = await createGuide(otherAdmin, { title: "تمرین مرکز دیگر" });
    expect((await err(prescribeHomeExercise(clin, episodeId, { exerciseName: "x", guideId: foreign.id })))?.code).toBe("VALIDATION_ERROR");

    const link = await createOwnerLink(clin, episodeId);
    const token = link.url.split("/h/")[1];
    const p = await loadOwnerProgram(token);
    expect(p).toMatchObject({ petName: expect.any(String), discharged: false });
    expect(p!.exercises[0]).toMatchObject({ guideTitle: "نشستن و بلند شدن", guideDescription: "پشت صاف بماند.", repetitions: 10 });
    expect(p!.exercises[0].media[0]).toMatchObject({ kind: "video", mimeType: "video/mp4" });
    expect(p!.upcoming).toHaveLength(2);
    expect(JSON.stringify(p)).not.toContain("diagnosis"); // nothing clinical beyond the program
    expect((await getOwnerLink(clin, episodeId))?.lastOpenedAt).not.toBeNull();

    // A new link replaces the old; revoking stops it.
    const second = await createOwnerLink(clin, episodeId);
    expect(await loadOwnerProgram(token)).toBeNull();
    await revokeOwnerLink(clin, episodeId);
    expect(await loadOwnerProgram(second.url.split("/h/")[1])).toBeNull();
    expect(await loadOwnerProgram("not-a-real-token-at-all-xx")).toBeNull();

    // Archived guides leave the picker but the prescribed exercise keeps showing it.
    await setGuideStatus(clin, g.id, "archived");
    expect(await listGuides(clin)).toHaveLength(0);
    const third = await createOwnerLink(clin, episodeId);
    expect((await loadOwnerProgram(third.url.split("/h/")[1]))!.exercises[0].guideTitle).toBe("نشستن و بلند شدن");
  });
});

describe("مقایسه‌ی ارزیابی‌ها and پیامد درمان", () => {
  async function neuroForm() {
    const r = await importStarterTemplate(admin, "neurologic");
    for (const m of (await listMeasureDefinitions(admin)).filter((x) => x.organizationId)) await publishMeasureDefinition(admin, m.id);
    await publishVersion(admin, r.draftVersionId);
    return (await getTemplate(admin, r.id)).template.id;
  }

  it("compares every field of the first and latest assessment, and counts outcomes per measure", async () => {
    const templateId = await neuroForm();
    const e = (await createEpisode(clin, patientId, { ...newEpisodeInput(), primaryTrack: "neurology" })).id;
    // Finalized assessments are immutable (a trigger refuses edits), so they are recorded in order.
    const assess = async (kind: string, answers: unknown[]) => {
      const a = await createAssessment(clin, e, { templateId, kind });
      await saveDraft(clin, a.id, { answers });
      await finalizeAssessment(clin, a.id);
      return a.id;
    };
    expect((await compareAssessments(clin, e)).rows).toEqual([]); // fewer than two
    const first = await assess("initial", [{ field: "mobility", value: "assisted" }, { field: "gait_time", value: "20" }]);
    await assess("progress", [{ field: "mobility", value: "assisted" }, { field: "gait_time", value: "16" }]);
    const last = await assess("progress", [{ field: "mobility", value: "independent" }, { field: "gait_time", value: "12.5" }]);

    const c = await compareAssessments(clin, e);
    expect([c.from?.id, c.to?.id]).toEqual([first, last]);
    const row = (key: string) => c.rows.find((r) => r.key === key);
    expect(row("mobility")).toMatchObject({ change: "changed", delta: null });
    expect(row("gait_time")).toMatchObject({ change: "changed", delta: -7.5 });
    expect(c.changed).toBeGreaterThanOrEqual(2);

    const outcomes = await getOutcomes(admin, { from: addDaysIso(todayIso(), -30), to: todayIso() });
    const gait = outcomes.find((o) => o.labelFa && o.cases === 1 && o.medianChange === -7.5);
    expect(gait).toMatchObject({ compared: 1, improved: 1, worsened: 0 }); // shorter gait time is better
    expect((await getOutcomes(admin, { from: addDaysIso(todayIso(), -30), to: todayIso(), track: "orthopedics" })).length).toBe(0);
  });
});
