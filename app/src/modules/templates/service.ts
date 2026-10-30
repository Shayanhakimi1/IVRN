import { and, asc, desc, eq, inArray, isNull, max, or, sql } from "drizzle-orm";
import { z } from "zod";
import { auditFromCtx, recordAudit } from "@/modules/audit/service";
import { requireOrg, type AuthContext, type OrgContext } from "@/modules/auth/context";
import { conditionSchema, referencedKeys } from "@/modules/assessments/rules";
import { getDb, type Executor } from "@/shared/db/client";
import {
  assessmentFields,
  assessmentTemplates,
  assessmentTemplateVersions,
  clinicalMeasureDefinitions,
  type SnapshotField,
  type TemplateSnapshot,
} from "@/shared/db/schema";
import { FIELD_TYPES, REPEAT_PER, TEMPLATE_STATUSES, TEMPLATE_TRACKS } from "@/shared/db/schema/codes";
import { errors } from "@/shared/errors/app-error";
import { STARTER_TEMPLATES } from "./starters";
import { faText, optionalFaText, optionalLongText, parseInput, toLatinDigits } from "@/shared/validation/text";

// Form builder (requirements §7, docs/p1/03-data-model.md §3.5). A template has numbered
// versions; only a draft is editable. Publishing validates the definition and freezes it as a
// JSON snapshot, and every assessment points at the exact version it was recorded with.

const key = z
  .string()
  .trim()
  .regex(/^[a-z][a-z0-9_]{1,62}$/, "کلید پایدار فقط حروف کوچک لاتین، عدد و _ است و با حرف شروع می‌شود.");

export const templateInput = z.object({
  nameFa: faText(200),
  trackCode: z.enum(TEMPLATE_TRACKS),
  descriptionFa: optionalLongText(2000),
});

const optionalNumber = () =>
  z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? undefined : typeof v === "string" ? Number(toLatinDigits(v)) : v),
    z.number({ error: "عدد معتبر نیست." }).finite().optional(),
  );

export const fieldInput = z.object({
  fieldKey: key,
  sectionKey: key,
  displayOrder: z.coerce.number().int().min(0).max(10000).default(0),
  dataType: z.enum(FIELD_TYPES),
  labelFa: faText(200),
  helpTextFa: optionalLongText(1000),
  exampleFa: optionalFaText(300),
  unitCode: optionalFaText(20),
  options: z
    .array(z.object({ code: z.string().trim().regex(/^[A-Za-z0-9_.-]{1,40}$/, "کد گزینه فقط حروف لاتین، عدد و _ است."), labelFa: faText(200) }))
    .max(50)
    .default([]),
  validation: z
    .object({ min: optionalNumber(), max: optionalNumber(), decimals: optionalNumber(), maxLength: optionalNumber() })
    .default({}),
  /** null = optional, true = always, or a condition from the restricted language. */
  requiredRule: z.union([z.literal(true), conditionSchema]).nullable().default(null),
  visibilityRule: conditionSchema.nullable().default(null),
  measureDefinitionId: z.uuid().nullable().default(null),
  repeatPer: z.enum(REPEAT_PER).default("none"),
});

export const sectionsInput = z.object({
  sections: z.array(z.object({ key, labelFa: faText(120) })).min(1).max(30),
});

const listInput = z.object({ track: z.enum(TEMPLATE_TRACKS).optional(), includeInactive: z.coerce.boolean().optional() });

// ---------------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------------

