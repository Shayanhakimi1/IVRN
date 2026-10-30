import { and, asc, desc, eq, isNull, or } from "drizzle-orm";
import { z } from "zod";
import { auditFromCtx, recordAudit } from "@/modules/audit/service";
import { requireOrg, type AuthContext, type OrgContext } from "@/modules/auth/context";
import { getDb, type Executor } from "@/shared/db/client";
import { clinicalMeasureDefinitions } from "@/shared/db/schema";
import { BETTERMENT_DIRECTIONS, DEFINITION_STATUSES, MEASURE_DATA_TYPES } from "@/shared/db/schema/codes";
import { errors } from "@/shared/errors/app-error";
import { faText, optionalFaText, optionalLongText, parseInput, toLatinDigits } from "@/shared/validation/text";

// docs/p1/03-data-model.md §3.5 `clinical_measure_definitions`. Shared definitions
// (organization_id NULL) are read-only seeds; an organization adopts one into its own draft,
// completes and approves it, then publishes. Published definitions never change: a correction
// is a new scale version, so earlier measurements keep their exact meaning.

const optionalNumber = () =>
  z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? null : typeof v === "string" ? Number(toLatinDigits(v)) : v),
    z.number({ error: "عدد معتبر نیست." }).finite().nullable(),
  );

const optionSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_.-]{1,20}$/, "کد گزینه فقط حروف لاتین، عدد و _ است."),
  value: z.coerce.number({ error: "مقدار عددی سطح لازم است." }),
  labelFa: faText(300),
  definitionFa: optionalLongText(1000).optional(),
});

export const measureInput = z.object({
  measureCode: z
    .string()
    .trim()
    .regex(/^[a-z][a-z0-9_]{1,62}$/, "کد پایدار فقط حروف کوچک لاتین، عدد و _ و حداقل ۲ نویسه است."),
  labelFa: faText(200),
  dataType: z.enum(MEASURE_DATA_TYPES),
  unitCode: optionalFaText(20),
  min: optionalNumber(),
  max: optionalNumber(),
  decimals: z.coerce.number().int().min(0).max(4).default(0),
  options: z.array(optionSchema).max(30).default([]),
  directionOfBetterment: z.enum(BETTERMENT_DIRECTIONS),
  definitionFa: optionalLongText(4000),
  sourceReference: optionalLongText(1000),
});

const listInput = z.object({ status: z.enum(DEFINITION_STATUSES).optional() });

const columns = {
  id: clinicalMeasureDefinitions.id,
  organizationId: clinicalMeasureDefinitions.organizationId,
  measureCode: clinicalMeasureDefinitions.measureCode,
  scaleVersion: clinicalMeasureDefinitions.scaleVersion,
  labelFa: clinicalMeasureDefinitions.labelFa,
  dataType: clinicalMeasureDefinitions.dataType,
  unitCode: clinicalMeasureDefinitions.unitCode,
  min: clinicalMeasureDefinitions.min,
  max: clinicalMeasureDefinitions.max,
  decimals: clinicalMeasureDefinitions.decimals,
  options: clinicalMeasureDefinitions.options,
  directionOfBetterment: clinicalMeasureDefinitions.directionOfBetterment,
  definitionFa: clinicalMeasureDefinitions.definitionFa,
  isInternalScale: clinicalMeasureDefinitions.isInternalScale,
  sourceReference: clinicalMeasureDefinitions.sourceReference,
  status: clinicalMeasureDefinitions.status,
  publishedAt: clinicalMeasureDefinitions.publishedAt,
};
export type MeasureDefinition = Awaited<ReturnType<typeof getMeasureDefinition>>;

/** The content of a definition, for copying it into a new draft (adopt / new version). */
function content(m: MeasureDefinition) {
  return {
    measureCode: m.measureCode,
    labelFa: m.labelFa,
    dataType: m.dataType,
    unitCode: m.unitCode,
    min: m.min,
    max: m.max,
    decimals: m.decimals,
    options: m.options,
    directionOfBetterment: m.directionOfBetterment,
    definitionFa: m.definitionFa,
    isInternalScale: m.isInternalScale,
    sourceReference: m.sourceReference,
  };
}

const visibleTo = (orgId: string) =>
  or(isNull(clinicalMeasureDefinitions.organizationId), eq(clinicalMeasureDefinitions.organizationId, orgId));

