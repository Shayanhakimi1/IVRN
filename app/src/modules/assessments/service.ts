import { and, asc, desc, eq, inArray, isNull, lt, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import { auditFromCtx, recordAudit } from "@/modules/audit/service";
import { canAccessFacility, requireOrg, type AuthContext, type OrgContext } from "@/modules/auth/context";
import { latestPublishedVersion } from "@/modules/templates/service";
import { getDb, type Executor } from "@/shared/db/client";
import {
  assessmentAmendments,
  assessmentAnswers,
  assessments,
  assessmentTemplateVersions,
  clinicalMeasurements,
  organizations,
  patients,
  rehabilitationEpisodes,
  treatmentSessions,
  users,
  type SnapshotField,
  type TemplateSnapshot,
} from "@/shared/db/schema";
import { ASSESSMENT_KINDS, ASSESSMENT_STATUSES, GAIT_CONTEXTS, LIMB_CODES, MISSING_REASONS, type MissingReason } from "@/shared/db/schema/codes";
import { todayIso } from "@/shared/dates/jalali";
import { zonedToUtc } from "@/shared/dates/zoned";
import { errors } from "@/shared/errors/app-error";
import { optionalIsoDate, parseInput, toLatinDigits } from "@/shared/validation/text";
import { evaluate, type AnswerValue } from "./rules";

// Assessments (requirements §5, §6, §8; docs/p1/03-data-model.md §3.5). A draft may be saved
// incomplete. Finalizing validates against the exact form version, turns measurement answers
// into clinical measurements, and locks the record. Afterwards only a reasoned amendment can
// supersede an answer; the original is kept (database triggers enforce this too).

type Detail = { field: string; rule: string; message: string };

export const createAssessmentInput = z.object({
  templateId: z.uuid({ error: "فرم را انتخاب کنید." }),
  kind: z.enum(ASSESSMENT_KINDS),
  sessionId: z.uuid().optional(),
  /** «تاریخ ارزیابی» (the center's local date); today when absent. */
  assessedOn: optionalIsoDate(),
});

const answerInput = z.object({
  field: z.string().regex(/^[a-z][a-z0-9_]{1,62}$/),
  instance: z.string().max(10).default(""),
  value: z.unknown().optional(),
  missing: z.enum(MISSING_REASONS).nullish(),
});

export const saveDraftInput = z.object({
  assessedAt: z.iso.datetime({ offset: true }).optional(),
  answers: z.array(answerInput).max(1000).default([]),
});

export const amendInput = z.object({
  reason: z.string().trim().min(5, "دلیل اصلاح را کامل بنویسید.").max(1000),
  answers: z.array(answerInput).min(1, "حداقل یک مقدار باید تغییر کند.").max(500),
});

const listInput = z.object({
  episodeId: z.uuid().optional(),
  patientId: z.uuid().optional(),
  status: z.enum(ASSESSMENT_STATUSES).optional(),
  kind: z.enum(ASSESSMENT_KINDS).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
  cursor: z.uuid().optional(),
});

/** Instance keys of a field: one, one per limb, or one per gait context (legacy Stance/Walk/Trot). */
export function instancesOf(f: SnapshotField): string[] {
  return f.repeatPer === "limb" ? [...LIMB_CODES] : f.repeatPer === "gait_context" ? [...GAIT_CONTEXTS] : [""];
}

/** Typed columns of one answer; exactly one is set (or none, meaning "no answer yet"). */
type Stored = {
  valueNumeric: number | null;
  valueText: string | null;
  valueBoolean: boolean | null;
  valueOptionCode: string | null;
  valueDate: string | null;
  valueJsonb: unknown;
  missingReason: MissingReason | null;
};
const EMPTY: Stored = { valueNumeric: null, valueText: null, valueBoolean: null, valueOptionCode: null, valueDate: null, valueJsonb: null, missingReason: null };

const pathOf = (f: SnapshotField, instance: string) => `answers.${f.key}${instance ? `.${instance}` : ""}`;

/** Converts submitted input into stored columns, with range and option checks. Empty → null. */
export function coerceAnswer(f: SnapshotField, instance: string, value: unknown, missing: MissingReason | null | undefined): Stored | null {
  const field = pathOf(f, instance);
  const fail = (message: string): never => {
    throw errors.validation([{ field, rule: "value", message }]);
  };
  if (!instancesOf(f).includes(instance)) fail("نمونه‌ی این فیلد معتبر نیست.");
  if (missing) return { ...EMPTY, missingReason: missing };
  const isEmpty = value === undefined || value === null || (typeof value === "string" && value.trim() === "") || (Array.isArray(value) && value.length === 0);
  if (isEmpty) return null;

  const num = (v: unknown) => {
    const n = typeof v === "number" ? v : Number(toLatinDigits(String(v)).replace(/,/g, ""));
    if (!Number.isFinite(n)) fail("عدد معتبر نیست.");
    return n;
  };
  const inRange = (n: number, min: number | null | undefined, max: number | null | undefined, decimals: number | null | undefined, unit: string | null) => {
    const u = unit ? ` ${unit}` : "";
    if (min != null && n < min) fail(`کمتر از حداقل مجاز (${min}${u}) است.`);
    if (max != null && n > max) fail(`بیشتر از حداکثر مجاز (${max}${u}) است.`);
    if (decimals != null) {
      const places = (String(n).split(".")[1] ?? "").length;
      if (places > decimals) fail(decimals === 0 ? "عدد صحیح وارد کنید." : `حداکثر ${decimals} رقم اعشار مجاز است.`);
    }
    return n;
  };

  switch (f.type) {
    case "number":
    case "integer": {
      const n = num(value);
      return { ...EMPTY, valueNumeric: inRange(n, f.validation.min, f.validation.max, f.type === "integer" ? 0 : f.validation.decimals, f.unit) };
    }
    case "text": {
      const s = String(value).trim().replace(/ي/g, "ی").replace(/ك/g, "ک");
      if (s.length > (f.validation.maxLength ?? 2000)) fail("متن طولانی‌تر از حد مجاز است.");
      return { ...EMPTY, valueText: s };
    }
    case "time": {
      const s = toLatinDigits(String(value)).trim();
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(s)) fail("ساعت را به شکل ۰۹:۳۰ وارد کنید.");
      return { ...EMPTY, valueText: s };
    }
    case "boolean": {
      const s = String(value);
      if (!["true", "false", "on", "yes", "no"].includes(s)) fail("بله یا خیر را انتخاب کنید.");
      return { ...EMPTY, valueBoolean: s === "true" || s === "on" || s === "yes" };
    }
    case "date": {
      const s = toLatinDigits(String(value)).trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s))) fail("تاریخ معتبر نیست.");
      return { ...EMPTY, valueDate: s };
    }
    case "single_select": {
      const s = String(value);
      if (!f.options.some((o) => o.code === s)) fail("گزینه‌ی انتخاب‌شده معتبر نیست.");
      return { ...EMPTY, valueOptionCode: s };
    }
    case "multi_select": {
      const list = (Array.isArray(value) ? value : [value]).map(String);
      if (list.some((s) => !f.options.some((o) => o.code === s))) fail("گزینه‌ی انتخاب‌شده معتبر نیست.");
      return { ...EMPTY, valueJsonb: [...new Set(list)] };
    }
    case "measurement": {
      const m = f.measure!;
      if (m.dataType === "numeric") return { ...EMPTY, valueNumeric: inRange(num(value), m.min, m.max, m.decimals, m.unit) };
      const s = String(value);
      if (!m.options.some((o) => o.code === s)) fail("سطح انتخاب‌شده در این مقیاس نیست.");
      return { ...EMPTY, valueOptionCode: s };
    }
  }
}

