import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, gte, inArray, isNull, lt, ne, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import { auditFromCtx, recordAudit } from "@/modules/audit/service";
import { canAccessFacility, requireOrg, requirePermission, type AuthContext, type OrgContext } from "@/modules/auth/context";
import { todayIso } from "@/shared/dates/jalali";
import { addDaysIso, utcToZoned, zonedDayRange, zonedToUtc } from "@/shared/dates/zoned";
import { getDb, type Executor } from "@/shared/db/client";
import { isExclusionViolation } from "@/shared/db/errors";
import { resolveFee } from "@/modules/billing/service";
import { offeredBy } from "@/modules/modalities/service";
import {
  facilities,
  invoiceItems,
  owners,
  patientOwners,
  membershipFacilities,
  memberships,
  modalityDefinitions,
  organizations,
  patients,
  rehabilitationEpisodes,
  sessionModalities,
  treatmentSessions,
  users,
  type ModalityParameter,
} from "@/shared/db/schema";
import { BODY_REGIONS, FUNCTION_TRENDS, POST_SESSION_STATUSES, PROGRESS_RATINGS, SESSION_RESPONSES, SIDE_CODES, TOLERANCE_CODES } from "@/shared/db/schema/codes";
import { AppError, errors } from "@/shared/errors/app-error";
import { formBoolean, isoDate, optionalEnum, optionalIsoDate, optionalLongText, parseInput, toLatinDigits } from "@/shared/validation/text";

// ---------------------------------------------------------------------------
// Inputs
// ---------------------------------------------------------------------------

const time = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "ساعت باید به شکل HH:MM باشد.")
  .or(z.literal("24:00"));

const MAX_SESSION_MINUTES = 4 * 60;

export const scheduleSessionInput = z.object({
  date: isoDate(),
  startTime: time,
  endTime: time,
  therapistId: z.uuid(),
  facilityId: z.uuid().optional(),
  preSessionNotes: optionalLongText(3000),
  /** Booking over another session of the same therapist (permission + audited reason). */
  overrideReason: optionalLongText(500),
  /** The user saw the "same patient already has a session that day" warning. */
  confirmSameDay: formBoolean().default(false),
  /** Services planned for this booking (legacy DateReg «انتخاب سرویس»). */
  modalityDefinitionIds: z.array(z.uuid()).max(8).default([]),
  /** Fee per chosen service (rial); empty = the center's price (decision D-24). */
  fees: z.record(z.string(), z.unknown()).default({}),
  /** Legacy MedServiceReg «عضو هدف» of the booked services (one choice, as before). */
  regionCode: optionalEnum(BODY_REGIONS),
});

export const rescheduleSessionInput = scheduleSessionInput.pick({
  date: true,
  startTime: true,
  endTime: true,
  therapistId: true,
  overrideReason: true,
  confirmSameDay: true,
});

export const recordSessionInput = z.object({
  startedTime: time.optional(),
  endedTime: time.optional(),
  preSessionNotes: optionalLongText(3000),
  /** §6.5 «پیش از درمان». */
  preNewSymptoms: optionalLongText(2000),
  preFunctionStatus: optionalEnum(FUNCTION_TRENDS),
  prePainScore: z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? undefined : typeof v === "string" ? toLatinDigits(v) : v),
    z.coerce.number().int().min(0).max(10).optional(),
  ),
  toleranceCode: optionalEnum(TOLERANCE_CODES),
  /** Approved prototype «پاسخ کلی بیمار» / «وضعیت پس از جلسه». */
  overallResponse: optionalEnum(SESSION_RESPONSES),
  postSessionStatus: optionalEnum(POST_SESSION_STATUSES),
  responseNotes: optionalLongText(5000),
  adverseEvent: optionalLongText(3000),
  protocolChange: optionalLongText(2000),
  exerciseNotes: optionalLongText(3000),
  nextPlan: optionalLongText(3000),
  followUpDate: optionalIsoDate(),
  progressRating: optionalEnum(PROGRESS_RATINGS),
  needsComprehensiveAssessment: formBoolean().optional(),
  /** Mark a scheduled session as performed. */
  markCompleted: formBoolean().optional(),
  /** Required to change a finalized session (recorded in the audit trail). */
  amendReason: optionalLongText(500),
});

export const cancelSessionInput = z.object({
  kind: z.enum(["cancelled", "no_show"]),
  reason: optionalLongText(500).pipe(z.string({ error: "دلیل را بنویسید." }).min(1, "دلیل را بنویسید.")),
  /** Also cancel the later open appointments of the same «نوبت‌دهی سری». */
  wholeSeries: formBoolean().default(false),
});

/** Persian weekday of a local date: 0 = شنبه … 6 = جمعه. */
export const persianWeekday = (iso: string) => (new Date(`${iso}T12:00:00Z`).getUTCDay() + 1) % 7;

/** How far ahead a series may reach to find its dates (26 weeks). */
const SERIES_HORIZON_DAYS = 182;

/**
 * «نوبت‌دهی سری»: `count` sessions on the chosen weekdays from `startDate`, same time, therapist
 * and services. Next to single booking, not instead of it — the center or therapist picks either.
 */
export const scheduleSeriesInput = z.object({
  startDate: isoDate(),
  weekdays: z
    .array(z.coerce.number().int().min(0).max(6))
    .default([])
    .refine((d) => d.length > 0, "دست‌کم یک روز هفته را انتخاب کنید."),
  count: z.coerce.number({ error: "تعداد جلسه‌ها را انتخاب کنید." }).int().min(2, "حداقل ۲ جلسه.").max(40, "حداکثر ۴۰ جلسه."),
  startTime: time,
  endTime: time,
  therapistId: z.uuid(),
  facilityId: z.uuid().optional(),
  preSessionNotes: optionalLongText(3000),
  /** Skip dates where the therapist is busy or the patient already has a session, and go on. */
  skipConflicts: formBoolean().default(false),
  modalityDefinitionIds: z.array(z.uuid()).max(8).default([]),
  fees: z.record(z.string(), z.unknown()).default({}),
  regionCode: optionalEnum(BODY_REGIONS),
});

export const listSessionsInput = z.object({
  date: isoDate(),
  days: z.coerce.number().int().min(1).max(31).default(1),
  therapistId: z.uuid().optional(),
  facilityId: z.uuid().optional(),
});

const optionalCount = (max: number) =>
  z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? undefined : typeof v === "string" ? toLatinDigits(v).replace(/[,٬\s]/g, "") : v),
    z.coerce.number().int("عدد صحیح وارد کنید.").min(0).max(max).optional(),
  );

/** One fee value from a form (rial; Persian digits and separators allowed). */
const feeInput = z.preprocess(
  (v) => (v === "" || v === null || v === undefined ? undefined : typeof v === "string" ? toLatinDigits(v).replace(/[,٬\s]/g, "") : v),
  z.coerce.number({ error: "مبلغ معتبر نیست." }).int("مبلغ را به ریال وارد کنید.").min(0).max(100_000_000_000).optional(),
);

