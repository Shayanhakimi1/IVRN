import "server-only";
import { randomBytes } from "node:crypto";
import { and, asc, eq, isNull, notExists, or, sql } from "drizzle-orm";
import { z } from "zod";
import { auditFromCtx, recordAudit } from "@/modules/audit/service";
import { can, requireOrg, type AuthContext, type OrgContext } from "@/modules/auth/context";
import { getDb, type Executor } from "@/shared/db/client";
import { modalityDefinitions, organizationHiddenModalities, servicePrices, sessionModalities } from "@/shared/db/schema";
import type { ModalityParameter } from "@/shared/db/schema/sessions";
import { errors } from "@/shared/errors/app-error";
import { faText, parseInput, toLatinDigits } from "@/shared/validation/text";

// Service catalog per center. The shared system services (the legacy 8) are seeds: a center can
// hide one it does not offer, never change it. A center adds its own services with their
// technical parameters. Once a center service has been recorded in a session, changing its
// parameters creates a new version and retires the old one, so past sessions keep their schema.

const optionalNumber = () =>
  z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? undefined : typeof v === "string" ? toLatinDigits(v).replace(/[٫]/g, ".") : v),
    z.coerce.number({ error: "عدد معتبر نیست." }).finite().optional(),
  );

const parameterInput = z
  .object({
    key: z
      .string()
      .regex(/^[a-z][a-z0-9_]{0,30}$/)
      .optional(),
    labelFa: faText(80),
    type: z.enum(["number", "option"], { error: "نوع پارامتر را انتخاب کنید." }),
    unit: z.string().trim().max(20).optional().transform((v) => v || undefined),
    min: optionalNumber(),
    max: optionalNumber(),
    step: optionalNumber(),
    /** One option per line (or separated by «،»). */
    options: z.string().max(1000).optional(),
  })
  .superRefine((p, ctx) => {
    if (p.type === "number" && p.min !== undefined && p.max !== undefined && p.min >= p.max) {
      ctx.addIssue({ code: "custom", path: ["max"], message: "حداکثر باید از حداقل بیشتر باشد." });
    }
    if (p.step !== undefined && p.step <= 0) ctx.addIssue({ code: "custom", path: ["step"], message: "گام باید مثبت باشد." });
    if (p.type === "option") {
      const list = splitOptions(p.options);
      if (list.length < 2) ctx.addIssue({ code: "custom", path: ["options"], message: "حداقل دو گزینه بنویسید (هر گزینه در یک خط)." });
      if (new Set(list).size !== list.length) ctx.addIssue({ code: "custom", path: ["options"], message: "گزینه‌ها تکراری‌اند." });
    }
  });