/** The value a condition sees for a stored answer (missing → undefined, never zero). */
function conditionValue(f: SnapshotField, a: Stored & { measurementValue?: number | string | null }): AnswerValue {
  if (a.missingReason) return undefined;
  if (a.measurementValue !== undefined) return a.measurementValue ?? undefined;
  if (a.valueNumeric != null) return a.valueNumeric;
  if (a.valueText != null) return a.valueText;
  if (a.valueBoolean != null) return a.valueBoolean;
  if (a.valueOptionCode != null) return a.valueOptionCode;
  if (a.valueDate != null) return a.valueDate;
  if (Array.isArray(a.valueJsonb)) return a.valueJsonb as string[];
  return undefined;
}

type AnswerRow = Stored & { fieldId: string; instanceKey: string; measurementValue?: number | string | null };

/** Required-field check against visibility rules; the same rule set as the form renders. */
export function requiredGaps(snapshot: TemplateSnapshot, answers: AnswerRow[]): Detail[] {
  const byField = new Map<string, AnswerRow[]>();
  for (const a of answers) byField.set(a.fieldId, [...(byField.get(a.fieldId) ?? []), a]);
  const keyToField = new Map(snapshot.fields.map((f) => [f.key, f]));
  const lookup = (key: string) => {
    const f = keyToField.get(key);
    if (!f) return undefined;
    const rows = byField.get(f.id) ?? [];
    if (f.repeatPer === "none") return rows[0] ? conditionValue(f, rows[0]) : undefined;
    return rows.map((r) => conditionValue(f, r));
  };
  const gaps: Detail[] = [];
  for (const f of snapshot.fields) {
    if (f.visibleWhen && !evaluate(f.visibleWhen, lookup)) continue;
    const required = f.required === true || (f.required ? evaluate(f.required, lookup) : false);
    if (!required) continue;
    const rows = byField.get(f.id) ?? [];
    for (const inst of instancesOf(f)) {
      if (!rows.some((r) => r.instanceKey === inst)) {
        gaps.push({ field: pathOf(f, inst), rule: "required", message: "مقدار یا علت نبود مقدار را ثبت کنید." });
      }
    }
  }
  return gaps;
}