export const modalityInput = z.object({
  modalityDefinitionId: z.uuid(),
  /** Legacy «عضو هدف». */
  regionCode: optionalEnum(BODY_REGIONS),
  /** Legacy «ارزیابی پیشرفت» of this service. */
  progressRating: optionalEnum(PROGRESS_RATINGS),
  /** Legacy «زمان تمرین» (minutes). */
  exerciseMinutes: optionalCount(600).refine((v) => v === undefined || v >= 1, "زمان تمرین باید حداقل ۱ دقیقه باشد."),
  /** Legacy «هزینه» (rial). */
  feeAmount: optionalCount(100_000_000_000),
  sideCode: optionalEnum(SIDE_CODES),
  /** Performed («اجراشده») parameters. */
  parameters: z.record(z.string(), z.union([z.string(), z.number()])).default({}),
  /** §6.5/6.6: prescribed («تجویزشده») parameters, kept apart from the performed ones. */
  prescribed: z.record(z.string(), z.union([z.string(), z.number()])).default({}),
  responseCode: optionalEnum(TOLERANCE_CODES),
  notes: optionalLongText(2000),
  amendReason: optionalLongText(500),
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function orgSettings(executor: Executor, organizationId: string) {
  const [o] = await executor
    .select({ timezone: organizations.timezone, settings: organizations.settings })
    .from(organizations)
    .where(eq(organizations.id, organizationId));
  return { timeZone: o?.timezone ?? "Asia/Tehran", slotMinutes: o?.settings?.slotMinutes ?? 30 };
}

/** Facility scope of the caller (decision D-09). */
function facilityScope(c: OrgContext) {
  if (c.facilityIds === "all") return undefined;
  return c.facilityIds.length ? inArray(treatmentSessions.facilityId, c.facilityIds) : sql`false`;
}

function toInstants(date: string, startTime: string, endTime: string, timeZone: string) {
  const start = zonedToUtc(date, startTime, timeZone);
  const end = endTime === "24:00" ? zonedToUtc(addDaysIso(date, 1), "00:00", timeZone) : zonedToUtc(date, endTime, timeZone);
  if (end <= start) throw errors.validation([{ field: "endTime", rule: "after_start", message: "ساعت پایان باید بعد از ساعت شروع باشد." }]);
  if (end.getTime() - start.getTime() > MAX_SESSION_MINUTES * 60_000) {
    throw errors.validation([{ field: "endTime", rule: "max_duration", message: "مدت جلسه حداکثر ۴ ساعت است." }]);
  }
  return { start, end };
}

/**
 * A therapist books only for themselves; the center admin, branch manager and reception
 * (`session.schedule_others`) book for any therapist of the center.
 */
function assertOwnBooking(c: OrgContext, therapistId: string) {
  if (therapistId !== c.userId && !c.permissions.has("session.schedule_others")) {
    throw errors.validation([{ field: "therapistId", rule: "own_schedule", message: "فقط برای خودتان می‌توانید نوبت ثبت کنید." }]);
  }
}

/** The therapist must be an active clinician/assistant of the organization with access to the facility. */
async function assertTherapist(executor: Executor, c: OrgContext, therapistId: string, facilityId: string) {
  const [m] = await executor
    .select({ id: memberships.id })
    .from(memberships)
    .where(
      and(
        eq(memberships.organizationId, c.organizationId),
        eq(memberships.userId, therapistId),
        eq(memberships.status, "active"),
        inArray(memberships.roleCode, ["clinician", "assistant"]),
      ),
    );
  if (!m) throw errors.validation([{ field: "therapistId", rule: "active_therapist", message: "درمانگر انتخاب‌شده عضو فعال این مرکز نیست." }]);
  const restricted = await executor
    .select({ facilityId: membershipFacilities.facilityId })
    .from(membershipFacilities)
    .where(eq(membershipFacilities.membershipId, m.id));
  if (restricted.length && !restricted.some((r) => r.facilityId === facilityId)) {
    throw errors.validation([{ field: "therapistId", rule: "facility", message: "این درمانگر در شعبه‌ی این جلسه کار نمی‌کند." }]);
  }
}

async function overlapping(executor: Executor, organizationId: string, therapistId: string, start: Date, end: Date, excludeId?: string) {
  const patient = alias(patients, "p");
  return executor
    .select({
      id: treatmentSessions.id,
      scheduledStart: treatmentSessions.scheduledStart,
      scheduledEnd: treatmentSessions.scheduledEnd,
      patientName: patient.name,
    })
    .from(treatmentSessions)
    .innerJoin(patient, eq(patient.id, treatmentSessions.patientId))
    .where(
      and(
        eq(treatmentSessions.organizationId, organizationId),
        eq(treatmentSessions.therapistId, therapistId),
        inArray(treatmentSessions.status, ["scheduled", "completed"]),
        lt(treatmentSessions.scheduledStart, end),
        sql`${treatmentSessions.scheduledEnd} > ${start}`,
        excludeId ? ne(treatmentSessions.id, excludeId) : undefined,
      ),
    )
    .orderBy(asc(treatmentSessions.scheduledStart));
}

/** Other active sessions of the same patient on the same local day (warning, not a rule — D-17). */
async function sameDaySessions(executor: Executor, organizationId: string, patientId: string, date: string, timeZone: string, excludeId?: string) {
  const { from, to } = zonedDayRange(date, timeZone);
  return executor
    .select({ id: treatmentSessions.id, scheduledStart: treatmentSessions.scheduledStart, scheduledEnd: treatmentSessions.scheduledEnd })
    .from(treatmentSessions)
    .where(
      and(
        eq(treatmentSessions.organizationId, organizationId),
        eq(treatmentSessions.patientId, patientId),
        inArray(treatmentSessions.status, ["scheduled", "completed"]),
        gte(treatmentSessions.scheduledStart, from),
        lt(treatmentSessions.scheduledStart, to),
        excludeId ? ne(treatmentSessions.id, excludeId) : undefined,
      ),
    );
}

type Slot = { id: string; scheduledStart: Date; scheduledEnd: Date; patientName?: string };
const describeSlots = (rows: Slot[], timeZone: string) =>
  rows.map((r) => ({
    id: r.id,
    patientName: r.patientName,
    start: utcToZoned(r.scheduledStart, timeZone).time,
    end: utcToZoned(r.scheduledEnd, timeZone).time,
  }));

/**
 * Pre-checks for booking or moving a session: override permission, overlaps and the
 * same-day warning. The database EXCLUDE constraint remains the final guard.
 */
async function checkSlot(
  tx: Executor,
  c: OrgContext,
  p: {
    therapistId: string;
    patientId: string;
    date: string;
    start: Date;
    end: Date;
    timeZone: string;
    overrideReason: string | null;
    confirmSameDay: boolean;
    excludeId?: string;
  },
) {
  if (p.overrideReason) requirePermission(c, "session.override_overlap");
  if (!p.overrideReason) {
    const conflicts = await overlapping(tx, c.organizationId, p.therapistId, p.start, p.end, p.excludeId);
    if (conflicts.length) throw overlapError(c, describeSlots(conflicts, p.timeZone));
  }
  if (!p.confirmSameDay) {
    const sameDay = await sameDaySessions(tx, c.organizationId, p.patientId, p.date, p.timeZone, p.excludeId);
    if (sameDay.length) {
      throw errors.conflict("SAME_DAY_SESSION", "این بیمار در همین روز جلسه‌ی دیگری هم دارد. اگر عمداً دو جلسه لازم است، تأیید کنید.", {
        sessions: describeSlots(sameDay, p.timeZone),
      });
    }
  }
}

function overlapError(c: OrgContext, conflicts: ReturnType<typeof describeSlots>) {
  return errors.conflict("SCHEDULE_OVERLAP", "این درمانگر در این بازه جلسه‌ی دیگری دارد.", {
    conflicts,
    canOverride: c.permissions.has("session.override_overlap"),
  });
}

async function loadSession(tx: Executor, c: OrgContext, id: string, forUpdate = false) {
  const q = tx
    .select()
    .from(treatmentSessions)
    .where(and(eq(treatmentSessions.id, id), eq(treatmentSessions.organizationId, c.organizationId), facilityScope(c)));
  const [s] = forUpdate ? await q.for("update") : await q;
  if (!s) throw errors.notFound();
  return s;
}

// ---------------------------------------------------------------------------
// Scheduling
// ---------------------------------------------------------------------------

export async function scheduleSession(ctx: AuthContext, episodeId: string, raw: unknown) {
  const c = requireOrg(ctx, "session.schedule");
  const eid = parseInput(z.uuid(), episodeId);
  const input = parseInput(scheduleSessionInput, raw);
  assertOwnBooking(c, input.therapistId);
  const db = getDb();
  const { timeZone } = await orgSettings(db, c.organizationId);
  const { start, end } = toInstants(input.date, input.startTime, input.endTime, timeZone);

  try {
    return await db.transaction(async (tx) => {
      const { episode, facilityId } = await loadBookableEpisode(tx, c, eid, input.facilityId);
      await assertTherapist(tx, c, input.therapistId, facilityId);
      await checkSlot(tx, c, {
        therapistId: input.therapistId,
        patientId: episode.patientId,
        date: input.date,
        start,
        end,
        timeZone,
        overrideReason: input.overrideReason,
        confirmSameDay: input.confirmSameDay,
      });

      const [row] = await tx
        .insert(treatmentSessions)
        .values({
          organizationId: c.organizationId,
          episodeId: eid,
          patientId: episode.patientId,
          facilityId,
          therapistId: input.therapistId,
          scheduledStart: start,
          scheduledEnd: end,
          preSessionNotes: input.preSessionNotes,
          overlapOverrideReason: input.overrideReason,
          createdBy: c.userId,
          updatedBy: c.userId,
        })
        .returning({ id: treatmentSessions.id });
      await addPlannedServices(tx, c, [row.id], input.modalityDefinitionIds, input.fees, input.regionCode ?? null);
      await recordAudit(tx, {
        ...auditFromCtx(c),
        action: input.overrideReason ? "session.schedule.override_overlap" : "session.schedule",
        entityType: "session",
        entityId: row.id,
        reason: input.overrideReason ?? undefined,
        metadata: { episodeId: eid, therapistId: input.therapistId },
      });
      return row;
    });
  } catch (e) {
    // Two bookings racing for the same slot: the constraint decides.
    if (isExclusionViolation(e, "treatment_sessions_no_overlap")) {
      const conflicts = await overlapping(db, c.organizationId, input.therapistId, start, end);
      throw overlapError(c, describeSlots(conflicts, timeZone));
    }
    throw e;
  }
}

/** The episode a booking is for: in this center, reachable by the caller, active; and its facility. */
async function loadBookableEpisode(tx: Executor, c: OrgContext, episodeId: string, facilityInput?: string) {
  const [episode] = await tx
    .select({ id: rehabilitationEpisodes.id, patientId: rehabilitationEpisodes.patientId, facilityId: rehabilitationEpisodes.facilityId, status: rehabilitationEpisodes.status })
    .from(rehabilitationEpisodes)
    .where(and(eq(rehabilitationEpisodes.id, episodeId), eq(rehabilitationEpisodes.organizationId, c.organizationId)));
  if (!episode || !canAccessFacility(c, episode.facilityId)) throw errors.notFound();
  if (episode.status !== "active") {
    throw errors.businessRule("EPISODE_NOT_ACTIVE", "برای دوره‌ی متوقف یا ترخیص‌شده نوبت ثبت نمی‌شود.");
  }
  const facilityId = facilityInput ?? episode.facilityId;
  const [facility] = await tx
    .select({ id: facilities.id })
    .from(facilities)
    .where(and(eq(facilities.id, facilityId), eq(facilities.organizationId, c.organizationId), eq(facilities.status, "active")));
  if (!facility || !canAccessFacility(c, facilityId)) throw errors.validation([{ field: "facilityId", rule: "facility", message: "شعبه معتبر نیست." }]);
  return { episode, facilityId };
}

/** «انتخاب سرویس» of a booking: the same services and fees on every session booked. */
async function addPlannedServices(
  tx: Executor,
  c: OrgContext,
  sessionIds: string[],
  modalityIds: string[],
  fees: Record<string, unknown>,
  regionCode: string | null = null,
) {
  const serviceIds = [...new Set(modalityIds)];
  if (!serviceIds.length || !sessionIds.length) return;
  const defs = await tx
    .select({ id: modalityDefinitions.id })
    .from(modalityDefinitions)
    .where(
      and(
        inArray(modalityDefinitions.id, serviceIds),
        eq(modalityDefinitions.status, "active"),
        or(isNull(modalityDefinitions.organizationId), eq(modalityDefinitions.organizationId, c.organizationId)),
        offeredBy(c.organizationId),
      ),
    );
  if (defs.length !== serviceIds.length) {
    throw errors.validation([{ field: "modalityDefinitionIds", rule: "exists", message: "سرویس انتخاب‌شده معتبر نیست." }]);
  }
  const feeOf = new Map<string, number | null>();
  for (const id of serviceIds) {
    feeOf.set(id, await resolveFee(tx, c, id, parseInput(feeInput, fees[id]), `fees.${id}`));
  }
  await tx.insert(sessionModalities).values(
    sessionIds.flatMap((sessionId) =>
      serviceIds.map((modalityDefinitionId) => ({
        organizationId: c.organizationId,
        sessionId,
        modalityDefinitionId,
        feeAmount: feeOf.get(modalityDefinitionId),
        regionCode,
        createdBy: c.userId,
        updatedBy: c.userId,
      })),
    ),
  );
}

export type SeriesConflict = { date: string; reason: "overlap" | "same_day"; with: ReturnType<typeof describeSlots> };

/**
 * «نوبت‌دهی سری»: books `count` sessions on the chosen weekdays from the start date. A date where
 * the therapist is busy or the patient already has a session is a conflict: either the whole series
 * is refused with the list of conflicts, or (skipConflicts) that date is skipped and the series
 * continues on the next chosen weekday, up to 26 weeks ahead.
 */
export async function scheduleSeries(ctx: AuthContext, episodeId: string, raw: unknown) {
  const c = requireOrg(ctx, "session.schedule");
  const eid = parseInput(z.uuid(), episodeId);
  const input = parseInput(scheduleSeriesInput, raw);
  assertOwnBooking(c, input.therapistId);
  const db = getDb();
  const { timeZone } = await orgSettings(db, c.organizationId);
  toInstants(input.startDate, input.startTime, input.endTime, timeZone); // same time every day: validate once
  const days = new Set(input.weekdays);

  try {
    return await db.transaction(async (tx) => {
      const { episode, facilityId } = await loadBookableEpisode(tx, c, eid, input.facilityId);
      await assertTherapist(tx, c, input.therapistId, facilityId);

      const planned: { date: string; start: Date; end: Date }[] = [];
      const conflicts: SeriesConflict[] = [];
      for (let i = 0; i <= SERIES_HORIZON_DAYS && planned.length + (input.skipConflicts ? 0 : conflicts.length) < input.count; i++) {
        const date = addDaysIso(input.startDate, i);
        if (!days.has(persianWeekday(date))) continue;
        const { start, end } = toInstants(date, input.startTime, input.endTime, timeZone);
        const busy = await overlapping(tx, c.organizationId, input.therapistId, start, end);
        const sameDay = busy.length ? [] : await sameDaySessions(tx, c.organizationId, episode.patientId, date, timeZone);
        if (busy.length || sameDay.length) {
          conflicts.push({ date, reason: busy.length ? "overlap" : "same_day", with: describeSlots(busy.length ? busy : sameDay, timeZone) });
          continue;
        }
        planned.push({ date, start, end });
      }
      if (!input.skipConflicts && conflicts.length) {
        throw errors.conflict("SERIES_CONFLICTS", `${conflicts.length} تاریخ از این سری تداخل دارد. ساعت یا روزها را عوض کنید یا «رد کردن تاریخ‌های دارای تداخل» را بزنید.`, {
          conflicts,
          planned: planned.map((p) => p.date),
        });
      }
      if (planned.length < input.count) {
        throw errors.validation([{ field: "count", rule: "horizon", message: `در ۲۶ هفته‌ی آینده فقط ${planned.length} تاریخ آزاد پیدا شد؛ تعداد را کم کنید یا روزهای بیشتری انتخاب کنید.` }]);
      }

      const seriesId = randomUUID();
      const rows = await tx
        .insert(treatmentSessions)
        .values(
          planned.map((p) => ({
            organizationId: c.organizationId,
            episodeId: eid,
            patientId: episode.patientId,
            facilityId,
            therapistId: input.therapistId,
            scheduledStart: p.start,
            scheduledEnd: p.end,
            preSessionNotes: input.preSessionNotes,
            seriesId,
            createdBy: c.userId,
            updatedBy: c.userId,
          })),
        )
        .returning({ id: treatmentSessions.id });
      await addPlannedServices(tx, c, rows.map((r) => r.id), input.modalityDefinitionIds, input.fees, input.regionCode ?? null);
      await recordAudit(tx, {
        ...auditFromCtx(c),
        action: "session.schedule_series",
        entityType: "episode",
        entityId: eid,
        metadata: { seriesId, therapistId: input.therapistId, count: rows.length, skipped: conflicts.length },
      });
      return { seriesId, dates: planned.map((p) => p.date), skipped: conflicts };
    });
  } catch (e) {
    // Another booking raced into one of the slots: the constraint decides; nothing was saved.
    if (isExclusionViolation(e, "treatment_sessions_no_overlap")) {
      throw errors.conflict("SERIES_CONFLICTS", "یکی از زمان‌ها همین حالا رزرو شد؛ دوباره ثبت کنید.", { conflicts: [], planned: [] });
    }
    throw e;
  }
}

export async function rescheduleSession(ctx: AuthContext, sessionId: string, raw: unknown) {
  const c = requireOrg(ctx, "session.schedule");
  const id = parseInput(z.uuid(), sessionId);
  const input = parseInput(rescheduleSessionInput, raw);
  assertOwnBooking(c, input.therapistId);
  const db = getDb();
  const { timeZone } = await orgSettings(db, c.organizationId);
  const { start, end } = toInstants(input.date, input.startTime, input.endTime, timeZone);
  try {
    await db.transaction(async (tx) => {
      const s = await loadSession(tx, c, id, true);
      if (s.status !== "scheduled") throw errors.businessRule("SESSION_NOT_SCHEDULED", "فقط نوبت‌های انجام‌نشده جابه‌جا می‌شوند.");
      // Nor can a therapist take over (or move) another therapist's appointment.
      if (s.therapistId !== c.userId && !c.permissions.has("session.schedule_others")) throw errors.forbidden();
      await assertTherapist(tx, c, input.therapistId, s.facilityId);
      await checkSlot(tx, c, {
        therapistId: input.therapistId,
        patientId: s.patientId,
        date: input.date,
        start,
        end,
        timeZone,
        overrideReason: input.overrideReason,
        confirmSameDay: input.confirmSameDay,
        excludeId: id,
      });
      await tx
        .update(treatmentSessions)
        .set({
          scheduledStart: start,
          scheduledEnd: end,
          therapistId: input.therapistId,
          overlapOverrideReason: input.overrideReason,
          updatedAt: new Date(),
          updatedBy: c.userId,
        })
        .where(eq(treatmentSessions.id, id));
      await recordAudit(tx, {
        ...auditFromCtx(c),
        action: input.overrideReason ? "session.reschedule.override_overlap" : "session.reschedule",
        entityType: "session",
        entityId: id,
        reason: input.overrideReason ?? undefined,
      });
    });
  } catch (e) {
    if (isExclusionViolation(e, "treatment_sessions_no_overlap")) {
      throw overlapError(c, describeSlots(await overlapping(db, c.organizationId, input.therapistId, start, end, id), timeZone));
    }
    throw e;
  }
}

export async function cancelSession(ctx: AuthContext, sessionId: string, raw: unknown) {
  const c = requireOrg(ctx, "session.schedule");
  const id = parseInput(z.uuid(), sessionId);
  const input = parseInput(cancelSessionInput, raw);
  await getDb().transaction(async (tx) => {
    const s = await loadSession(tx, c, id, true);
    if (s.status !== "scheduled") throw errors.businessRule("SESSION_NOT_SCHEDULED", "فقط نوبت‌های انجام‌نشده لغو می‌شوند.");
    if (input.kind === "no_show" && s.scheduledStart > new Date()) {
      throw errors.businessRule("NO_SHOW_IN_FUTURE", "«عدم مراجعه» فقط پس از زمان شروع نوبت ثبت می‌شود.");
    }
    await tx
      .update(treatmentSessions)
      .set({ status: input.kind, cancelReason: input.reason, updatedAt: new Date(), updatedBy: c.userId })
      .where(eq(treatmentSessions.id, id));
    await recordAudit(tx, { ...auditFromCtx(c), action: `session.${input.kind}`, entityType: "session", entityId: id, reason: input.reason });
    // «لغو باقی‌مانده‌ی سری»: the later, still-open appointments booked together with this one.
    if (input.wholeSeries && input.kind === "cancelled" && s.seriesId) {
      if (s.therapistId !== c.userId && !c.permissions.has("session.schedule_others")) throw errors.forbidden();
      const rest = await tx
        .update(treatmentSessions)
        .set({ status: "cancelled", cancelReason: input.reason, updatedAt: new Date(), updatedBy: c.userId })
        .where(
          and(
            eq(treatmentSessions.organizationId, c.organizationId),
            eq(treatmentSessions.seriesId, s.seriesId),
            eq(treatmentSessions.status, "scheduled"),
            sql`${treatmentSessions.scheduledStart} > ${s.scheduledStart.toISOString()}::timestamptz`,
          ),
        )
        .returning({ id: treatmentSessions.id });
      await recordAudit(tx, {
        ...auditFromCtx(c),
        action: "session.cancel_series",
        entityType: "session",
        entityId: id,
        reason: input.reason,
        metadata: { seriesId: s.seriesId, cancelled: rest.length },
      });
    }
  });
}

/** Cancels future scheduled sessions of an episode (used when the episode is discharged). */
export async function cancelFutureSessions(tx: Executor, c: OrgContext, episodeId: string, reason: string): Promise<number> {
  const rows = await tx
    .update(treatmentSessions)
    .set({ status: "cancelled", cancelReason: reason, updatedAt: new Date(), updatedBy: c.userId })
    .where(
      and(
        eq(treatmentSessions.organizationId, c.organizationId),
        eq(treatmentSessions.episodeId, episodeId),
        eq(treatmentSessions.status, "scheduled"),
        gte(treatmentSessions.scheduledStart, new Date()),
      ),
    )
    .returning({ id: treatmentSessions.id });
  return rows.length;
}

// ---------------------------------------------------------------------------
// Recording & finalization
// ---------------------------------------------------------------------------

const RECORDABLE_EARLY_MS = 60 * 60_000;
const RECORD_FIELDS = [
  "preSessionNotes",
  "preNewSymptoms",
  "preFunctionStatus",
  "prePainScore",
  "toleranceCode",
  "overallResponse",
  "postSessionStatus",
  "responseNotes",
  "adverseEvent",
  "protocolChange",
  "exerciseNotes",
  "nextPlan",
  "followUpDate",
  "progressRating",
  "needsComprehensiveAssessment",
] as const;

export async function recordSession(ctx: AuthContext, sessionId: string, raw: unknown) {
  const c = requireOrg(ctx, "session.record");
  const id = parseInput(z.uuid(), sessionId);
  const input = parseInput(recordSessionInput, raw);
  const db = getDb();
  const { timeZone } = await orgSettings(db, c.organizationId);
  await db.transaction(async (tx) => {
    const s = await loadSession(tx, c, id, true);
    if (s.status !== "scheduled" && s.status !== "completed") {
      throw errors.businessRule("SESSION_CLOSED", "جلسه‌ی لغوشده یا عدم مراجعه قابل ثبت نیست.");
    }
    if (s.finalizedAt) {
      requirePermission(c, "session.finalize");
      if (!input.amendReason) {
        throw errors.validation([{ field: "amendReason", rule: "required", message: "جلسه نهایی شده است؛ دلیل اصلاح را بنویسید." }]);
      }
    }
    const completing = input.markCompleted && s.status === "scheduled";
    if (completing && s.scheduledStart.getTime() - Date.now() > RECORDABLE_EARLY_MS) {
      throw errors.businessRule("SESSION_IN_FUTURE", "جلسه‌ای که هنوز وقتش نرسیده به‌عنوان انجام‌شده ثبت نمی‌شود.");
    }

    const day = utcToZoned(s.scheduledStart, timeZone).dateIso;
    if (input.followUpDate && input.followUpDate < day) {
      throw errors.validation([{ field: "followUpDate", rule: "after_session", message: "تاریخ پیگیری نمی‌تواند پیش از همین جلسه باشد." }]);
    }
    const startedAt = input.startedTime ? zonedToUtc(day, input.startedTime, timeZone) : completing ? s.scheduledStart : undefined;
    const endedAt = input.endedTime ? zonedToUtc(day, input.endedTime, timeZone) : completing ? s.scheduledEnd : undefined;
    const effectiveStart = startedAt ?? s.startedAt;
    const effectiveEnd = endedAt ?? s.endedAt;
    if (effectiveStart && effectiveEnd && effectiveEnd <= effectiveStart) {
      throw errors.validation([{ field: "endedTime", rule: "after_start", message: "ساعت پایان باید بعد از ساعت شروع باشد." }]);
    }

    // Only keys the caller actually sent are changed (a missing key must not clear a value).
    const sent = new Set(Object.keys((raw ?? {}) as object));
    const changes = Object.fromEntries(
      RECORD_FIELDS.filter((k) => sent.has(k) && input[k] !== undefined).map((k) => [k, input[k]]),
    );
    const amendReason = input.amendReason;
    await tx
      .update(treatmentSessions)
      .set({
        ...changes,
        ...(startedAt ? { startedAt } : {}),
        ...(endedAt ? { endedAt } : {}),
        ...(completing ? { status: "completed" } : {}),
        updatedAt: new Date(),
        updatedBy: c.userId,
      })
      .where(eq(treatmentSessions.id, id));
    await recordAudit(tx, {
      ...auditFromCtx(c),
      action: s.finalizedAt ? "session.amend" : completing ? "session.complete" : "session.record",
      entityType: "session",
      entityId: id,
      reason: amendReason ?? undefined,
      metadata: { fields: Object.keys(changes).join(",") },
    });
  });
}

export async function finalizeSession(ctx: AuthContext, sessionId: string) {
  const c = requireOrg(ctx, "session.finalize");
  const id = parseInput(z.uuid(), sessionId);
  await getDb().transaction(async (tx) => {
    const s = await loadSession(tx, c, id, true);
    if (s.finalizedAt) throw errors.businessRule("ALREADY_FINALIZED", "این جلسه قبلاً نهایی شده است.");
    if (s.status !== "completed") throw errors.businessRule("SESSION_NOT_COMPLETED", "ابتدا جلسه را به‌عنوان انجام‌شده ثبت کنید.");
    if (!s.toleranceCode) {
      throw new AppError("VALIDATION_ERROR", "برای نهایی‌سازی، «تحمل جلسه» را ثبت کنید.", [
        { field: "toleranceCode", rule: "required", message: "پیش از نهایی‌سازی تحمل جلسه را ثبت کنید." },
      ]);
    }
    await tx.update(treatmentSessions).set({ finalizedAt: new Date(), finalizedBy: c.userId, updatedAt: new Date(), updatedBy: c.userId }).where(eq(treatmentSessions.id, id));
    await recordAudit(tx, { ...auditFromCtx(c), action: "session.finalize", entityType: "session", entityId: id });
  });
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

const therapist = alias(users, "therapist");

const sessionListColumns = {
  id: treatmentSessions.id,
  episodeId: treatmentSessions.episodeId,
  patientId: treatmentSessions.patientId,
  patientName: patients.name,
  patientCode: patients.localPatientCode,
  speciesCode: patients.speciesCode,
  therapistId: treatmentSessions.therapistId,
  therapistName: therapist.fullName,
  facilityId: treatmentSessions.facilityId,
  facilityName: facilities.name,
  scheduledStart: treatmentSessions.scheduledStart,
  scheduledEnd: treatmentSessions.scheduledEnd,
  status: treatmentSessions.status,
  cancelReason: treatmentSessions.cancelReason,
  finalizedAt: treatmentSessions.finalizedAt,
  overlapOverrideReason: treatmentSessions.overlapOverrideReason,
  seriesId: treatmentSessions.seriesId,
  primaryTrack: rehabilitationEpisodes.primaryTrack,
};

function withLocalTimes<T extends { scheduledStart: Date; scheduledEnd: Date }>(rows: T[], timeZone: string) {
  return rows.map((r) => {
    const s = utcToZoned(r.scheduledStart, timeZone);
    return { ...r, localDate: s.dateIso, localStart: s.time, localEnd: utcToZoned(r.scheduledEnd, timeZone).time };
  });
}

/** Calendar: sessions of the organization in a range of local days. */
export async function listSessions(ctx: AuthContext, raw: unknown) {
  const c = requireOrg(ctx);
  if (!c.permissions.has("session.schedule") && !c.permissions.has("episode.read")) throw errors.forbidden();
  const input = parseInput(listSessionsInput, raw);
  const db = getDb();
  const { timeZone, slotMinutes } = await orgSettings(db, c.organizationId);
  const from = zonedDayRange(input.date, timeZone).from;
  const to = zonedDayRange(addDaysIso(input.date, input.days - 1), timeZone).to;
  const rows = await db
    .select(sessionListColumns)
    .from(treatmentSessions)
    .innerJoin(patients, eq(patients.id, treatmentSessions.patientId))
    .innerJoin(therapist, eq(therapist.id, treatmentSessions.therapistId))
    .innerJoin(facilities, eq(facilities.id, treatmentSessions.facilityId))
    .innerJoin(rehabilitationEpisodes, eq(rehabilitationEpisodes.id, treatmentSessions.episodeId))
    .where(
      and(
        eq(treatmentSessions.organizationId, c.organizationId),
        facilityScope(c),
        gte(treatmentSessions.scheduledStart, from),
        lt(treatmentSessions.scheduledStart, to),
        input.therapistId ? eq(treatmentSessions.therapistId, input.therapistId) : undefined,
        input.facilityId ? eq(treatmentSessions.facilityId, input.facilityId) : undefined,
      ),
    )
    .orderBy(asc(treatmentSessions.scheduledStart));
  return { timeZone, slotMinutes, sessions: withLocalTimes(rows, timeZone) };
}

export const sessionActivityInput = z.object({
  therapistId: z.uuid().optional(),
  /** Window of the recent indicators and list, in days up to today. */
  days: z.coerce.number().int().min(1).max(90).default(7),
  /** List every session still waiting for its record or finalization, at any date. */
  pending: formBoolean().default(false),
});

/**
 * Indicators of the «جلسات درمان» page and its «جلسات اخیر» list: today's sessions, the
 * documentation backlog (past appointments not recorded, performed sessions not finalized),
 * the share of recorded tolerances that were «خوب», and cancellations in the window.
 * Clinical content (tolerance), so it needs `episode.read`.
 */
export async function getSessionActivity(ctx: AuthContext, raw?: unknown) {
  const c = requireOrg(ctx, "episode.read");
  const input = parseInput(sessionActivityInput, raw ?? {});
  const db = getDb();
  const { timeZone } = await orgSettings(db, c.organizationId);
  const today = todayIso(timeZone);
  const day = zonedDayRange(today, timeZone);
  const since = zonedDayRange(addDaysIso(today, -(input.days - 1)), timeZone).from;
  const now = new Date();
  const at = (d: Date) => sql`${d.toISOString()}::timestamptz`;
  const ts = treatmentSessions;
  const scope = and(eq(ts.organizationId, c.organizationId), facilityScope(c), input.therapistId ? eq(ts.therapistId, input.therapistId) : undefined);
  const inWindow = sql`${ts.scheduledStart} >= ${at(since)} and ${ts.scheduledStart} < ${at(day.to)}`;
  const awaitingRecord = sql`(${ts.status} = 'scheduled' and ${ts.scheduledEnd} < ${at(now)})`;
  const awaitingFinalize = sql`(${ts.status} = 'completed' and ${ts.finalizedAt} is null)`;
  const count = (where: ReturnType<typeof sql>) => sql<number>`(count(*) filter (where ${where}))::int`;

  const [indicators] = await db
    .select({
      today: count(sql`${ts.scheduledStart} >= ${at(day.from)} and ${ts.scheduledStart} < ${at(day.to)} and ${ts.status} <> 'cancelled'`),
      todayDone: count(sql`${ts.scheduledStart} >= ${at(day.from)} and ${ts.scheduledStart} < ${at(day.to)} and ${ts.status} = 'completed'`),
      awaitingRecord: count(awaitingRecord),
      awaitingFinalize: count(awaitingFinalize),
      toleranceRecorded: count(sql`${inWindow} and ${ts.status} = 'completed' and ${ts.toleranceCode} is not null`),
      toleranceGood: count(sql`${inWindow} and ${ts.status} = 'completed' and ${ts.toleranceCode} = 'good'`),
      cancelled: count(sql`${inWindow} and ${ts.status} = 'cancelled'`),
      noShow: count(sql`${inWindow} and ${ts.status} = 'no_show'`),
    })
    .from(ts)
    .where(scope);

  const recent = await db
    .select({
      ...sessionListColumns,
      toleranceCode: ts.toleranceCode,
      services: sql<string[]>`coalesce((select array_agg(md.label_fa order by sm.created_at) from session_modalities sm join modality_definitions md on md.id = sm.modality_definition_id where sm.organization_id = ${ts.organizationId} and sm.session_id = ${ts.id}), '{}')`,
    })
    .from(ts)
    .innerJoin(patients, eq(patients.id, ts.patientId))
    .innerJoin(therapist, eq(therapist.id, ts.therapistId))
    .innerJoin(facilities, eq(facilities.id, ts.facilityId))
    .innerJoin(rehabilitationEpisodes, eq(rehabilitationEpisodes.id, ts.episodeId))
    .where(and(scope, input.pending ? sql`(${awaitingRecord} or ${awaitingFinalize})` : sql`${ts.scheduledStart} >= ${at(since)} and ${ts.scheduledStart} < ${at(now)}`))
    .orderBy(desc(ts.scheduledStart))
    .limit(60);

  return { days: input.days, indicators, recent: withLocalTimes(recent, timeZone) };
}

export async function listEpisodeSessions(ctx: AuthContext, episodeId: string) {
  const c = requireOrg(ctx, "episode.read");
  const eid = parseInput(z.uuid(), episodeId);
  const db = getDb();
  const { timeZone } = await orgSettings(db, c.organizationId);
  const rows = await db
    .select({ ...sessionListColumns, toleranceCode: treatmentSessions.toleranceCode })
    .from(treatmentSessions)
    .innerJoin(patients, eq(patients.id, treatmentSessions.patientId))
    .innerJoin(therapist, eq(therapist.id, treatmentSessions.therapistId))
    .innerJoin(facilities, eq(facilities.id, treatmentSessions.facilityId))
    .innerJoin(rehabilitationEpisodes, eq(rehabilitationEpisodes.id, treatmentSessions.episodeId))
    .where(and(eq(treatmentSessions.organizationId, c.organizationId), eq(treatmentSessions.episodeId, eid), facilityScope(c)))
    .orderBy(asc(treatmentSessions.scheduledStart));
  return withLocalTimes(rows, timeZone);
}

export async function getSession(ctx: AuthContext, sessionId: string) {
  const c = requireOrg(ctx, "episode.read");
  const id = parseInput(z.uuid(), sessionId);
  const db = getDb();
  const { timeZone, slotMinutes } = await orgSettings(db, c.organizationId);
  const [row] = await db
    .select({
      session: treatmentSessions,
      patientName: patients.name,
      patientCode: patients.localPatientCode,
      therapistName: therapist.fullName,
      facilityName: facilities.name,
      primaryTrack: rehabilitationEpisodes.primaryTrack,
      diagnosisText: rehabilitationEpisodes.diagnosisText,
      precautions: rehabilitationEpisodes.precautions,
      // «جلسه ۳ از ۱۰»: place in the episode's booked plan (cancelled and no-show are not in it).
      ordinal: sql<number>`(select count(*)::int from treatment_sessions o where o.organization_id = ${treatmentSessions.organizationId} and o.episode_id = ${treatmentSessions.episodeId} and o.status in ('scheduled', 'completed') and (o.scheduled_start, o.id) <= (${treatmentSessions.scheduledStart}, ${treatmentSessions.id}))`,
      planned: sql<number>`(select count(*)::int from treatment_sessions o where o.organization_id = ${treatmentSessions.organizationId} and o.episode_id = ${treatmentSessions.episodeId} and o.status in ('scheduled', 'completed'))`,
    })
    .from(treatmentSessions)
    .innerJoin(patients, eq(patients.id, treatmentSessions.patientId))
    .innerJoin(therapist, eq(therapist.id, treatmentSessions.therapistId))
    .innerJoin(facilities, eq(facilities.id, treatmentSessions.facilityId))
    .innerJoin(rehabilitationEpisodes, eq(rehabilitationEpisodes.id, treatmentSessions.episodeId))
    .where(and(eq(treatmentSessions.id, id), eq(treatmentSessions.organizationId, c.organizationId), facilityScope(c)));
  if (!row) throw errors.notFound();
  const modalities = await db
    .select({
      id: sessionModalities.id,
      modalityDefinitionId: sessionModalities.modalityDefinitionId,
      modalityCode: modalityDefinitions.modalityCode,
      labelFa: modalityDefinitions.labelFa,
      parameterSchema: modalityDefinitions.parameterSchema,
      regionCode: sessionModalities.regionCode,
      sideCode: sessionModalities.sideCode,
      performedParameters: sessionModalities.performedParameters,
      prescribedParameters: sessionModalities.prescribedParameters,
      responseCode: sessionModalities.responseCode,
      notes: sessionModalities.notes,
      progressRating: sessionModalities.progressRating,
      exerciseMinutes: sessionModalities.exerciseMinutes,
      feeAmount: sessionModalities.feeAmount,
    })
    .from(sessionModalities)
    .innerJoin(modalityDefinitions, eq(modalityDefinitions.id, sessionModalities.modalityDefinitionId))
    .where(and(eq(sessionModalities.organizationId, c.organizationId), eq(sessionModalities.sessionId, id)))
    .orderBy(asc(sessionModalities.createdAt));
  // The prescription of each service in this episode's earlier sessions (latest first), to start
  // from when recording it again (§6.6: prescribed and performed kept apart).
  const earlier = await db
    .select({ modalityDefinitionId: sessionModalities.modalityDefinitionId, prescribed: sessionModalities.prescribedParameters })
    .from(sessionModalities)
    .innerJoin(treatmentSessions, eq(treatmentSessions.id, sessionModalities.sessionId))
    .where(
      and(
        eq(sessionModalities.organizationId, c.organizationId),
        eq(treatmentSessions.episodeId, row.session.episodeId),
        lt(treatmentSessions.scheduledStart, row.session.scheduledStart),
        sql`${sessionModalities.prescribedParameters} <> '{}'::jsonb`,
      ),
    )
    .orderBy(desc(treatmentSessions.scheduledStart));
  const lastPrescribed: Record<string, Record<string, string | number>> = {};
  for (const e of earlier) lastPrescribed[e.modalityDefinitionId] ??= e.prescribed;
  await recordAudit(db, { ...auditFromCtx(c), action: "session.view", entityType: "session", entityId: id });
  const s = row.session;
  const local = utcToZoned(s.scheduledStart, timeZone);
  return {
    ...row,
    timeZone,
    slotMinutes,
    local: {
      date: local.dateIso,
      start: local.time,
      end: utcToZoned(s.scheduledEnd, timeZone).time,
      startedTime: s.startedAt ? utcToZoned(s.startedAt, timeZone).time : null,
      endedTime: s.endedAt ? utcToZoned(s.endedAt, timeZone).time : null,
    },
    modalities,
    lastPrescribed,
  };
}

/** Active clinicians and assistants who can run sessions. */
export async function listTherapists(ctx: AuthContext) {
  const c = requireOrg(ctx);
  if (!c.permissions.has("session.schedule") && !c.permissions.has("episode.read")) throw errors.forbidden();
  return getDb()
    .select({ id: users.id, fullName: users.fullName, roleCode: memberships.roleCode })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(and(eq(memberships.organizationId, c.organizationId), eq(memberships.status, "active"), inArray(memberships.roleCode, ["clinician", "assistant"])))
    .orderBy(users.fullName);
}

// ---------------------------------------------------------------------------
// Modalities
// ---------------------------------------------------------------------------

export async function listModalityDefinitions(ctx: AuthContext) {
  const c = requireOrg(ctx);
  return getDb()
    .select({ id: modalityDefinitions.id, modalityCode: modalityDefinitions.modalityCode, labelFa: modalityDefinitions.labelFa, parameterSchema: modalityDefinitions.parameterSchema })
    .from(modalityDefinitions)
    .where(
      and(
        eq(modalityDefinitions.status, "active"),
        or(isNull(modalityDefinitions.organizationId), eq(modalityDefinitions.organizationId, c.organizationId)),
        offeredBy(c.organizationId),
      ),
    )
    .orderBy(asc(modalityDefinitions.sortOrder), asc(modalityDefinitions.labelFa));
}

/**
 * Validates a modality's parameters against the definition's schema; unknown keys are rejected.
 * `prefix` names the form fields the errors belong to (`parameters` = performed, `prescribed`).
 */
export function validateParameters(schema: ModalityParameter[], values: Record<string, string | number>, prefix: "parameters" | "prescribed" = "parameters") {
  const out: Record<string, string | number> = {};
  const details: { field: string; rule: string; message: string }[] = [];
  const byKey = new Map(schema.map((p) => [p.key, p]));
  for (const [key, raw] of Object.entries(values)) {
    const p = byKey.get(key);
    if (!p) {
      details.push({ field: `${prefix}.${key}`, rule: "unknown", message: "پارامتر ناشناخته." });
      continue;
    }
    if (raw === "" || raw === null || raw === undefined) continue;
    if (p.type === "option") {
      if (!p.options?.some((o) => o.value === String(raw))) details.push({ field: `${prefix}.${key}`, rule: "option", message: "گزینه معتبر نیست." });
      else out[key] = String(raw);
    } else {
      const n = typeof raw === "number" ? raw : Number(String(raw).replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))));
      if (!Number.isFinite(n)) details.push({ field: `${prefix}.${key}`, rule: "number", message: "عدد معتبر نیست." });
      else if ((p.min !== undefined && n < p.min) || (p.max !== undefined && n > p.max)) {
        details.push({ field: `${prefix}.${key}`, rule: "range", message: `باید بین ${p.min} و ${p.max} ${p.unit ?? ""} باشد.`.trim() });
      } else out[key] = n;
    }
  }
  if (details.length) throw errors.validation(details);
  return out;
}

