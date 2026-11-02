import { createHash, randomBytes } from "node:crypto";
import { and, count, eq, gt, isNull, max, or } from "drizzle-orm";
import { z } from "zod";
import { recordAudit } from "@/modules/audit/service";
import { env } from "@/shared/config/env";
import { getDb, type Executor } from "@/shared/db/client";
import {
  authSessions,
  clinicianProfiles,
  loginAttempts,
  membershipFacilities,
  memberships,
  organizations,
  users,
} from "@/shared/db/schema";
import type { RoleCode } from "@/shared/db/schema/codes";
import { AppError, errors } from "@/shared/errors/app-error";
import type { AuthContext } from "./context";
import { getDummyHash, verifyPassword } from "./password";
import { deletesRecords, permissionsFor, type Permission } from "./permissions";
import { clinicalEvaluationEnabled, EVALUATION_PERMISSIONS } from "@/shared/config/features";

export const SESSION_COOKIE = "wp_session";

const LOGIN_WINDOW_MINUTES = 15;
const MAX_FAILURES_PER_USERNAME = 5;
const MAX_FAILURES_PER_IP = 30;

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
const newToken = () => randomBytes(32).toString("base64url");

export const normalizeUsername = (u: string) => u.trim().toLowerCase();

// ---------------------------------------------------------------------------
// Sessions
// ---------------------------------------------------------------------------

export async function createSession(
  executor: Executor,
  input: { userId: string; ip: string | null; userAgent: string | null; activeOrganizationId: string | null },
): Promise<{ token: string; expiresAt: Date; sessionId: string }> {
  const token = newToken();
  const expiresAt = new Date(Date.now() + env().SESSION_ABSOLUTE_HOURS * 3600_000);
  const [row] = await executor
    .insert(authSessions)
    .values({
      userId: input.userId,
      tokenHash: hashToken(token),
      activeOrganizationId: input.activeOrganizationId,
      expiresAt,
      ip: input.ip,
      userAgent: input.userAgent?.slice(0, 300) ?? null,
    })
    .returning({ id: authSessions.id });
  return { token, expiresAt, sessionId: row.id };
}

type ResolvedSession = {
  sessionId: string;
  userId: string;
  activeOrganizationId: string | null;
  isPlatformAdmin: boolean;
};

/** Validates a raw session token: not revoked, not expired, not idle, user still active. */
export async function resolveSession(token: string | undefined | null): Promise<ResolvedSession | null> {
  if (!token || token.length > 200) return null;
  const db = getDb();
  const idleCutoff = new Date(Date.now() - env().SESSION_IDLE_MINUTES * 60_000);
  const [row] = await db
    .select({
      sessionId: authSessions.id,
      userId: authSessions.userId,
      activeOrganizationId: authSessions.activeOrganizationId,
      lastSeenAt: authSessions.lastSeenAt,
      isPlatformAdmin: users.isPlatformAdmin,
    })
    .from(authSessions)
    .innerJoin(users, eq(users.id, authSessions.userId))
    .where(
      and(
        eq(authSessions.tokenHash, hashToken(token)),
        isNull(authSessions.revokedAt),
        gt(authSessions.expiresAt, new Date()),
        gt(authSessions.lastSeenAt, idleCutoff),
        eq(users.status, "active"),
      ),
    )
    .limit(1);
  if (!row) return null;

  // Sliding idle window; throttled to one write per minute.
  if (Date.now() - row.lastSeenAt.getTime() > 60_000) {
    await db.update(authSessions).set({ lastSeenAt: new Date() }).where(eq(authSessions.id, row.sessionId));
  }
  return {
    sessionId: row.sessionId,
    userId: row.userId,
    activeOrganizationId: row.activeOrganizationId,
    isPlatformAdmin: row.isPlatformAdmin,
  };
}

/** A therapist who signed up works only once the platform admin approved the account; other users have no profile. */
const accountApproved = or(isNull(clinicianProfiles.userId), eq(clinicianProfiles.approvalStatus, "approved"));

/** Active, approved membership of a user in an organization (or null). */
async function findUsableMembership(executor: Executor, userId: string, organizationId: string) {
  const [m] = await executor
    .select({
      id: memberships.id,
      roleCode: memberships.roleCode,
      acceptsReferrals: organizations.acceptsReferrals,
      canDeleteRecords: memberships.canDeleteRecords,
      employmentTypeCode: clinicianProfiles.employmentTypeCode,
    })
    .from(memberships)
    .innerJoin(organizations, eq(organizations.id, memberships.organizationId))
    .leftJoin(clinicianProfiles, eq(clinicianProfiles.userId, memberships.userId))
    .where(
      and(
        eq(memberships.userId, userId),
        eq(memberships.organizationId, organizationId),
        eq(memberships.status, "active"),
        eq(organizations.approvalStatus, "approved"),
        eq(organizations.status, "active"),
        accountApproved,
      ),
    )
    .limit(1);
  return m ?? null;
}

