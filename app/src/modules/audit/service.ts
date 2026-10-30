import { and, desc, eq, gte, like, lt } from "drizzle-orm";
import { z } from "zod";
import { requireOrg, type AuthContext } from "@/modules/auth/context";
import { getDb, type Executor } from "@/shared/db/client";
import { auditLogs, organizations, users } from "@/shared/db/schema";
import { AUDIT_OUTCOMES } from "@/shared/db/schema/codes";
import { zonedDayRange } from "@/shared/dates/zoned";
import { isoDate, parseInput } from "@/shared/validation/text";

export type AuditEntry = {
  action: string;
  organizationId?: string | null;
  actorUserId?: string | null;
  entityType?: string;
  entityId?: string | null;
  outcome?: "success" | "denied" | "failure";
  reason?: string;
  requestId?: string | null;
  ip?: string | null;
  /** Must not contain passwords, tokens, full phone numbers or clinical free text. */
  metadata?: Record<string, string | number | boolean | null>;
};

/** Writes an audit record; pass the open transaction so the record commits with the change. */
export async function recordAudit(executor: Executor, entry: AuditEntry): Promise<void> {
  await executor.insert(auditLogs).values({
    action: entry.action,
    organizationId: entry.organizationId ?? null,
    actorUserId: entry.actorUserId ?? null,
    entityType: entry.entityType,
    entityId: entry.entityId ?? null,
    outcome: entry.outcome ?? "success",
    reason: entry.reason,
    requestId: entry.requestId ?? null,
    ip: entry.ip ?? null,
    metadataRedacted: entry.metadata ?? {},
  });
}

/** Convenience for service code that already has an auth context. */
export function auditFromCtx(ctx: {
  userId: string;
  organizationId: string | null;
  requestId: string;
  ip: string | null;
}) {
  return { actorUserId: ctx.userId, organizationId: ctx.organizationId, requestId: ctx.requestId, ip: ctx.ip };
}

// ---------------------------------------------------------------------------
// Audit viewer (package screen «audit»)
// ---------------------------------------------------------------------------

export const listAuditInput = z.object({
  from: isoDate().optional(),
  to: isoDate().optional(),
  /** Exact action or a prefix ending with "." (e.g. "session."). */
  action: z
    .string()
    .trim()
    .max(60)
    .regex(/^[a-z_.]+$/)
    .optional(),
  outcome: z.enum(AUDIT_OUTCOMES).optional(),
  actorUserId: z.uuid().optional(),
  entityId: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.uuid().optional(),
});

/**
 * Audit events of the active organization, newest first. Only the redacted metadata is
 * returned; IP and request id stay for investigation (requirements §11.3).
 */
export async function listAuditLogs(ctx: AuthContext, raw: unknown) {
  const c = requireOrg(ctx, "audit.read");
  const input = parseInput(listAuditInput, raw ?? {});
  const db = getDb();
  const [org] = await db.select({ timezone: organizations.timezone }).from(organizations).where(eq(organizations.id, c.organizationId));
  const tz = org?.timezone ?? "Asia/Tehran";
  const rows = await db
    .select({
      id: auditLogs.id,
      occurredAt: auditLogs.occurredAt,
      action: auditLogs.action,
      outcome: auditLogs.outcome,
      entityType: auditLogs.entityType,
      entityId: auditLogs.entityId,
      reason: auditLogs.reason,
      requestId: auditLogs.requestId,
      actorUserId: auditLogs.actorUserId,
      actorName: users.fullName,
      metadata: auditLogs.metadataRedacted,
    })
    .from(auditLogs)
    .leftJoin(users, eq(users.id, auditLogs.actorUserId))
    .where(
      and(
        eq(auditLogs.organizationId, c.organizationId),
        input.from ? gte(auditLogs.occurredAt, zonedDayRange(input.from, tz).from) : undefined,
        input.to ? lt(auditLogs.occurredAt, zonedDayRange(input.to, tz).to) : undefined,
        input.action ? (input.action.endsWith(".") ? like(auditLogs.action, `${input.action}%`): eq(auditLogs.action, input.action)) : undefined,
        input.outcome ? eq(auditLogs.outcome, input.outcome) : undefined,
        input.actorUserId ? eq(auditLogs.actorUserId, input.actorUserId) : undefined,
        input.entityId ? eq(auditLogs.entityId, input.entityId) : undefined,
        input.cursor ? lt(auditLogs.id, input.cursor) : undefined,
      ),
    )
    .orderBy(desc(auditLogs.id))
    .limit(input.limit + 1);
  const hasMore = rows.length > input.limit;
  const items = hasMore ? rows.slice(0, input.limit) : rows;
  return { items, nextCursor: hasMore ? items[items.length - 1].id : null };
}