/** Catalog for the organization: its own definitions plus shared seeds it has not adopted yet. */
export async function listMeasureDefinitions(ctx: AuthContext, raw?: unknown) {
  const c = requireOrg(ctx);
  const input = parseInput(listInput, raw ?? {});
  const rows = await getDb()
    .select(columns)
    .from(clinicalMeasureDefinitions)
    .where(and(visibleTo(c.organizationId), input.status ? eq(clinicalMeasureDefinitions.status, input.status) : undefined))
    .orderBy(asc(clinicalMeasureDefinitions.measureCode), desc(clinicalMeasureDefinitions.scaleVersion));
  const ownCodes = new Set(rows.filter((r) => r.organizationId).map((r) => r.measureCode));
  return rows.filter((r) => r.organizationId || !ownCodes.has(r.measureCode));
}

async function load(db: Executor, c: OrgContext, id: string) {
  const mid = parseInput(z.uuid(), id);
  const [row] = await db.select(columns).from(clinicalMeasureDefinitions).where(and(eq(clinicalMeasureDefinitions.id, mid), visibleTo(c.organizationId)));
  if (!row) throw errors.notFound();
  return row;
}

export async function getMeasureDefinition(ctx: AuthContext, id: string) {
  return load(getDb(), requireOrg(ctx), id);
}

function checkConsistency(input: z.infer<typeof measureInput>) {
  const details: { field: string; rule: string; message: string }[] = [];
  if (input.min != null && input.max != null && input.min > input.max) {
    details.push({ field: "max", rule: "range", message: "حداکثر باید از حداقل بزرگ‌تر باشد." });
  }
  if (input.dataType === "numeric" && !input.unitCode) {
    details.push({ field: "unitCode", rule: "required", message: "معیار عددی بدون واحد ثبت نمی‌شود." });
  }
  if (input.dataType !== "numeric" && input.options.length < 2) {
    details.push({ field: "options", rule: "min", message: "مقیاس ترتیبی یا کدی حداقل دو گزینه دارد." });
  }
  const codes = input.options.map((o) => o.code);
  if (new Set(codes).size !== codes.length) details.push({ field: "options", rule: "unique", message: "کد گزینه‌ها تکراری است." });
  if (details.length) throw errors.validation(details);
}

/** A new organization-owned measure, as a draft. */
export async function createMeasureDefinition(ctx: AuthContext, raw: unknown) {
  const c = requireOrg(ctx, "template.manage");
  const input = parseInput(measureInput, raw);
  checkConsistency(input);
  const db = getDb();
  const [exists] = await db
    .select({ id: clinicalMeasureDefinitions.id })
    .from(clinicalMeasureDefinitions)
    .where(and(eq(clinicalMeasureDefinitions.organizationId, c.organizationId), eq(clinicalMeasureDefinitions.measureCode, input.measureCode)));
  if (exists) throw errors.conflict("MEASURE_CODE_TAKEN", "این کد پایدار قبلاً تعریف شده است.", { field: "measureCode" });
  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(clinicalMeasureDefinitions)
      .values({ ...input, organizationId: c.organizationId, status: "draft", createdBy: c.userId, updatedBy: c.userId })
      .returning({ id: clinicalMeasureDefinitions.id });
    await recordAudit(tx, { ...auditFromCtx(c), action: "measure.create", entityType: "measure_definition", entityId: row.id, metadata: { code: input.measureCode } });
    return row;
  });
}

/** Copies a shared seed into the organization as a draft it can complete and approve. */
export async function adoptMeasureDefinition(ctx: AuthContext, id: string) {
  const c = requireOrg(ctx, "template.manage");
  const db = getDb();
  const src = await load(db, c, id);
  if (src.organizationId) return { id: src.id };
  const [own] = await db
    .select({ id: clinicalMeasureDefinitions.id })
    .from(clinicalMeasureDefinitions)
    .where(and(eq(clinicalMeasureDefinitions.organizationId, c.organizationId), eq(clinicalMeasureDefinitions.measureCode, src.measureCode)))
    .orderBy(desc(clinicalMeasureDefinitions.scaleVersion));
  if (own) return own;
  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(clinicalMeasureDefinitions)
      .values({ ...content(src), organizationId: c.organizationId, scaleVersion: 1, status: "draft", createdBy: c.userId, updatedBy: c.userId })
      .returning({ id: clinicalMeasureDefinitions.id });
    await recordAudit(tx, { ...auditFromCtx(c), action: "measure.adopt", entityType: "measure_definition", entityId: row.id, metadata: { code: src.measureCode } });
    return row;
  });
}

