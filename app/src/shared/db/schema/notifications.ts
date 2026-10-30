import { sql } from "drizzle-orm";
import { check, index, jsonb, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { NOTIFICATION_KINDS } from "./codes";
import { oneOf, pk, tstz } from "./columns";
import { organizations, users } from "./identity";

/**
 * In-app notifications (no SMS/e-mail provider yet). One row per recipient. The text names the
 * pet or center at most; clinical details stay behind the link, which re-checks permissions.
 */
export const notifications = pgTable(
  "notifications",
  {
    id: pk(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    /** The center the event belongs to (null for platform events). */
    organizationId: uuid("organization_id").references(() => organizations.id),
    kind: text("kind").notNull(),
    title: text("title").notNull(),
    body: text("body"),
    href: text("href"),
    data: jsonb("data").$type<Record<string, string>>().notNull().default(sql`'{}'::jsonb`),
    createdAt: tstz("created_at").notNull().defaultNow(),
    readAt: tstz("read_at"),
  },
  (t) => [
    index("notifications_user_idx").on(t.userId, t.createdAt.desc()),
    index("notifications_unread_idx").on(t.userId).where(sql`${t.readAt} is null`),
    check("notifications_kind_chk", sql`${t.kind} in (${oneOf(NOTIFICATION_KINDS)})`),
    check("notifications_href_chk", sql`${t.href} is null or ${t.href} like '/%'`),
  ],
);
