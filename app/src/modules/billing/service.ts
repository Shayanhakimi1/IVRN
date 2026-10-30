import "server-only";
import { createHash, createHmac } from "node:crypto";
import { and, asc, desc, eq, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { auditFromCtx, recordAudit } from "@/modules/audit/service";
import { can, canAccessFacility, requireOrg, type AuthContext, type OrgContext } from "@/modules/auth/context";
import { offeredBy } from "@/modules/modalities/service";
import { env } from "@/shared/config/env";
import { getDb, type Executor } from "@/shared/db/client";
import {
  invoiceItems,
  invoices,
  modalityDefinitions,
  organizationCounters,
  organizations,
  owners,
  patientOwners,
  patients,
  rehabilitationEpisodes,
  servicePrices,
  sessionModalities,
  treatmentSessions,
  type InvoiceSnapshot,
} from "@/shared/db/schema";
import { utcToZoned } from "@/shared/dates/zoned";
import { errors } from "@/shared/errors/app-error";
import { formBoolean, parseInput, toLatinDigits } from "@/shared/validation/text";

// Billing (decision D-24). Fees are rial. The center owns the price list; a therapist may change
// a fee only when the center allows it. An invoice freezes the selected services with their fees
// and is shown to the owner through an unguessable link. It is a receipt, not accounting.

const amount = () =>
  z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? undefined : typeof v === "string" ? toLatinDigits(v).replace(/[,٬\s]/g, "") : v),
    z.coerce.number({ error: "مبلغ معتبر نیست." }).int("مبلغ را به ریال و بدون اعشار وارد کنید.").min(0).max(100_000_000_000).optional(),
  );

export const billingSettingsInput = z.object({
  prices: z.record(z.uuid(), amount()).default({}),
  therapistCanEditFees: formBoolean().optional(),
});

export const voidInvoiceInput = z.object({
  reason: z.string().trim().min(3, "دلیل ابطال را بنویسید.").max(500),
});

// ---------------------------------------------------------------------------
// Price list and fee policy
// ---------------------------------------------------------------------------

async function orgBilling(db: Executor, organizationId: string) {
  const [o] = await db.select({ settings: organizations.settings }).from(organizations).where(eq(organizations.id, organizationId));
  return { therapistCanEditFees: o?.settings?.therapistCanEditFees === true };
}

/** Services of the center with their price (null = not priced yet) and the fee-edit policy. */
export async function getBillingSettings(ctx: AuthContext) {
  const c = requireOrg(ctx);
  const db = getDb();
  const rows = await db
    .select({ id: modalityDefinitions.id, labelFa: modalityDefinitions.labelFa, price: servicePrices.price })
    .from(modalityDefinitions)
    .leftJoin(servicePrices, and(eq(servicePrices.modalityDefinitionId, modalityDefinitions.id), eq(servicePrices.organizationId, c.organizationId)))
    .where(and(eq(modalityDefinitions.status, "active"), or(isNull(modalityDefinitions.organizationId), eq(modalityDefinitions.organizationId, c.organizationId)), offeredBy(c.organizationId)))
    .orderBy(asc(modalityDefinitions.sortOrder));
  return { services: rows, ...(await orgBilling(db, c.organizationId)) };
}

export async function updateBillingSettings(ctx: AuthContext, raw: unknown) {
  const c = requireOrg(ctx, "billing.manage");
  const input = parseInput(billingSettingsInput, raw);
  await getDb().transaction(async (tx) => {
    for (const [modalityDefinitionId, price] of Object.entries(input.prices)) {
      if (price === undefined) {
        await tx.delete(servicePrices).where(and(eq(servicePrices.organizationId, c.organizationId), eq(servicePrices.modalityDefinitionId, modalityDefinitionId)));
        continue;
      }
      await tx
        .insert(servicePrices)
        .values({ organizationId: c.organizationId, modalityDefinitionId, price, createdBy: c.userId, updatedBy: c.userId })
        .onConflictDoUpdate({
          target: [servicePrices.organizationId, servicePrices.modalityDefinitionId],
          set: { price, updatedAt: new Date(), updatedBy: c.userId },
        });
    }
    if (input.therapistCanEditFees !== undefined) {
      await tx
        .update(organizations)
        .set({ settings: sql`${organizations.settings} || ${JSON.stringify({ therapistCanEditFees: input.therapistCanEditFees })}::jsonb`, updatedAt: new Date(), updatedBy: c.userId })
        .where(eq(organizations.id, c.organizationId));
    }
    await recordAudit(tx, { ...auditFromCtx(c), action: "billing.prices.update", entityType: "organization", entityId: c.organizationId, metadata: { services: Object.keys(input.prices).length } });
  });
}

