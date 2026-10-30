import { sql } from "drizzle-orm";
import { bigint, boolean, check, foreignKey, index, integer, jsonb, pgTable, text, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { INVOICE_STATUSES } from "./codes";
import { oneOf, pk, tracking, tstz } from "./columns";
import { patients, rehabilitationEpisodes } from "./clinical";
import { organizations } from "./identity";
import { modalityDefinitions, sessionModalities, treatmentSessions } from "./sessions";

// Billing (decision D-24): a center's price list per service, the fee of each service in a
// session (session_modalities.fee_amount), and invoices sent to the owner by link. Amounts are
// in Iranian rial. This is a receipt, not accounting: no ledger, no payments (requirements §3).

/** The center's price for each service; fills the fee when a service is booked or added. */
export const servicePrices = pgTable(
  "service_prices",
  {
    id: pk(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    modalityDefinitionId: uuid("modality_definition_id")
      .notNull()
      .references(() => modalityDefinitions.id),
    price: bigint("price", { mode: "number" }).notNull(),
    ...tracking(),
  },
  (t) => [
    unique("service_prices_org_service_uq").on(t.organizationId, t.modalityDefinitionId),
    check("service_prices_price_chk", sql`${t.price} >= 0`),
  ],
);

/** Frozen at issue time: what the owner sees never changes afterwards. */
export type InvoiceSnapshot = {
  center: { name: string; city: string | null; address: string | null; phone: string | null };
  patient: { name: string; code: string; species: string };
  owner: { fullName: string | null };
  lines: { date: string; service: string; target: string | null; amount: number }[];
};

export const invoices = pgTable(
  "invoices",
  {
    id: pk(),
    organizationId: uuid("organization_id").notNull(),
    number: integer("number").notNull(),
    episodeId: uuid("episode_id").notNull(),
    patientId: uuid("patient_id").notNull(),
    status: text("status").notNull().default("issued"),
    issuedAt: tstz("issued_at").notNull().defaultNow(),
    issuedBy: uuid("issued_by").notNull(),
    totalAmount: bigint("total_amount", { mode: "number" }).notNull(),
    /** SHA-256 of the random link token; the token itself is never stored. */
    publicTokenHash: text("public_token_hash").notNull().unique("invoices_token_uq"),
    snapshot: jsonb("snapshot").$type<InvoiceSnapshot>().notNull(),
    voidedAt: tstz("voided_at"),
    voidedBy: uuid("voided_by"),
    voidReason: text("void_reason"),
    ...tracking(),
  },
  (t) => [
    unique("invoices_org_id_uq").on(t.organizationId, t.id),
    unique("invoices_org_number_uq").on(t.organizationId, t.number),
    foreignKey({ name: "invoices_episode_fk", columns: [t.organizationId, t.episodeId], foreignColumns: [rehabilitationEpisodes.organizationId, rehabilitationEpisodes.id] }),
    foreignKey({ name: "invoices_patient_fk", columns: [t.organizationId, t.patientId], foreignColumns: [patients.organizationId, patients.id] }),
    foreignKey({ name: "invoices_org_fk", columns: [t.organizationId], foreignColumns: [organizations.id] }),
    check("invoices_status_chk", sql`${t.status} in (${oneOf(INVOICE_STATUSES)})`),
    check("invoices_total_chk", sql`${t.totalAmount} >= 0`),
    check("invoices_void_chk", sql`${t.status} <> 'void' or (${t.voidedAt} is not null and length(trim(coalesce(${t.voidReason}, ''))) > 0)`),
    index("invoices_episode_idx").on(t.organizationId, t.episodeId),
  ],
);

/** One invoiced service; a service is on at most one active invoice. */
export const invoiceItems = pgTable(
  "invoice_items",
  {
    id: pk(),
    organizationId: uuid("organization_id").notNull(),
    invoiceId: uuid("invoice_id").notNull(),
    sessionId: uuid("session_id").notNull(),
    sessionModalityId: uuid("session_modality_id")
      .notNull()
      .references(() => sessionModalities.id),
    amount: bigint("amount", { mode: "number" }).notNull(),
    /** false once the invoice is voided, which frees the service for a new invoice. */
    active: boolean("active").notNull().default(true),
    createdAt: tstz("created_at").notNull().defaultNow(),
  },
  (t) => [
    foreignKey({ name: "invoice_items_invoice_fk", columns: [t.organizationId, t.invoiceId], foreignColumns: [invoices.organizationId, invoices.id] }),
    foreignKey({ name: "invoice_items_session_fk", columns: [t.organizationId, t.sessionId], foreignColumns: [treatmentSessions.organizationId, treatmentSessions.id] }),
    check("invoice_items_amount_chk", sql`${t.amount} >= 0`),
    uniqueIndex("invoice_items_active_uq").on(t.sessionModalityId).where(sql`${t.active}`),
  ],
);