function splitOptions(text: string | undefined) {
  return (text ?? "")
    .split(/[\n،,]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export const modalityDefinitionInput = z.object({
  labelFa: faText(100),
  sortOrder: z.coerce.number().int().min(1).max(999).optional(),
  parameters: z.array(parameterInput).max(12, "حداکثر ۱۲ پارامتر.").default([]),
});

/** Form rows → stored schema. Keys stay stable on edit; new rows get the next free key. */
function toSchema(rows: z.output<typeof parameterInput>[]): ModalityParameter[] {
  const used = new Set(rows.map((r) => r.key).filter(Boolean) as string[]);
  let n = 1;
  const nextKey = () => {
    while (used.has(`p${n}`)) n++;
    used.add(`p${n}`);
    return `p${n}`;
  };
  return rows.map((r) => {
    const base = { key: r.key ?? nextKey(), labelFa: r.labelFa, type: r.type, ...(r.unit ? { unit: r.unit } : {}) };
    if (r.type === "option") return { ...base, options: splitOptions(r.options).map((o) => ({ value: o, labelFa: o })) };
    return { ...base, ...(r.min !== undefined ? { min: r.min } : {}), ...(r.max !== undefined ? { max: r.max } : {}), ...(r.step !== undefined ? { step: r.step } : {}) };
  });
}

const sameSchema = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

/** Not hidden by the center: what booking, the session form and the price list offer. */
export function offeredBy(organizationId: string) {
  return notExists(
    getDb()
      .select({ one: sql`1` })
      .from(organizationHiddenModalities)
      .where(and(eq(organizationHiddenModalities.organizationId, organizationId), eq(organizationHiddenModalities.modalityDefinitionId, modalityDefinitions.id))),
  );
}

/** The catalog page: shared services (with the center's hidden flag) and the center's own ones. */
export async function listCatalog(ctx: AuthContext) {
  const c = requireOrg(ctx);
  if (!can(c, "episode.read") && !can(c, "template.manage")) throw errors.forbidden();
  return getDb()
    .select({
      id: modalityDefinitions.id,
      modalityCode: modalityDefinitions.modalityCode,
      version: modalityDefinitions.version,
      labelFa: modalityDefinitions.labelFa,
      parameterSchema: modalityDefinitions.parameterSchema,
      status: modalityDefinitions.status,
      sortOrder: modalityDefinitions.sortOrder,
      isOwn: sql<boolean>`${modalityDefinitions.organizationId} is not null`,
      hidden: sql<boolean>`exists (select 1 from organization_hidden_modalities h where h.organization_id = ${c.organizationId} and h.modality_definition_id = ${modalityDefinitions.id})`,
      usage: sql<number>`(select count(*)::int from session_modalities sm where sm.organization_id = ${c.organizationId} and sm.modality_definition_id = ${modalityDefinitions.id})`,
      price: servicePrices.price,
    })
    .from(modalityDefinitions)
    .leftJoin(servicePrices, and(eq(servicePrices.modalityDefinitionId, modalityDefinitions.id), eq(servicePrices.organizationId, c.organizationId)))
    .where(
      or(
        and(isNull(modalityDefinitions.organizationId), eq(modalityDefinitions.status, "active")),
        eq(modalityDefinitions.organizationId, c.organizationId),
      ),
    )
    .orderBy(asc(modalityDefinitions.status), asc(modalityDefinitions.sortOrder), asc(modalityDefinitions.labelFa));
}

async function loadOwn(db: Executor, c: OrgContext, id: string, forUpdate = false) {
  const mid = parseInput(z.uuid(), id);
  const q = db.select().from(modalityDefinitions).where(and(eq(modalityDefinitions.id, mid), eq(modalityDefinitions.organizationId, c.organizationId)));
  const [d] = forUpdate ? await q.for("update") : await q;
  if (!d) throw errors.notFound();
  return d;
}

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------

export async function createModalityDefinition(ctx: AuthContext, raw: unknown) {
  const c = requireOrg(ctx, "template.manage");
  const input = parseInput(modalityDefinitionInput, raw);
  return getDb().transaction(async (tx) => {
    const [row] = await tx
      .insert(modalityDefinitions)
      .values({
        organizationId: c.organizationId,
        modalityCode: `org_${randomBytes(5).toString("hex")}`,
        labelFa: input.labelFa,
        parameterSchema: toSchema(input.parameters),
        sortOrder: input.sortOrder ?? 200,
        createdBy: c.userId,
        updatedBy: c.userId,
      })
      .returning({ id: modalityDefinitions.id });
    await recordAudit(tx, { ...auditFromCtx(c), action: "modality.create", entityType: "modality_definition", entityId: row.id });
    return row;
  });
}

/**
 * Edits a center service. Name and order change in place. New parameters on a service already
 * recorded in sessions make a new version (price carried over); the old version is retired.
 */
export async function updateModalityDefinition(ctx: AuthContext, id: string, raw: unknown) {
  const c = requireOrg(ctx, "template.manage");
  const input = parseInput(modalityDefinitionInput, raw);
  return getDb().transaction(async (tx) => {
    const d = await loadOwn(tx, c, id, true);
    if (d.status !== "active") throw errors.businessRule("MODALITY_RETIRED", "این خدمت بایگانی شده است؛ ابتدا آن را فعال کنید.");
    const schema = toSchema(input.parameters);
    const [used] = await tx.select({ id: sessionModalities.id }).from(sessionModalities).where(eq(sessionModalities.modalityDefinitionId, d.id)).limit(1);
    if (!sameSchema(schema, d.parameterSchema) && used) {
      const [next] = await tx
        .insert(modalityDefinitions)
        .values({
          organizationId: c.organizationId,
          modalityCode: d.modalityCode,
          version: d.version + 1,
          labelFa: input.labelFa,
          parameterSchema: schema,
          sortOrder: input.sortOrder ?? d.sortOrder,
          createdBy: c.userId,
          updatedBy: c.userId,
        })
        .returning({ id: modalityDefinitions.id });
      await tx.update(modalityDefinitions).set({ status: "retired", updatedAt: new Date(), updatedBy: c.userId }).where(eq(modalityDefinitions.id, d.id));
      const [price] = await tx
        .select({ price: servicePrices.price })
        .from(servicePrices)
        .where(and(eq(servicePrices.organizationId, c.organizationId), eq(servicePrices.modalityDefinitionId, d.id)));
      if (price) await tx.insert(servicePrices).values({ organizationId: c.organizationId, modalityDefinitionId: next.id, price: price.price, createdBy: c.userId, updatedBy: c.userId });
      await recordAudit(tx, { ...auditFromCtx(c), action: "modality.new_version", entityType: "modality_definition", entityId: next.id, metadata: { previous: d.id, version: d.version + 1 } });
      return { id: next.id, newVersion: true };
    }
    await tx
      .update(modalityDefinitions)
      .set({ labelFa: input.labelFa, parameterSchema: schema, sortOrder: input.sortOrder ?? d.sortOrder, updatedAt: new Date(), updatedBy: c.userId })
      .where(eq(modalityDefinitions.id, d.id));
    await recordAudit(tx, { ...auditFromCtx(c), action: "modality.update", entityType: "modality_definition", entityId: d.id });
    return { id: d.id, newVersion: false };
  });
}

/** Retire (no longer offered; history stays readable) or reactivate a center service. */
export async function setModalityStatus(ctx: AuthContext, id: string, status: "active" | "retired") {
  const c = requireOrg(ctx, "template.manage");
  await getDb().transaction(async (tx) => {
    const d = await loadOwn(tx, c, id, true);
    if (d.status === status) return;
    if (status === "active") {
      const [newer] = await tx
        .select({ id: modalityDefinitions.id })
        .from(modalityDefinitions)
        .where(and(eq(modalityDefinitions.organizationId, c.organizationId), eq(modalityDefinitions.modalityCode, d.modalityCode), sql`${modalityDefinitions.version} > ${d.version}`));
      if (newer) throw errors.businessRule("MODALITY_SUPERSEDED", "نسخه‌ی تازه‌تری از این خدمت وجود دارد.");
    }
    await tx.update(modalityDefinitions).set({ status, updatedAt: new Date(), updatedBy: c.userId }).where(eq(modalityDefinitions.id, d.id));
    await recordAudit(tx, { ...auditFromCtx(c), action: status === "retired" ? "modality.retire" : "modality.activate", entityType: "modality_definition", entityId: d.id });
  });
}

/** Hide a shared system service the center does not offer, or offer it again. */
export async function setModalityHidden(ctx: AuthContext, id: string, hidden: boolean) {
  const c = requireOrg(ctx, "template.manage");
  const mid = parseInput(z.uuid(), id);
  await getDb().transaction(async (tx) => {
    const [d] = await tx
      .select({ id: modalityDefinitions.id })
      .from(modalityDefinitions)
      .where(and(eq(modalityDefinitions.id, mid), isNull(modalityDefinitions.organizationId), eq(modalityDefinitions.status, "active")));
    if (!d) throw errors.notFound();
    if (hidden) {
      await tx.insert(organizationHiddenModalities).values({ organizationId: c.organizationId, modalityDefinitionId: d.id, hiddenBy: c.userId }).onConflictDoNothing();
    } else {
      await tx
        .delete(organizationHiddenModalities)
        .where(and(eq(organizationHiddenModalities.organizationId, c.organizationId), eq(organizationHiddenModalities.modalityDefinitionId, d.id)));
    }
    await recordAudit(tx, { ...auditFromCtx(c), action: hidden ? "modality.hide" : "modality.show", entityType: "modality_definition", entityId: d.id });
  });
}