export function visibleFieldIds(snapshot: TemplateSnapshot, answers: AnswerRow[]): Set<string> {
  const keyToField = new Map(snapshot.fields.map((f) => [f.key, f]));
  const lookup = (key: string) => {
    const f = keyToField.get(key);
    if (!f) return undefined;
    const rows = answers.filter((a) => a.fieldId === f.id);
    if (f.repeatPer === "none") return rows[0] ? conditionValue(f, rows[0]) : undefined;
    return rows.map((r) => conditionValue(f, r));
  };
  return new Set(snapshot.fields.filter((f) => !f.visibleWhen || evaluate(f.visibleWhen, lookup)).map((f) => f.id));
}

// ---------------------------------------------------------------------------
// Loading
// ---------------------------------------------------------------------------

function facilityScope(c: OrgContext) {
  if (c.facilityIds === "all") return undefined;
  return c.facilityIds.length ? inArray(assessments.facilityId, c.facilityIds) : sql`false`;
}

async function loadAssessment(db: Executor, c: OrgContext, id: string, forUpdate = false) {
  const aid = parseInput(z.uuid(), id);
  const q = db
    .select({ a: assessments, snapshot: assessmentTemplateVersions.schemaSnapshot, versionNumber: assessmentTemplateVersions.versionNumber })
    .from(assessments)
    .innerJoin(assessmentTemplateVersions, eq(assessmentTemplateVersions.id, assessments.templateVersionId))
    .where(and(eq(assessments.id, aid), eq(assessments.organizationId, c.organizationId), facilityScope(c)));
  const [row] = forUpdate ? await q.for("update", { of: assessments }) : await q;
  if (!row || !row.snapshot) throw errors.notFound();
  return { ...row.a, snapshot: row.snapshot, versionNumber: row.versionNumber };
}