/** Performed and prescribed parameters together, so one form reports every wrong value at once. */
function validateBoth(schema: ModalityParameter[], performed: Record<string, string | number>, prescribed: Record<string, string | number>) {
  const errs: unknown[] = [];
  let a: Record<string, string | number> = {};
  let b: Record<string, string | number> = {};
  try {
    a = validateParameters(schema, performed, "parameters");
  } catch (e) {
    errs.push(...(((e as { details?: unknown[] }).details as unknown[]) ?? []));
  }
  try {
    b = validateParameters(schema, prescribed, "prescribed");
  } catch (e) {
    errs.push(...(((e as { details?: unknown[] }).details as unknown[]) ?? []));
  }
  if (errs.length) throw errors.validation(errs as { field: string; rule: string; message: string }[]);
  return { performed: a, prescribed: b };
}

async function sessionForModalities(tx: Executor, c: OrgContext, sessionId: string, amendReason: string | null) {
  const s = await loadSession(tx, c, sessionId, true);
  if (s.status !== "scheduled" && s.status !== "completed") throw errors.businessRule("SESSION_CLOSED", "به جلسه‌ی لغوشده خدمت اضافه نمی‌شود.");
  if (s.finalizedAt) {
    requirePermission(c, "session.finalize");
    if (!amendReason) throw errors.validation([{ field: "amendReason", rule: "required", message: "جلسه نهایی شده است؛ دلیل اصلاح را بنویسید." }]);
  }
  return s;
}

