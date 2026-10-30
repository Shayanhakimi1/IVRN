import { randomBytes } from "node:crypto";
import { and, eq, gt, inArray, isNull, ne } from "drizzle-orm";
import { z } from "zod";
import { auditFromCtx, recordAudit } from "@/modules/audit/service";
import { env } from "@/shared/config/env";
import { getDb } from "@/shared/db/client";
import { authSessions, memberships, passwordResetTokens, users } from "@/shared/db/schema";
import type { RoleCode } from "@/shared/db/schema/codes";
import { AppError, errors } from "@/shared/errors/app-error";
import { parseInput } from "@/shared/validation/text";
import type { AuthContext } from "./context";
import { hashPassword, PASSWORD_MIN_LENGTH, verifyPassword } from "./password";
import { hashToken, revokeAllSessions } from "./service";

const RESET_LINK_HOURS = 24;

const newPassword = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `رمز عبور باید حداقل ${PASSWORD_MIN_LENGTH} کاراکتر باشد.`)
  .max(200);

const mismatch = () =>
  errors.validation([{ field: "passwordRepeat", rule: "match", message: "تکرار رمز با رمز جدید یکسان نیست." }]);

// ---------------------------------------------------------------------------
// Change own password
// ---------------------------------------------------------------------------

export const changeInput = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword,
  passwordRepeat: z.string().optional(),
});

/** Changes the signed-in user's password and signs out every other session. */
export async function changePassword(ctx: AuthContext, raw: unknown): Promise<void> {
  const input = parseInput(changeInput, raw);
  if (input.passwordRepeat !== input.newPassword) throw mismatch();
  const db = getDb();
  const [user] = await db.select({ passwordHash: users.passwordHash }).from(users).where(eq(users.id, ctx.userId));
  if (!user?.passwordHash || !(await verifyPassword(user.passwordHash, input.currentPassword))) {
    throw errors.validation([{ field: "currentPassword", rule: "invalid", message: "رمز فعلی درست نیست." }]);
  }
  if (input.currentPassword === input.newPassword) {
    throw errors.validation([{ field: "newPassword", rule: "unchanged", message: "رمز جدید باید با رمز فعلی فرق داشته باشد." }]);
  }
  const passwordHash = await hashPassword(input.newPassword);
  await db.transaction(async (tx) => {
    await tx.update(users).set({ passwordHash, updatedAt: new Date(), updatedBy: ctx.userId }).where(eq(users.id, ctx.userId));
    await tx
      .update(authSessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(authSessions.userId, ctx.userId), isNull(authSessions.revokedAt), ne(authSessions.id, ctx.sessionId)));
    await recordAudit(tx, { ...auditFromCtx(ctx), action: "auth.password.change", entityType: "user", entityId: ctx.userId });
  });
}

// ---------------------------------------------------------------------------
// Admin-issued reset link (no SMS/e-mail provider needed: the admin hands it over)
// ---------------------------------------------------------------------------

const MANAGER_RESETTABLE: readonly RoleCode[] = ["clinician", "assistant", "reception", "researcher", "referrer"];

/**
 * Who may issue a reset link for whom:
 * - an org admin: any member of the active organization (not themselves);
 * - a branch manager: members with non-administrative roles only;
 * - the platform admin: organization admins (who have nobody above them in their center).
 */
async function assertCanReset(ctx: AuthContext, targetUserId: string) {
  if (targetUserId === ctx.userId) throw errors.forbidden("برای رمز خودتان از «تغییر رمز» استفاده کنید.");
  const db = getDb();
  if (ctx.organizationId && ctx.permissions.has("member.manage")) {
    const [m] = await db
      .select({ roleCode: memberships.roleCode })
      .from(memberships)
      .where(and(eq(memberships.organizationId, ctx.organizationId), eq(memberships.userId, targetUserId)));
    if (m) {
      if (ctx.roleCode !== "org_admin" && !MANAGER_RESETTABLE.includes(m.roleCode as RoleCode)) {
        throw errors.forbidden("فقط مدیر مرکز می‌تواند رمز نقش‌های مدیریتی را بازنشانی کند.");
      }
      return;
    }
  }
  if (ctx.isPlatformAdmin) {
    const [admin] = await db
      .select({ id: memberships.id })
      .from(memberships)
      .where(and(eq(memberships.userId, targetUserId), eq(memberships.roleCode, "org_admin")))
      .limit(1);
    if (admin) return;
  }
  throw errors.notFound();
}

