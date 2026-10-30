import "server-only";
import { and, desc, eq, inArray, isNull, lt, sql } from "drizzle-orm";
import { z } from "zod";
import type { AuthContext } from "@/modules/auth/context";
import { ROLE_PERMISSIONS, type Permission } from "@/modules/auth/permissions";
import { getDb, type Executor } from "@/shared/db/client";
import { memberships, notifications, organizations, users } from "@/shared/db/schema";
import type { NOTIFICATION_KINDS, RoleCode } from "@/shared/db/schema/codes";
import { formBoolean, parseInput } from "@/shared/validation/text";

// In-app notifications. Written in the same transaction as the event, so a notification never
// announces something that was rolled back. Texts name the pet or center at most; the link leads
// to the record, whose page checks permissions again.

export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

export async function notify(
  db: Executor,
  n: { userIds: (string | null | undefined)[]; organizationId: string | null; kind: NotificationKind; title: string; body?: string | null; href?: string; data?: Record<string, string>; exceptUserId?: string },
) {
  const recipients = [...new Set(n.userIds.filter((u): u is string => Boolean(u) && u !== n.exceptUserId))];
  if (recipients.length === 0) return;
  await db.insert(notifications).values(
    recipients.map((userId) => ({ userId, organizationId: n.organizationId, kind: n.kind, title: n.title, body: n.body ?? null, href: n.href ?? null, data: n.data ?? {} })),
  );
}

/** Active members of a center whose role has the permission. */
export async function membersWith(db: Executor, organizationId: string, permission: Permission): Promise<string[]> {
  const roles = (Object.entries(ROLE_PERMISSIONS) as [RoleCode, readonly Permission[]][]).filter(([, perms]) => perms.includes(permission)).map(([r]) => r);
  const rows = await db
    .select({ userId: memberships.userId })
    .from(memberships)
    .where(and(eq(memberships.organizationId, organizationId), eq(memberships.status, "active"), inArray(memberships.roleCode, roles)));
  return rows.map((r) => r.userId);
}

export async function platformAdmins(db: Executor): Promise<string[]> {
  const rows = await db.select({ id: users.id }).from(users).where(and(eq(users.isPlatformAdmin, true), eq(users.status, "active")));
  return rows.map((r) => r.id);
}

// ---------------------------------------------------------------------------
// Reading (always the caller's own notifications, across their centers)
// ---------------------------------------------------------------------------

const listInput = z.object({
  unread: formBoolean().optional(),
  before: z.iso.datetime({ offset: true }).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

export async function listNotifications(ctx: AuthContext, raw?: unknown) {
  const input = parseInput(listInput, raw ?? {});
  const rows = await getDb()
    .select({
      id: notifications.id,
      kind: notifications.kind,
      title: notifications.title,
      body: notifications.body,
      href: notifications.href,
      createdAt: notifications.createdAt,
      readAt: notifications.readAt,
      organizationId: notifications.organizationId,
      organizationName: organizations.name,
    })
    .from(notifications)
    .leftJoin(organizations, eq(organizations.id, notifications.organizationId))
    .where(
      and(
        eq(notifications.userId, ctx.userId),
        input.unread ? isNull(notifications.readAt) : undefined,
        input.before ? lt(notifications.createdAt, new Date(input.before)) : undefined,
      ),
    )
    .orderBy(desc(notifications.createdAt))
    .limit(input.limit + 1);
  const items = rows.slice(0, input.limit);
  return { items, nextBefore: rows.length > input.limit ? items[items.length - 1].createdAt.toISOString() : null };
}

export async function countUnread(ctx: AuthContext): Promise<number> {
  const [row] = await getDb()
    .select({ n: sql<number>`count(*)::int` })
    .from(notifications)
    .where(and(eq(notifications.userId, ctx.userId), isNull(notifications.readAt)));
  return row.n;
}

export const markReadInput = z.object({
  /** Omit to mark everything read. */
  ids: z.array(z.uuid()).max(200).optional(),
});

export async function markRead(ctx: AuthContext, raw?: unknown) {
  const input = parseInput(markReadInput, raw ?? {});
  await getDb()
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.userId, ctx.userId), isNull(notifications.readAt), input.ids ? inArray(notifications.id, input.ids) : undefined));
}
