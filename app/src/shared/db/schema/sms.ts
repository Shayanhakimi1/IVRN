import { sql } from "drizzle-orm";
import { boolean, check, index, integer, jsonb, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { SMS_KINDS, SMS_STATUSES } from "./codes";
import { oneOf, pk, tstz } from "./columns";
import { organizations, users } from "./identity";

/**
 * SMS patterns of the provider (ملی پیامک, shared service line): one approved pattern per kind,
 * set by the platform admin. A kind without a pattern code is not sent (its messages are logged
 * as skipped), so nothing goes out before the patterns are approved.
 */
export const smsTemplates = pgTable("sms_templates", {
  kind: text("kind").primaryKey(),
  /** The provider's pattern code (bodyId). */
  bodyId: integer("body_id"),
  enabled: boolean("enabled").notNull().default(true),
  updatedAt: tstz("updated_at").notNull().defaultNow(),
  updatedBy: uuid("updated_by"),
});

/**
 * SMS outbox and log. Rows are written in the same transaction as the event (a referral, a
 * booking) and sent afterwards by the runner, so a message never announces a rolled-back event.
 * `dedupeKey` makes each message idempotent (e.g. one reminder per session and start time).
 */
export const smsMessages = pgTable(
  "sms_messages",
  {
    id: pk(),
    organizationId: uuid("organization_id").references(() => organizations.id),
    kind: text("kind").notNull(),
    recipientMobile: text("recipient_mobile").notNull(),
    recipientUserId: uuid("recipient_user_id").references(() => users.id),
    recipientName: text("recipient_name"),
    /** Pattern variables in order ({0}, {1}, …). */
    args: jsonb("args").$type<string[]>().notNull(),
    status: text("status").notNull().default("queued"),
    dedupeKey: text("dedupe_key").notNull().unique("sms_messages_dedupe_uq"),
    /** What the message is about: `session:<id>`, `referral:<id>`. */
    subject: text("subject"),
    attempts: integer("attempts").notNull().default(0),
    providerId: text("provider_id"),
    error: text("error"),
    createdAt: tstz("created_at").notNull().defaultNow(),
    sentAt: tstz("sent_at"),
    /** A runner claims a row until this time while it sends it (no double sending). */
    lockedUntil: tstz("locked_until"),
    createdBy: uuid("created_by"),
  },
  (t) => [
    check("sms_messages_kind_chk", sql`${t.kind} in (${oneOf(SMS_KINDS)})`),
    check("sms_messages_status_chk", sql`${t.status} in (${oneOf(SMS_STATUSES)})`),
    check("sms_messages_mobile_chk", sql`${t.recipientMobile} ~ '^09[0-9]{9}$'`),
    index("sms_messages_queue_idx").on(t.createdAt).where(sql`${t.status} = 'queued'`),
    index("sms_messages_org_idx").on(t.organizationId, t.createdAt.desc()),
  ],
);