async function currentAnswers(db: Executor, assessmentId: string): Promise<(AnswerRow & { id: string; clinicalMeasurementId: string | null; amendmentId: string | null })[]> {
  const rows = await db
    .select({ ans: assessmentAnswers, mNum: clinicalMeasurements.valueNumeric, mCode: clinicalMeasurements.valueCode })
    .from(assessmentAnswers)
    .leftJoin(clinicalMeasurements, eq(clinicalMeasurements.id, assessmentAnswers.clinicalMeasurementId))
    .where(and(eq(assessmentAnswers.assessmentId, assessmentId), isNull(assessmentAnswers.supersededAt)));
  return rows.map(({ ans, mNum, mCode }) => ({
    ...ans,
    missingReason: ans.missingReason as MissingReason | null,
    measurementValue: ans.clinicalMeasurementId ? (mCode ?? mNum) : undefined,
  }));
}

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------

export async function createAssessment(ctx: AuthContext, episodeId: string, raw: unknown) {
  const c = requireOrg(ctx, "assessment.create");
  const input = parseInput(createAssessmentInput, raw);
  const eid = parseInput(z.uuid(), episodeId);
  const db = getDb();
  const [ep] = await db
    .select()
    .from(rehabilitationEpisodes)
    .where(and(eq(rehabilitationEpisodes.id, eid), eq(rehabilitationEpisodes.organizationId, c.organizationId)));
  if (!ep || !canAccessFacility(c, ep.facilityId)) throw errors.notFound();
  if (ep.status === "discharged") throw errors.businessRule("EPISODE_DISCHARGED", "دوره ترخیص شده است؛ برای مشکل جدید دوره‌ی جدید بسازید.");
  const version = await latestPublishedVersion(db, c, input.templateId);
  const track = version.schemaSnapshot.trackCode;
  if (track !== "common" && ep.primaryTrack !== "combined" && track !== ep.primaryTrack) {
    throw errors.validation([{ field: "templateId", rule: "track", message: "این فرم برای مسیر بالینی این دوره نیست." }]);
  }
  if (input.sessionId) {
    const [s] = await db
      .select({ id: treatmentSessions.id })
      .from(treatmentSessions)
      .where(and(eq(treatmentSessions.id, input.sessionId), eq(treatmentSessions.episodeId, ep.id), eq(treatmentSessions.organizationId, c.organizationId)));
    if (!s) throw errors.validation([{ field: "sessionId", rule: "exists", message: "این جلسه در همین دوره نیست." }]);
  }
  // A past assessment is dated at noon of its local day; today's keeps the current time.
  const [org] = await db.select({ tz: organizations.timezone }).from(organizations).where(eq(organizations.id, c.organizationId));
  const tz = org?.tz ?? "Asia/Tehran";
  const today = todayIso(tz);
  if (input.assessedOn && input.assessedOn > today) throw errors.validation([{ field: "assessedOn", rule: "future", message: "تاریخ ارزیابی نمی‌تواند در آینده باشد." }]);
  if (input.assessedOn && input.assessedOn < ep.startDate) throw errors.validation([{ field: "assessedOn", rule: "range", message: "تاریخ ارزیابی پیش از شروع دوره است." }]);
  const assessedAt = input.assessedOn && input.assessedOn !== today ? zonedToUtc(input.assessedOn, "12:00", tz) : new Date();
  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(assessments)
      .values({
        organizationId: c.organizationId,
        patientId: ep.patientId,
        episodeId: ep.id,
        facilityId: ep.facilityId,
        templateVersionId: version.id,
        kind: input.kind,
        sessionId: input.sessionId ?? null,
        assessedAt,
        assessedBy: c.userId,
        createdBy: c.userId,
        updatedBy: c.userId,
      })
      .returning({ id: assessments.id });
    await recordAudit(tx, { ...auditFromCtx(c), action: "assessment.create", entityType: "assessment", entityId: row.id, metadata: { version: version.versionNumber } });
    return row;
  });
}