export async function createPasswordResetLink(ctx: AuthContext, targetUserId: string) {
  const uid = parseInput(z.uuid(), targetUserId);
  await assertCanReset(ctx, uid);
  return issuePasswordLink(ctx, uid);
}

/**
 * One-time «set your password» link. The caller must already have authorized the action
 * (reset by a manager, or a new account created by a center or platform admin).
 */
export async function issuePasswordLink(ctx: AuthContext, uid: string) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + RESET_LINK_HOURS * 3600_000);
  await getDb().transaction(async (tx) => {
    // Only the newest link works.
    await tx.delete(passwordResetTokens).where(and(eq(passwordResetTokens.userId, uid), isNull(passwordResetTokens.usedAt)));
    await tx.insert(passwordResetTokens).values({ userId: uid, tokenHash: hashToken(token), expiresAt });
    await recordAudit(tx, { ...auditFromCtx(ctx), action: "auth.password.reset_link", entityType: "user", entityId: uid });
  });
  return { url: `${env().APP_ORIGIN}/reset-password/${token}`, expiresAt };
}

async function findUsableToken(token: string) {
  if (!token || token.length > 100) return null;
  const [row] = await getDb()
    .select({ id: passwordResetTokens.id, userId: passwordResetTokens.userId, fullName: users.fullName, username: users.username })
    .from(passwordResetTokens)
    .innerJoin(users, eq(users.id, passwordResetTokens.userId))
    .where(
      and(
        eq(passwordResetTokens.tokenHash, hashToken(token)),
        isNull(passwordResetTokens.usedAt),
        gt(passwordResetTokens.expiresAt, new Date()),
        inArray(users.status, ["active"]),
      ),
    );
  return row ?? null;
}

/** For the reset page: whose password the link resets, or null when the link is not usable. */
export async function describeResetLink(token: string) {
  const row = await findUsableToken(token);
  return row ? { fullName: row.fullName, username: row.username } : null;
}

export const resetInput = z.object({ newPassword, passwordRepeat: z.string().optional() });

export async function resetPasswordWithToken(token: string, raw: unknown, meta: { requestId: string; ip: string | null }) {
  const input = parseInput(resetInput, raw);
  if (input.passwordRepeat !== input.newPassword) throw mismatch();
  const row = await findUsableToken(token);
  if (!row) throw new AppError("BUSINESS_RULE", "این لینک معتبر نیست یا منقضی شده است. لینک تازه از مدیر مرکز بگیرید.", { reason: "RESET_LINK_INVALID" });
  const passwordHash = await hashPassword(input.newPassword);
  await getDb().transaction(async (tx) => {
    // Single use, even under concurrent submits.
    const used = await tx
      .update(passwordResetTokens)
      .set({ usedAt: new Date() })
      .where(and(eq(passwordResetTokens.id, row.id), isNull(passwordResetTokens.usedAt)))
      .returning({ id: passwordResetTokens.id });
    if (used.length === 0) throw new AppError("BUSINESS_RULE", "این لینک قبلاً استفاده شده است.", { reason: "RESET_LINK_USED" });
    await tx.update(users).set({ passwordHash, mustResetPassword: false, updatedAt: new Date() }).where(eq(users.id, row.userId));
    await revokeAllSessions(tx, row.userId);
    await recordAudit(tx, {
      action: "auth.password.reset",
      actorUserId: row.userId,
      entityType: "user",
      entityId: row.userId,
      requestId: meta.requestId,
      ip: meta.ip,
    });
  });
  return { username: row.username };
}