/**
 * Builds the authorization context for a resolved session. Membership and organization
 * state are re-read on every request, so disabling a membership cuts access immediately
 * (requirements §8.1).
 */
export async function buildAuthContext(
  session: ResolvedSession,
  meta: { requestId: string; ip: string | null },
): Promise<AuthContext> {
  const base = {
    userId: session.userId,
    sessionId: session.sessionId,
    isPlatformAdmin: session.isPlatformAdmin,
    requestId: meta.requestId,
    ip: meta.ip,
  };
  const membership = session.activeOrganizationId
    ? await findUsableMembership(getDb(), session.userId, session.activeOrganizationId)
    : null;
  if (!membership || !session.activeOrganizationId) {
    return {
      ...base,
      organizationId: null,
      membershipId: null,
      roleCode: null,
      facilityIds: [],
      permissions: permissionsFor(null, session.isPlatformAdmin),
    };
  }
  const facilityRows = await getDb()
    .select({ facilityId: membershipFacilities.facilityId })
    .from(membershipFacilities)
    .where(eq(membershipFacilities.membershipId, membership.id));
  const roleCode = membership.roleCode as RoleCode;
  const granted: Permission[] = deletesRecords(roleCode, membership.canDeleteRecords, membership.employmentTypeCode) ? ["record.delete"] : [];
  return {
    ...base,
    organizationId: session.activeOrganizationId,
    membershipId: membership.id,
    roleCode,
    facilityIds: facilityRows.length === 0 ? "all" : facilityRows.map((r) => r.facilityId),
    permissions: permissionsFor(
      roleCode,
      session.isPlatformAdmin,
      membership.acceptsReferrals === false,
      clinicalEvaluationEnabled() ? [] : EVALUATION_PERMISSIONS,
      granted,
    ),
  };
}

export async function revokeSession(token: string | undefined | null): Promise<void> {
  if (!token) return;
  await getDb()
    .update(authSessions)
    .set({ revokedAt: new Date() })
    .where(and(eq(authSessions.tokenHash, hashToken(token)), isNull(authSessions.revokedAt)));
}

// ---------------------------------------------------------------------------
// Login
// ---------------------------------------------------------------------------

export const loginInput = z.object({
  username: z.string().trim().min(1).max(100),
  password: z.string().min(1).max(200),
});

async function recentFailures(executor: Executor, keyType: "username" | "ip", keyValue: string) {
  const windowStart = new Date(Date.now() - LOGIN_WINDOW_MINUTES * 60_000);
  // Failures only count since the last successful login for that key.
  const [{ lastSuccess }] = await executor
    .select({ lastSuccess: max(loginAttempts.attemptedAt) })
    .from(loginAttempts)
    .where(
      and(
        eq(loginAttempts.keyType, keyType),
        eq(loginAttempts.keyValue, keyValue),
        eq(loginAttempts.success, true),
      ),
    );
  const since = lastSuccess && lastSuccess > windowStart ? lastSuccess : windowStart;
  const [{ n }] = await executor
    .select({ n: count() })
    .from(loginAttempts)
    .where(
      and(
        eq(loginAttempts.keyType, keyType),
        eq(loginAttempts.keyValue, keyValue),
        eq(loginAttempts.success, false),
        gt(loginAttempts.attemptedAt, since),
      ),
    );
  return n;
}

const invalidCredentials = () => new AppError("UNAUTHENTICATED", "نام کاربری یا رمز عبور اشتباه است.");