export async function listTemplates(ctx: AuthContext, raw?: unknown) {
  const c = requireOrg(ctx);
  const input = parseInput(listInput, raw ?? {});
  const db = getDb();
  const rows = await db
    .select({
      id: assessmentTemplates.id,
      nameFa: assessmentTemplates.nameFa,
      trackCode: assessmentTemplates.trackCode,
      descriptionFa: assessmentTemplates.descriptionFa,
      status: assessmentTemplates.status,
      updatedAt: assessmentTemplates.updatedAt,
    })
    .from(assessmentTemplates)
    .where(
      and(
        eq(assessmentTemplates.organizationId, c.organizationId),
        input.track ? eq(assessmentTemplates.trackCode, input.track) : undefined,
        input.includeInactive ? undefined : eq(assessmentTemplates.status, "active"),
      ),
    )
    .orderBy(asc(assessmentTemplates.trackCode), asc(assessmentTemplates.nameFa));
  if (rows.length === 0) return [];
  const versions = await db
    .select({
      templateId: assessmentTemplateVersions.templateId,
      id: assessmentTemplateVersions.id,
      versionNumber: assessmentTemplateVersions.versionNumber,
      status: assessmentTemplateVersions.status,
      publishedAt: assessmentTemplateVersions.publishedAt,
    })
    .from(assessmentTemplateVersions)
    .where(and(eq(assessmentTemplateVersions.organizationId, c.organizationId), inArray(assessmentTemplateVersions.templateId, rows.map((r) => r.id))))
    .orderBy(desc(assessmentTemplateVersions.versionNumber));
  return rows.map((t) => {
    const mine = versions.filter((v) => v.templateId === t.id);
    return {
      ...t,
      latestPublished: mine.find((v) => v.status === "published") ?? null,
      draft: mine.find((v) => v.status === "draft") ?? null,
      versionCount: mine.length,
    };
  });
}

async function loadTemplate(db: Executor, c: OrgContext, id: string) {
  const tid = parseInput(z.uuid(), id);
  const [t] = await db.select().from(assessmentTemplates).where(and(eq(assessmentTemplates.id, tid), eq(assessmentTemplates.organizationId, c.organizationId)));
  if (!t) throw errors.notFound();
  return t;
}

/** A new form with an empty draft version 1 and one default section. */
export async function createTemplate(ctx: AuthContext, raw: unknown) {
  const c = requireOrg(ctx, "template.manage");
  const input = parseInput(templateInput, raw);
  return getDb().transaction(async (tx) => {
    const [t] = await tx
      .insert(assessmentTemplates)
      .values({ ...input, organizationId: c.organizationId, createdBy: c.userId, updatedBy: c.userId })
      .returning({ id: assessmentTemplates.id });
    const [v] = await tx
      .insert(assessmentTemplateVersions)
      .values({
        organizationId: c.organizationId,
        templateId: t.id,
        versionNumber: 1,
        sections: [{ key: "general", labelFa: "اطلاعات عمومی" }],
        createdBy: c.userId,
        updatedBy: c.userId,
      })
      .returning({ id: assessmentTemplateVersions.id });
    await recordAudit(tx, { ...auditFromCtx(c), action: "template.create", entityType: "assessment_template", entityId: t.id });
    return { id: t.id, draftVersionId: v.id };
  });
}

export async function updateTemplate(ctx: AuthContext, id: string, raw: unknown) {
  const c = requireOrg(ctx, "template.manage");
  const db = getDb();
  const t = await loadTemplate(db, c, id);
  const input = parseInput(templateInput.extend({ status: z.enum(TEMPLATE_STATUSES).optional() }), { ...t, ...(raw as object) });
  await db.transaction(async (tx) => {
    await tx.update(assessmentTemplates).set({ ...input, updatedAt: new Date(), updatedBy: c.userId }).where(eq(assessmentTemplates.id, t.id));
    await recordAudit(tx, {
      ...auditFromCtx(c),
      action: input.status && input.status !== t.status ? `template.${input.status === "active" ? "activate" : "deactivate"}` : "template.update",
      entityType: "assessment_template",
      entityId: t.id,
    });
  });
}

