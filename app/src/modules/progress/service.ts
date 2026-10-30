import "server-only";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import { canAccessFacility, requireOrg, type AuthContext, type OrgContext } from "@/modules/auth/context";
import { DEFAULT_REASSESSMENT_DAYS } from "@/modules/organizations/service";
import { getDb, type Executor } from "@/shared/db/client";
import { clinicalGoals, clinicalMeasureDefinitions, clinicalMeasurements, organizations, patients, rehabilitationEpisodes, users } from "@/shared/db/schema";
import type { MeasureOption } from "@/shared/db/schema/assessments";
import { todayIso } from "@/shared/dates/jalali";
import { addDaysIso, utcToZoned } from "@/shared/dates/zoned";
import { errors } from "@/shared/errors/app-error";
import { parseInput } from "@/shared/validation/text";
import { aggregateOutcomes, goalProgress, seriesKey, summarize, type Direction, type GoalProgress, type OutcomeRow, type ProgressPoint, type SeriesSummary } from "./logic";

// «روند بهبود» (P5): the measurements of an episode as series per measure and per side/limb/gait,
// with the change from baseline and progress toward each goal. Read-only; nothing is inferred
// beyond what was measured.

export type ProgressSeries = { key: string; side: string | null; limb: string | null; context: string | null; points: (ProgressPoint & { at: string })[]; summary: SeriesSummary };

export type ProgressGoal = {
  id: string;
  seriesKey: string;
  side: string | null;
  limb: string | null;
  context: string | null;
  target: number;
  unit: string | null;
  direction: Direction;
  status: string;
  dueDate: string | null;
  progress: GoalProgress;
};

export type MeasureProgress = {
  id: string;
  code: string;
  labelFa: string;
  unit: string | null;
  dataType: string;
  min: number | null;
  max: number | null;
  decimals: number;
  direction: Direction;
  options: MeasureOption[];
  series: ProgressSeries[];
  goals: ProgressGoal[];
};

async function orgTimeZone(db: Executor, organizationId: string) {
  const [o] = await db.select({ tz: organizations.timezone }).from(organizations).where(eq(organizations.id, organizationId));
  return o?.tz ?? "Asia/Tehran";
}

async function loadEpisode(db: Executor, c: OrgContext, episodeId: string) {
  const id = parseInput(z.uuid(), episodeId);
  const [e] = await db
    .select({ id: rehabilitationEpisodes.id, facilityId: rehabilitationEpisodes.facilityId, startDate: rehabilitationEpisodes.startDate })
    .from(rehabilitationEpisodes)
    .where(and(eq(rehabilitationEpisodes.id, id), eq(rehabilitationEpisodes.organizationId, c.organizationId)));
  if (!e || !canAccessFacility(c, e.facilityId)) throw errors.notFound();
  return e;
}

