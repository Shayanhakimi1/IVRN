"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { amendAssessment, createAssessment, finalizeAssessment, saveDraft } from "@/modules/assessments/service";
import { createGoal, updateGoal } from "@/modules/goals/service";
import {
  adoptMeasureDefinition,
  createMeasureDefinition,
  newScaleVersion,
  publishMeasureDefinition,
  retireMeasureDefinition,
  updateMeasureDefinition,
} from "@/modules/measures/service";
import { createDraftVersion, createTemplate, deleteField, importStarterTemplate, publishVersion, updateSections, updateTemplate, upsertField } from "@/modules/templates/service";
import { formToObject, runAction, type ActionState } from "@/shared/http/action";

// ---------------------------------------------------------------------------
// Form-data helpers
// ---------------------------------------------------------------------------

type Obj = Record<string, unknown>;

/** Rows of a repeated sub-form (`options.0.code` …), without the blank trailing rows. */
function rows(v: unknown): Obj[] {
  const list = Array.isArray(v) ? v : v && typeof v === "object" ? Object.values(v) : [];
  return (list as Obj[]).filter((r) => r && Object.values(r).some((x) => typeof x === "string" && x.trim() !== ""));
}

/** One condition from the builder's simple editor (`<prefix>.field/op/value`), or null. */
function condition(data: Obj, prefix: string) {
  const c = (data[prefix] ?? {}) as Obj;
  const field = String(c.field ?? "").trim();
  const op = String(c.op ?? "").trim();
  if (!field || !op) return null;
  if (op === "filled" || op === "empty") return { field, op };
  const raw = String(c.value ?? "").trim();
  if (op === "in" || op === "not_in") return { field, op, value: raw.split(/[،,]/).map((x) => x.trim()).filter(Boolean) };
  if (op === "gt" || op === "gte" || op === "lt" || op === "lte") return { field, op, value: Number(raw) };
  return { field, op, value: raw === "true" ? true : raw === "false" ? false : raw };
}

/**
 * Answers from an assessment form: `a.<field>[.<instance>]` holds the value and
 * `m.<field>[.<instance>]` the reason for no value. Disabled (hidden) inputs are not submitted.
 */
function answersFrom(fd: FormData, { keepEmpty }: { keepEmpty: boolean }) {
  const data = formToObject(fd, { keepEmpty: true }) as { a?: Obj; m?: Obj };
  const out: { field: string; instance: string; value?: unknown; missing?: string }[] = [];
  const keys = new Set([...Object.keys(data.a ?? {}), ...Object.keys(data.m ?? {})]);
  for (const field of keys) {
    const v = data.a?.[field];
    const m = data.m?.[field];
    const repeated = (x: unknown) => x && typeof x === "object" && !Array.isArray(x);
    const instances = new Set([...(repeated(v) ? Object.keys(v as Obj) : []), ...(repeated(m) ? Object.keys(m as Obj) : [])]);
    const push = (instance: string, value: unknown, missing: unknown) => {
      const list = Array.isArray(value) ? value.filter((x) => x !== "") : value;
      const empty = list === undefined || list === "" || (Array.isArray(list) && list.length === 0);
      if (typeof missing === "string" && missing) out.push({ field, instance, missing });
      else if (!empty || keepEmpty) out.push({ field, instance, value: list ?? "" });
    };
    if (instances.size) for (const inst of instances) push(inst, (v as Obj | undefined)?.[inst], (m as Obj | undefined)?.[inst]);
    else push("", v, m);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Measure catalog
// ---------------------------------------------------------------------------

function measureFrom(fd: FormData) {
  const data = formToObject(fd, { keepEmpty: true });
  return { ...data, options: rows(data.options) };
}

export async function createMeasureAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const { state, result } = await runAction((ctx) => createMeasureDefinition(ctx, measureFrom(fd)));
  if (state?.ok && result) redirect(`/clinical/measures/${result.id}`);
  return state;
}

export async function updateMeasureAction(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const { state } = await runAction((ctx) => updateMeasureDefinition(ctx, id, measureFrom(fd)));
  if (state?.ok) {
    refresh();
    return { ok: true, message: "پیش‌نویس معیار ذخیره شد." };
  }
  return state;
}

export async function measureCommandAction(id: string, command: "adopt" | "publish" | "new-version" | "retire", _prev: ActionState, fd: FormData): Promise<ActionState> {
  if ((command === "publish" || command === "retire") && fd.get("confirm") !== "on") {
    return { ok: false, fieldErrors: { confirm: "برای ادامه، تأیید را علامت بزنید." } };
  }
  const { state, result } = await runAction(async (ctx) => {
    if (command === "adopt") return adoptMeasureDefinition(ctx, id);
    if (command === "new-version") return newScaleVersion(ctx, id);
    if (command === "publish") await publishMeasureDefinition(ctx, id);
    else await retireMeasureDefinition(ctx, id);
    return { id };
  });
  if (state?.ok && result) redirect(`/clinical/measures/${result.id}`);
  return state;
}

// ---------------------------------------------------------------------------
// Form builder
// ---------------------------------------------------------------------------

export async function createTemplateAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const { state, result } = await runAction((ctx) => createTemplate(ctx, formToObject(fd)));
  if (state?.ok && result) redirect(`/form-templates/${result.id}/versions/${result.draftVersionId}`);
  return state;
}

export async function setTemplateStatusAction(id: string, status: "active" | "inactive"): Promise<ActionState> {
  const { state } = await runAction((ctx) => updateTemplate(ctx, id, { status }));
  if (state?.ok) {
    refresh();
    return { ok: true, message: status === "active" ? "فرم فعال شد." : "فرم غیرفعال شد؛ ارزیابی‌های قبلی دست نخوردند." };
  }
  return state;
}