/**
 * The fee to store for a service: the center's price when none is given. A different fee needs
 * billing.manage, or the center's permission for therapists to change fees.
 */
export async function resolveFee(db: Executor, c: OrgContext, modalityDefinitionId: string, requested: number | undefined, field: string) {
  const [p] = await db
    .select({ price: servicePrices.price })
    .from(servicePrices)
    .where(and(eq(servicePrices.organizationId, c.organizationId), eq(servicePrices.modalityDefinitionId, modalityDefinitionId)));
  const listed = p?.price ?? null;
  if (requested === undefined) return listed;
  if (requested !== listed && !can(c, "billing.manage") && !(await orgBilling(db, c.organizationId)).therapistCanEditFees) {
    throw errors.validation([{ field, rule: "fee_policy", message: `هزینه‌ی این خدمت را مرکز تعیین می‌کند${listed != null ? ` (${listed.toLocaleString("fa-IR")} ریال)` : ""}.` }]);
  }
  return requested;
}

// ---------------------------------------------------------------------------
// Invoices
// ---------------------------------------------------------------------------

/** Deterministic, unguessable link token: HMAC of the invoice id. Only its hash is stored. */
const tokenFor = (invoiceId: string) => createHmac("sha256", env().FILE_URL_SECRET).update(`invoice-link:${invoiceId}`).digest("base64url");
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
export const invoiceUrl = (invoiceId: string) => `${env().APP_ORIGIN}/i/${tokenFor(invoiceId)}`;

async function loadEpisode(db: Executor, c: OrgContext, episodeId: string) {
  const eid = parseInput(z.uuid(), episodeId);
  const [e] = await db
    .select({ id: rehabilitationEpisodes.id, patientId: rehabilitationEpisodes.patientId, facilityId: rehabilitationEpisodes.facilityId })
    .from(rehabilitationEpisodes)
    .where(and(eq(rehabilitationEpisodes.id, eid), eq(rehabilitationEpisodes.organizationId, c.organizationId)));
  if (!e || !canAccessFacility(c, e.facilityId)) throw errors.notFound();
  return e;
}

async function orgTimeZone(db: Executor, organizationId: string) {
  const [o] = await db.select({ tz: organizations.timezone }).from(organizations).where(eq(organizations.id, organizationId));
  return o?.tz ?? "Asia/Tehran";
}

// One invoice per session day: the therapist sees the day's services with their fees and total
// and, once the session is over, issues the invoice and sends its link to the owner right away.

const serviceColumns = {
  id: sessionModalities.id,
  sessionId: treatmentSessions.id,
  scheduledStart: treatmentSessions.scheduledStart,
  scheduledEnd: treatmentSessions.scheduledEnd,
  sessionStatus: treatmentSessions.status,
  labelFa: modalityDefinitions.labelFa,
  regionCode: sessionModalities.regionCode,
  feeAmount: sessionModalities.feeAmount,
  invoiceId: invoiceItems.invoiceId,
};

function servicesQuery(db: Executor, c: OrgContext, where: SQL | undefined) {
  return db
    .select(serviceColumns)
    .from(sessionModalities)
    .innerJoin(treatmentSessions, eq(treatmentSessions.id, sessionModalities.sessionId))
    .innerJoin(modalityDefinitions, eq(modalityDefinitions.id, sessionModalities.modalityDefinitionId))
    .leftJoin(invoiceItems, and(eq(invoiceItems.sessionModalityId, sessionModalities.id), eq(invoiceItems.active, true)))
    .where(and(eq(treatmentSessions.organizationId, c.organizationId), where))
    .orderBy(asc(treatmentSessions.scheduledStart), asc(sessionModalities.createdAt));
}