export async function login(
  raw: unknown,
  meta: { ip: string | null; userAgent: string | null; requestId: string },
): Promise<{ token: string; expiresAt: Date; userId: string }> {
  const parsed = loginInput.safeParse(raw);
  if (!parsed.success) throw errors.fromZod(parsed.error);
  const username = normalizeUsername(parsed.data.username);
  const db = getDb();

  const blocked =
    (await recentFailures(db, "username", username)) >= MAX_FAILURES_PER_USERNAME ||
    (meta.ip !== null && (await recentFailures(db, "ip", meta.ip)) >= MAX_FAILURES_PER_IP);
  if (blocked) {
    await recordAudit(db, {
      action: "auth.login",
      outcome: "denied",
      reason: "rate_limited",
      requestId: meta.requestId,
      ip: meta.ip,
    });
    throw errors.rateLimited();
  }

  const [user] = await db
    .select({
      id: users.id,
      passwordHash: users.passwordHash,
      status: users.status,
      mustResetPassword: users.mustResetPassword,
    })
    .from(users)
    .where(eq(users.username, username))
    .limit(1);

  const ok = await verifyPassword(user?.passwordHash ?? (await getDummyHash()), parsed.data.password);
  const success = Boolean(user && user.passwordHash && ok && user.status === "active");

  await db.insert(loginAttempts).values([
    { keyType: "username", keyValue: username, success },
    ...(meta.ip ? [{ keyType: "ip", keyValue: meta.ip, success }] : []),
  ]);

  // Only someone who knows the password learns that the account is suspended.
  const suspended = Boolean(user && user.passwordHash && ok && user.status === "disabled");
  if (!success || !user) {
    await recordAudit(db, {
      action: "auth.login",
      actorUserId: user?.id ?? null,
      outcome: "failure",
      reason: suspended ? "suspended" : "invalid_credentials",
      requestId: meta.requestId,
      ip: meta.ip,
    });
    if (suspended) throw errors.businessRule("ACCOUNT_SUSPENDED", "حساب شما تعلیق شده است. برای پیگیری با مدیر سامانه تماس بگیرید.");
    throw invalidCredentials();
  }
  if (user.mustResetPassword) {
    throw errors.businessRule("PASSWORD_RESET_REQUIRED", "باید رمز عبور تازه تعیین کنید. از مدیر مرکز لینک بازنشانی رمز بخواهید.");
  }

  // Default active organization: the only usable membership, if there is exactly one.
  const usable = await db
    .select({ organizationId: memberships.organizationId })
    .from(memberships)
    .innerJoin(organizations, eq(organizations.id, memberships.organizationId))
    .leftJoin(clinicianProfiles, eq(clinicianProfiles.userId, memberships.userId))
    .where(
      and(
        eq(memberships.userId, user.id),
        eq(memberships.status, "active"),
        eq(organizations.approvalStatus, "approved"),
        eq(organizations.status, "active"),
        accountApproved,
      ),
    )
    .limit(2);

  return db.transaction(async (tx) => {
    const session = await createSession(tx, {
      userId: user.id,
      ip: meta.ip,
      userAgent: meta.userAgent,
      activeOrganizationId: usable.length === 1 ? usable[0].organizationId : null,
    });
    await tx.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, user.id));
    await recordAudit(tx, {
      action: "auth.login",
      actorUserId: user.id,
      organizationId: usable.length === 1 ? usable[0].organizationId : null,
      requestId: meta.requestId,
      ip: meta.ip,
    });
    return { token: session.token, expiresAt: session.expiresAt, userId: user.id };
  });
}

// ---------------------------------------------------------------------------
// Current user & organization switching
// ---------------------------------------------------------------------------

export async function getMe(ctx: AuthContext) {
  const db = getDb();
  const [user] = await db
    .select({
      id: users.id,
      username: users.username,
      fullName: users.fullName,
      email: users.email,
      isPlatformAdmin: users.isPlatformAdmin,
    })
    .from(users)
    .where(eq(users.id, ctx.userId));
  const [profile] = await db
    .select({ approvalStatus: clinicianProfiles.approvalStatus, approvalNote: clinicianProfiles.approvalNote })
    .from(clinicianProfiles)
    .where(eq(clinicianProfiles.userId, ctx.userId));
  const memberRows = await db
    .select({
      membershipId: memberships.id,
      organizationId: organizations.id,
      organizationName: organizations.name,
      organizationApproval: organizations.approvalStatus,
      roleCode: memberships.roleCode,
      status: memberships.status,
    })
    .from(memberships)
    .innerJoin(organizations, eq(organizations.id, memberships.organizationId))
    .where(eq(memberships.userId, ctx.userId))
    .orderBy(organizations.name);
  return {
    user,
    activeOrganizationId: ctx.organizationId,
    roleCode: ctx.roleCode,
    permissions: [...ctx.permissions].sort(),
    memberships: memberRows,
    /** Therapists who signed up: the platform admin's decision on the account; null for other users. */
    clinicianApproval: profile ?? null,
  };
}

export async function setActiveOrganization(ctx: AuthContext, organizationId: string): Promise<void> {
  const parsed = z.uuid().safeParse(organizationId);
  if (!parsed.success) throw errors.notFound();
  const db = getDb();
  const membership = await findUsableMembership(db, ctx.userId, parsed.data);
  if (!membership) throw errors.notFound();
  await db.transaction(async (tx) => {
    await tx
      .update(authSessions)
      .set({ activeOrganizationId: parsed.data })
      .where(eq(authSessions.id, ctx.sessionId));
    await recordAudit(tx, {
      action: "auth.switch_organization",
      actorUserId: ctx.userId,
      organizationId: parsed.data,
      requestId: ctx.requestId,
      ip: ctx.ip,
    });
  });
}

/** Revokes every live session of a user (e.g. after a password change or account disable). */
export async function revokeAllSessions(executor: Executor, userId: string): Promise<void> {
  await executor
    .update(authSessions)
    .set({ revokedAt: new Date() })
    .where(and(eq(authSessions.userId, userId), isNull(authSessions.revokedAt)));
}
