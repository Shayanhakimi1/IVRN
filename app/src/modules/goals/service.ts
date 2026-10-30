import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { auditFromCtx, recordAudit } from "@/modules/audit/service";
import { canAccessFacility, requireOrg, type AuthContext, type OrgContext } from "@/modules/auth/context";
import { getDb, type Executor } from "@/shared/db/client";
import {
  clinicalGoalRevisions,
  clinicalGoals,
  clinicalMeasureDefinitions,
  clinicalMeasurements,
  patients,
  rehabilitationEpisodes,
  users,
} from "@/shared/db/schema";
import { BETTERMENT_DIRECTIONS, GAIT_CONTEXTS, GOAL_STATUSES, LIMB_CODES, SIDE_CODES } from "@/shared/db/schema/codes";
import { errors } from "@/shared/errors/app-error";
import { optionalLongText, parseInput, toLatinDigits } from "@/shared/validation/text";

// Treatment goals (requirements §6.5, PAGE_SPEC «اهداف»): measure, baseline, target, unit,
// direction of improvement, due date, status and outcome. A goal only compares values of the
// same measure and unit; every later change keeps a reason in clinical_goal_revisions.

const toNumber = (v: unknown) => (v === "" || v === null || v === undefined ? undefined : typeof v === "string" ? Number(toLatinDigits(v)) : v);
const requiredNumber = () => z.preprocess(toNumber, z.number({ error: "مقدار عددی لازم است." }).finite());
const optionalNumber = () => z.preprocess(toNumber, z.number({ error: "عدد معتبر نیست." }).finite().optional());
const optionalCode = <T extends readonly [string, ...string[]]>(values: T) =>
  z.preprocess((v) => (v === "" ? undefined : v), z.enum(values).optional());
const optionalDate = z.preprocess((v) => (v === "" ? undefined : v), z.iso.date("تاریخ معتبر نیست.").optional());

export const goalInput = z.object({
  measureDefinitionId: z.uuid({ error: "معیار را انتخاب کنید." }),
  limbCode: optionalCode(LIMB_CODES),
  sideCode: optionalCode(SIDE_CODES),
  contextCode: optionalCode(GAIT_CONTEXTS),
  baselineValue: optionalNumber(),
  targetValue: requiredNumber(),
  /** Must equal the measure's unit: a goal never mixes units (AC-07). */
  targetUnit: z.string().trim().max(20).optional(),
  direction: z.enum(BETTERMENT_DIRECTIONS).optional(),
  dueDate: optionalDate,
  notes: optionalLongText(1000),
  /** §6.4: a weight goal is set only with the veterinarian's approval. */
  vetApproved: z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean()).default(false),
});

export const goalUpdateInput = z.object({
  reason: z.string().trim().min(5, "دلیل تغییر هدف را بنویسید.").max(1000),
  targetValue: optionalNumber(),
  dueDate: optionalDate,
  status: z.enum(GOAL_STATUSES).optional(),
  outcomeValue: optionalNumber(),
  notes: optionalLongText(1000).optional(),
});

const listInput = z.object({ episodeId: z.uuid().optional(), status: z.enum(GOAL_STATUSES).optional() });

function facilityScope(c: OrgContext) {
  if (c.facilityIds === "all") return undefined;
  return c.facilityIds.length ? inArray(rehabilitationEpisodes.facilityId, c.facilityIds) : sql`false`;
}

async function loadEpisode(db: Executor, c: OrgContext, episodeId: string) {
  const eid = parseInput(z.uuid(), episodeId);
  const [ep] = await db.select().from(rehabilitationEpisodes).where(and(eq(rehabilitationEpisodes.id, eid), eq(rehabilitationEpisodes.organizationId, c.organizationId)));
  if (!ep || !canAccessFacility(c, ep.facilityId)) throw errors.notFound();
  return ep;
}

function checkAgainstMeasure(
  m: typeof clinicalMeasureDefinitions.$inferSelect,
  values: { target?: number; baseline?: number; outcome?: number },
  unit: string | undefined,
) {
  const d: { field: string; rule: string; message: string }[] = [];
  const mUnit = m.unitCode ?? "score";
  if (unit && unit !== mUnit) d.push({ field: "targetUnit", rule: "unit", message: `واحد هدف باید همان واحد معیار (${mUnit}) باشد.` });
  for (const [field, v] of [
    ["targetValue", values.target],
    ["baselineValue", values.baseline],
    ["outcomeValue", values.outcome],
  ] as const) {
    if (v === undefined) continue;
    if ((m.min != null && v < m.min) || (m.max != null && v > m.max)) {
      d.push({ field, rule: "range", message: `خارج از دامنه‌ی معیار (${m.min ?? "…"} تا ${m.max ?? "…"} ${mUnit}) است.` });
    } else if (m.dataType !== "numeric" && !m.options.some((o) => o.value === v)) {
      d.push({ field, rule: "level", message: "این مقدار یکی از سطح‌های مقیاس نیست." });
    }
  }
  if (d.length) throw errors.validation(d);
}