type ServiceRow = Awaited<ReturnType<typeof servicesQuery>>[number];
type InvoiceListRow = { id: string; number: number; status: string; issuedAt: Date; totalAmount: number; voidReason: string | null; url: string };

/** A session can be invoiced once it is over: recorded as done, or its booked time has passed. */
const sessionEnded = (s: { status: string; scheduledEnd: Date }) => s.status === "completed" || (s.status === "scheduled" && s.scheduledEnd <= new Date());

/** Invoices (issued and void) per session, through their items. */
async function invoicesBySession(db: Executor, c: OrgContext, sessionIds: string[]) {
  const map = new Map<string, InvoiceListRow[]>();
  if (sessionIds.length === 0) return map;
  const rows = await db
    .selectDistinct({
      sessionId: invoiceItems.sessionId,
      id: invoices.id,
      number: invoices.number,
      status: invoices.status,
      issuedAt: invoices.issuedAt,
      totalAmount: invoices.totalAmount,
      voidReason: invoices.voidReason,
    })
    .from(invoiceItems)
    .innerJoin(invoices, eq(invoices.id, invoiceItems.invoiceId))
    .where(and(eq(invoiceItems.organizationId, c.organizationId), inArray(invoiceItems.sessionId, sessionIds)))
    .orderBy(desc(invoices.number));
  for (const { sessionId, ...inv } of rows) map.set(sessionId, [...(map.get(sessionId) ?? []), { ...inv, url: invoiceUrl(inv.id) }]);
  return map;
}

/** The day's billing of one session: services with fees, total, its invoices and whether one can be issued now. */
function dayBilling(tz: string, rows: ServiceRow[], invoicesFor: InvoiceListRow[]) {
  const s = rows[0];
  const pending = rows.filter((r) => !r.invoiceId);
  const ended = sessionEnded({ status: s.sessionStatus, scheduledEnd: s.scheduledEnd });
  return {
    sessionId: s.sessionId,
    localDate: utcToZoned(s.scheduledStart, tz).dateIso,
    sessionStatus: s.sessionStatus,
    ended,
    services: rows.map((r) => ({ id: r.id, labelFa: r.labelFa, regionCode: r.regionCode, feeAmount: r.feeAmount, invoiced: Boolean(r.invoiceId) })),
    total: rows.reduce((sum, r) => sum + (r.feeAmount ?? 0), 0),
    pendingTotal: pending.reduce((sum, r) => sum + (r.feeAmount ?? 0), 0),
    pendingCount: pending.length,
    unpriced: pending.filter((r) => r.feeAmount == null).map((r) => r.labelFa),
    canIssue: ended && pending.length > 0 && pending.every((r) => r.feeAmount != null),
    invoices: invoicesFor,
  };
}

export type DayBilling = ReturnType<typeof dayBilling>;

/** Billing of every session day of an episode (newest first), for the episode's «صورت‌حساب» card. */
export async function listEpisodeBilling(ctx: AuthContext, episodeId: string): Promise<DayBilling[]> {
  const c = requireOrg(ctx, "billing.issue");
  const db = getDb();
  const e = await loadEpisode(db, c, episodeId);
  const tz = await orgTimeZone(db, c.organizationId);
  const rows = await servicesQuery(db, c, and(eq(treatmentSessions.episodeId, e.id), inArray(treatmentSessions.status, ["scheduled", "completed"])));
  const bySession = new Map<string, ServiceRow[]>();
  for (const r of rows) bySession.set(r.sessionId, [...(bySession.get(r.sessionId) ?? []), r]);
  const inv = await invoicesBySession(db, c, [...bySession.keys()]);
  return [...bySession.values()].map((list) => dayBilling(tz, list, inv.get(list[0].sessionId) ?? [])).reverse();
}