export async function addModality(ctx: AuthContext, sessionId: string, raw: unknown) {
  const c = requireOrg(ctx, "session.record");
  const sid = parseInput(z.uuid(), sessionId);
  const input = parseInput(modalityInput, raw);
  return getDb().transaction(async (tx) => {
    const s = await sessionForModalities(tx, c, sid, input.amendReason);
    const [def] = await tx
      .select({ id: modalityDefinitions.id, parameterSchema: modalityDefinitions.parameterSchema })
      .from(modalityDefinitions)
      .where(
        and(
          eq(modalityDefinitions.id, input.modalityDefinitionId),
          eq(modalityDefinitions.status, "active"),
          or(isNull(modalityDefinitions.organizationId), eq(modalityDefinitions.organizationId, c.organizationId)),
          offeredBy(c.organizationId),
        ),
      );
    if (!def) throw errors.validation([{ field: "modalityDefinitionId", rule: "exists", message: "خدمت انتخاب‌شده معتبر نیست." }]);
    const { performed, prescribed } = validateBoth(def.parameterSchema, input.parameters, input.prescribed);
    const [row] = await tx
      .insert(sessionModalities)
      .values({
        organizationId: c.organizationId,
        sessionId: sid,
        modalityDefinitionId: def.id,
        regionCode: input.regionCode,
        sideCode: input.sideCode,
        performedParameters: performed,
        prescribedParameters: prescribed,
        responseCode: input.responseCode,
        notes: input.notes,
        progressRating: input.progressRating,
        exerciseMinutes: input.exerciseMinutes,
        feeAmount: await resolveFee(tx, c, def.id, input.feeAmount, "feeAmount"),
        createdBy: c.userId,
        updatedBy: c.userId,
      })
      .returning({ id: sessionModalities.id });
    await recordAudit(tx, {
      ...auditFromCtx(c),
      action: s.finalizedAt ? "session.amend.modality_add" : "session.modality_add",
      entityType: "session",
      entityId: sid,
      reason: input.amendReason ?? undefined,
    });
    return row;
  });
}