/** Every measure of the episode with its series and goals; measures with goals first. */
export async function getEpisodeProgress(ctx: AuthContext, episodeId: string): Promise<MeasureProgress[]> {
  const c = requireOrg(ctx, "episode.read");
  const db = getDb();
  const e = await loadEpisode(db, c, episodeId);
  const tz = await orgTimeZone(db, c.organizationId);
  const [rows, goals] = await Promise.all([
    db
      .select({
        measureId: clinicalMeasureDefinitions.id,
        code: clinicalMeasureDefinitions.measureCode,
        labelFa: clinicalMeasureDefinitions.labelFa,
        unit: clinicalMeasureDefinitions.unitCode,
        dataType: clinicalMeasureDefinitions.dataType,
        min: clinicalMeasureDefinitions.min,
        max: clinicalMeasureDefinitions.max,
        decimals: clinicalMeasureDefinitions.decimals,
        direction: clinicalMeasureDefinitions.directionOfBetterment,
        options: clinicalMeasureDefinitions.options,
        valueNumeric: clinicalMeasurements.valueNumeric,
        valueCode: clinicalMeasurements.valueCode,
        side: clinicalMeasurements.sideCode,
        limb: clinicalMeasurements.limbCode,
        context: clinicalMeasurements.contextCode,
        measuredAt: clinicalMeasurements.measuredAt,
        fromAssessment: sql<boolean>`${clinicalMeasurements.assessmentId} is not null`,
      })
      .from(clinicalMeasurements)
      .innerJoin(clinicalMeasureDefinitions, eq(clinicalMeasureDefinitions.id, clinicalMeasurements.measureDefinitionId))
      .where(and(eq(clinicalMeasurements.organizationId, c.organizationId), eq(clinicalMeasurements.episodeId, e.id), isNull(clinicalMeasurements.supersededAt)))
      .orderBy(asc(clinicalMeasurements.measuredAt)),
    db
      .select({
        id: clinicalGoals.id,
        measureId: clinicalGoals.measureDefinitionId,
        code: clinicalMeasureDefinitions.measureCode,
        labelFa: clinicalMeasureDefinitions.labelFa,
        unit: clinicalMeasureDefinitions.unitCode,
        dataType: clinicalMeasureDefinitions.dataType,
        min: clinicalMeasureDefinitions.min,
        max: clinicalMeasureDefinitions.max,
        decimals: clinicalMeasureDefinitions.decimals,
        measureDirection: clinicalMeasureDefinitions.directionOfBetterment,
        options: clinicalMeasureDefinitions.options,
        side: clinicalGoals.sideCode,
        limb: clinicalGoals.limbCode,
        context: clinicalGoals.contextCode,
        baseline: clinicalGoals.baselineValue,
        target: clinicalGoals.targetValue,
        targetUnit: clinicalGoals.targetUnit,
        direction: clinicalGoals.direction,
        status: clinicalGoals.status,
        dueDate: clinicalGoals.dueDate,
      })
      .from(clinicalGoals)
      .innerJoin(clinicalMeasureDefinitions, eq(clinicalMeasureDefinitions.id, clinicalGoals.measureDefinitionId))
      .where(and(eq(clinicalGoals.organizationId, c.organizationId), eq(clinicalGoals.episodeId, e.id), sql`${clinicalGoals.status} <> 'cancelled'`))
      .orderBy(asc(clinicalGoals.createdAt)),
  ]);

  const measures = new Map<string, MeasureProgress>();
  const ensure = (m: { measureId: string; code: string; labelFa: string; unit: string | null; dataType: string; min: number | null; max: number | null; decimals: number; direction: string; options: MeasureOption[] }) => {
    let mp = measures.get(m.measureId);
    if (!mp) {
      mp = {
        id: m.measureId,
        code: m.code,
        labelFa: m.labelFa,
        unit: m.unit,
        dataType: m.dataType,
        min: m.min,
        max: m.max,
        decimals: m.decimals,
        direction: m.direction as Direction,
        options: m.options,
        series: [],
        goals: [],
      };
      measures.set(m.measureId, mp);
    }
    return mp;
  };

  for (const r of rows) {
    const mp = ensure(r);
    const key = seriesKey(r);
    let s = mp.series.find((x) => x.key === key);
    if (!s) {
      s = { key, side: r.side, limb: r.limb, context: r.context, points: [], summary: summarize([], mp.direction, mp.decimals) };
      mp.series.push(s);
    }
    // Ordinal answers chart by their option value; plain codes stay codes.
    const value = r.valueNumeric ?? (r.dataType === "ordinal" ? (mp.options.find((o) => o.code === r.valueCode)?.value ?? null) : null);
    s.points.push({ at: r.measuredAt.toISOString(), date: utcToZoned(r.measuredAt, tz).dateIso, value, code: r.valueCode, source: r.fromAssessment ? "assessment" : "session" });
  }
  for (const mp of measures.values()) for (const s of mp.series) s.summary = summarize(s.points, mp.direction, mp.decimals);

  const today = todayIso(tz);
  for (const g of goals) {
    const mp = ensure({ ...g, direction: g.measureDirection });
    const key = seriesKey(g);
    const points = mp.series.find((s) => s.key === key)?.points ?? [];
    mp.goals.push({
      id: g.id,
      seriesKey: key,
      side: g.side,
      limb: g.limb,
      context: g.context,
      target: g.target,
      unit: g.targetUnit ?? mp.unit,
      direction: g.direction as Direction,
      status: g.status,
      dueDate: g.dueDate,
      progress: goalProgress({ baseline: g.baseline, target: g.target, direction: g.direction as Direction, status: g.status, dueDate: g.dueDate }, points, mp.decimals, today),
    });
  }

  return [...measures.values()].sort((a, b) => b.goals.length - a.goals.length || b.series.reduce((n, s) => n + s.points.length, 0) - a.series.reduce((n, s) => n + s.points.length, 0));
}

// ---------------------------------------------------------------------------
// Overview (the «روند بهبود» page): active episodes with a short progress summary
// ---------------------------------------------------------------------------

