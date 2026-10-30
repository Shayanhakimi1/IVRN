import "server-only";
import { and, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { can, requireOrg, type AuthContext } from "@/modules/auth/context";
import { getDb } from "@/shared/db/client";
import { clinicalGoals, modalityDefinitions, organizations, patients, rehabilitationEpisodes, sessionModalities, treatmentSessions, users } from "@/shared/db/schema";
import { CLINICAL_TRACKS } from "@/shared/db/schema/codes";
import { isoToJalaliParts, todayIso, toFaDigits } from "@/shared/dates/jalali";
import { addDaysIso, zonedToUtc } from "@/shared/dates/zoned";
import { parseInput } from "@/shared/validation/text";

// Center report (P5, report.view): what happened in a date range, from recorded data only.
// Weeks start on Saturday; months are Jalali; dates are the center's local dates. Revenue needs
// billing.manage. Rates are shown with their counts so a small denominator is visible.

export const reportInput = z
  .object({
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
  })
  .refine((v) => !v.from || !v.to || v.from <= v.to, { path: ["to"], message: "تاریخ پایان باید بعد از تاریخ شروع باشد." });

const JALALI_MONTHS = ["فروردین", "اردیبهشت", "خرداد", "تیر", "مرداد", "شهریور", "مهر", "آبان", "آذر", "دی", "بهمن", "اسفند"];

/** Saturday on or before the date (Persian week). */
function weekStart(iso: string) {
  const d = new Date(`${iso}T00:00:00Z`).getUTCDay(); // 0 Sun … 6 Sat
  return addDaysIso(iso, -((d + 1) % 7));
}

const monthKey = (iso: string) => {
  const { jy, jm } = isoToJalaliParts(iso);
  return { key: `${jy}-${String(jm).padStart(2, "0")}`, label: `${JALALI_MONTHS[jm - 1]} ${toFaDigits(jy)}` };
};

export async function getCenterReport(ctx: AuthContext, raw?: unknown) {
  const c = requireOrg(ctx, "report.view");
  const input = parseInput(reportInput, raw ?? {});
  const db = getDb();
  const [org] = await db.select({ tz: organizations.timezone }).from(organizations).where(eq(organizations.id, c.organizationId));
  const tz = org?.tz ?? "Asia/Tehran";
  const to = input.to ?? todayIso(tz);
  const from = input.from ?? addDaysIso(to, -89);
  const scope = c.facilityIds === "all" ? null : c.facilityIds;
  const fromUtc = zonedToUtc(from, "00:00", tz);
  const toUtc = zonedToUtc(addDaysIso(to, 1), "00:00", tz);
  const localDate = sql<string>`to_char(${treatmentSessions.scheduledStart} at time zone ${tz}, 'YYYY-MM-DD')`;

  const sessionWhere = and(
    eq(treatmentSessions.organizationId, c.organizationId),
    gte(treatmentSessions.scheduledStart, fromUtc),
    sql`${treatmentSessions.scheduledStart} < ${toUtc}`,
    scope ? inArray(treatmentSessions.facilityId, scope) : undefined,
  );
  const episodeScope = scope ? inArray(rehabilitationEpisodes.facilityId, scope) : undefined;

  const [byDay, active, started, discharged, goals, therapists, revenue] = await Promise.all([
    db
      .select({ date: localDate, status: treatmentSessions.status, n: sql<number>`count(*)::int` })
      .from(treatmentSessions)
      .where(sessionWhere)
      // By position: the time-zone parameter makes the expression differ textually from the select.
      .groupBy(sql`1`, treatmentSessions.status),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(rehabilitationEpisodes)
      .where(and(eq(rehabilitationEpisodes.organizationId, c.organizationId), eq(rehabilitationEpisodes.status, "active"), episodeScope)),
    db
      .select({ date: rehabilitationEpisodes.startDate, track: rehabilitationEpisodes.primaryTrack })
      .from(rehabilitationEpisodes)
      .where(and(eq(rehabilitationEpisodes.organizationId, c.organizationId), gte(rehabilitationEpisodes.startDate, from), lte(rehabilitationEpisodes.startDate, to), episodeScope)),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(rehabilitationEpisodes)
      .where(and(eq(rehabilitationEpisodes.organizationId, c.organizationId), gte(rehabilitationEpisodes.endDate, from), lte(rehabilitationEpisodes.endDate, to), eq(rehabilitationEpisodes.status, "discharged"), episodeScope)),
    db
      .select({ status: clinicalGoals.status, n: sql<number>`count(*)::int` })
      .from(clinicalGoals)
      .innerJoin(rehabilitationEpisodes, eq(rehabilitationEpisodes.id, clinicalGoals.episodeId))
      .where(
        and(
          eq(clinicalGoals.organizationId, c.organizationId),
          inArray(clinicalGoals.status, ["achieved", "not_achieved"]),
          gte(clinicalGoals.updatedAt, fromUtc),
          sql`${clinicalGoals.updatedAt} < ${toUtc}`,
          episodeScope,
        ),
      )
      .groupBy(clinicalGoals.status),
    db
      .select({
        id: users.id,
        name: users.fullName,
        completed: sql<number>`count(*) filter (where ${treatmentSessions.status} = 'completed')::int`,
        missed: sql<number>`count(*) filter (where ${treatmentSessions.status} in ('cancelled','no_show'))::int`,
        scheduled: sql<number>`count(*) filter (where ${treatmentSessions.status} = 'scheduled')::int`,
        patients: sql<number>`count(distinct ${treatmentSessions.patientId}) filter (where ${treatmentSessions.status} = 'completed')::int`,
      })
      .from(treatmentSessions)
      .innerJoin(users, eq(users.id, treatmentSessions.therapistId))
      .where(sessionWhere)
      .groupBy(users.id, users.fullName),
    // Income (owner's rule, 1 آبان 1405): owners pay at the center after each session and the
    // invoice is only for viewing, so income is the fees of the services of completed sessions.
    can(c, "billing.manage")
      ? db
          .select({
            date: localDate,
            sessionId: treatmentSessions.id,
            therapistId: users.id,
            therapistName: users.fullName,
            episodeId: treatmentSessions.episodeId,
            patientName: patients.name,
            patientCode: patients.localPatientCode,
            service: modalityDefinitions.labelFa,
            fee: sessionModalities.feeAmount,
          })
          .from(treatmentSessions)
          .innerJoin(users, eq(users.id, treatmentSessions.therapistId))
          .innerJoin(patients, eq(patients.id, treatmentSessions.patientId))
          .leftJoin(sessionModalities, and(eq(sessionModalities.organizationId, treatmentSessions.organizationId), eq(sessionModalities.sessionId, treatmentSessions.id)))
          .leftJoin(modalityDefinitions, eq(modalityDefinitions.id, sessionModalities.modalityDefinitionId))
          .where(and(sessionWhere, eq(treatmentSessions.status, "completed")))
      : Promise.resolve(null),
  ]);

  // Sessions per Persian week: completed vs missed (cancelled + no-show).
  const weeks = new Map<string, { completed: number; missed: number; scheduled: number }>();
  for (let w = weekStart(from); w <= to; w = addDaysIso(w, 7)) weeks.set(w, { completed: 0, missed: 0, scheduled: 0 });
  let completed = 0;
  let missed = 0;
  for (const r of byDay) {
    const w = weeks.get(weekStart(r.date));
    if (!w) continue;
    if (r.status === "completed") {
      w.completed += r.n;
      completed += r.n;
    } else if (r.status === "cancelled" || r.status === "no_show") {
      w.missed += r.n;
      missed += r.n;
    } else w.scheduled += r.n;
  }

  // New episodes per Jalali month, by clinical track.
  const months = new Map<string, { label: string; byTrack: Record<string, number> }>();
  for (let d = from; d <= to; d = addDaysIso(d, 1)) {
    const m = monthKey(d);
    if (!months.has(m.key)) months.set(m.key, { label: m.label, byTrack: Object.fromEntries(CLINICAL_TRACKS.map((t) => [t, 0])) });
  }
  for (const e of started) {
    const m = months.get(monthKey(e.date).key);
    if (m) m.byTrack[e.track] = (m.byTrack[e.track] ?? 0) + 1;
  }

  const income = revenue ? summarizeIncome(revenue, [...months.entries()].map(([key, m]) => ({ key, label: m.label }))) : null;

  const goalCount = Object.fromEntries(goals.map((g) => [g.status, g.n]));
  return {
    from,
    to,
    kpi: {
      activeEpisodes: active[0]?.n ?? 0,
      newEpisodes: started.length,
      discharged: discharged[0]?.n ?? 0,
      sessionsCompleted: completed,
      sessionsMissed: missed,
      attendanceRate: completed + missed ? Math.round((completed * 100) / (completed + missed)) : null,
      goalsAchieved: goalCount.achieved ?? 0,
      goalsDecided: (goalCount.achieved ?? 0) + (goalCount.not_achieved ?? 0),
    },
    weeks: [...weeks.entries()].map(([start, v]) => ({ start, ...v })),
    months: [...months.entries()].map(([key, m]) => ({ key, label: m.label, byTrack: m.byTrack })),
    therapists: therapists.sort((a, b) => b.completed - a.completed),
    income,
  };
}

type IncomeRow = {
  date: string;
  sessionId: string;
  therapistId: string;
  therapistName: string;
  episodeId: string;
  patientName: string;
  patientCode: string;
  service: string | null;
  fee: number | null;
};

/**
 * Income from completed sessions: one row per service of a session (a session without services
 * is still counted as a session). A service without a fee is counted as «بدون هزینه», never as 0.
 */
export function summarizeIncome(rows: IncomeRow[], months: { key: string; label: string }[]) {
  const sessions = new Map<string, { date: string; therapistId: string; episodeId: string; total: number; unpriced: boolean }>();
  const byService = new Map<string, { label: string; count: number; total: number }>();
  for (const r of rows) {
    const s = sessions.get(r.sessionId) ?? { date: r.date, therapistId: r.therapistId, episodeId: r.episodeId, total: 0, unpriced: false };
    if (r.service !== null) {
      if (r.fee === null) s.unpriced = true;
      else s.total += r.fee;
      const sv = byService.get(r.service) ?? { label: r.service, count: 0, total: 0 };
      sv.count += 1;
      sv.total += r.fee ?? 0;
      byService.set(r.service, sv);
    } else s.unpriced = true;
    sessions.set(r.sessionId, s);
  }
  const all = [...sessions.values()];
  const total = all.reduce((n, s) => n + s.total, 0);
  const group = <K extends string>(key: (s: (typeof all)[number]) => K) => {
    const m = new Map<K, { sessions: number; total: number }>();
    for (const s of all) {
      const g = m.get(key(s)) ?? { sessions: 0, total: 0 };
      g.sessions += 1;
      g.total += s.total;
      m.set(key(s), g);
    }
    return m;
  };
  const byTherapist = group((s) => s.therapistId);
  const byEpisode = group((s) => s.episodeId);
  const name = new Map(rows.map((r) => [r.therapistId, r.therapistName]));
  const patient = new Map(rows.map((r) => [r.episodeId, { name: r.patientName, code: r.patientCode }]));
  return {
    total,
    sessions: all.length,
    unpricedSessions: all.filter((s) => s.unpriced).length,
    cases: byEpisode.size,
    perSession: all.length ? Math.round(total / all.length) : null,
    byMonth: months.map((m) => ({ ...m, total: all.filter((s) => monthKey(s.date).key === m.key).reduce((n, s) => n + s.total, 0) })),
    byTherapist: [...byTherapist.entries()].map(([id, g]) => ({ id, name: name.get(id) ?? "", ...g })).sort((a, b) => b.total - a.total),
    byService: [...byService.values()].sort((a, b) => b.total - a.total),
    byCase: [...byEpisode.entries()]
      .map(([id, g]) => ({ episodeId: id, ...patient.get(id)!, ...g }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 30),
  };
}