export async function deleteModality(ctx: AuthContext, modalityId: string) {
  const c = requireOrg(ctx, "session.record");
  const id = parseInput(z.uuid(), modalityId);
  await getDb().transaction(async (tx) => {
    const [m] = await tx
      .select({ sessionId: sessionModalities.sessionId })
      .from(sessionModalities)
      .where(and(eq(sessionModalities.id, id), eq(sessionModalities.organizationId, c.organizationId)));
    if (!m) throw errors.notFound();
    const s = await loadSession(tx, c, m.sessionId, true);
    // Removing a recorded service after finalization would rewrite history (requirements §5.2).
    if (s.finalizedAt) throw errors.businessRule("SESSION_FINALIZED", "خدمت جلسه‌ی نهایی‌شده حذف نمی‌شود.");
    const [invoiced] = await tx.select({ id: invoiceItems.id }).from(invoiceItems).where(eq(invoiceItems.sessionModalityId, id)).limit(1);
    if (invoiced) throw errors.businessRule("SERVICE_INVOICED", "این خدمت در فاکتور آمده است و حذف نمی‌شود.");
    await tx.delete(sessionModalities).where(eq(sessionModalities.id, id));
    await recordAudit(tx, { ...auditFromCtx(c), action: "session.modality_delete", entityType: "session", entityId: m.sessionId });
  });
}

