import { and, asc, desc, eq, getTableColumns } from "drizzle-orm";
import { z } from "zod";
import { auditFromCtx, recordAudit } from "@/modules/audit/service";
import { canAccessFacility, requireOrg, type AuthContext, type OrgContext } from "@/modules/auth/context";
import { getDb, type Executor } from "@/shared/db/client";
import { exerciseGuides, homeExercisePrescriptions, rehabilitationEpisodes } from "@/shared/db/schema";
import { errors } from "@/shared/errors/app-error";
import { todayIso } from "@/shared/dates/jalali";
import { utcToZoned } from "@/shared/dates/zoned";
import { faText, isoDate, optionalIsoDate, optionalLongText, parseInput } from "@/shared/validation/text";

// Legacy HomeExercises.aspx designed these fields but never stored them (docs/p1/01-legacy-logic.md §1.5).

const count = (min: number, max: number) =>
  z.preprocess((v) => (v === "" || v === null ? undefined : v), z.coerce.number().int().min(min).max(max).optional());

export const homeExerciseInput = z
  .object({
    /** Legacy «نوع تمرین». */
    exerciseName: faText(200),
    /** Legacy «تعداد تکرار در روز». */
    repetitions: count(1, 500),
    /** Legacy «زمان هر تمرین» (minutes). */
    durationMinutes: count(1, 240),
    /** Legacy «تعداد جلسات». */
    sessionsCount: count(1, 365),
    instructions: optionalLongText(3000),
    sets: count(1, 50),
    timesPerDay: count(1, 12),
    /** Defaults to the registration day (legacy «تاریخ ثبت»). */
    startDate: isoDate().optional(),
    endDate: optionalIsoDate(),
    sessionId: z.uuid().optional(),
    /** The center's training video/photo guide shown with it on the owner's link. */
    guideId: z.preprocess((v) => (v === "" ? undefined : v), z.uuid().optional()),
  })
  .refine((e) => !e.endDate || !e.startDate || e.endDate >= e.startDate, { path: ["endDate"], message: "تاریخ پایان نباید قبل از شروع باشد." });

export const stopHomeExerciseInput = z.object({
  reason: optionalLongText(500).pipe(z.string({ error: "دلیل توقف را بنویسید." }).min(1, "دلیل توقف را بنویسید.")),
});

async function episodeFor(tx: Executor, c: OrgContext, episodeId: string) {
  const [e] = await tx
    .select({ id: rehabilitationEpisodes.id, status: rehabilitationEpisodes.status, facilityId: rehabilitationEpisodes.facilityId })
    .from(rehabilitationEpisodes)
    .where(and(eq(rehabilitationEpisodes.id, episodeId), eq(rehabilitationEpisodes.organizationId, c.organizationId)));
  if (!e || !canAccessFacility(c, e.facilityId)) throw errors.notFound();
  return e;
}

export async function listHomeExercises(ctx: AuthContext, episodeId: string) {
  const c = requireOrg(ctx, "episode.read");
  const id = parseInput(z.uuid(), episodeId);
  const db = getDb();
  await episodeFor(db, c, id);
  return db
    .select({ ...getTableColumns(homeExercisePrescriptions), guideTitle: exerciseGuides.title })
    .from(homeExercisePrescriptions)
    .leftJoin(exerciseGuides, eq(exerciseGuides.id, homeExercisePrescriptions.guideId))
    .where(and(eq(homeExercisePrescriptions.organizationId, c.organizationId), eq(homeExercisePrescriptions.episodeId, id)))
    .orderBy(asc(homeExercisePrescriptions.status), desc(homeExercisePrescriptions.startDate));
}