async function loadSession(db: Executor, c: OrgContext, sessionId: string, forUpdate = false) {
  const sid = parseInput(z.uuid(), sessionId);
  const q = db
    .select({
      id: treatmentSessions.id,
      episodeId: treatmentSessions.episodeId,
      patientId: treatmentSessions.patientId,
      facilityId: treatmentSessions.facilityId,
      status: treatmentSessions.status,
      scheduledStart: treatmentSessions.scheduledStart,
      scheduledEnd: treatmentSessions.scheduledEnd,
    })
    .from(treatmentSessions)
    .where(and(eq(treatmentSessions.id, sid), eq(treatmentSessions.organizationId, c.organizationId)));
  const [s] = forUpdate ? await q.for("update") : await q;
  if (!s || !canAccessFacility(c, s.facilityId)) throw errors.notFound();
  return s;
}

/** The session's invoice view, on the session page: the exact services and total of that day. */
export async function getSessionBilling(ctx: AuthContext, sessionId: string): Promise<DayBilling | null> {
  const c = requireOrg(ctx, "billing.issue");
  const db = getDb();
  const s = await loadSession(db, c, sessionId);
  const rows = await servicesQuery(db, c, eq(treatmentSessions.id, s.id));
  if (rows.length === 0) return null;
  const tz = await orgTimeZone(db, c.organizationId);
  return dayBilling(tz, rows, (await invoicesBySession(db, c, [s.id])).get(s.id) ?? []);
}

/**
 * Issues the invoice of one session day: every service of the session not yet invoiced, with its
 * fee. The session row is locked, so two clicks cannot invoice the same services twice.
 */
export async function issueInvoice(ctx: AuthContext, sessionId: string) {
  const c = requireOrg(ctx, "billing.issue");
  return getDb().transaction(async (tx) => {
    const s = await loadSession(tx, c, sessionId, true);
    if (s.status !== "scheduled" && s.status !== "completed") throw errors.businessRule("SESSION_NOT_BILLABLE", "برای جلسه‌ی لغوشده فاکتور صادر نمی‌شود.");
    if (!sessionEnded(s)) throw errors.businessRule("SESSION_NOT_ENDED", "فاکتور بعد از پایان جلسه صادر می‌شود.");
    const services = (await servicesQuery(tx, c, eq(treatmentSessions.id, s.id))).filter((r) => !r.invoiceId);
    if (services.length === 0) throw errors.businessRule("NOTHING_TO_INVOICE", "همه‌ی خدمات این جلسه فاکتور شده‌اند یا خدمتی ثبت نشده است.");
    const unpriced = services.filter((r) => r.feeAmount == null);
    if (unpriced.length) throw errors.businessRule("FEE_MISSING", `هزینه‌ی ${unpriced.map((r) => r.labelFa).join("، ")} ثبت نشده است.`);
    const localDate = utcToZoned(s.scheduledStart, await orgTimeZone(tx, c.organizationId)).dateIso;

    const [center] = await tx
      .select({ name: organizations.name, city: organizations.city, address: organizations.address, phone: organizations.phone })
      .from(organizations)
      .where(eq(organizations.id, c.organizationId));
    const [pet] = await tx
      .select({ name: patients.name, code: patients.localPatientCode, species: patients.speciesCode, ownerName: owners.fullName })
      .from(patients)
      .leftJoin(patientOwners, and(eq(patientOwners.patientId, patients.id), eq(patientOwners.isPrimary, true)))
      .leftJoin(owners, eq(owners.id, patientOwners.ownerId))
      .where(eq(patients.id, s.patientId));
    const snapshot: InvoiceSnapshot = {
      center,
      patient: { name: pet.name, code: pet.code, species: pet.species },
      owner: { fullName: pet.ownerName },
      lines: services.map((r) => ({ date: localDate, service: r.labelFa, target: r.regionCode, amount: r.feeAmount! })),
    };
    const total = services.reduce((sum, r) => sum + r.feeAmount!, 0);

    const [counter] = await tx
      .insert(organizationCounters)
      .values({ organizationId: c.organizationId, counterKey: "invoice", value: 1 })
      .onConflictDoUpdate({ target: [organizationCounters.organizationId, organizationCounters.counterKey], set: { value: sql`${organizationCounters.value} + 1` } })
      .returning({ value: organizationCounters.value });
    const id = (await tx.execute<{ id: string }>(sql`select uuidv7() as id`)).rows[0].id;
    await tx.insert(invoices).values({
      id,
      organizationId: c.organizationId,
      number: counter.value,
      episodeId: s.episodeId,
      patientId: s.patientId,
      issuedBy: c.userId,
      totalAmount: total,
      publicTokenHash: hashToken(tokenFor(id)),
      snapshot,
      createdBy: c.userId,
      updatedBy: c.userId,
    });
    await tx.insert(invoiceItems).values(
      services.map((r) => ({ organizationId: c.organizationId, invoiceId: id, sessionId: s.id, sessionModalityId: r.id, amount: r.feeAmount! })),
    );
    await recordAudit(tx, { ...auditFromCtx(c), action: "invoice.issue", entityType: "invoice", entityId: id, metadata: { number: counter.value, total, sessionId: s.id, items: services.length } });
    return { id, number: counter.value, total, url: invoiceUrl(id) };
  });
}