export async function getTemplate(ctx: AuthContext, id: string) {
  const c = requireOrg(ctx);
  const db = getDb();
  const t = await loadTemplate(db, c, id);
  const versions = await db
    .select({
      id: assessmentTemplateVersions.id,
      versionNumber: assessmentTemplateVersions.versionNumber,
      status: assessmentTemplateVersions.status,
      publishedAt: assessmentTemplateVersions.publishedAt,
      updatedAt: assessmentTemplateVersions.updatedAt,
      fieldCount: assessmentTemplateVersions.schemaSnapshot,
    })
    .from(assessmentTemplateVersions)
    .where(and(eq(assessmentTemplateVersions.templateId, t.id), eq(assessmentTemplateVersions.organizationId, c.organizationId)))
    .orderBy(desc(assessmentTemplateVersions.versionNumber));
  return {
    template: t,
    versions: versions.map(({ fieldCount, ...v }) => ({ ...v, fieldCount: fieldCount?.fields.length ?? null })),
  };
}

// ---------------------------------------------------------------------------
// Versions and fields
// ---------------------------------------------------------------------------

async function loadVersion(db: Executor, c: OrgContext, id: string) {
  const vid = parseInput(z.uuid(), id);
  const [v] = await db
    .select()
    .from(assessmentTemplateVersions)
    .where(and(eq(assessmentTemplateVersions.id, vid), eq(assessmentTemplateVersions.organizationId, c.organizationId)));
  if (!v) throw errors.notFound();
  return v;
}

async function loadDraft(db: Executor, c: OrgContext, id: string) {
  const v = await loadVersion(db, c, id);
  if (v.status !== "draft") throw errors.businessRule("VERSION_PUBLISHED", "نسخه‌ی منتشرشده تغییر نمی‌کند؛ نسخه‌ی پیش‌نویس جدید بسازید.");
  return v;
}

/** Version with its fields (draft) or its frozen snapshot (published). */
export async function getVersion(ctx: AuthContext, id: string) {
  const c = requireOrg(ctx);
  const db = getDb();
  const v = await loadVersion(db, c, id);
  const t = await loadTemplate(db, c, v.templateId);
  const fields = await db
    .select()
    .from(assessmentFields)
    .where(and(eq(assessmentFields.templateVersionId, v.id), eq(assessmentFields.organizationId, c.organizationId)))
    .orderBy(asc(assessmentFields.displayOrder), asc(assessmentFields.createdAt));
  return { version: v, template: t, fields };
}

/** Starts a draft from the latest published version (or returns the open draft). */
export async function createDraftVersion(ctx: AuthContext, templateId: string) {
  const c = requireOrg(ctx, "template.manage");
  const db = getDb();
  const t = await loadTemplate(db, c, templateId);
  return db.transaction(async (tx) => {
    const [open] = await tx
      .select({ id: assessmentTemplateVersions.id })
      .from(assessmentTemplateVersions)
      .where(and(eq(assessmentTemplateVersions.templateId, t.id), eq(assessmentTemplateVersions.status, "draft")));
    if (open) return open;
    const [last] = await tx
      .select()
      .from(assessmentTemplateVersions)
      .where(eq(assessmentTemplateVersions.templateId, t.id))
      .orderBy(desc(assessmentTemplateVersions.versionNumber))
      .limit(1);
    const [v] = await tx
      .insert(assessmentTemplateVersions)
      .values({
        organizationId: c.organizationId,
        templateId: t.id,
        versionNumber: (last?.versionNumber ?? 0) + 1,
        sections: last?.sections ?? [{ key: "general", labelFa: "اطلاعات عمومی" }],
        createdBy: c.userId,
        updatedBy: c.userId,
      })
      .returning({ id: assessmentTemplateVersions.id });
    if (last) {
      const fields = await tx.select().from(assessmentFields).where(eq(assessmentFields.templateVersionId, last.id));
      if (fields.length) {
        await tx.insert(assessmentFields).values(
          fields.map((f) => ({
            organizationId: f.organizationId,
            templateVersionId: v.id,
            fieldKey: f.fieldKey,
            sectionKey: f.sectionKey,
            displayOrder: f.displayOrder,
            dataType: f.dataType,
            labelFa: f.labelFa,
            helpTextFa: f.helpTextFa,
            exampleFa: f.exampleFa,
            requiredRule: f.requiredRule,
            unitCode: f.unitCode,
            options: f.options,
            validation: f.validation,
            visibilityRule: f.visibilityRule,
            measureDefinitionId: f.measureDefinitionId,
            repeatPer: f.repeatPer,
            createdBy: c.userId,
            updatedBy: c.userId,
          })),
        );
      }
    }
    await recordAudit(tx, { ...auditFromCtx(c), action: "template.version_draft", entityType: "assessment_template_version", entityId: v.id });
    return v;
  });
}

