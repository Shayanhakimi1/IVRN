import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { requireOrg } from "@/modules/auth/context";
import { login, resolveSession, revokeSession, setActiveOrganization } from "@/modules/auth/service";
import { searchPatients } from "@/modules/patients/service";
import { getDb } from "@/shared/db/client";
import { auditLogs, authSessions } from "@/shared/db/schema";
import { AppError } from "@/shared/errors/app-error";
import { eq } from "drizzle-orm";
import {
  closeMigrator,
  contextFor,
  contextFromToken,
  createOrganization,
  meta,
  migratorDb,
  PASSWORD,
  resetDb,
} from "../support/fixtures";

beforeEach(resetDb);
afterAll(closeMigrator);

const codeOf = async (p: Promise<unknown>) => {
  try {
    await p;
    return "OK";
  } catch (e) {
    return e instanceof AppError ? e.code : String(e);
  }
};

describe("login", () => {
  it("creates a session and selects the only active organization", async () => {
    const { organizationId, adminUsername } = await createOrganization();
    const ctx = await contextFor(adminUsername);
    expect(ctx.organizationId).toBe(organizationId);
    expect(ctx.roleCode).toBe("org_admin");
    expect(ctx.permissions.has("member.manage")).toBe(true);
    // Platform-only permission is not granted to a center admin.
    expect(ctx.permissions.has("platform.org.approve")).toBe(false);
  });

  it("accepts the username case-insensitively", async () => {
    const { adminUsername } = await createOrganization();
    const ctx = await contextFor(adminUsername.toUpperCase());
    expect(ctx.roleCode).toBe("org_admin");
  });

  it("returns the same generic error for a wrong password and an unknown user", async () => {
    const { adminUsername } = await createOrganization();
    const wrong = await login({ username: adminUsername, password: "nope-nope-nope" }, meta()).catch((e) => e);
    const unknown = await login({ username: "nobody-here", password: "nope-nope-nope" }, meta()).catch((e) => e);
    expect(wrong).toBeInstanceOf(AppError);
    expect(wrong.code).toBe("UNAUTHENTICATED");
    expect(unknown.code).toBe("UNAUTHENTICATED");
    expect(wrong.message).toBe(unknown.message);
  });

  it("rate-limits repeated failures for a username", async () => {
    const { adminUsername } = await createOrganization();
    for (let i = 0; i < 5; i++) {
      await login({ username: adminUsername, password: "wrong-password" }, meta()).catch(() => undefined);
    }
    // Even the correct password is refused while the limit is active.
    expect(await codeOf(login({ username: adminUsername, password: PASSWORD }, meta()))).toBe("RATE_LIMITED");
    const [{ count }] = (
      await migratorDb().query(`select count(*)::int as count from audit_logs where action='auth.login' and reason='rate_limited'`)
    ).rows;
    expect(count).toBe(1);
  });

  it("never stores the raw session token", async () => {
    const { adminUsername } = await createOrganization();
    const { token } = await login({ username: adminUsername, password: PASSWORD }, meta());
    const rows = await getDb().select({ tokenHash: authSessions.tokenHash }).from(authSessions);
    expect(rows.some((r) => r.tokenHash === token)).toBe(false);
    expect(rows[0].tokenHash).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("sessions", () => {
  it("rejects revoked, idle and unknown tokens", async () => {
    const { adminUsername } = await createOrganization();
    const a = await login({ username: adminUsername, password: PASSWORD }, meta());
    expect(await resolveSession(a.token)).not.toBeNull();
    await revokeSession(a.token);
    expect(await resolveSession(a.token)).toBeNull();

    const b = await login({ username: adminUsername, password: PASSWORD }, meta());
    await migratorDb().query(`update auth_sessions set last_seen_at = now() - interval '2 hours' where revoked_at is null`);
    expect(await resolveSession(b.token)).toBeNull();

    expect(await resolveSession("not-a-real-token")).toBeNull();
    expect(await resolveSession(undefined)).toBeNull();
  });

  it("records successful logins in the audit trail", async () => {
    const { adminUsername, adminUserId } = await createOrganization();
    await contextFor(adminUsername);
    const rows = await getDb().select().from(auditLogs).where(eq(auditLogs.actorUserId, adminUserId));
    expect(rows.map((r) => r.action)).toContain("auth.login");
  });
});

describe("organization approval gate", () => {
  it("gives a pending organization no access until it is approved", async () => {
    const { adminUsername, organizationId } = await createOrganization({ approve: false });
    const ctx = await contextFor(adminUsername);
    expect(ctx.organizationId).toBeNull();
    expect(() => requireOrg(ctx)).toThrow(AppError);
    expect(await codeOf(searchPatients(ctx, {}))).toBe("FORBIDDEN");
    // Selecting the pending organization explicitly is refused too.
    expect(await codeOf(setActiveOrganization(ctx, organizationId))).toBe("NOT_FOUND");
  });

  it("re-reads organization state per request (suspension cuts access)", async () => {
    const { adminUsername, organizationId } = await createOrganization();
    const { token } = await login({ username: adminUsername, password: PASSWORD }, meta());
    expect((await contextFromToken(token)).organizationId).toBe(organizationId);
    await migratorDb().query(`update organizations set approval_status = 'suspended' where id = $1`, [organizationId]);
    expect((await contextFromToken(token)).organizationId).toBeNull();
  });
});