export async function voidInvoice(ctx: AuthContext, invoiceId: string, raw: unknown) {
  const c = requireOrg(ctx, "billing.manage");
  const input = parseInput(voidInvoiceInput, raw);
  const iid = parseInput(z.uuid(), invoiceId);
  await getDb().transaction(async (tx) => {
    const [inv] = await tx.select().from(invoices).where(and(eq(invoices.id, iid), eq(invoices.organizationId, c.organizationId))).for("update");
    if (!inv) throw errors.notFound();
    if (inv.status === "void") throw errors.businessRule("INVOICE_VOID", "این فاکتور قبلاً باطل شده است.");
    await tx.update(invoices).set({ status: "void", voidedAt: new Date(), voidedBy: c.userId, voidReason: input.reason, updatedAt: new Date(), updatedBy: c.userId }).where(eq(invoices.id, inv.id));
    await tx.update(invoiceItems).set({ active: false }).where(and(eq(invoiceItems.invoiceId, inv.id), eq(invoiceItems.active, true)));
    await recordAudit(tx, { ...auditFromCtx(c), action: "invoice.void", entityType: "invoice", entityId: inv.id, reason: input.reason });
  });
}

export async function listInvoices(ctx: AuthContext, episodeId: string) {
  const c = requireOrg(ctx, "billing.issue");
  const db = getDb();
  const e = await loadEpisode(db, c, episodeId);
  const rows = await db
    .select({ id: invoices.id, number: invoices.number, status: invoices.status, issuedAt: invoices.issuedAt, totalAmount: invoices.totalAmount, voidReason: invoices.voidReason })
    .from(invoices)
    .where(and(eq(invoices.organizationId, c.organizationId), eq(invoices.episodeId, e.id)))
    .orderBy(desc(invoices.number));
  return rows.map((r) => ({ ...r, url: invoiceUrl(r.id) }));
}

/**
 * The owner's view, without signing in: the link token is the authorization. Shows only the
 * frozen snapshot (center, pet, services, amounts); never clinical notes.
 */
export async function getPublicInvoice(token: string) {
  if (!/^[A-Za-z0-9_-]{30,60}$/.test(token)) return null;
  const [inv] = await getDb()
    .select({ id: invoices.id, number: invoices.number, status: invoices.status, issuedAt: invoices.issuedAt, totalAmount: invoices.totalAmount, snapshot: invoices.snapshot, organizationId: invoices.organizationId })
    .from(invoices)
    .where(eq(invoices.publicTokenHash, hashToken(token)));
  if (!inv) return null;
  const tz = await orgTimeZone(getDb(), inv.organizationId);
  return { ...inv, issuedLocal: utcToZoned(inv.issuedAt, tz) };
}