export async function updateSections(ctx: AuthContext, versionId: string, raw: unknown) {
  const c = requireOrg(ctx, "template.manage");
  const db = getDb();
  const v = await loadDraft(db, c, versionId);
  const { sections } = parseInput(sectionsInput, raw);
  const keys = sections.map((s) => s.key);
  if (new Set(keys).size !== keys.length) throw errors.validation([{ field: "sections", rule: "unique", message: "کلید بخش‌ها تکراری است." }]);
  const used = await db.select({ section: assessmentFields.sectionKey }).from(assessmentFields).where(eq(assessmentFields.templateVersionId, v.id));
  const orphan = used.find((u) => !keys.includes(u.section));
  if (orphan) throw errors.businessRule("SECTION_IN_USE", `بخش «${orphan.section}» فیلد دارد و حذف نمی‌شود.`);
  await db.update(assessmentTemplateVersions).set({ sections, updatedAt: new Date(), updatedBy: c.userId }).where(eq(assessmentTemplateVersions.id, v.id));
}

/** Draft-time checks for one field; cross-field checks run at publish. */
function checkField(input: z.infer<typeof fieldInput>, sections: { key: string }[]) {
  const d: { field: string; rule: string; message: string }[] = [];
  if (!sections.some((s) => s.key === input.sectionKey)) d.push({ field: "sectionKey", rule: "exists", message: "این بخش در فرم تعریف نشده است." });
  const selects = input.dataType === "single_select" || input.dataType === "multi_select";
  if (selects && input.options.length < 2) d.push({ field: "options", rule: "min", message: "فیلد انتخابی حداقل دو گزینه دارد." });
  if (!selects && input.options.length) d.push({ field: "options", rule: "unexpected", message: "فقط فیلد انتخابی گزینه دارد." });
  const codes = input.options.map((o) => o.code);
  if (new Set(codes).size !== codes.length) d.push({ field: "options", rule: "unique", message: "کد گزینه‌ها تکراری است." });
  if ((input.dataType === "measurement") !== Boolean(input.measureDefinitionId)) {
    d.push({ field: "measureDefinitionId", rule: "required", message: "فیلد اندازه‌گیری باید به یک معیار بالینی وصل باشد." });
  }
  if (input.dataType === "number" && !input.unitCode) d.push({ field: "unitCode", rule: "required", message: "فیلد عددی بدون واحد ثبت نمی‌شود." });
  const { min, max } = input.validation;
  if (min !== undefined && max !== undefined && min > max) d.push({ field: "validation.max", rule: "range", message: "حداکثر باید از حداقل بزرگ‌تر باشد." });
  if (d.length) throw errors.validation(d);
}

