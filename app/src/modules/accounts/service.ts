import { and, count, desc, eq, ilike, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import { auditFromCtx, recordAudit } from "@/modules/audit/service";
import { requirePermission, type AuthContext } from "@/modules/auth/context";
import { notify } from "@/modules/notifications/service";
import { getDb } from "@/shared/db/client";
import { clinicianProfiles, memberships, organizations, users } from "@/shared/db/schema";
import { errors } from "@/shared/errors/app-error";
import { optionalFaText, parseInput, toLatinDigits } from "@/shared/validation/text";

/**
 * Every account and center for the platform admin (owner, 11 آبان ۱۴۰۵): therapists, mobile
 * therapists, physiotherapy and referring centers, and all users. Therapists who sign up wait here
 * for the admin's approval before any of their memberships give access.
 */
export const ACCOUNT_VIEWS = ["pending", "clinicians", "mobile", "centers", "referring", "users"] as const;
export type AccountView = (typeof ACCOUNT_VIEWS)[number];
export const ACCOUNTS_PAGE_SIZE = 20;

const listInput = z.object({
  view: z.enum(ACCOUNT_VIEWS).catch("pending"),
  q: z
    .string()
    .optional()
    .catch(undefined)
    .transform((v) => (v ? toLatinDigits(v).trim().slice(0, 100) : "")),
  page: z.coerce.number().int().min(1).max(10_000).catch(1),
});

const likeOf = (q: string) => `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
const pages = (total: number) => Math.max(1, Math.ceil(total / ACCOUNTS_PAGE_SIZE));

export async function listAccounts(ctx: AuthContext, options: { view?: unknown; q?: unknown; page?: unknown } = {}) {
  requirePermission(ctx, "platform.account.review");
  const { view, q, page } = listInput.parse({ view: options.view ?? "pending", q: options.q, page: options.page ?? 1 });
  return view === "centers" || view === "referring" ? listCenters(view, q, page) : listPeople(view, q, page);
}

async function listPeople(view: Exclude<AccountView, "centers" | "referring">, q: string, page: number) {
  const db = getDb();
  const like = likeOf(q);
  const where = and(
    view === "pending" ? eq(clinicianProfiles.approvalStatus, "pending") : undefined,
    view === "clinicians"
      ? and(sql`${clinicianProfiles.userId} is not null`, or(isNull(clinicianProfiles.employmentTypeCode), ne(clinicianProfiles.employmentTypeCode, "mobile")))
      : undefined,
    view === "mobile" ? eq(clinicianProfiles.employmentTypeCode, "mobile") : undefined,
    q
      ? or(
          ilike(users.fullName, like),
          ilike(users.username, like),
          ilike(users.mobile, like),
          ilike(users.email, like),
          ilike(clinicianProfiles.vetCouncilNumber, like),
        )
      : undefined,
  );
  const [{ total }] = await db.select({ total: count() }).from(users).leftJoin(clinicianProfiles, eq(clinicianProfiles.userId, users.id)).where(where);
  const rows = await db
    .select({
      id: users.id,
      fullName: users.fullName,
      username: users.username,
      mobile: users.mobile,
      email: users.email,
      status: users.status,
      isPlatformAdmin: users.isPlatformAdmin,
      createdAt: users.createdAt,
      lastLoginAt: users.lastLoginAt,
      profile: {
        userId: clinicianProfiles.userId,
        nationalId: clinicianProfiles.nationalId,
        vetCouncilNumber: clinicianProfiles.vetCouncilNumber,
        birthDate: clinicianProfiles.birthDate,
        degreeCode: clinicianProfiles.degreeCode,
        employmentTypeCode: clinicianProfiles.employmentTypeCode,
        workMobile: clinicianProfiles.workMobile,
        experienceText: clinicianProfiles.experienceText,
        trainingCourses: clinicianProfiles.trainingCourses,
        activityAreas: clinicianProfiles.activityAreas,
        approvalStatus: clinicianProfiles.approvalStatus,
        approvalNote: clinicianProfiles.approvalNote,
      },
    })
    .from(users)
    .leftJoin(clinicianProfiles, eq(clinicianProfiles.userId, users.id))
    .where(where)
    .orderBy(desc(users.createdAt), desc(users.id))
    .limit(ACCOUNTS_PAGE_SIZE)
    .offset((page - 1) * ACCOUNTS_PAGE_SIZE);
  const ids = rows.map((r) => r.id);
  const memberRows = ids.length
    ? await db
        .select({
          userId: memberships.userId,
          organizationName: organizations.name,
          organizationApproval: organizations.approvalStatus,
          registeredByClinician: sql<boolean>`coalesce((${organizations.settings}->>'registeredByClinician')::boolean, false)`,
          roleCode: memberships.roleCode,
          status: memberships.status,
        })
        .from(memberships)
        .innerJoin(organizations, eq(organizations.id, memberships.organizationId))
        .where(inArray(memberships.userId, ids))
        .orderBy(organizations.name)
    : [];
  const items = rows.map(({ profile, ...u }) => ({
    ...u,
    profile: profile?.userId ? profile : null,
    memberships: memberRows.filter((m) => m.userId === u.id),
  }));
  return { kind: "people" as const, view, items, total, page, pages: pages(total), q };
}

async function listCenters(view: "centers" | "referring", q: string, page: number) {
  const db = getDb();
  const like = likeOf(q);
  const where = and(
    eq(organizations.acceptsReferrals, view === "centers"),
    q ? or(ilike(organizations.name, like), ilike(organizations.city, like), ilike(organizations.province, like), ilike(organizations.phone, like)) : undefined,
  );
  const [{ total }] = await db.select({ total: count() }).from(organizations).where(where);
  const items = await db
    .select({
      id: organizations.id,
      name: organizations.name,
      province: organizations.province,
      city: organizations.city,
      phone: organizations.phone,
      status: organizations.status,
      approvalStatus: organizations.approvalStatus,
      registeredByClinician: sql<boolean>`coalesce((${organizations.settings}->>'registeredByClinician')::boolean, false)`,
      createdAt: organizations.createdAt,
      adminName: sql<
        string | null
      >`(select u.full_name from memberships m join users u on u.id = m.user_id where m.organization_id = organizations.id and m.role_code = 'org_admin' order by m.requested_at limit 1)`,
      adminMobile: sql<
        string | null
      >`(select u.mobile from memberships m join users u on u.id = m.user_id where m.organization_id = organizations.id and m.role_code = 'org_admin' order by m.requested_at limit 1)`,
      activeMembers: sql<number>`(select count(*)::int from memberships m where m.organization_id = organizations.id and m.status = 'active')`,
      pendingMembers: sql<number>`(select count(*)::int from memberships m where m.organization_id = organizations.id and m.status = 'pending')`,
    })
    .from(organizations)
    .where(where)
    .orderBy(desc(organizations.createdAt), desc(organizations.id))
    .limit(ACCOUNTS_PAGE_SIZE)
    .offset((page - 1) * ACCOUNTS_PAGE_SIZE);
  return { kind: "centers" as const, view, items, total, page, pages: pages(total), q };
}

/** Therapists waiting for the platform admin (dashboard and menu badge). */
export async function countPendingClinicians(ctx: AuthContext): Promise<number | null> {
  if (!ctx.permissions.has("platform.account.review")) return null;
  const [r] = await getDb().select({ n: count() }).from(clinicianProfiles).where(eq(clinicianProfiles.approvalStatus, "pending"));
  return r.n;
}

export const decideClinicianInput = z.object({
  decision: z.enum(["approve", "reject", "suspend"]),
  note: optionalFaText(1000),
});

const DECISION = {
  approve: { status: "approved", title: "حساب شما تأیید شد", body: "از همین حالا می‌توانید در مرکزتان کار کنید." },
  reject: { status: "rejected", title: "درخواست ثبت‌نام شما رد شد", body: null },
  suspend: { status: "suspended", title: "حساب درمانگری شما تعلیق شد", body: null },
} as const;

/** Approve, reject or suspend a therapist who signed up; reject and suspend need a reason. */
export async function decideClinician(ctx: AuthContext, userId: string, raw: unknown) {
  requirePermission(ctx, "platform.account.review");
  const id = parseInput(z.uuid(), userId);
  const input = parseInput(decideClinicianInput, raw);
  if (input.decision !== "approve" && !input.note) {
    throw errors.validation([{ field: "note", rule: "required" }], "برای رد یا تعلیق، دلیل را بنویسید.");
  }
  const d = DECISION[input.decision];
  await getDb().transaction(async (tx) => {
    const updated = await tx
      .update(clinicianProfiles)
      .set({
        approvalStatus: d.status,
        approvalNote: input.note,
        approvedAt: input.decision === "approve" ? new Date() : null,
        approvedBy: input.decision === "approve" ? ctx.userId : null,
        updatedAt: new Date(),
        updatedBy: ctx.userId,
      })
      .where(eq(clinicianProfiles.userId, id))
      .returning({ userId: clinicianProfiles.userId });
    if (updated.length === 0) throw errors.notFound();
    await recordAudit(tx, {
      ...auditFromCtx(ctx),
      organizationId: null,
      action: `clinician.${input.decision}`,
      entityType: "user",
      entityId: id,
      reason: input.note ?? undefined,
    });
    await notify(tx, {
      userIds: [id],
      organizationId: null,
      kind: "clinician_decided",
      title: d.title,
      body: input.note ?? d.body,
      href: "/dashboard",
    });
  });
}
