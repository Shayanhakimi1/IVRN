import { and, count, desc, eq, ilike, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import { auditFromCtx, recordAudit } from "@/modules/audit/service";
import { requirePermission, type AuthContext } from "@/modules/auth/context";
import { revokeAllSessions } from "@/modules/auth/service";
import { notify } from "@/modules/notifications/service";
import { getDb } from "@/shared/db/client";
import { clinicianProfiles, files, memberships, organizations, users } from "@/shared/db/schema";
import { errors } from "@/shared/errors/app-error";
import { removeBytes } from "@/shared/storage/local";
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
    isNull(users.deletedAt),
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
  const [r] = await getDb()
    .select({ n: count() })
    .from(clinicianProfiles)
    .innerJoin(users, eq(users.id, clinicianProfiles.userId))
    .where(and(eq(clinicianProfiles.approvalStatus, "pending"), isNull(users.deletedAt)));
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

// ---------------------------------------------------------------------------
// Suspending and deleting any account (owner, 11 آبان ۱۴۰۵)
// ---------------------------------------------------------------------------

export const manageAccountInput = z.object({
  action: z.enum(["suspend", "reactivate", "delete"]),
  note: optionalFaText(1000),
  /** Deleting cannot be undone: the form asks for an explicit tick. */
  confirm: z.preprocess((v) => v === true || v === "on" || v === "true", z.boolean()).optional(),
});

/**
 * Suspend: the person cannot sign in until reactivated; every open session ends at once.
 * Delete: the account is gone for good. Sign-in, memberships and documents end, the username,
 * e-mail and mobile are freed for a new sign-up, and the row stays only so the records the person
 * wrote keep their author. Platform admins are not managed here, and nobody acts on themselves.
 * Returns the centers left without an active admin, so the platform admin can give them one.
 */
export async function manageAccount(ctx: AuthContext, userId: string, raw: unknown): Promise<{ centersWithoutAdmin: string[] }> {
  requirePermission(ctx, "platform.account.review");
  const id = parseInput(z.uuid(), userId);
  const input = parseInput(manageAccountInput, raw);
  if (id === ctx.userId) throw errors.forbidden("حساب خودتان را از اینجا نمی‌توانید تغییر دهید.");
  if (input.action !== "reactivate" && !input.note) {
    throw errors.validation([{ field: "note", rule: "required" }], "برای تعلیق یا حذف، دلیل را بنویسید.");
  }
  if (input.action === "delete" && !input.confirm) {
    throw errors.validation([{ field: "confirm", rule: "required" }], "برای حذف، تأیید کنید که این کار برگشت ندارد.");
  }
  const db = getDb();
  const { keys, centersWithoutAdmin } = await db.transaction(async (tx) => {
    const [user] = await tx
      .select({ id: users.id, username: users.username, status: users.status, isPlatformAdmin: users.isPlatformAdmin })
      .from(users)
      .where(and(eq(users.id, id), isNull(users.deletedAt)))
      .for("update");
    if (!user) throw errors.notFound();
    if (user.isPlatformAdmin) throw errors.forbidden("حساب مدیر سامانه از اینجا تغییر نمی‌کند.");
    const now = new Date();
    let keys: string[] = [];
    if (input.action === "reactivate") {
      await tx.update(users).set({ status: "active", updatedAt: now, updatedBy: ctx.userId }).where(eq(users.id, id));
    } else if (input.action === "suspend") {
      await tx.update(users).set({ status: "disabled", updatedAt: now, updatedBy: ctx.userId }).where(eq(users.id, id));
      await revokeAllSessions(tx, id);
    } else {
      await tx
        .update(users)
        .set({
          status: "disabled",
          username: `deleted.${id}`,
          email: null,
          mobile: null,
          passwordHash: null,
          deletedAt: now,
          deletedBy: ctx.userId,
          updatedAt: now,
          updatedBy: ctx.userId,
        })
        .where(eq(users.id, id));
      await revokeAllSessions(tx, id);
      await tx
        .update(memberships)
        .set({ status: "disabled", decidedAt: now, decidedBy: ctx.userId, updatedAt: now, updatedBy: ctx.userId })
        .where(and(eq(memberships.userId, id), ne(memberships.status, "disabled")));
      await tx
        .update(clinicianProfiles)
        .set({ nationalId: null, birthDate: null, workMobile: null, updatedAt: now, updatedBy: ctx.userId })
        .where(eq(clinicianProfiles.userId, id));
      const removed = await tx
        .update(files)
        .set({ deletedAt: now, deletedBy: ctx.userId })
        .where(and(eq(files.ownerUserId, id), isNull(files.deletedAt)))
        .returning({ key: files.storageKey });
      keys = removed.map((r) => r.key);
    }
    // Centers where this person was the only active admin.
    const orphaned =
      input.action === "reactivate"
        ? []
        : await tx
            .select({ name: organizations.name })
            .from(memberships)
            .innerJoin(organizations, eq(organizations.id, memberships.organizationId))
            .where(
              and(
                eq(memberships.userId, id),
                eq(memberships.roleCode, "org_admin"),
                sql`not exists (select 1 from memberships o join users u on u.id = o.user_id where o.organization_id = ${memberships.organizationId} and o.role_code = 'org_admin' and o.status = 'active' and o.user_id <> ${id} and u.status = 'active')`,
              ),
            );
    await recordAudit(tx, {
      ...auditFromCtx(ctx),
      organizationId: null,
      action: `user.${input.action}`,
      entityType: "user",
      entityId: id,
      reason: input.note ?? undefined,
      metadata: { username: user.username, previousStatus: user.status },
    });
    return { keys, centersWithoutAdmin: orphaned.map((o) => o.name) };
  });
  await Promise.all(keys.map(removeBytes));
  return { centersWithoutAdmin };
}