/** Saves any subset of answers on a draft; incomplete is fine, invalid values are not. */
export async function saveDraft(ctx: AuthContext, id: string, raw: unknown) {
  const c = requireOrg(ctx, "assessment.create");
  const input = parseInput(saveDraftInput, raw);
  const db = getDb();
  await db.transaction(async (tx) => {
    const a = await loadAssessment(tx, c, id, true);
    if (a.status !== "draft") throw errors.businessRule("ASSESSMENT_FINALIZED", "ارزیابی نهایی شده است؛ برای تغییر، اصلاحیه ثبت کنید.");
    const fields = new Map(a.snapshot.fields.map((f) => [f.key, f]));
    const details: Detail[] = [];
    const writes: { f: SnapshotField; instance: string; stored: Stored | null }[] = [];
    for (const ans of input.answers) {
      const f = fields.get(ans.field);
      if (!f) {
        details.push({ field: `answers.${ans.field}`, rule: "unknown", message: "این فیلد در نسخه‌ی فرم نیست." });
        continue;
      }
      try {
        writes.push({ f, instance: ans.instance, stored: coerceAnswer(f, ans.instance, ans.value, ans.missing) });
      } catch (e) {
        if (e instanceof Error && "details" in e && Array.isArray((e as { details: unknown }).details)) details.push(...((e as { details: Detail[] }).details));
        else throw e;
      }
    }
    if (details.length) throw errors.validation(details);
    for (const w of writes) {
      await tx
        .delete(assessmentAnswers)
        .where(and(eq(assessmentAnswers.assessmentId, a.id), eq(assessmentAnswers.fieldId, w.f.id), eq(assessmentAnswers.instanceKey, w.instance)));
      if (w.stored) {
        await tx.insert(assessmentAnswers).values({
          ...w.stored,
          organizationId: c.organizationId,
          assessmentId: a.id,
          fieldId: w.f.id,
          instanceKey: w.instance,
          createdBy: c.userId,
        });
      }
    }
    await tx
      .update(assessments)
      .set({ ...(input.assessedAt ? { assessedAt: new Date(input.assessedAt) } : {}), updatedAt: new Date(), updatedBy: c.userId })
      .where(eq(assessments.id, a.id));
  });
}

function measurementFrom(f: SnapshotField, stored: Stored, instance: string) {
  const m = f.measure!;
  const option = stored.valueOptionCode != null ? m.options.find((o) => o.code === stored.valueOptionCode) : undefined;
  return {
    measureDefinitionId: m.id,
    valueNumeric: option ? option.value : stored.valueNumeric,
    valueCode: stored.valueOptionCode,
    unitCode: m.unit ?? "score",
    limbCode: (LIMB_CODES as readonly string[]).includes(instance) ? instance : null,
    contextCode: (GAIT_CONTEXTS as readonly string[]).includes(instance) ? instance : null,
  };
}

/**
 * Locks the draft: hidden fields are dropped, required ones checked, and every measurement
 * answer becomes a clinical measurement (the only data progress charts read).
 */
export async function finalizeAssessment(ctx: AuthContext, id: string) {
  const c = requireOrg(ctx, "assessment.finalize");
  const db = getDb();
  await db.transaction(async (tx) => {
    const a = await loadAssessment(tx, c, id, true);
    if (a.status !== "draft") throw errors.businessRule("ASSESSMENT_FINALIZED", "این ارزیابی قبلاً نهایی شده است.");
    const answers = await currentAnswers(tx, a.id);
    const gaps = requiredGaps(a.snapshot, answers);
    if (gaps.length) throw errors.validation(gaps, "پیش از نهایی‌سازی، فیلدهای الزامی را کامل کنید.");
    const visible = visibleFieldIds(a.snapshot, answers);
    const hidden = answers.filter((x) => !visible.has(x.fieldId));
    if (hidden.length) await tx.delete(assessmentAnswers).where(inArray(assessmentAnswers.id, hidden.map((h) => h.id)));

    const byId = new Map(a.snapshot.fields.map((f) => [f.id, f]));
    for (const ans of answers.filter((x) => visible.has(x.fieldId))) {
      const f = byId.get(ans.fieldId)!;
      if (f.type !== "measurement" || ans.missingReason) continue;
      const [m] = await tx
        .insert(clinicalMeasurements)
        .values({
          ...measurementFrom(f, ans, ans.instanceKey),
          organizationId: c.organizationId,
          patientId: a.patientId,
          episodeId: a.episodeId,
          assessmentId: a.id,
          measuredAt: a.assessedAt,
          measuredBy: a.assessedBy,
        })
        .returning({ id: clinicalMeasurements.id });
      await tx
        .update(assessmentAnswers)
        .set({ ...EMPTY, clinicalMeasurementId: m.id, updatedAt: new Date() })
        .where(eq(assessmentAnswers.id, ans.id));
    }
    await tx
      .update(assessments)
      .set({ status: "finalized", finalizedAt: new Date(), finalizedBy: c.userId, updatedAt: new Date(), updatedBy: c.userId })
      .where(eq(assessments.id, a.id));
    await recordAudit(tx, { ...auditFromCtx(c), action: "assessment.finalize", entityType: "assessment", entityId: a.id, metadata: { answers: answers.length - hidden.length } });
  });
}

