import { sql } from "drizzle-orm";
import { check, index, jsonb, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { AUDIT_OUTCOMES } from "./codes";
import { oneOf, pk, tstz } from "./columns";
import { organizations } from "./identity";

/**
 * Append-only audit trail (requirements §11.3). The application role only has
 * SELECT/INSERT on this table (see migration "audit_append_only").
 * metadata_redacted must never contain passwords, tokens, full phone numbers or record text.
 */
export const auditLogs = pgTable(
  "audit_logs",
  {
    id: pk(),
    organizationId: uuid("organization_id").references(() => organizations.id),
    actorUserId: uuid("actor_user_id"),
    action: text("action").notNull(),
    entityType: text("entity_type"),
    entityId: uuid("entity_id"),
    occurredAt: tstz("occurred_at").notNull().defaultNow(),
    outcome: text("outcome").notNull().default("success"),
    reason: text("reason"),
    requestId: text("request_id"),
    ip: text("ip"),
    metadataRedacted: jsonb("metadata_redacted")
      .notNull()
      .default(sql`'{}'::jsonb`),
  },
  (t) => [
    check("audit_logs_outcome_chk", sql`${t.outcome} in (${oneOf(AUDIT_OUTCOMES)})`),
    index("audit_logs_lookup_idx").on(t.organizationId, t.occurredAt.desc(), t.entityType, t.entityId),
  ],
);
