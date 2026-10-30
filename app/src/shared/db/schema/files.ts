import { sql } from "drizzle-orm";
import { check, index, integer, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { DOCUMENT_KINDS, FILE_PURPOSES } from "./codes";
import { oneOf, pk, tstz } from "./columns";
import { organizations, users } from "./identity";

/**
 * Uploaded files (requirements §11.2: private storage, time-limited links).
 * The bytes live outside the web root under an opaque key; this row is the only way to them.
 */
export const files = pgTable(
  "files",
  {
    id: pk(),
    purpose: text("purpose").notNull(),
    /** Owner for organization files (logo). */
    organizationId: uuid("organization_id").references(() => organizations.id),
    /** Owner for personal files (clinician documents). */
    ownerUserId: uuid("owner_user_id").references(() => users.id),
    documentKind: text("document_kind"),
    originalName: text("original_name").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    sha256: text("sha256").notNull(),
    storageKey: text("storage_key").notNull().unique("files_storage_key_uq"),
    createdAt: tstz("created_at").notNull().defaultNow(),
    createdBy: uuid("created_by"),
    deletedAt: tstz("deleted_at"),
    deletedBy: uuid("deleted_by"),
  },
  (t) => [
    check("files_purpose_chk", sql`${t.purpose} in (${oneOf(FILE_PURPOSES)})`),
    check("files_owner_chk", sql`(${t.purpose} in ('organization_logo', 'clinical_image', 'exercise_media')) = (${t.organizationId} is not null)`),
    check("files_user_owner_chk", sql`(${t.purpose} = 'clinician_document') = (${t.ownerUserId} is not null)`),
    check(
      "files_kind_chk",
      sql`(${t.purpose} = 'clinician_document') = (${t.documentKind} is not null) and (${t.documentKind} is null or ${t.documentKind} in (${oneOf(DOCUMENT_KINDS)}))`,
    ),
    check("files_size_chk", sql`${t.sizeBytes} > 0`),
    index("files_owner_user_idx").on(t.ownerUserId).where(sql`${t.deletedAt} is null`),
    index("files_org_idx").on(t.organizationId, t.purpose).where(sql`${t.deletedAt} is null`),
  ],
);