export async function upsertField(ctx: AuthContext, versionId: string, raw: unknown, fieldId?: string) {
  const c = requireOrg(ctx, "template.manage");
  const db = getDb();
  const v = await loadDraft(db, c, versionId);
  const input = parseInput(fieldInput, raw);
  checkField(input, v.sections);
  if (input.measureDefinitionId) {
    const [m] = await db
      .select({ id: clinicalMeasureDefinitions.id })
      .from(clinicalMeasureDefinitions)
      .where(
        and(
          eq(clinicalMeasureDefinitions.id, input.measureDefinitionId),
          or(isNull(clinicalMeasureDefinitions.organizationId), eq(clinicalMeasureDefinitions.organizationId, c.organizationId)),
        ),
      );
    if (!m) throw errors.validation([{ field: "measureDefinitionId", rule: "exists", message: "معیار پیدا نشد." }]);
  }
  const [dup] = await db
    .select({ id: assessmentFields.id })
    .from(assessmentFields)
    .where(and(eq(assessmentFields.templateVersionId, v.id), eq(assessmentFields.fieldKey, input.fieldKey)));
  if (dup && dup.id !== fieldId) throw errors.conflict("FIELD_KEY_TAKEN", "این کلید در همین نسخه استفاده شده است.", { field: "fieldKey" });

  return db.transaction(async (tx) => {
    if (fieldId) {
      const fid = parseInput(z.uuid(), fieldId);
      const updated = await tx
        .update(assessmentFields)
        .set({ ...input, updatedAt: new Date(), updatedBy: c.userId })
        .where(and(eq(assessmentFields.id, fid), eq(assessmentFields.templateVersionId, v.id)))
        .returning({ id: assessmentFields.id });
      if (!updated.length) throw errors.notFound();
      return updated[0];
    }
    const [{ next }] = await tx
      .select({ next: max(assessmentFields.displayOrder) })
      .from(assessmentFields)
      .where(eq(assessmentFields.templateVersionId, v.id));
    const [row] = await tx
      .insert(assessmentFields)
      .values({
        ...input,
        displayOrder: input.displayOrder || (next ?? 0) + 10,
        organizationId: c.organizationId,
        templateVersionId: v.id,
        createdBy: c.userId,
        updatedBy: c.userId,
      })
      .returning({ id: assessmentFields.id });
    return row;
  });
}

export async function deleteField(ctx: AuthContext, versionId: string, fieldId: string) {
  const c = requireOrg(ctx, "template.manage");
  const db = getDb();
  const v = await loadDraft(db, c, versionId);
  const fid = parseInput(z.uuid(), fieldId);
  const all = await db.select().from(assessmentFields).where(eq(assessmentFields.templateVersionId, v.id));
  const target = all.find((f) => f.id === fid);
  if (!target) throw errors.notFound();
  const dependent = all.find((f) => f.id !== fid && [...referencedKeys(f.visibilityRule), ...referencedKeys(f.requiredRule)].includes(target.fieldKey));
  if (dependent) throw errors.businessRule("FIELD_REFERENCED", `فیلد «${dependent.labelFa}» به این فیلد شرط دارد؛ ابتدا آن شرط را بردارید.`);
  await db.delete(assessmentFields).where(eq(assessmentFields.id, fid));
}

/**
 * Publishing: every rule references an earlier field, every measurement field points at a
 * published measure, then the snapshot is frozen and the version locked (trigger-enforced).
 */