/**
 * Booking without clinical access (reception): the patient, their active episode as a booking
 * target only (start date and responsible therapist — no diagnosis), and upcoming appointments.
 */
export async function getBookingTarget(ctx: AuthContext, patientId: string) {
  const c = requireOrg(ctx, "session.schedule");
  const pid = parseInput(z.uuid(), patientId);
  const db = getDb();
  const { timeZone } = await orgSettings(db, c.organizationId);
  const owner = alias(owners, "owner");
  const [patient] = await db
    .select({ id: patients.id, name: patients.name, code: patients.localPatientCode, speciesCode: patients.speciesCode, ownerName: owner.fullName })
    .from(patients)
    .leftJoin(patientOwners, and(eq(patientOwners.patientId, patients.id), eq(patientOwners.isPrimary, true)))
    .leftJoin(owner, eq(owner.id, patientOwners.ownerId))
    .where(and(eq(patients.id, pid), eq(patients.organizationId, c.organizationId), isNull(patients.archivedAt)));
  if (!patient) throw errors.notFound();
  const clinician = alias(users, "clinician");
  const episodes = await db
    .select({
      id: rehabilitationEpisodes.id,
      facilityId: rehabilitationEpisodes.facilityId,
      startDate: rehabilitationEpisodes.startDate,
      targetBodyCodes: rehabilitationEpisodes.targetBodyCodes,
      clinicianName: clinician.fullName,
    })
    .from(rehabilitationEpisodes)
    .leftJoin(clinician, eq(clinician.id, rehabilitationEpisodes.responsibleClinicianId))
    .where(and(eq(rehabilitationEpisodes.organizationId, c.organizationId), eq(rehabilitationEpisodes.patientId, pid), eq(rehabilitationEpisodes.status, "active")))
    .orderBy(desc(rehabilitationEpisodes.startDate));
  const episode = episodes.find((e) => canAccessFacility(c, e.facilityId)) ?? null;
  const upcoming = await db
    .select({ id: treatmentSessions.id, scheduledStart: treatmentSessions.scheduledStart, scheduledEnd: treatmentSessions.scheduledEnd, therapistName: therapist.fullName, seriesId: treatmentSessions.seriesId })
    .from(treatmentSessions)
    .innerJoin(therapist, eq(therapist.id, treatmentSessions.therapistId))
    .where(
      and(
        eq(treatmentSessions.organizationId, c.organizationId),
        eq(treatmentSessions.patientId, pid),
        eq(treatmentSessions.status, "scheduled"),
        gte(treatmentSessions.scheduledStart, new Date()),
        facilityScope(c),
      ),
    )
    .orderBy(asc(treatmentSessions.scheduledStart))
    .limit(30);
  return { patient, episode, upcoming: withLocalTimes(upcoming, timeZone) };
}