export async function createGoal(ctx: AuthContext, episodeId: string, raw: unknown) {
  const c = requireOrg(ctx, "goal.manage");
  const input = parseInput(goalInput, raw);
  const db = getDb();
  const ep = await loadEpisode(db, c, episodeId);
  if (ep.status === "discharged") throw errors.businessRule("EPISODE_DISCHARGED", "برای دوره‌ی ترخیص‌شده هدف تازه ثبت نمی‌شود.");
  const [m] = await db.select().from(clinicalMeasureDefinitions).where(eq(clinicalMeasureDefinitions.id, input.measureDefinitionId));
  if (!m || (m.organizationId && m.organizationId !== c.organizationId)) throw errors.validation([{ field: "measureDefinitionId", rule: "exists", message: "معیار پیدا نشد." }]);
  if (m.status !== "published") throw errors.validation([{ field: "measureDefinitionId", rule: "published", message: "فقط معیار منتشرشده هدف می‌گیرد." }]);
  checkAgainstMeasure(m, { target: input.targetValue, baseline: input.baselineValue }, input.targetUnit);
  if (m.measureCode === "body_weight" && !input.vetApproved) {
    throw errors.validation([{ field: "vetApproved", rule: "required", message: "هدف وزن فقط با تأیید دامپزشک ثبت می‌شود." }]);
  }
  const direction = input.direction ?? m.directionOfBetterment;
  if (direction === "none") throw errors.validation([{ field: "direction", rule: "required", message: "جهت بهبود این هدف را مشخص کنید." }]);
  if (input.baselineValue !== undefined && (direction === "higher" || direction === "lower")) {
    const worse = direction === "higher" ? input.targetValue <= input.baselineValue : input.targetValue >= input.baselineValue;
    if (worse) throw errors.validation([{ field: "targetValue", rule: "direction", message: "هدف با جهت بهبود معیار سازگار نیست." }]);
  }
  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(clinicalGoals)
      .values({
        organizationId: c.organizationId,
        episodeId: ep.id,
        measureDefinitionId: m.id,
        limbCode: input.limbCode ?? null,
        sideCode: input.sideCode ?? null,
        contextCode: input.contextCode ?? null,
        baselineValue: input.baselineValue ?? null,
        targetValue: input.targetValue,
        targetUnit: m.unitCode ?? "score",
        direction,
        dueDate: input.dueDate ?? null,
        notes: input.notes,
        createdBy: c.userId,
        updatedBy: c.userId,
      })
      .returning({ id: clinicalGoals.id });
    await recordAudit(tx, {
      ...auditFromCtx(c),
      action: "goal.create",
      entityType: "goal",
      entityId: row.id,
      metadata: m.measureCode === "body_weight" ? { vetApproved: true } : undefined,
    });
    return row;
  });
}

export async function updateGoal(ctx: AuthContext, goalId: string, raw: unknown) {
  const c = requireOrg(ctx, "goal.manage");
  const input = parseInput(goalUpdateInput, raw);
  const gid = parseInput(z.uuid(), goalId);
  const db = getDb();
  await db.transaction(async (tx) => {
    const [g] = await tx.select().from(clinicalGoals).where(and(eq(clinicalGoals.id, gid), eq(clinicalGoals.organizationId, c.organizationId))).for("update");
    if (!g) throw errors.notFound();
    await loadEpisode(tx, c, g.episodeId);
    const [m] = await tx.select().from(clinicalMeasureDefinitions).where(eq(clinicalMeasureDefinitions.id, g.measureDefinitionId));
    checkAgainstMeasure(m, { target: input.targetValue, outcome: input.outcomeValue }, undefined);
    const next = {
      targetValue: input.targetValue ?? g.targetValue,
      dueDate: input.dueDate ?? g.dueDate,
      status: input.status ?? g.status,
      outcomeValue: input.outcomeValue ?? g.outcomeValue,
      notes: input.notes === undefined ? g.notes : input.notes,
    };
    if ((next.status === "achieved" || next.status === "not_achieved") && next.outcomeValue == null) {
      throw errors.validation([{ field: "outcomeValue", rule: "required", message: "برای بستن هدف، مقدار نتیجه را ثبت کنید." }]);
    }
    const changes: Record<string, { from: unknown; to: unknown }> = {};
    for (const k of Object.keys(next) as (keyof typeof next)[]) {
      if (next[k] !== g[k]) changes[k] = { from: g[k], to: next[k] };
    }
    if (Object.keys(changes).length === 0) throw errors.validation([{ field: "reason", rule: "unchanged", message: "چیزی تغییر نکرده است." }]);
    await tx.update(clinicalGoals).set({ ...next, updatedAt: new Date(), updatedBy: c.userId }).where(eq(clinicalGoals.id, g.id));
    await tx.insert(clinicalGoalRevisions).values({ organizationId: c.organizationId, goalId: g.id, reason: input.reason, changes, revisedBy: c.userId });
    await recordAudit(tx, { ...auditFromCtx(c), action: "goal.update", entityType: "goal", entityId: g.id, reason: input.reason });
  });
}