export async function newDraftVersionAction(templateId: string): Promise<ActionState> {
  const { state, result } = await runAction((ctx) => createDraftVersion(ctx, templateId));
  if (state?.ok && result) redirect(`/form-templates/${templateId}/versions/${result.id}`);
  return state;
}

export async function saveSectionsAction(versionId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const data = formToObject(fd, { keepEmpty: true });
  const { state } = await runAction((ctx) => updateSections(ctx, versionId, { sections: rows(data.sections) }));
  if (state?.ok) {
    refresh();
    return { ok: true, message: "بخش‌ها ذخیره شد." };
  }
  return state;
}

export async function saveFieldAction(versionId: string, fieldId: string | null, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const data = formToObject(fd, { keepEmpty: true });
  const required = String(data.required ?? "none");
  const v = (data.validation ?? {}) as Obj;
  const input = {
    fieldKey: data.fieldKey,
    sectionKey: data.sectionKey,
    displayOrder: data.displayOrder || 0,
    dataType: data.dataType,
    labelFa: data.labelFa,
    helpTextFa: data.helpTextFa,
    exampleFa: data.exampleFa,
    unitCode: data.unitCode,
    options: rows(data.options),
    validation: { min: v.min, max: v.max, decimals: v.decimals, maxLength: v.maxLength },
    requiredRule: required === "always" ? true : required === "when" ? condition(data, "req") : null,
    visibilityRule: condition(data, "vis"),
    measureDefinitionId: data.dataType === "measurement" && data.measureDefinitionId ? data.measureDefinitionId : null,
    repeatPer: data.repeatPer || "none",
  };
  const { state } = await runAction((ctx) => upsertField(ctx, versionId, input, fieldId ?? undefined));
  if (state?.ok) {
    refresh();
    return { ok: true, message: fieldId ? "فیلد به‌روز شد." : "فیلد اضافه شد." };
  }
  return state;
}

export async function deleteFieldAction(versionId: string, fieldId: string): Promise<ActionState> {
  const { state } = await runAction((ctx) => deleteField(ctx, versionId, fieldId));
  if (state?.ok) {
    refresh();
    return { ok: true, message: "فیلد حذف شد." };
  }
  return state;
}

export async function publishVersionAction(templateId: string, versionId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  if (fd.get("confirm") !== "on") return { ok: false, fieldErrors: { confirm: "برای انتشار، تأیید را علامت بزنید." } };
  const { state } = await runAction((ctx) => publishVersion(ctx, versionId));
  if (state?.ok) redirect(`/form-templates/${templateId}/versions/${versionId}?published=1`);
  return state;
}

// ---------------------------------------------------------------------------
// Assessments
// ---------------------------------------------------------------------------

export async function createAssessmentAction(episodeId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const { state, result } = await runAction((ctx) => createAssessment(ctx, episodeId, formToObject(fd)));
  if (state?.ok && result) redirect(`/assessments/${result.id}`);
  return state;
}

/** Save the draft; with intent=finalize (and the explicit confirmation) also lock it. */
export async function saveAssessmentAction(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const finalize = fd.get("intent") === "finalize";
  if (finalize && fd.get("confirm") !== "on") {
    return { ok: false, fieldErrors: { confirm: "پیش از نهایی‌سازی، تأیید را علامت بزنید." } };
  }
  const assessedAt = fd.get("assessedAt");
  const { state } = await runAction(async (ctx) => {
    await saveDraft(ctx, id, { answers: answersFrom(fd, { keepEmpty: true }), ...(assessedAt ? { assessedAt: String(assessedAt) } : {}) });
    if (finalize) await finalizeAssessment(ctx, id);
  });
  if (state?.ok) {
    if (finalize) redirect(`/assessments/${id}?finalized=1`);
    refresh();
    return { ok: true, message: "پیش‌نویس ذخیره شد. هر وقت کامل شد، نهایی کنید." };
  }
  return state;
}

export async function amendAssessmentAction(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const { state } = await runAction((ctx) => amendAssessment(ctx, id, { reason: fd.get("reason") ?? "", answers: answersFrom(fd, { keepEmpty: false }) }));
  if (state?.ok) redirect(`/assessments/${id}?amended=1`);
  return state;
}

// ---------------------------------------------------------------------------
// Goals
// ---------------------------------------------------------------------------

export async function createGoalAction(episodeId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const { state } = await runAction((ctx) => createGoal(ctx, episodeId, formToObject(fd)));
  if (state?.ok) {
    refresh();
    return { ok: true, message: "هدف درمان ثبت شد." };
  }
  return state;
}

export async function updateGoalAction(goalId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const { state } = await runAction((ctx) => updateGoal(ctx, goalId, formToObject(fd)));
  if (state?.ok) {
    refresh();
    return { ok: true, message: "هدف به‌روز شد و تغییر در تاریخچه ثبت شد." };
  }
  return state;
}

/** Imports a starter form from the prototype library as a draft, then opens it. */
export async function importStarterAction(starterKey: string): Promise<ActionState> {
  const { state, result } = await runAction((ctx) => importStarterTemplate(ctx, starterKey));
  if (state?.ok && result) redirect(`/form-templates/${result.id}`);
  return state;
}

/** The starter's current content as the next draft version of a form already imported. */
export async function updateFromStarterAction(starterKey: string): Promise<ActionState> {
  const { state, result } = await runAction((ctx) => importStarterTemplate(ctx, starterKey, { update: true }));
  if (state?.ok && result) redirect(`/form-templates/${result.id}`);
  return state;
}