export async function prescribeHomeExercise(ctx: AuthContext, episodeId: string, raw: unknown) {
  const c = requireOrg(ctx, "home_exercise.manage");
  const id = parseInput(z.uuid(), episodeId);
  const input = parseInput(homeExerciseInput, raw);
  return getDb().transaction(async (tx) => {
    const e = await episodeFor(tx, c, id);
    if (e.status === "discharged") throw errors.businessRule("EPISODE_DISCHARGED", "برای دوره‌ی ترخیص‌شده تمرین تجویز نمی‌شود.");
    if (input.guideId) {
      const [g] = await tx
        .select({ id: exerciseGuides.id })
        .from(exerciseGuides)
        .where(and(eq(exerciseGuides.id, input.guideId), eq(exerciseGuides.organizationId, c.organizationId), eq(exerciseGuides.status, "active")));
      if (!g) throw errors.validation([{ field: "guideId", rule: "exists", message: "فیلم آموزشی انتخاب‌شده در این مرکز نیست." }]);
    }
    const [row] = await tx
      .insert(homeExercisePrescriptions)
      .values({ ...input, startDate: input.startDate ?? todayIso(), organizationId: c.organizationId, episodeId: id, createdBy: c.userId, updatedBy: c.userId })
      .returning({ id: homeExercisePrescriptions.id });
    await recordAudit(tx, { ...auditFromCtx(c), action: "home_exercise.prescribe", entityType: "episode", entityId: id });
    return row;
  });
}

export async function stopHomeExercise(ctx: AuthContext, exerciseId: string, raw: unknown) {
  const c = requireOrg(ctx, "home_exercise.manage");
  const id = parseInput(z.uuid(), exerciseId);
  const { reason } = parseInput(stopHomeExerciseInput, raw);
  await getDb().transaction(async (tx) => {
    const [x] = await tx
      .select({ episodeId: homeExercisePrescriptions.episodeId, status: homeExercisePrescriptions.status })
      .from(homeExercisePrescriptions)
      .where(and(eq(homeExercisePrescriptions.id, id), eq(homeExercisePrescriptions.organizationId, c.organizationId)));
    if (!x) throw errors.notFound();
    await episodeFor(tx, c, x.episodeId);
    if (x.status !== "active") throw errors.businessRule("ALREADY_STOPPED", "این تمرین قبلاً متوقف شده است.");
    await tx
      .update(homeExercisePrescriptions)
      .set({ status: "stopped", stoppedReason: reason, updatedAt: new Date(), updatedBy: c.userId })
      .where(eq(homeExercisePrescriptions.id, id));
    await recordAudit(tx, { ...auditFromCtx(c), action: "home_exercise.stop", entityType: "episode", entityId: x.episodeId, reason });
  });
}

/**
 * Legacy rule («حذف تمرین فقط در روز ... جاری»): a prescription can be deleted only on the
 * day it was registered; afterwards it is stopped with a reason so the history stays.
 */
export async function deleteHomeExercise(ctx: AuthContext, exerciseId: string) {
  const c = requireOrg(ctx, "home_exercise.manage");
  const id = parseInput(z.uuid(), exerciseId);
  await getDb().transaction(async (tx) => {
    const [x] = await tx
      .select({ episodeId: homeExercisePrescriptions.episodeId, createdAt: homeExercisePrescriptions.createdAt })
      .from(homeExercisePrescriptions)
      .where(and(eq(homeExercisePrescriptions.id, id), eq(homeExercisePrescriptions.organizationId, c.organizationId)));
    if (!x) throw errors.notFound();
    await episodeFor(tx, c, x.episodeId);
    if (utcToZoned(x.createdAt, "Asia/Tehran").dateIso !== todayIso()) {
      throw errors.businessRule("DELETE_ONLY_SAME_DAY", "تمرین فقط در روز ثبت حذف می‌شود؛ برای روزهای بعد آن را متوقف کنید.");
    }
    await tx.delete(homeExercisePrescriptions).where(eq(homeExercisePrescriptions.id, id));
    await recordAudit(tx, { ...auditFromCtx(c), action: "home_exercise.delete", entityType: "episode", entityId: x.episodeId });
  });
}