/** Goals with the latest measured value of the same measure (same limb/context), if any. */
export async function listGoals(ctx: AuthContext, raw?: unknown) {
  const c = requireOrg(ctx, "episode.read");
  const input = parseInput(listInput, raw ?? {});
  const db = getDb();
  const rows = await db
    .select({
      id: clinicalGoals.id,
      episodeId: clinicalGoals.episodeId,
      patientId: rehabilitationEpisodes.patientId,
      patientName: patients.name,
      patientCode: patients.localPatientCode,
      primaryTrack: rehabilitationEpisodes.primaryTrack,
      measureDefinitionId: clinicalGoals.measureDefinitionId,
      measureLabel: clinicalMeasureDefinitions.labelFa,
      measureCode: clinicalMeasureDefinitions.measureCode,
      scaleVersion: clinicalMeasureDefinitions.scaleVersion,
      dataType: clinicalMeasureDefinitions.dataType,
      options: clinicalMeasureDefinitions.options,
      limbCode: clinicalGoals.limbCode,
      sideCode: clinicalGoals.sideCode,
      contextCode: clinicalGoals.contextCode,
      baselineValue: clinicalGoals.baselineValue,
      targetValue: clinicalGoals.targetValue,
      targetUnit: clinicalGoals.targetUnit,
      direction: clinicalGoals.direction,
      dueDate: clinicalGoals.dueDate,
      status: clinicalGoals.status,
      outcomeValue: clinicalGoals.outcomeValue,
      notes: clinicalGoals.notes,
      updatedAt: clinicalGoals.updatedAt,
    })
    .from(clinicalGoals)
    .innerJoin(rehabilitationEpisodes, eq(rehabilitationEpisodes.id, clinicalGoals.episodeId))
    .innerJoin(patients, eq(patients.id, rehabilitationEpisodes.patientId))
    .innerJoin(clinicalMeasureDefinitions, eq(clinicalMeasureDefinitions.id, clinicalGoals.measureDefinitionId))
    .where(
      and(
        eq(clinicalGoals.organizationId, c.organizationId),
        facilityScope(c),
        input.episodeId ? eq(clinicalGoals.episodeId, input.episodeId) : undefined,
        input.status ? eq(clinicalGoals.status, input.status) : undefined,
      ),
    )
    .orderBy(asc(clinicalGoals.status), asc(clinicalGoals.dueDate), desc(clinicalGoals.id))
    .limit(200);
  if (rows.length === 0) return [];
  const latest = await db
    .selectDistinctOn([clinicalMeasurements.episodeId, clinicalMeasurements.measureDefinitionId, clinicalMeasurements.limbCode, clinicalMeasurements.contextCode], {
      episodeId: clinicalMeasurements.episodeId,
      measureDefinitionId: clinicalMeasurements.measureDefinitionId,
      limbCode: clinicalMeasurements.limbCode,
      contextCode: clinicalMeasurements.contextCode,
      value: clinicalMeasurements.valueNumeric,
      measuredAt: clinicalMeasurements.measuredAt,
    })
    .from(clinicalMeasurements)
    .where(
      and(
        eq(clinicalMeasurements.organizationId, c.organizationId),
        sql`${clinicalMeasurements.supersededAt} is null`,
        inArray(clinicalMeasurements.episodeId, [...new Set(rows.map((r) => r.episodeId))]),
      ),
    )
    .orderBy(clinicalMeasurements.episodeId, clinicalMeasurements.measureDefinitionId, clinicalMeasurements.limbCode, clinicalMeasurements.contextCode, desc(clinicalMeasurements.measuredAt));
  return rows.map((g) => ({
    ...g,
    latest:
      latest.find(
        (l) =>
          l.episodeId === g.episodeId &&
          l.measureDefinitionId === g.measureDefinitionId &&
          (l.limbCode ?? null) === (g.limbCode ?? null) &&
          (l.contextCode ?? null) === (g.contextCode ?? null),
      ) ?? null,
  }));
}

export async function listGoalRevisions(ctx: AuthContext, goalId: string) {
  const c = requireOrg(ctx, "episode.read");
  const gid = parseInput(z.uuid(), goalId);
  return getDb()
    .select({ id: clinicalGoalRevisions.id, reason: clinicalGoalRevisions.reason, changes: clinicalGoalRevisions.changes, revisedAt: clinicalGoalRevisions.revisedAt, by: users.fullName })
    .from(clinicalGoalRevisions)
    .innerJoin(users, eq(users.id, clinicalGoalRevisions.revisedBy))
    .where(and(eq(clinicalGoalRevisions.goalId, gid), eq(clinicalGoalRevisions.organizationId, c.organizationId)))
    .orderBy(desc(clinicalGoalRevisions.revisedAt));
}