/** Time zone and booking step of the active organization (for forms). */
export async function getSchedulingSettings(ctx: AuthContext) {
  const c = requireOrg(ctx);
  return orgSettings(getDb(), c.organizationId);
}

/**
 * Legacy DateReg: picking a date shows «وقت‌های ثبت‌شده در این تاریخ» (all bookings of the
 * center that day, with the guardian's name) and the services this patient already has that day.
 */
export async function listDayBookings(ctx: AuthContext, episodeId: string, date: unknown) {
  const c = requireOrg(ctx, "session.schedule");
  const eid = parseInput(z.uuid(), episodeId);
  const day = parseInput(isoDate(), date);
  const db = getDb();
  const { timeZone } = await orgSettings(db, c.organizationId);
  const [episode] = await db
    .select({ patientId: rehabilitationEpisodes.patientId, facilityId: rehabilitationEpisodes.facilityId })
    .from(rehabilitationEpisodes)
    .where(and(eq(rehabilitationEpisodes.id, eid), eq(rehabilitationEpisodes.organizationId, c.organizationId)));
  if (!episode || !canAccessFacility(c, episode.facilityId)) throw errors.notFound();
  const { from, to } = zonedDayRange(day, timeZone);
  const owner = alias(owners, "owner");
  const rows = await db
    .select({
      id: treatmentSessions.id,
      patientId: treatmentSessions.patientId,
      patientName: patients.name,
      ownerName: owner.fullName,
      therapistName: therapist.fullName,
      scheduledStart: treatmentSessions.scheduledStart,
      scheduledEnd: treatmentSessions.scheduledEnd,
      status: treatmentSessions.status,
    })
    .from(treatmentSessions)
    .innerJoin(patients, eq(patients.id, treatmentSessions.patientId))
    .innerJoin(therapist, eq(therapist.id, treatmentSessions.therapistId))
    .leftJoin(patientOwners, and(eq(patientOwners.patientId, patients.id), eq(patientOwners.isPrimary, true)))
    .leftJoin(owner, eq(owner.id, patientOwners.ownerId))
    .where(
      and(
        eq(treatmentSessions.organizationId, c.organizationId),
        facilityScope(c),
        gte(treatmentSessions.scheduledStart, from),
        lt(treatmentSessions.scheduledStart, to),
        inArray(treatmentSessions.status, ["scheduled", "completed"]),
      ),
    )
    .orderBy(asc(treatmentSessions.scheduledStart));
  const own = rows.filter((r) => r.patientId === episode.patientId).map((r) => r.id);
  const services = own.length
    ? await db
        .select({ sessionId: sessionModalities.sessionId, labelFa: modalityDefinitions.labelFa })
        .from(sessionModalities)
        .innerJoin(modalityDefinitions, eq(modalityDefinitions.id, sessionModalities.modalityDefinitionId))
        .where(and(eq(sessionModalities.organizationId, c.organizationId), inArray(sessionModalities.sessionId, own)))
    : [];
  return {
    date: day,
    sessions: withLocalTimes(rows, timeZone).map((r) => ({
      id: r.id,
      patientName: r.patientName,
      ownerName: r.ownerName,
      therapistName: r.therapistName,
      status: r.status,
      localDate: r.localDate,
      localStart: r.localStart,
      localEnd: r.localEnd,
      isThisPatient: r.patientId === episode.patientId,
    })),
    patientServices: services,
  };
}