/**
 * A reasoned correction of a finalized assessment. Each changed answer (and its measurement)
 * is superseded, never overwritten; the amendment links the new values to the reason.
 */
export async function amendAssessment(ctx: AuthContext, id: string, raw: unknown) {
  const c = requireOrg(ctx, "assessment.amend");
  const input = parseInput(amendInput, raw);
  const db = getDb();
  return db.transaction(async (tx) => {
    const a = await loadAssessment(tx, c, id, true);
    if (a.status !== "finalized") throw errors.businessRule("NOT_FINALIZED", "پیش‌نویس را مستقیم ویرایش کنید؛ اصلاحیه فقط برای ارزیابی نهایی است.");
    const fields = new Map(a.snapshot.fields.map((f) => [f.key, f]));
    const current = await currentAnswers(tx, a.id);
    const details: Detail[] = [];
    const changes: { f: SnapshotField; instance: string; stored: Stored; old?: (typeof current)[number] }[] = [];
    for (const ans of input.answers) {
      const f = fields.get(ans.field);
      if (!f) {
        details.push({ field: `answers.${ans.field}`, rule: "unknown", message: "این فیلد در نسخه‌ی فرم نیست." });
        continue;
      }
      try {
        const stored = coerceAnswer(f, ans.instance, ans.value, ans.missing);
        if (!stored) {
          details.push({ field: pathOf(f, ans.instance), rule: "required", message: "مقدار را حذف نکنید؛ علت نبود مقدار را انتخاب کنید." });
          continue;
        }
        const old = current.find((x) => x.fieldId === f.id && x.instanceKey === ans.instance);
        const same =
          old &&
          (old.clinicalMeasurementId
            ? !stored.missingReason && String(old.measurementValue) === String(stored.valueOptionCode ?? stored.valueNumeric)
            : JSON.stringify({ ...EMPTY, ...pick(old) }) === JSON.stringify({ ...EMPTY, ...stored }));
        if (!same) changes.push({ f, instance: ans.instance, stored, old });
      } catch (e) {
        if (e instanceof Error && "details" in e && Array.isArray((e as { details: unknown }).details)) details.push(...((e as { details: Detail[] }).details));
        else throw e;
      }
    }
    if (details.length) throw errors.validation(details);
    if (changes.length === 0) throw errors.validation([{ field: "answers", rule: "unchanged", message: "هیچ مقداری تغییر نکرده است." }]);

    // The record after the amendment must still satisfy the form's required rules.
    const after: AnswerRow[] = [
      ...current.filter((x) => !changes.some((ch) => ch.f.id === x.fieldId && ch.instance === x.instanceKey)),
      ...changes.map((ch) => ({ ...ch.stored, fieldId: ch.f.id, instanceKey: ch.instance })),
    ];
    const gaps = requiredGaps(a.snapshot, after);
    if (gaps.length) throw errors.validation(gaps, "با این اصلاح، فیلدهای الزامی تازه‌ای لازم می‌شوند؛ آن‌ها را هم در همین اصلاحیه ثبت کنید.");

    const at = new Date();
    const [amendment] = await tx
      .insert(assessmentAmendments)
      .values({ organizationId: c.organizationId, assessmentId: a.id, reason: input.reason, amendedBy: c.userId, amendedAt: at })
      .returning({ id: assessmentAmendments.id });
    for (const ch of changes) {
      if (ch.old) {
        await tx.update(assessmentAnswers).set({ supersededAt: at }).where(eq(assessmentAnswers.id, ch.old.id));
        if (ch.old.clinicalMeasurementId) {
          await tx.update(clinicalMeasurements).set({ supersededAt: at }).where(eq(clinicalMeasurements.id, ch.old.clinicalMeasurementId));
        }
      }
      let measurementId: string | null = null;
      if (ch.f.type === "measurement" && !ch.stored.missingReason) {
        const [m] = await tx
          .insert(clinicalMeasurements)
          .values({
            ...measurementFrom(ch.f, ch.stored, ch.instance),
            organizationId: c.organizationId,
            patientId: a.patientId,
            episodeId: a.episodeId,
            assessmentId: a.id,
            measuredAt: a.assessedAt,
            measuredBy: a.assessedBy,
          })
          .returning({ id: clinicalMeasurements.id });
        measurementId = m.id;
      }
      await tx.insert(assessmentAnswers).values({
        ...(measurementId ? EMPTY : ch.stored),
        clinicalMeasurementId: measurementId,
        organizationId: c.organizationId,
        assessmentId: a.id,
        fieldId: ch.f.id,
        instanceKey: ch.instance,
        amendmentId: amendment.id,
        createdBy: c.userId,
      });
    }
    await recordAudit(tx, {
      ...auditFromCtx(c),
      action: "assessment.amend",
      entityType: "assessment",
      entityId: a.id,
      reason: input.reason,
      metadata: { changed: changes.length },
    });
    return { amendmentId: amendment.id };
  });
}

