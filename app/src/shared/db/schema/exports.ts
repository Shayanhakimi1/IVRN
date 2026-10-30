import { sql } from "drizzle-orm";
import { check, foreignKey, index, integer, jsonb, pgTable, text, unique, uuid } from "drizzle-orm/pg-core";
import { EXPORT_FORMATS, EXPORT_KINDS } from "./codes";
import { oneOf, pk, tstz } from "./columns";
import { organizations, users } from "./identity";

/**
 * A generated data export (decision D-11). The file lives in private storage until it expires;
 * it is downloaded only by the person who requested it, through the session, and each download
 * is audited. After expiry the bytes are removed and the row stays as the record.
 */
export const dataExports = pgTable(
  "data_exports",
  {
    id: pk(),
    organizationId: uuid("organization_id").notNull(),
    kind: text("kind").notNull(),
    format: text("format").notNull(),
    filters: jsonb("filters").$type<Record<string, string>>().notNull().default(sql`'{}'::jsonb`),
    requestedBy: uuid("requested_by")
      .notNull()
      .references(() => users.id),
    createdAt: tstz("created_at").notNull().defaultNow(),
    expiresAt: tstz("expires_at").notNull(),
    rowCount: integer("row_count").notNull(),
    fileName: text("file_name").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    sha256: text("sha256").notNull(),
    /** Null once the file has been purged. */
    storageKey: text("storage_key"),
    purgedAt: tstz("purged_at"),
    downloadCount: integer("download_count").notNull().default(0),
  },
  (t) => [
    unique("data_exports_org_id_uq").on(t.organizationId, t.id),
    foreignKey({ name: "data_exports_org_fk", columns: [t.organizationId], foreignColumns: [organizations.id] }),
    index("data_exports_org_created_idx").on(t.organizationId, t.createdAt.desc()),
    check("data_exports_kind_chk", sql`${t.kind} in (${oneOf(EXPORT_KINDS)})`),
    check("data_exports_format_chk", sql`${t.format} in (${oneOf(EXPORT_FORMATS)})`),
    check("data_exports_purge_chk", sql`(${t.storageKey} is null) = (${t.purgedAt} is not null)`),
  ],
);