export async function publishVersion(ctx: AuthContext, versionId: string) {
  const c = requireOrg(ctx, "template.publish");
  const db = getDb();
  const v = await loadDraft(db, c, versionId);
  const t = await loadTemplate(db, c, v.templateId);
  const fields = await db
    .select()
    .from(assessmentFields)
    .where(eq(assessmentFields.templateVersionId, v.id))
    .orderBy(asc(assessmentFields.displayOrder), asc(assessmentFields.createdAt));
  const d: { field: string; rule: string; message: string }[] = [];
  if (fields.length === 0) d.push({ field: "fields", rule: "min", message: "فرم بدون فیلد منتشر نمی‌شود." });

  const sectionOrder = new Map(v.sections.map((s, i) => [s.key, i]));
  const ordered = [...fields].sort((a, b) => (sectionOrder.get(a.sectionKey) ?? 99) - (sectionOrder.get(b.sectionKey) ?? 99) || a.displayOrder - b.displayOrder);
  const seen = new Set<string>();
  for (const f of ordered) {
    for (const k of [...referencedKeys(f.visibilityRule), ...referencedKeys(f.requiredRule)]) {
      if (!seen.has(k)) d.push({ field: `fields.${f.fieldKey}`, rule: "condition", message: `شرط «${f.labelFa}» به فیلد «${k}» اشاره دارد که قبل از آن نیامده یا وجود ندارد.` });
    }
    seen.add(f.fieldKey);
  }

  const measureIds = fields.map((f) => f.measureDefinitionId).filter((x): x is string => Boolean(x));
  const measures = measureIds.length
    ? await db.select().from(clinicalMeasureDefinitions).where(inArray(clinicalMeasureDefinitions.id, measureIds))
    : [];
  for (const f of fields.filter((x) => x.measureDefinitionId)) {
    const m = measures.find((x) => x.id === f.measureDefinitionId);
    if (!m || m.status !== "published" || (m.organizationId && m.organizationId !== c.organizationId)) {
      d.push({ field: `fields.${f.fieldKey}`, rule: "measure", message: `معیار فیلد «${f.labelFa}» هنوز منتشر نشده است؛ مسئول بالینی باید ابتدا آن را تأیید و منتشر کند.` });
    }
  }
  if (d.length) throw errors.validation(d, "فرم آماده‌ی انتشار نیست.");

  const snapshot: TemplateSnapshot = {
    templateId: t.id,
    versionNumber: v.versionNumber,
    nameFa: t.nameFa,
    trackCode: t.trackCode,
    sections: v.sections.filter((s) => fields.some((f) => f.sectionKey === s.key)),
    fields: ordered.map((f): SnapshotField => {
      const m = measures.find((x) => x.id === f.measureDefinitionId);
      return {
        id: f.id,
        key: f.fieldKey,
        section: f.sectionKey,
        order: f.displayOrder,
        type: f.dataType as SnapshotField["type"],
        labelFa: f.labelFa,
        helpFa: f.helpTextFa,
        exampleFa: f.exampleFa,
        unit: m ? m.unitCode : f.unitCode,
        options: f.options,
        validation: f.validation,
        required: f.requiredRule ?? null,
        visibleWhen: f.visibilityRule ?? null,
        measure: m
          ? {
              id: m.id,
              code: m.measureCode,
              scaleVersion: m.scaleVersion,
              labelFa: m.labelFa,
              dataType: m.dataType,
              unit: m.unitCode,
              options: m.options,
              min: m.min,
              max: m.max,
              decimals: m.decimals,
              definitionFa: m.definitionFa,
            }
          : null,
        repeatPer: f.repeatPer as SnapshotField["repeatPer"],
      };
    }),
  };

  await db.transaction(async (tx) => {
    await tx
      .update(assessmentTemplateVersions)
      .set({ status: "published", schemaSnapshot: snapshot, publishedAt: new Date(), publishedBy: c.userId, updatedAt: new Date(), updatedBy: c.userId })
      .where(eq(assessmentTemplateVersions.id, v.id));
    await recordAudit(tx, {
      ...auditFromCtx(c),
      action: "template.publish",
      entityType: "assessment_template_version",
      entityId: v.id,
      metadata: { version: v.versionNumber, fields: fields.length },
    });
  });
}

/** Latest published version of an active template, for starting an assessment. */
export async function latestPublishedVersion(db: Executor, c: OrgContext, templateId: string) {
  const t = await loadTemplate(db, c, templateId);
  if (t.status !== "active") throw errors.businessRule("TEMPLATE_INACTIVE", "این فرم غیرفعال است و برای ارزیابی جدید استفاده نمی‌شود.");
  const [v] = await db
    .select()
    .from(assessmentTemplateVersions)
    .where(and(eq(assessmentTemplateVersions.templateId, t.id), eq(assessmentTemplateVersions.status, "published")))
    .orderBy(desc(assessmentTemplateVersions.versionNumber))
    .limit(1);
  if (!v?.schemaSnapshot) throw errors.businessRule("NO_PUBLISHED_VERSION", "این فرم هنوز نسخه‌ی منتشرشده ندارد.");
  return v as typeof v & { schemaSnapshot: TemplateSnapshot };
}

