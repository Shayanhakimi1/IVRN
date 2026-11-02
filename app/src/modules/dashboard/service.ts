import { and, count, eq, gte, inArray, isNull, lt, sql } from "drizzle-orm";
import { countPendingClinicians } from "@/modules/accounts/service";
import { can, type AuthContext } from "@/modules/auth/context";
import { countOpenReferrals } from "@/modules/referrals/service";
import { getDb } from "@/shared/db/client";
import { assessments, memberships, organizations, patients, rehabilitationEpisodes, treatmentSessions } from "@/shared/db/schema";
import { todayIso } from "@/shared/dates/jalali";
import { addDaysIso, zonedToUtc } from "@/shared/dates/zoned";

export type DashboardStats = {
  activeEpisodes: number | null;
  pausedEpisodes: number | null;
  patients: number | null;
  pendingMemberships: number | null;
  pendingOrganizations: number | null;
  pendingClinicians: number | null;
};

/** Counts for the dashboard banner; each number only when the user may see that data. */
export async function getDashboardStats(ctx: AuthContext): Promise<DashboardStats> {
  const db = getDb();
  const org = ctx.organizationId;
  const facilityScope =
    ctx.facilityIds === "all"
      ? undefined
      : ctx.facilityIds.length
        ? inArray(rehabilitationEpisodes.facilityId, ctx.facilityIds)
        : sql`false`;

  const episodeCount = async (status: "active" | "paused") => {
    const [r] = await db
      .select({ n: count() })
      .from(rehabilitationEpisodes)
      .where(and(eq(rehabilitationEpisodes.organizationId, org!), eq(rehabilitationEpisodes.status, status), facilityScope));
    return r.n;
  };

  const [activeEpisodes, pausedEpisodes, patientCount, pendingMemberships, pendingOrganizations, pendingClinicians] = await Promise.all([
    org && can(ctx, "episode.read") ? episodeCount("active") : null,
    org && can(ctx, "episode.read") ? episodeCount("paused") : null,
    org && can(ctx, "patient.read")
      ? db
          .select({ n: count() })
          .from(patients)
          .where(and(eq(patients.organizationId, org), isNull(patients.archivedAt)))
          .then((r) => r[0].n)
      : null,
    org && can(ctx, "member.manage")
      ? db
          .select({ n: count() })
          .from(memberships)
          .where(and(eq(memberships.organizationId, org), eq(memberships.status, "pending")))
          .then((r) => r[0].n)
      : null,
    can(ctx, "platform.org.approve")
      ? db
          .select({ n: count() })
          .from(organizations)
          .where(eq(organizations.approvalStatus, "pending"))
          .then((r) => r[0].n)
      : null,
    countPendingClinicians(ctx),
  ]);

  return { activeEpisodes, pausedEpisodes, patients: patientCount, pendingMemberships, pendingOrganizations, pendingClinicians };
}

/** Badge counts for the app shell; null when the user may not see that data. */
export async function getShellCounts(
  ctx: AuthContext,
): Promise<{ pendingMemberships: number | null; openReferrals: number | null; pendingClinicians: number | null }> {
  const [openReferrals, pendingClinicians] = await Promise.all([countOpenReferrals(ctx), countPendingClinicians(ctx)]);
  if (!ctx.organizationId || !can(ctx, "member.manage")) return { pendingMemberships: null, openReferrals, pendingClinicians };
  const [r] = await getDb()
    .select({ n: count() })
    .from(memberships)
    .where(and(eq(memberships.organizationId, ctx.organizationId), eq(memberships.status, "pending")));
  return { pendingMemberships: r.n, openReferrals, pendingClinicians };
}

export type ActivityDay = { date: string; sessions: number; assessments: number };

/**
 * «روند جلسات و ارزیابی‌ها»: completed sessions and finalized assessments per local day, from
 * `from` through today. A therapist's own work only when `therapistId` is given. Assessments
 * need episode.read; without it they stay zero.
 */
export async function getActivityTrend(ctx: AuthContext, opts: { from: string; therapistId?: string }): Promise<ActivityDay[]> {
  const org = ctx.organizationId;
  if (!org) return [];
  const db = getDb();
  const [o] = await db.select({ tz: organizations.timezone }).from(organizations).where(eq(organizations.id, org));
  const tz = o?.tz ?? "Asia/Tehran";
  const to = todayIso(tz);
  const fromUtc = zonedToUtc(opts.from, "00:00", tz);
  const toUtc = zonedToUtc(addDaysIso(to, 1), "00:00", tz);
  const scope = ctx.facilityIds === "all" ? null : ctx.facilityIds;
  if (scope && scope.length === 0) return [];
  const sessionDay = sql<string>`to_char(${treatmentSessions.scheduledStart} at time zone ${tz}, 'YYYY-MM-DD')`;
  const assessmentDay = sql<string>`to_char(${assessments.assessedAt} at time zone ${tz}, 'YYYY-MM-DD')`;

  const [s, a] = await Promise.all([
    db
      .select({ date: sessionDay, n: sql<number>`count(*)::int` })
      .from(treatmentSessions)
      .where(
        and(
          eq(treatmentSessions.organizationId, org),
          eq(treatmentSessions.status, "completed"),
          gte(treatmentSessions.scheduledStart, fromUtc),
          lt(treatmentSessions.scheduledStart, toUtc),
          opts.therapistId ? eq(treatmentSessions.therapistId, opts.therapistId) : undefined,
          scope ? inArray(treatmentSessions.facilityId, scope) : undefined,
        ),
      )
      .groupBy(sql`1`),
    can(ctx, "episode.read")
      ? db
          .select({ date: assessmentDay, n: sql<number>`count(*)::int` })
          .from(assessments)
          .where(
            and(
              eq(assessments.organizationId, org),
              eq(assessments.status, "finalized"),
              gte(assessments.assessedAt, fromUtc),
              lt(assessments.assessedAt, toUtc),
              opts.therapistId ? eq(assessments.assessedBy, opts.therapistId) : undefined,
              scope ? inArray(assessments.facilityId, scope) : undefined,
            ),
          )
          .groupBy(sql`1`)
      : [],
  ]);
  const sMap = new Map(s.map((r) => [r.date, r.n]));
  const aMap = new Map(a.map((r) => [r.date, r.n]));
  const days: ActivityDay[] = [];
  for (let d = opts.from; d <= to; d = addDaysIso(d, 1)) days.push({ date: d, sessions: sMap.get(d) ?? 0, assessments: aMap.get(d) ?? 0 });
  return days;
}