/** Fill in or correct a service row (legacy MedServiceReg fields). */
export async function updateModality(ctx: AuthContext, modalityId: string, raw: unknown) {
  const c = requireOrg(ctx, "session.record");
  const id = parseInput(z.uuid(), modalityId);
  const input = parseInput(modalityInput.omit({ modalityDefinitionId: true }), raw);
  await getDb().transaction(async (tx) => {
    const [m] = await tx
      .select({
        sessionId: sessionModalities.sessionId,
        parameterSchema: modalityDefinitions.parameterSchema,
        modalityDefinitionId: sessionModalities.modalityDefinitionId,
        feeAmount: sessionModalities.feeAmount,
      })
      .from(sessionModalities)
      .innerJoin(modalityDefinitions, eq(modalityDefinitions.id, sessionModalities.modalityDefinitionId))
      .where(and(eq(sessionModalities.id, id), eq(sessionModalities.organizationId, c.organizationId)));
    if (!m) throw errors.notFound();
    // An unchanged fee needs no permission; an empty field keeps the current fee (or the price).
    const fee =
      input.feeAmount === undefined
        ? (m.feeAmount ?? (await resolveFee(tx, c, m.modalityDefinitionId, undefined, "feeAmount")))
        : input.feeAmount === m.feeAmount
          ? m.feeAmount
          : await resolveFee(tx, c, m.modalityDefinitionId, input.feeAmount, "feeAmount");
    if (fee !== m.feeAmount) {
      const [invoiced] = await tx
        .select({ id: invoiceItems.id })
        .from(invoiceItems)
        .where(and(eq(invoiceItems.sessionModalityId, id), eq(invoiceItems.active, true)))
        .limit(1);
      if (invoiced) throw errors.validation([{ field: "feeAmount", rule: "invoiced", message: "این خدمت فاکتور شده است؛ برای تغییر هزینه، مرکز باید ابتدا فاکتور را باطل کند." }]);
    }
    const s = await sessionForModalities(tx, c, m.sessionId, input.amendReason);
    const { performed, prescribed } = validateBoth(m.parameterSchema, input.parameters, input.prescribed);
    await tx
      .update(sessionModalities)
      .set({
        regionCode: input.regionCode ?? null,
        progressRating: input.progressRating ?? null,
        exerciseMinutes: input.exerciseMinutes ?? null,
        feeAmount: fee,
        performedParameters: performed,
        prescribedParameters: prescribed,
        updatedAt: new Date(),
        updatedBy: c.userId,
      })
      .where(eq(sessionModalities.id, id));
    await recordAudit(tx, {
      ...auditFromCtx(c),
      action: s.finalizedAt ? "session.amend.modality_update" : "session.modality_update",
      entityType: "session",
      entityId: m.sessionId,
      reason: input.amendReason ?? undefined,
    });
  });
}
