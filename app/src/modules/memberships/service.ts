import { and, count, desc, eq, gt, inArray, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { auditFromCtx, recordAudit } from "@/modules/audit/service";
import { membersWith, notify, platformAdmins } from "@/modules/notifications/service";
import { requireOrg, type AuthContext } from "@/modules/auth/context";
import { hashPassword } from "@/modules/auth/password";
import { issuePasswordLink } from "@/modules/auth/passwords";
import { accountFields, createOwnCenter, notOwnCenter, ownCenterInput } from "@/modules/organizations/service";
import { isUniqueViolation } from "@/shared/db/errors";
import { getDb, type Executor } from "@/shared/db/client";
import {
  clinicianProfiles,
  facilities,
  membershipFacilities,
  memberships,
  organizations,
  treatmentSessions,
  users,
} from "@/shared/db/schema";
import {
  ACTIVITY_AREAS,
  DEGREE_CODES,
  EMPLOYMENT_TYPES,
  MEMBERSHIP_STATUSES,
  ROLE_CODES,
  type RoleCode,
} from "@/shared/db/schema/codes";
import { errors } from "@/shared/errors/app-error";
import {
  optionalEnum,
  optionalFaText,
  optionalIsoDate,
  optionalLongText,
  optionalMobile,
  parseInput,
  toLatinDigits,
} from "@/shared/validation/text";

// Fields of the legacy TreatmentPhysiotherapist form (docs/p1/01-legacy-logic.md §1.1).
const clinicianProfileFields = z.object({
  nationalId: z
    .string()
    .nullish()
    .transform((v) => (v ? toLatinDigits(v).trim() : null))
    .pipe(z.string().regex(/^\d{10}$/, "کد ملی باید ۱۰ رقم باشد.").nullable()),
  vetCouncilNumber: optionalFaText(50),
  birthDate: optionalIsoDate(),
  degreeCode: optionalEnum(DEGREE_CODES),
  employmentTypeCode: optionalEnum(EMPLOYMENT_TYPES),
  workMobile: optionalMobile(),
  experienceText: optionalLongText(2000),
  activityAreas: z.array(z.enum(ACTIVITY_AREAS)).default([]),
  trainingCourses: optionalLongText(5000),
});

export const registerClinicianInput = z
  .object({
    account: accountFields,
    profile: clinicianProfileFields,
    /** Optional: request membership in an approved center right away. */
    organizationId: z.uuid().nullish(),
    /** Or: a center that is not in Pet Physio, which the therapist runs as its admin (mobile therapists). */
    newCenter: ownCenterInput.nullish(),
  })
  .refine((v) => !(v.organizationId && v.newCenter), { path: ["organizationId"], message: "یا یک مرکز ثبت‌شده را انتخاب کنید یا نام مرکز تازه را بنویسید." });

/** Approved, active physiotherapy clinic that accepts membership requests (never a referring-only center). */
async function assertJoinableOrganization(executor: Executor, organizationId: string) {
  const [org] = await executor
    .select({ id: organizations.id })
    .from(organizations)
    .where(
      and(
        eq(organizations.id, organizationId),
        eq(organizations.approvalStatus, "approved"),
        eq(organizations.status, "active"),
        eq(organizations.kind, "clinic"),
        eq(organizations.acceptsReferrals, true),
        notOwnCenter,
      ),
    );
  if (!org) throw errors.notFound();
}

export async function registerClinician(
  raw: unknown,
  meta: { requestId: string; ip: string | null },
): Promise<{ userId: string; membershipId: string | null; ownOrganizationId: string | null }> {
  const input = parseInput(registerClinicianInput, raw);
  const passwordHash = await hashPassword(input.account.password);
  try {
    return await getDb().transaction(async (tx) => {
      const [user] = await tx
        .insert(users)
        .values({
          username: input.account.username,
          passwordHash,
          fullName: input.account.fullName,
          mobile: input.account.mobile,
          email: input.account.email,
        })
        .returning({ id: users.id });
      // The account waits for the platform admin's approval (approval_status defaults to pending).
      await tx.insert(clinicianProfiles).values({ userId: user.id, ...input.profile, createdBy: user.id });
      await notify(tx, {
        userIds: await platformAdmins(tx),
        organizationId: null,
        kind: "clinician_registered",
        title: `درمانگر تازه: ${input.account.fullName}`,
        body: `${input.profile.employmentTypeCode === "mobile" ? "سیار · " : ""}مدارک را بررسی و حساب را تأیید یا رد کنید.`,
        href: "/admin/accounts",
      });
      let membershipId: string | null = null;
      if (input.organizationId) {
        await assertJoinableOrganization(tx, input.organizationId);
        const [m] = await tx
          .insert(memberships)
          .values({ organizationId: input.organizationId, userId: user.id, roleCode: "clinician", status: "pending", createdBy: user.id })
          .returning({ id: memberships.id });
        membershipId = m.id;
        await notify(tx, {
          userIds: await membersWith(tx, input.organizationId, "member.manage"),
          organizationId: input.organizationId,
          kind: "membership_requested",
          title: `درخواست عضویت: ${input.account.fullName}`,
          body: "مدارک و نقش را بررسی و درخواست را تأیید یا رد کنید.",
          href: "/settings/members",
        });
      }
      const own = input.newCenter ? await createOwnCenter(tx, user.id, input.newCenter, meta) : null;
      await recordAudit(tx, {
        action: "clinician.register",
        actorUserId: user.id,
        organizationId: input.organizationId ?? own?.organizationId ?? null,
        entityType: "user",
        entityId: user.id,
        requestId: meta.requestId,
        ip: meta.ip,
      });
      return { userId: user.id, membershipId, ownOrganizationId: own?.organizationId ?? null };
    });
  } catch (e) {
    if (isUniqueViolation(e, "users_username_uq")) throw errors.conflict("USERNAME_TAKEN", "این نام کاربری قبلاً ثبت شده است.", { field: "account.username" });
    if (isUniqueViolation(e, "users_email_uq")) throw errors.conflict("EMAIL_TAKEN", "این ایمیل قبلاً ثبت شده است.", { field: "account.email" });
    throw e;
  }
}

/** A signed-in user asks to join an approved center (legacy: «محل کار» selection). */
export async function requestMembership(ctx: AuthContext, organizationId: string) {
  const orgId = parseInput(z.uuid(), organizationId);
  const db = getDb();
  await assertJoinableOrganization(db, orgId);
  try {
    return await db.transaction(async (tx) => {
      // Someone who left (or was disabled) asks again: the same membership becomes a new request.
      const [reopened] = await tx
        .update(memberships)
        .set({ status: "pending", roleCode: "clinician", requestedAt: new Date(), decidedAt: null, decidedBy: null, updatedAt: new Date(), updatedBy: ctx.userId })
        .where(and(eq(memberships.organizationId, orgId), eq(memberships.userId, ctx.userId), eq(memberships.status, "disabled")))
        .returning({ id: memberships.id });
      const [m] = reopened
        ? [reopened]
        : await tx
            .insert(memberships)
            .values({ organizationId: orgId, userId: ctx.userId, roleCode: "clinician", status: "pending", createdBy: ctx.userId })
            .returning({ id: memberships.id });
      await recordAudit(tx, {
        ...auditFromCtx(ctx),
        organizationId: orgId,
        action: "membership.request",
        entityType: "membership",
        entityId: m.id,
      });
      const [who] = await tx.select({ fullName: users.fullName }).from(users).where(eq(users.id, ctx.userId));
      await notify(tx, {
        userIds: await membersWith(tx, orgId, "member.manage"),
        organizationId: orgId,
        kind: "membership_requested",
        title: `درخواست عضویت: ${who?.fullName ?? ""}`,
        body: "مدارک و نقش را بررسی و درخواست را تأیید یا رد کنید.",
        href: "/settings/members",
      });
      return m;
    });
  } catch (e) {
    if (isUniqueViolation(e, "memberships_org_user_uq")) throw errors.conflict("ALREADY_MEMBER", "قبلاً برای این مرکز درخواست داده‌اید.", { field: "organizationId" });
    throw e;
  }
}

export const leaveOrganizationInput = z.object({ note: optionalFaText(500) });

/**
 * A member leaves a center, or withdraws a pending request (e.g. a mobile therapist who stops
 * working with it). Access ends at once; the patient records stay with the center, which owns
 * them. The center's admins are told, with the upcoming appointments that now need another
 * therapist. The last active admin cannot leave: the center would have nobody to run it.
 */
export async function leaveOrganization(ctx: AuthContext, organizationId: string, raw: unknown = {}) {
  const orgId = parseInput(z.uuid(), organizationId);
  const input = parseInput(leaveOrganizationInput, raw ?? {});
  await getDb().transaction(async (tx) => {
    const [m] = await tx
      .select({ id: memberships.id, roleCode: memberships.roleCode, status: memberships.status, organizationName: organizations.name })
      .from(memberships)
      .innerJoin(organizations, eq(organizations.id, memberships.organizationId))
      .where(and(eq(memberships.organizationId, orgId), eq(memberships.userId, ctx.userId), ne(memberships.status, "disabled")))
      .for("update", { of: memberships });
    if (!m) throw errors.notFound();
    if (m.roleCode === "org_admin" && m.status === "active") {
      const [{ n }] = await tx
        .select({ n: count() })
        .from(memberships)
        .innerJoin(users, eq(users.id, memberships.userId))
        .where(
          and(
            eq(memberships.organizationId, orgId),
            eq(memberships.roleCode, "org_admin"),
            eq(memberships.status, "active"),
            ne(memberships.userId, ctx.userId),
            eq(users.status, "active"),
          ),
        );
      if (n === 0) {
        throw errors.businessRule("LAST_ADMIN", "شما تنها مدیر این مرکز هستید. پیش از خروج، در «کاربران و عضویت» مدیر دیگری تعیین کنید.");
      }
    }
    const now = new Date();
    await tx
      .update(memberships)
      .set({ status: "disabled", decidedAt: now, decidedBy: ctx.userId, updatedAt: now, updatedBy: ctx.userId })
      .where(eq(memberships.id, m.id));
    const [{ upcoming }] = await tx
      .select({ upcoming: count() })
      .from(treatmentSessions)
      .where(
        and(
          eq(treatmentSessions.organizationId, orgId),
          eq(treatmentSessions.therapistId, ctx.userId),
          eq(treatmentSessions.status, "scheduled"),
          gt(treatmentSessions.scheduledStart, now),
        ),
      );
    await recordAudit(tx, {
      ...auditFromCtx(ctx),
      organizationId: orgId,
      action: m.status === "pending" ? "membership.withdraw" : "membership.leave",
      entityType: "membership",
      entityId: m.id,
      reason: input.note ?? undefined,
      metadata: { roleCode: m.roleCode, upcomingSessions: String(upcoming) },
    });
    if (m.status === "active") {
      const [who] = await tx.select({ fullName: users.fullName }).from(users).where(eq(users.id, ctx.userId));
      const parts = [
        upcoming ? `${upcoming.toLocaleString("fa-IR")} نوبت آینده‌ی او درمانگر تازه می‌خواهد.` : null,
        input.note ? `دلیل: ${input.note}` : null,
      ].filter(Boolean);
      await notify(tx, {
        userIds: await membersWith(tx, orgId, "member.manage"),
        organizationId: orgId,
        kind: "membership_left",
        title: `${who?.fullName ?? ""} از مرکز خارج شد`,
        body: parts.length ? parts.join(" ") : "دسترسی او به پرونده‌های مرکز قطع شد؛ پرونده‌ها در مرکز می‌مانند.",
        href: upcoming ? "/sessions" : "/settings/members",
        exceptUserId: ctx.userId,
      });
    }
  });
}

export async function listMemberships(ctx: AuthContext, status?: string) {
  const c = requireOrg(ctx, "member.manage");
  const filter = status ? z.enum(MEMBERSHIP_STATUSES).parse(status) : undefined;
  return getDb()
    .select({
      id: memberships.id,
      userId: users.id,
      fullName: users.fullName,
      username: users.username,
      roleCode: memberships.roleCode,
      status: memberships.status,
      requestedAt: memberships.requestedAt,
      decidedAt: memberships.decidedAt,
      degreeCode: clinicianProfiles.degreeCode,
      vetCouncilNumber: clinicianProfiles.vetCouncilNumber,
      employmentTypeCode: clinicianProfiles.employmentTypeCode,
      clinicianApproval: clinicianProfiles.approvalStatus,
      accountDeleted: sql<boolean>`${users.deletedAt} is not null`,
      accountSuspended: sql<boolean>`${users.status} <> 'active'`,
      canDeleteRecords: memberships.canDeleteRecords,
    })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .leftJoin(clinicianProfiles, eq(clinicianProfiles.userId, users.id))
    .where(and(eq(memberships.organizationId, c.organizationId), filter ? eq(memberships.status, filter) : undefined))
    .orderBy(desc(memberships.requestedAt));
}

/** Roles a branch manager may hand out; only org admins can create admins/managers. */
const BRANCH_MANAGER_ASSIGNABLE: readonly RoleCode[] = ["clinician", "assistant", "reception"];

export const decideMembershipInput = z.object({
  action: z.enum(["approve", "disable", "update"]),
  roleCode: z.enum(ROLE_CODES).optional(),
  /** Empty array = all facilities. */
  facilityIds: z.array(z.uuid()).max(50).optional(),
  /** «حذف پرونده و دوره درمان»: default (by employment type), allowed or not allowed; center admin only. */
  canDeleteRecords: z.enum(["default", "yes", "no"]).optional(),
});

export async function decideMembership(ctx: AuthContext, membershipId: string, raw: unknown) {
  const c = requireOrg(ctx, "member.manage");
  const id = parseInput(z.uuid(), membershipId);
  const input = parseInput(decideMembershipInput, raw);
  if (id === c.membershipId) throw errors.forbidden("نمی‌توانید عضویت خودتان را تغییر دهید.");

  await getDb().transaction(async (tx) => {
    const [m] = await tx
      .select({ id: memberships.id, roleCode: memberships.roleCode, status: memberships.status, canDeleteRecords: memberships.canDeleteRecords })
      .from(memberships)
      .where(and(eq(memberships.id, id), eq(memberships.organizationId, c.organizationId)))
      .for("update");
    if (!m) throw errors.notFound();
    if (input.canDeleteRecords && c.roleCode !== "org_admin") throw errors.forbidden("فقط مدیر مرکز اجازه‌ی حذف پرونده را می‌دهد.");
    const canDeleteRecords = input.canDeleteRecords ? { default: null, yes: true, no: false }[input.canDeleteRecords] : m.canDeleteRecords;

    const newRole = (input.roleCode ?? m.roleCode) as RoleCode;
    if (c.roleCode !== "org_admin") {
      const touchesPrivileged =
        !BRANCH_MANAGER_ASSIGNABLE.includes(newRole) || !BRANCH_MANAGER_ASSIGNABLE.includes(m.roleCode as RoleCode);
      if (touchesPrivileged) throw errors.forbidden("فقط مدیر مرکز می‌تواند نقش‌های مدیریتی را تغییر دهد.");
    }

    const status = input.action === "approve" ? "active" : input.action === "disable" ? "disabled" : m.status;
    await tx
      .update(memberships)
      .set({ roleCode: newRole, status, canDeleteRecords, decidedAt: new Date(), decidedBy: c.userId, updatedAt: new Date(), updatedBy: c.userId })
      .where(eq(memberships.id, id));

    if (input.facilityIds) {
      if (input.facilityIds.length > 0) {
        const owned = await tx
          .select({ id: facilities.id })
          .from(facilities)
          .where(and(eq(facilities.organizationId, c.organizationId), inArray(facilities.id, input.facilityIds)));
        if (owned.length !== new Set(input.facilityIds).size) throw errors.notFound();
      }
      await tx.delete(membershipFacilities).where(eq(membershipFacilities.membershipId, id));
      if (input.facilityIds.length > 0) {
        await tx
          .insert(membershipFacilities)
          .values(input.facilityIds.map((facilityId) => ({ organizationId: c.organizationId, membershipId: id, facilityId })));
      }
    }

    await recordAudit(tx, {
      ...auditFromCtx(c),
      action: `membership.${input.action}`,
      entityType: "membership",
      entityId: id,
      metadata: { roleCode: newRole, previousRole: m.roleCode, status, canDeleteRecords: String(canDeleteRecords), previousCanDeleteRecords: String(m.canDeleteRecords) },
    });
  });
}

/** Clinician profile of a member or applicant, for the membership decision. */
export async function getMemberProfile(ctx: AuthContext, userId: string) {
  const c = requireOrg(ctx, "member.manage");
  const uid = parseInput(z.uuid(), userId);
  const db = getDb();
  const [m] = await db
    .select({ id: memberships.id })
    .from(memberships)
    .where(and(eq(memberships.organizationId, c.organizationId), eq(memberships.userId, uid)));
  if (!m) throw errors.notFound();
  const [row] = await db
    .select({
      fullName: users.fullName,
      mobile: users.mobile,
      email: users.email,
      profile: clinicianProfiles,
    })
    .from(users)
    .leftJoin(clinicianProfiles, eq(clinicianProfiles.userId, users.id))
    .where(eq(users.id, uid));
  if (!row) throw errors.notFound();
  // National ID is restricted to organization admins (docs/p1/01-legacy-logic.md §1.1).
  const profile = row.profile && c.roleCode !== "org_admin" ? { ...row.profile, nationalId: null } : row.profile;
  await recordAudit(db, { ...auditFromCtx(c), action: "member.profile.view", entityType: "user", entityId: uid });
  return { ...row, profile };
}

// ---------------------------------------------------------------------------
// Accounts created by a center admin or the platform admin (e.g. surgery-department referrers)
// ---------------------------------------------------------------------------

export const createMemberAccountInput = accountFields.omit({ password: true }).extend({
  roleCode: z.enum(ROLE_CODES),
  /** Empty = all facilities. */
  facilityIds: z.array(z.uuid()).max(50).default([]),
  /** Only for the platform admin: the center the account belongs to. */
  organizationId: z.uuid().optional(),
});

/**
 * Creates an active member without a password and returns a one-time link with which the
 * person sets their own password (no password ever passes through the admin).
 */
export async function createMemberAccount(ctx: AuthContext, raw: unknown) {
  const input = parseInput(createMemberAccountInput, raw);
  let organizationId: string;
  if (input.organizationId && ctx.isPlatformAdmin) {
    const [org] = await getDb()
      .select({ id: organizations.id })
      .from(organizations)
      .where(and(eq(organizations.id, input.organizationId), eq(organizations.approvalStatus, "approved")));
    if (!org) throw errors.notFound();
    organizationId = org.id;
  } else {
    const c = requireOrg(ctx, "member.manage");
    if (c.roleCode !== "org_admin" && !(["clinician", "assistant", "reception", "referrer"] as RoleCode[]).includes(input.roleCode)) {
      throw errors.forbidden("فقط مدیر مرکز می‌تواند نقش‌های مدیریتی بسازد.");
    }
    organizationId = c.organizationId;
  }
  try {
    const user = await getDb().transaction(async (tx) => {
      const [u] = await tx
        .insert(users)
        .values({ username: input.username, fullName: input.fullName, mobile: input.mobile, email: input.email, passwordHash: null, mustResetPassword: true, createdBy: ctx.userId })
        .returning({ id: users.id });
      const [m] = await tx
        .insert(memberships)
        .values({ organizationId, userId: u.id, roleCode: input.roleCode, status: "active", decidedAt: new Date(), decidedBy: ctx.userId, createdBy: ctx.userId })
        .returning({ id: memberships.id });
      if (input.facilityIds.length) {
        const owned = await tx
          .select({ id: facilities.id })
          .from(facilities)
          .where(and(eq(facilities.organizationId, organizationId), inArray(facilities.id, input.facilityIds)));
        if (owned.length !== new Set(input.facilityIds).size) throw errors.notFound();
        await tx.insert(membershipFacilities).values(input.facilityIds.map((facilityId) => ({ organizationId, membershipId: m.id, facilityId })));
      }
      await recordAudit(tx, {
        ...auditFromCtx(ctx),
        organizationId,
        action: "membership.create_account",
        entityType: "user",
        entityId: u.id,
        metadata: { roleCode: input.roleCode },
      });
      return u;
    });
    const link = await issuePasswordLink(ctx, user.id);
    return { userId: user.id, setPasswordUrl: link.url, expiresAt: link.expiresAt };
  } catch (e) {
    if (isUniqueViolation(e, "users_username_uq")) throw errors.conflict("USERNAME_TAKEN", "این نام کاربری قبلاً ثبت شده است.", { field: "username" });
    if (isUniqueViolation(e, "users_email_uq")) throw errors.conflict("EMAIL_TAKEN", "این ایمیل قبلاً ثبت شده است.", { field: "email" });
    throw e;
  }
}