function pick(x: Stored): Stored {
  return {
    valueNumeric: x.valueNumeric,
    valueText: x.valueText,
    valueBoolean: x.valueBoolean,
    valueOptionCode: x.valueOptionCode,
    valueDate: x.valueDate,
    valueJsonb: x.valueJsonb,
    missingReason: x.missingReason,
  };
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

const assessor = alias(users, "assessor");

export async function listAssessments(ctx: AuthContext, raw?: unknown) {
  const c = requireOrg(ctx, "episode.read");
  const input = parseInput(listInput, raw ?? {});
  const rows = await getDb()
    .select({
      id: assessments.id,
      kind: assessments.kind,
      status: assessments.status,
      assessedAt: assessments.assessedAt,
      finalizedAt: assessments.finalizedAt,
      episodeId: assessments.episodeId,
      patientId: assessments.patientId,
      patientName: patients.name,
      patientCode: patients.localPatientCode,
      speciesCode: patients.speciesCode,
      primaryTrack: rehabilitationEpisodes.primaryTrack,
      versionNumber: assessmentTemplateVersions.versionNumber,
      templateName: sql<string>`${assessmentTemplateVersions.schemaSnapshot}->>'nameFa'`,
      assessorName: assessor.fullName,
      amendmentCount: sql<number>`(select count(*)::int from assessment_amendments am where am.assessment_id = ${assessments.id})`,
    })
    .from(assessments)
    .innerJoin(patients, eq(patients.id, assessments.patientId))
    .innerJoin(rehabilitationEpisodes, eq(rehabilitationEpisodes.id, assessments.episodeId))
    .innerJoin(assessmentTemplateVersions, eq(assessmentTemplateVersions.id, assessments.templateVersionId))
    .innerJoin(assessor, eq(assessor.id, assessments.assessedBy))
    .where(
      and(
        eq(assessments.organizationId, c.organizationId),
        facilityScope(c),
        input.episodeId ? eq(assessments.episodeId, input.episodeId) : undefined,
        input.patientId ? eq(assessments.patientId, input.patientId) : undefined,
        input.status ? eq(assessments.status, input.status) : undefined,
        input.kind ? eq(assessments.kind, input.kind) : undefined,
        input.cursor ? lt(assessments.id, input.cursor) : undefined,
      ),
    )
    .orderBy(desc(assessments.id))
    .limit(input.limit + 1);
  const hasMore = rows.length > input.limit;
  const items = hasMore ? rows.slice(0, input.limit) : rows;
  return { items, nextCursor: hasMore ? items[items.length - 1].id : null };
}

export type AnswerView = {
  fieldId: string;
  instanceKey: string;
  value: AnswerValue;
  missingReason: MissingReason | null;
  fromAmendment: boolean;
};

/** Full record: the frozen form, current answers, and every amendment with old → new values. */
export async function getAssessment(ctx: AuthContext, id: string) {
  const c = requireOrg(ctx, "episode.read");
  const db = getDb();
  const a = await loadAssessment(db, c, id);
  const all = await db
    .select({ ans: assessmentAnswers, mNum: clinicalMeasurements.valueNumeric, mCode: clinicalMeasurements.valueCode })
    .from(assessmentAnswers)
    .leftJoin(clinicalMeasurements, eq(clinicalMeasurements.id, assessmentAnswers.clinicalMeasurementId))
    .where(eq(assessmentAnswers.assessmentId, a.id))
    .orderBy(asc(assessmentAnswers.createdAt));
  const view = (r: (typeof all)[number]): AnswerView => {
    const f = a.snapshot.fields.find((x) => x.id === r.ans.fieldId);
    const stored = { ...pick({ ...r.ans, missingReason: r.ans.missingReason as MissingReason | null }) };
    return {
      fieldId: r.ans.fieldId,
      instanceKey: r.ans.instanceKey,
      value: r.ans.clinicalMeasurementId ? (r.mCode ?? r.mNum) : f ? conditionValue(f, stored) : undefined,
      missingReason: r.ans.missingReason as MissingReason | null,
      fromAmendment: Boolean(r.ans.amendmentId),
    };
  };
  const amendmentRows = await db
    .select({ am: assessmentAmendments, by: users.fullName })
    .from(assessmentAmendments)
    .innerJoin(users, eq(users.id, assessmentAmendments.amendedBy))
    .where(eq(assessmentAmendments.assessmentId, a.id))
    .orderBy(asc(assessmentAmendments.amendedAt));
  const amendmentsView = amendmentRows.map(({ am, by }) => ({
    id: am.id,
    reason: am.reason,
    amendedAt: am.amendedAt,
    amendedBy: by,
    changes: all
      .filter((r) => r.ans.amendmentId === am.id)
      .map((r) => {
        const prev = all.find(
          (p) => p.ans.fieldId === r.ans.fieldId && p.ans.instanceKey === r.ans.instanceKey && p.ans.supersededAt?.getTime() === am.amendedAt.getTime(),
        );
        return { fieldId: r.ans.fieldId, instanceKey: r.ans.instanceKey, before: prev ? view(prev) : null, after: view(r) };
      }),
  }));
  const [people] = await db
    .select({ assessorName: users.fullName })
    .from(users)
    .where(eq(users.id, a.assessedBy));
  const [ep] = await db
    .select({ patientName: patients.name, patientCode: patients.localPatientCode, primaryTrack: rehabilitationEpisodes.primaryTrack, episodeStatus: rehabilitationEpisodes.status })
    .from(rehabilitationEpisodes)
    .innerJoin(patients, eq(patients.id, rehabilitationEpisodes.patientId))
    .where(eq(rehabilitationEpisodes.id, a.episodeId));
  await recordAudit(db, { ...auditFromCtx(c), action: "assessment.view", entityType: "assessment", entityId: a.id });
  const { snapshot, versionNumber, ...assessment } = a;
  return {
    assessment,
    snapshot,
    versionNumber,
    assessorName: people?.assessorName ?? null,
    episode: ep,
    answers: all.filter((r) => !r.ans.supersededAt).map(view),
    amendments: amendmentsView,
  };
}