const clinician = alias(users, "clinician");

export async function listProgressOverview(ctx: AuthContext, raw?: unknown) {
  const c = requireOrg(ctx, "episode.read");
  const input = parseInput(z.object({ mine: z.coerce.boolean().optional() }), raw ?? {});
  const db = getDb();
  const scope = c.facilityIds === "all" ? null : c.facilityIds;
  const episodes = await db
    .select({
      id: rehabilitationEpisodes.id,
      patientName: patients.name,
      patientCode: patients.localPatientCode,
      species: patients.speciesCode,
      track: rehabilitationEpisodes.primaryTrack,
      diagnosis: rehabilitationEpisodes.diagnosisText,
      startDate: rehabilitationEpisodes.startDate,
      clinicianName: clinician.fullName,
    })
    .from(rehabilitationEpisodes)
    .innerJoin(patients, eq(patients.id, rehabilitationEpisodes.patientId))
    .leftJoin(clinician, eq(clinician.id, rehabilitationEpisodes.responsibleClinicianId))
    .where(
      and(
        eq(rehabilitationEpisodes.organizationId, c.organizationId),
        eq(rehabilitationEpisodes.status, "active"),
        scope ? inArray(rehabilitationEpisodes.facilityId, scope) : undefined,
        input.mine ? eq(rehabilitationEpisodes.responsibleClinicianId, c.userId) : undefined,
      ),
    )
    .orderBy(desc(rehabilitationEpisodes.startDate))
    .limit(60);
  const summaries = await Promise.all(episodes.map((e) => getEpisodeProgress(c, e.id)));
  return episodes.map((e, i) => {
    const series = summaries[i].flatMap((m) => m.series.map((s) => s.summary));
    const goals = summaries[i].flatMap((m) => m.goals);
    const lastDate = summaries[i].flatMap((m) => m.series.flatMap((s) => s.points.map((p) => p.date))).sort().at(-1) ?? null;
    return {
      ...e,
      measures: summaries[i].length,
      improved: series.filter((s) => s.verdict === "improved").length,
      worsened: series.filter((s) => s.verdict === "worsened").length,
      goals: goals.length,
      goalsReached: goals.filter((g) => g.progress.reached || g.status === "achieved").length,
      goalsOverdue: goals.filter((g) => g.progress.overdue).length,
      lastMeasured: lastDate,
    };
  });
}

// ---------------------------------------------------------------------------
// «پیامد درمان»: how the measures moved across the center's cases
// ---------------------------------------------------------------------------

/**
 * Episodes that were open at some point in [from, to] (optionally one clinical track), and for
 * each measure how many of their series improved, stayed the same or worsened from first to
 * latest value — all values of the episode, so a case started before the range still counts.
 */
export async function getOutcomes(ctx: AuthContext, raw?: unknown) {
  const c = requireOrg(ctx, "episode.read");
  const input = parseInput(z.object({ from: z.iso.date(), to: z.iso.date(), track: z.string().max(40).optional() }), raw ?? {});
  const db = getDb();
  const tz = await orgTimeZone(db, c.organizationId);
  const scope = c.facilityIds === "all" ? null : c.facilityIds;
  const rows = await db
    .select({
      measureId: clinicalMeasureDefinitions.id,
      labelFa: clinicalMeasureDefinitions.labelFa,
      unit: clinicalMeasureDefinitions.unitCode,
      dataType: clinicalMeasureDefinitions.dataType,
      decimals: clinicalMeasureDefinitions.decimals,
      direction: clinicalMeasureDefinitions.directionOfBetterment,
      options: clinicalMeasureDefinitions.options,
      episodeId: clinicalMeasurements.episodeId,
      side: clinicalMeasurements.sideCode,
      limb: clinicalMeasurements.limbCode,
      context: clinicalMeasurements.contextCode,
      valueNumeric: clinicalMeasurements.valueNumeric,
      valueCode: clinicalMeasurements.valueCode,
      measuredAt: clinicalMeasurements.measuredAt,
    })
    .from(clinicalMeasurements)
    .innerJoin(clinicalMeasureDefinitions, eq(clinicalMeasureDefinitions.id, clinicalMeasurements.measureDefinitionId))
    .innerJoin(rehabilitationEpisodes, eq(rehabilitationEpisodes.id, clinicalMeasurements.episodeId))
    .where(
      and(
        eq(clinicalMeasurements.organizationId, c.organizationId),
        isNull(clinicalMeasurements.supersededAt),
        inArray(clinicalMeasureDefinitions.dataType, ["numeric", "ordinal"]),
        sql`${rehabilitationEpisodes.startDate} <= ${input.to}`,
        sql`(${rehabilitationEpisodes.endDate} is null or ${rehabilitationEpisodes.endDate} >= ${input.from})`,
        scope ? inArray(rehabilitationEpisodes.facilityId, scope) : undefined,
        input.track ? eq(rehabilitationEpisodes.primaryTrack, input.track) : undefined,
      ),
    )
    .orderBy(asc(clinicalMeasurements.measuredAt));
  const series = new Map<string, OutcomeRow>();
  for (const r of rows) {
    const key = `${r.measureId}|${r.episodeId}|${seriesKey(r)}`;
    const s = series.get(key) ?? { measureId: r.measureId, labelFa: r.labelFa, unit: r.unit, decimals: r.decimals, direction: r.direction as Direction, episodeId: r.episodeId, key, points: [] };
    const value = r.valueNumeric ?? (r.dataType === "ordinal" ? (r.options.find((o) => o.code === r.valueCode)?.value ?? null) : null);
    s.points.push({ date: utcToZoned(r.measuredAt, tz).dateIso, value, source: "assessment" });
    series.set(key, s);
  }
  return aggregateOutcomes([...series.values()]);
}