// ---------------------------------------------------------------------------
// Starter forms (from the product owner's prototype), imported as drafts
// ---------------------------------------------------------------------------

/** The starter library, with whether this center already has a form of that name. */
export async function listStarterTemplates(ctx: AuthContext) {
  const c = requireOrg(ctx);
  const names = new Set(
    (await getDb().select({ nameFa: assessmentTemplates.nameFa }).from(assessmentTemplates).where(eq(assessmentTemplates.organizationId, c.organizationId))).map((r) => r.nameFa),
  );
  return STARTER_TEMPLATES.map((s) => ({
    key: s.key,
    nameFa: s.nameFa,
    trackCode: s.trackCode,
    descriptionFa: s.descriptionFa,
    fieldCount: s.fields.length,
    measureCount: s.fields.filter((f) => f.measureCode).length,
    imported: names.has(s.nameFa),
  }));
}

/**
 * Creates the starter form in this center as template + draft version 1 with its sections and
 * fields. Each measure it uses is linked to the center's own definition of that code, or the
 * shared seed is adopted as a draft. Publishing still needs those measures published (D-01).
 */
/**
 * `update`: the starter's current content as the next draft version of a form already imported.
 * `replaceDraft` (with update): if the form already has an open draft, its sections and fields are
 * replaced by the starter's instead (used when installing the ready forms automatically).
 */