async function loadOwnDraft(db: Executor, c: OrgContext, id: string) {
  const row = await load(db, c, id);
  if (!row.organizationId) throw errors.businessRule("SHARED_DEFINITION", "تعریف مشترک را ابتدا برای مرکز بردارید، سپس ویرایش کنید.");
  if (row.status !== "draft") throw errors.businessRule("DEFINITION_LOCKED", "تعریف منتشرشده تغییر نمی‌کند؛ نسخه‌ی جدید مقیاس بسازید.");
  return row;
}

export async function updateMeasureDefinition(ctx: AuthContext, id: string, raw: unknown) {
  const c = requireOrg(ctx, "template.manage");
  const db = getDb();
  const current = await loadOwnDraft(db, c, id);
  const input = parseInput(measureInput, { ...current, ...(raw as object), measureCode: current.measureCode });
  checkConsistency(input);
  await db.transaction(async (tx) => {
    // The stable code never changes after creation.
    await tx
      .update(clinicalMeasureDefinitions)
      .set({ ...input, measureCode: current.measureCode, updatedAt: new Date(), updatedBy: c.userId })
      .where(eq(clinicalMeasureDefinitions.id, current.id));
    await recordAudit(tx, { ...auditFromCtx(c), action: "measure.update", entityType: "measure_definition", entityId: current.id });
  });
}

/** Publishing freezes the definition. Ordinal scales need every level labelled. */
export async function publishMeasureDefinition(ctx: AuthContext, id: string) {
  const c = requireOrg(ctx, "template.publish");
  const db = getDb();
  const current = await loadOwnDraft(db, c, id);
  checkConsistency(parseInput(measureInput, current));
  await db.transaction(async (tx) => {
    await tx
      .update(clinicalMeasureDefinitions)
      .set({ status: "published", publishedAt: new Date(), publishedBy: c.userId, updatedAt: new Date(), updatedBy: c.userId })
      .where(eq(clinicalMeasureDefinitions.id, current.id));
    await recordAudit(tx, { ...auditFromCtx(c), action: "measure.publish", entityType: "measure_definition", entityId: current.id, metadata: { code: current.measureCode, version: current.scaleVersion } });
  });
}

/** A corrected scale is a new version; the published one stays for the data recorded with it. */
export async function newScaleVersion(ctx: AuthContext, id: string) {
  const c = requireOrg(ctx, "template.manage");
  const db = getDb();
  const src = await load(db, c, id);
  if (!src.organizationId || src.status === "draft") throw errors.businessRule("NOT_PUBLISHED", "فقط از تعریف منتشرشده‌ی مرکز نسخه‌ی جدید ساخته می‌شود.");
  const [latest] = await db
    .select({ id: clinicalMeasureDefinitions.id, scaleVersion: clinicalMeasureDefinitions.scaleVersion, status: clinicalMeasureDefinitions.status })
    .from(clinicalMeasureDefinitions)
    .where(and(eq(clinicalMeasureDefinitions.organizationId, c.organizationId), eq(clinicalMeasureDefinitions.measureCode, src.measureCode)))
    .orderBy(desc(clinicalMeasureDefinitions.scaleVersion));
  if (latest.status === "draft") return { id: latest.id };
  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(clinicalMeasureDefinitions)
      .values({ ...content(src), organizationId: c.organizationId, scaleVersion: latest.scaleVersion + 1, status: "draft", createdBy: c.userId, updatedBy: c.userId })
      .returning({ id: clinicalMeasureDefinitions.id });
    await recordAudit(tx, { ...auditFromCtx(c), action: "measure.new_version", entityType: "measure_definition", entityId: row.id, metadata: { code: src.measureCode, version: latest.scaleVersion + 1 } });
    return row;
  });
}

export async function retireMeasureDefinition(ctx: AuthContext, id: string) {
  const c = requireOrg(ctx, "template.publish");
  const db = getDb();
  const row = await load(db, c, id);
  if (!row.organizationId || row.status !== "published") throw errors.businessRule("NOT_PUBLISHED", "فقط تعریف منتشرشده‌ی مرکز بازنشسته می‌شود.");
  await db.transaction(async (tx) => {
    await tx.update(clinicalMeasureDefinitions).set({ status: "retired", updatedAt: new Date(), updatedBy: c.userId }).where(eq(clinicalMeasureDefinitions.id, row.id));
    await recordAudit(tx, { ...auditFromCtx(c), action: "measure.retire", entityType: "measure_definition", entityId: row.id });
  });
}