// ---------------------------------------------------------------------------
// «نیازمند پیگیری»: active episodes due for reassessment
// ---------------------------------------------------------------------------

/**
 * An active episode is due for reassessment `interval` days after its last finalized assessment
 * (or after its start, when it has none). Returns those due within `horizonDays`, most late first,
 * with the average goal progress for the bar.
 */
export async function listFollowUps(ctx: AuthContext, raw?: unknown) {
  const c = requireOrg(ctx, "episode.read");
  const input = parseInput(z.object({ mine: z.coerce.boolean().optional(), horizonDays: z.coerce.number().int().min(0).max(60).default(3), limit: z.coerce.number().int().min(1).max(50).default(6) }), raw ?? {});
  const db = getDb();
  const [org] = await db.select({ tz: organizations.timezone, settings: organizations.settings }).from(organizations).where(eq(organizations.id, c.organizationId));
  const tz = org?.tz ?? "Asia/Tehran";
  const interval = org?.settings?.reassessmentIntervalDays ?? DEFAULT_REASSESSMENT_DAYS;
  const scope = c.facilityIds === "all" ? null : c.facilityIds;
  const rows = await db
    .select({
      id: rehabilitationEpisodes.id,
      patientName: patients.name,
      species: patients.speciesCode,
      track: rehabilitationEpisodes.primaryTrack,
      startDate: rehabilitationEpisodes.startDate,
      lastAssessed: sql<string | null>`(select to_char(max(a.assessed_at) at time zone ${tz}, 'YYYY-MM-DD') from assessments a where a.episode_id = ${rehabilitationEpisodes.id} and a.status = 'finalized')`,
    })
    .from(rehabilitationEpisodes)
    .innerJoin(patients, eq(patients.id, rehabilitationEpisodes.patientId))
    .where(
      and(
        eq(rehabilitationEpisodes.organizationId, c.organizationId),
        eq(rehabilitationEpisodes.status, "active"),
        scope ? inArray(rehabilitationEpisodes.facilityId, scope) : undefined,
        input.mine ? eq(rehabilitationEpisodes.responsibleClinicianId, c.userId) : undefined,
      ),
    );
  const today = todayIso(tz);
  const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
  const due = rows
    .map((r) => {
      const dueDate = addDaysIso(r.lastAssessed ?? r.startDate, interval);
      return { ...r, dueDate, daysLate: dayDiff(dueDate, today) };
    })
    .filter((r) => r.daysLate >= -input.horizonDays)
    .sort((a, b) => b.daysLate - a.daysLate);
  const top = due.slice(0, input.limit);
  const progress = await Promise.all(top.map((r) => getEpisodeProgress(c, r.id)));
  return {
    interval,
    total: due.length,
    overdue: due.filter((r) => r.daysLate > 0).length,
    items: top.map((r, i) => {
      const percents = progress[i].flatMap((m) => m.goals.map((g) => g.progress.percent)).filter((p): p is number => p !== null);
      return { ...r, goalProgress: percents.length ? Math.round(percents.reduce((s, p) => s + Math.max(0, Math.min(100, p)), 0) / percents.length) : null };
    }),
  };
}