export async function importStarterTemplate(ctx: AuthContext, starterKey: unknown, options: { update?: boolean; replaceDraft?: boolean } = {}) {
  const c = requireOrg(ctx, "template.manage");
  const starter = STARTER_TEMPLATES.find((s) => s.key === starterKey);
  if (!starter) throw errors.notFound();
  const fields = starter.fields.map((f, i) => {
    const input = parseInput(fieldInput, { ...f, displayOrder: (i + 1) * 10, measureDefinitionId: f.measureCode ? "00000000-0000-4000-8000-000000000000" : null });
    checkField(input, starter.sections);
    return { input, measureCode: f.measureCode };
  });
  return getDb().transaction(async (tx) => {
    const [exists] = await tx
      .select({ id: assessmentTemplates.id })
      .from(assessmentTemplates)
      .where(and(eq(assessmentTemplates.organizationId, c.organizationId), eq(assessmentTemplates.nameFa, starter.nameFa)));
    if (exists && !options.update) throw errors.conflict("STARTER_IMPORTED", "این فرم قبلاً وارد شده است؛ برای تغییر، پیش‌نویس همان فرم را ویرایش کنید.");
    if (!exists && options.update) throw errors.notFound();
    let t: { id: string };
    let versionNumber = 1;
    let v: { id: string } | undefined;
    if (exists) {
      // «به‌روزرسانی از فرم آماده»: the new content as the next draft version. Published versions
      // and the assessments made with them stay exactly as they are.
      const versions = await tx
        .select({ id: assessmentTemplateVersions.id, versionNumber: assessmentTemplateVersions.versionNumber, status: assessmentTemplateVersions.status })
        .from(assessmentTemplateVersions)
        .where(eq(assessmentTemplateVersions.templateId, exists.id));
      const draft = versions.find((x) => x.status === "draft");
      if (draft && !options.replaceDraft) {
        throw errors.businessRule("DRAFT_EXISTS", "این فرم یک نسخه‌ی پیش‌نویس باز دارد؛ اول آن را منتشر کنید یا تغییراتش را در همان پیش‌نویس انجام دهید.");
      }
      if (draft) {
        await tx.delete(assessmentFields).where(eq(assessmentFields.templateVersionId, draft.id));
        await tx.update(assessmentTemplateVersions).set({ sections: starter.sections, updatedAt: new Date(), updatedBy: c.userId }).where(eq(assessmentTemplateVersions.id, draft.id));
        v = { id: draft.id };
        versionNumber = draft.versionNumber;
      } else {
        versionNumber = Math.max(0, ...versions.map((x) => x.versionNumber)) + 1;
      }
      await tx.update(assessmentTemplates).set({ descriptionFa: starter.descriptionFa, updatedAt: new Date(), updatedBy: c.userId }).where(eq(assessmentTemplates.id, exists.id));
      t = exists;
    } else {
      [t] = await tx
        .insert(assessmentTemplates)
        .values({ organizationId: c.organizationId, nameFa: starter.nameFa, trackCode: starter.trackCode, descriptionFa: starter.descriptionFa, createdBy: c.userId, updatedBy: c.userId })
        .returning({ id: assessmentTemplates.id });
    }
    if (!v) {
      [v] = await tx
        .insert(assessmentTemplateVersions)
        .values({ organizationId: c.organizationId, templateId: t.id, versionNumber, sections: starter.sections, createdBy: c.userId, updatedBy: c.userId })
        .returning({ id: assessmentTemplateVersions.id });
    }
    const version = v;

    const measureIds = new Map<string, string>();
    let adopted = 0;
    for (const code of new Set(fields.map((f) => f.measureCode).filter((x): x is string => Boolean(x)))) {
      const [own] = await tx
        .select({ id: clinicalMeasureDefinitions.id })
        .from(clinicalMeasureDefinitions)
        .where(and(eq(clinicalMeasureDefinitions.organizationId, c.organizationId), eq(clinicalMeasureDefinitions.measureCode, code), sql`${clinicalMeasureDefinitions.status} <> 'retired'`))
        .orderBy(desc(clinicalMeasureDefinitions.scaleVersion))
        .limit(1);
      if (own) {
        measureIds.set(code, own.id);
        continue;
      }
      const [seed] = await tx
        .select()
        .from(clinicalMeasureDefinitions)
        .where(and(isNull(clinicalMeasureDefinitions.organizationId), eq(clinicalMeasureDefinitions.measureCode, code)))
        .orderBy(desc(clinicalMeasureDefinitions.scaleVersion))
        .limit(1);
      if (!seed) throw errors.businessRule("MEASURE_MISSING", `معیار «${code}» در کاتالوگ نیست.`);
      const [copy] = await tx
        .insert(clinicalMeasureDefinitions)
        .values({
          organizationId: c.organizationId,
          measureCode: seed.measureCode,
          scaleVersion: 1,
          labelFa: seed.labelFa,
          dataType: seed.dataType,
          unitCode: seed.unitCode,
          min: seed.min,
          max: seed.max,
          decimals: seed.decimals,
          options: seed.options,
          directionOfBetterment: seed.directionOfBetterment,
          definitionFa: seed.definitionFa,
          isInternalScale: seed.isInternalScale,
          sourceReference: seed.sourceReference,
          status: "draft",
          createdBy: c.userId,
          updatedBy: c.userId,
        })
        .returning({ id: clinicalMeasureDefinitions.id });
      measureIds.set(code, copy.id);
      adopted++;
      await recordAudit(tx, { ...auditFromCtx(c), action: "measure.adopt", entityType: "measure_definition", entityId: copy.id, metadata: { code } });
    }

    await tx.insert(assessmentFields).values(
      fields.map(({ input, measureCode }) => ({
        ...input,
        measureDefinitionId: measureCode ? measureIds.get(measureCode)! : null,
        organizationId: c.organizationId,
        templateVersionId: version.id,
        createdBy: c.userId,
        updatedBy: c.userId,
      })),
    );
    await recordAudit(tx, {
      ...auditFromCtx(c),
      action: exists ? "template.update_from_starter" : "template.import_starter",
      entityType: "assessment_template",
      entityId: t.id,
      metadata: { starter: starter.key, version: versionNumber, adoptedMeasures: adopted },
    });
    return { id: t.id, draftVersionId: version.id, versionNumber, adoptedMeasures: adopted };
  });
}
