/**
 * P3: measure catalog, form builder, assessments and goals, against the package's acceptance
 * criteria (rehab_ui_full_package QA_ACCEPTANCE_FA.md AC-03 … AC-13).
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { amendAssessment, createAssessment, finalizeAssessment, getAssessment, listAssessments, saveDraft } from "@/modules/assessments/service";
import type { AuthContext } from "@/modules/auth/context";
import { createEpisode } from "@/modules/episodes/service";
import { createGoal, listGoalRevisions, listGoals, updateGoal } from "@/modules/goals/service";
import {
  adoptMeasureDefinition,
  createMeasureDefinition,
  listMeasureDefinitions,
  newScaleVersion,
  publishMeasureDefinition,
  updateMeasureDefinition,
} from "@/modules/measures/service";
import { createPatient } from "@/modules/patients/service";
import { createDraftVersion, createTemplate, getTemplate, publishVersion, updateTemplate, upsertField } from "@/modules/templates/service";
import { AppError } from "@/shared/errors/app-error";
import { addMember, closeMigrator, contextFor, createOrganization, migratorDb, newEpisodeInput, newPatientInput, resetDb } from "../support/fixtures";

const err = async (p: Promise<unknown>) => (await p.then(() => null).catch((e) => e)) as AppError | null;

let admin: AuthContext;
let clin: AuthContext;
let assistant: AuthContext;
let otherClin: AuthContext;
let episodeId: string;

/** A published org measure from a shared seed (adopt → publish). */
async function published(code: string) {
  const seed = (await listMeasureDefinitions(admin)).find((m) => m.measureCode === code)!;
  const own = await adoptMeasureDefinition(admin, seed.id);
  await publishMeasureDefinition(admin, own.id);
  return own.id;
}

/** Orthopedic form: weight, lameness per gait context, pain present → pain notes required. */
async function orthoForm() {
  const weight = await published("body_weight");
  const lameness = await published("legacy_lameness");
  const t = await createTemplate(admin, { nameFa: "ارزیابی ارتوپدی", trackCode: "orthopedics" });
  await upsertField(admin, t.draftVersionId, { fieldKey: "weight", sectionKey: "general", dataType: "measurement", labelFa: "وزن", measureDefinitionId: weight, requiredRule: true });
  await upsertField(admin, t.draftVersionId, { fieldKey: "lameness", sectionKey: "general", dataType: "measurement", labelFa: "لنگش", measureDefinitionId: lameness, repeatPer: "gait_context" });
  await upsertField(admin, t.draftVersionId, {
    fieldKey: "pain_present",
    sectionKey: "general",
    dataType: "single_select",
    labelFa: "درد دارد؟",
    options: [
      { code: "yes", labelFa: "بله" },
      { code: "no", labelFa: "خیر" },
    ],
    requiredRule: true,
  });
  await upsertField(admin, t.draftVersionId, {
    fieldKey: "pain_notes",
    sectionKey: "general",
    dataType: "text",
    labelFa: "شرح درد",
    visibilityRule: { field: "pain_present", op: "eq", value: "yes" },
    requiredRule: true,
  });
  await upsertField(admin, t.draftVersionId, { fieldKey: "rom_deg", sectionKey: "general", dataType: "number", labelFa: "ROM", unitCode: "deg", validation: { min: 0, max: 180 } });
  await publishVersion(admin, t.draftVersionId);
  return { templateId: t.id, versionId: t.draftVersionId };
}

beforeEach(async () => {
  await resetDb();
  const org = await createOrganization();
  admin = await contextFor(org.adminUsername);
  clin = (await addMember(admin, org.organizationId, "clinician")).ctx;
  assistant = (await addMember(admin, org.organizationId, "assistant")).ctx;
  const other = await createOrganization();
  const otherAdmin = await contextFor(other.adminUsername);
  otherClin = (await addMember(otherAdmin, other.organizationId, "clinician")).ctx;
  const p = await createPatient(clin, newPatientInput());
  episodeId = (await createEpisode(clin, p.id, newEpisodeInput())).id;
});
afterAll(closeMigrator);

describe("measure catalog", () => {
  it("seeds the legacy scales as drafts; an organization adopts, completes and publishes its own copy", async () => {
    const list = await listMeasureDefinitions(admin);
    const lameness = list.find((m) => m.measureCode === "legacy_lameness")!;
    expect(lameness).toMatchObject({ organizationId: null, status: "draft", isInternalScale: true });
    expect(lameness.options[0].labelFa).toContain("No lameness");
    expect((await err(updateMeasureDefinition(admin, lameness.id, { labelFa: "x" })))?.code).toBe("BUSINESS_RULE"); // shared seed is read-only

    const own = await adoptMeasureDefinition(admin, lameness.id);
    await updateMeasureDefinition(admin, own.id, { definitionFa: "متن راهنمای مصوب مسئول بالینی" });
    await publishMeasureDefinition(admin, own.id);
    expect((await err(updateMeasureDefinition(admin, own.id, { labelFa: "تغییر" })))?.code).toBe("BUSINESS_RULE");
    // Even direct SQL cannot change a published definition.
    await expect(migratorDb().query(`update clinical_measure_definitions set label_fa = 'x' where id = $1`, [own.id])).rejects.toThrow(/published/);
    const v2 = await newScaleVersion(admin, own.id);
    expect(v2.id).not.toBe(own.id);
    // The catalog now shows the organization's versions instead of the shared seed.
    expect((await listMeasureDefinitions(admin)).filter((m) => m.measureCode === "legacy_lameness").every((m) => m.organizationId)).toBe(true);
  });

  it("rejects a numeric measure without a unit, and clinicians cannot manage the catalog", async () => {
    const e = await err(createMeasureDefinition(admin, { measureCode: "thigh_girth", labelFa: "دور ران", dataType: "numeric", directionOfBetterment: "higher" }));
    expect(e?.code).toBe("VALIDATION_ERROR");
    expect(JSON.stringify(e?.details)).toContain("unitCode");
    expect((await err(createMeasureDefinition(clin, { measureCode: "x1", labelFa: "x", dataType: "numeric", unitCode: "cm", directionOfBetterment: "higher" })))?.code).toBe("FORBIDDEN");
  });
});

describe("form builder (AC-11)", () => {
  it("will not publish while a linked measure is still a draft", async () => {
    const seed = (await listMeasureDefinitions(admin)).find((m) => m.measureCode === "bcs")!;
    const own = await adoptMeasureDefinition(admin, seed.id);
    const t = await createTemplate(admin, { nameFa: "مدیریت وزن", trackCode: "weight_management" });
    await upsertField(admin, t.draftVersionId, { fieldKey: "bcs", sectionKey: "general", dataType: "measurement", labelFa: "BCS", measureDefinitionId: own.id });
    const e = await err(publishVersion(admin, t.draftVersionId));
    expect(e?.code).toBe("VALIDATION_ERROR");
    expect(e?.message).toContain("آماده");
  });

  it("freezes the published version; a new draft copies its fields; deactivation stops new assessments only", async () => {
    const f = await orthoForm();
    expect((await err(upsertField(admin, f.versionId, { fieldKey: "extra", sectionKey: "general", dataType: "text", labelFa: "x" })))?.code).toBe("BUSINESS_RULE");
    await expect(migratorDb().query(`delete from assessment_fields where template_version_id = $1`, [f.versionId])).rejects.toThrow(/published/);

    const a = await createAssessment(clin, episodeId, { templateId: f.templateId, kind: "initial" });
    const draft = await createDraftVersion(admin, f.templateId);
    await upsertField(admin, draft.id, { fieldKey: "extra", sectionKey: "general", dataType: "text", labelFa: "یادداشت" });
    await publishVersion(admin, draft.id);
    const { versions } = await getTemplate(admin, f.templateId);
    expect(versions.map((v) => [v.versionNumber, v.fieldCount])).toEqual([
      [2, 6],
      [1, 5],
    ]);
    // The earlier assessment still points at version 1.
    expect((await getAssessment(clin, a.id)).versionNumber).toBe(1);

    await updateTemplate(admin, f.templateId, { status: "inactive" });
    expect((await err(createAssessment(clin, episodeId, { templateId: f.templateId, kind: "progress" })))?.code).toBe("BUSINESS_RULE");
    expect((await getAssessment(clin, a.id)).snapshot.fields).toHaveLength(5);
  });

  it("rejects rules that point at unknown or later fields", async () => {
    const t = await createTemplate(admin, { nameFa: "مشترک", trackCode: "common" });
    await upsertField(admin, t.draftVersionId, { fieldKey: "first", sectionKey: "general", dataType: "text", labelFa: "اول", visibilityRule: { field: "second", op: "filled" } });
    await upsertField(admin, t.draftVersionId, { fieldKey: "second", sectionKey: "general", dataType: "text", labelFa: "دوم" });
    expect((await err(publishVersion(admin, t.draftVersionId)))?.code).toBe("VALIDATION_ERROR");
  });
});

describe("assessments (AC-03, AC-04, AC-05, AC-10)", () => {
  it("drafts save incomplete; zero and the three kinds of missing stay distinct; finalize checks visible required fields", async () => {
    const f = await orthoForm();
    expect((await err(createAssessment(clin, episodeId, { templateId: (await createTemplate(admin, { nameFa: "نورو", trackCode: "neurology" })).id, kind: "initial" })))?.code).toBe("BUSINESS_RULE");
    const a = await createAssessment(clin, episodeId, { templateId: f.templateId, kind: "initial" });

    await saveDraft(clin, a.id, { answers: [{ field: "rom_deg", value: "0" }] }); // a real zero
    expect((await err(saveDraft(clin, a.id, { answers: [{ field: "rom_deg", value: "200" }] })))?.code).toBe("VALIDATION_ERROR");
    expect((await err(saveDraft(clin, a.id, { answers: [{ field: "lameness", instance: "LF", value: "1" }] })))?.code).toBe("VALIDATION_ERROR"); // not a gait context

    const gaps = await err(finalizeAssessment(clin, a.id));
    expect(gaps?.code).toBe("VALIDATION_ERROR");
    const fields = (gaps?.details as { field: string }[]).map((d) => d.field);
    expect(fields).toEqual(expect.arrayContaining(["answers.weight", "answers.pain_present"]));
    expect(fields).not.toContain("answers.pain_notes"); // hidden until pain is "yes"

    await saveDraft(clin, a.id, {
      answers: [
        { field: "weight", value: "24.5" },
        { field: "pain_present", value: "yes" },
        { field: "lameness", instance: "stance", value: "2" },
        { field: "lameness", instance: "walk", missing: "not_assessable" },
        { field: "lameness", instance: "trot", missing: "not_assessed" },
      ],
    });
    expect(((await err(finalizeAssessment(clin, a.id)))?.details as { field: string }[]).map((d) => d.field)).toEqual(["answers.pain_notes"]);
    await saveDraft(clin, a.id, { answers: [{ field: "pain_notes", value: "درد در لمس زانو" }] });

    // An assistant may record but not finalize.
    expect((await err(finalizeAssessment(assistant, a.id)))?.code).toBe("FORBIDDEN");
    await finalizeAssessment(clin, a.id);

    const view = await getAssessment(clin, a.id);
    const byKey = (k: string, inst = "") => view.answers.find((x) => x.fieldId === view.snapshot.fields.find((f) => f.key === k)!.id && x.instanceKey === inst);
    expect(byKey("rom_deg")).toMatchObject({ value: 0, missingReason: null });
    expect(byKey("lameness", "walk")).toMatchObject({ value: undefined, missingReason: "not_assessable" });
    expect(byKey("lameness", "trot")?.missingReason).toBe("not_assessed");
    expect(byKey("weight")?.value).toBe(24.5);

    // Measurement answers became clinical measurements with unit and gait context.
    const { rows } = await migratorDb().query(
      `select d.measure_code, m.value_numeric::float as v, m.value_code, m.unit_code, m.context_code from clinical_measurements m join clinical_measure_definitions d on d.id = m.measure_definition_id where m.assessment_id = $1 order by d.measure_code`,
      [a.id],
    );
    expect(rows).toEqual([
      { measure_code: "body_weight", v: 24.5, value_code: null, unit_code: "kg", context_code: null },
      { measure_code: "legacy_lameness", v: 2, value_code: "2", unit_code: "score", context_code: "stance" },
    ]);
  });

  it("a finalized assessment is read-only; an amendment needs a reason and keeps the original", async () => {
    const f = await orthoForm();
    const a = await createAssessment(clin, episodeId, { templateId: f.templateId, kind: "initial" });
    await saveDraft(clin, a.id, { answers: [{ field: "weight", value: "24.5" }, { field: "pain_present", value: "no" }] });
    await finalizeAssessment(clin, a.id);

    expect((await err(saveDraft(clin, a.id, { answers: [{ field: "weight", value: "25" }] })))?.code).toBe("BUSINESS_RULE");
    await expect(migratorDb().query(`update assessments set kind = 'progress' where id = $1`, [a.id])).rejects.toThrow(/finalized/);
    await expect(migratorDb().query(`delete from assessment_answers where assessment_id = $1`, [a.id])).rejects.toThrow(/cannot be deleted/);

    expect((await err(amendAssessment(clin, a.id, { reason: "", answers: [{ field: "weight", value: "25.1" }] })))?.code).toBe("VALIDATION_ERROR");
    expect((await err(amendAssessment(assistant, a.id, { reason: "خطای ترازو", answers: [{ field: "weight", value: "25.1" }] })))?.code).toBe("FORBIDDEN");
    // Switching pain to "yes" makes its notes required in the same amendment.
    expect((await err(amendAssessment(clin, a.id, { reason: "اصلاح معاینه", answers: [{ field: "pain_present", value: "yes" }] })))?.code).toBe("VALIDATION_ERROR");

    await amendAssessment(clin, a.id, { reason: "ترازو کالیبره نبود", answers: [{ field: "weight", value: "25.1" }] });
    const view = await getAssessment(clin, a.id);
    expect(view.amendments).toHaveLength(1);
    expect(view.amendments[0]).toMatchObject({ reason: "ترازو کالیبره نبود" });
    expect(view.amendments[0].changes[0].before?.value).toBe(24.5);
    expect(view.amendments[0].changes[0].after.value).toBe(25.1);
    const { rows } = await migratorDb().query(
      `select value_numeric::float as v, superseded_at is not null as old from clinical_measurements where assessment_id = $1 order by created_at`,
      [a.id],
    );
    expect(rows).toEqual([
      { v: 24.5, old: true },
      { v: 25.1, old: false },
    ]);
    const { rows: audit } = await migratorDb().query(`select reason from audit_logs where action = 'assessment.amend' and entity_id = $1`, [a.id]);
    expect(audit[0].reason).toBe("ترازو کالیبره نبود");
  });

  it("another organization cannot see or touch the assessment (AC-12)", async () => {
    const f = await orthoForm();
    const a = await createAssessment(clin, episodeId, { templateId: f.templateId, kind: "initial" });
    expect((await err(getAssessment(otherClin, a.id)))?.code).toBe("NOT_FOUND");
    expect((await err(saveDraft(otherClin, a.id, { answers: [] })))?.code).toBe("NOT_FOUND");
    expect((await err(createAssessment(otherClin, episodeId, { templateId: f.templateId, kind: "initial" })))?.code).toBe("NOT_FOUND");
    expect((await listAssessments(otherClin)).items).toHaveLength(0);
    expect((await listAssessments(clin, { episodeId })).items).toHaveLength(1);
  });
});

describe("goals (AC-07)", () => {
  it("needs the measure's own unit and a consistent direction; changes keep a reason; latest value is shown", async () => {
    const f = await orthoForm();
    const weight = (await listMeasureDefinitions(admin, { status: "published" })).find((m) => m.measureCode === "body_weight")!;
    expect((await err(createGoal(clin, episodeId, { measureDefinitionId: weight.id, targetValue: "22", targetUnit: "lb", vetApproved: "on" })))?.code).toBe("VALIDATION_ERROR");
    // §6.4: a weight goal only with the veterinarian's approval.
    expect((await err(createGoal(clin, episodeId, { measureDefinitionId: weight.id, targetValue: "22" })))?.details).toEqual([expect.objectContaining({ field: "vetApproved" })]);
    await createGoal(clin, episodeId, { measureDefinitionId: weight.id, targetValue: "22", vetApproved: "on", direction: "lower" });
    const lameness = (await listMeasureDefinitions(admin, { status: "published" })).find((m) => m.measureCode === "legacy_lameness")!;
    expect((await err(createGoal(clin, episodeId, { measureDefinitionId: lameness.id, baselineValue: "1", targetValue: "3" })))?.code).toBe("VALIDATION_ERROR"); // lower is better
    expect((await err(createGoal(clin, episodeId, { measureDefinitionId: lameness.id, targetValue: "2.5" })))?.code).toBe("VALIDATION_ERROR"); // not a level

    const g = await createGoal(clin, episodeId, { measureDefinitionId: lameness.id, contextCode: "stance", baselineValue: "3", targetValue: "1", dueDate: "2026-12-01" });
    const a = await createAssessment(clin, episodeId, { templateId: f.templateId, kind: "progress" });
    await saveDraft(clin, a.id, { answers: [{ field: "weight", value: "24" }, { field: "pain_present", value: "no" }, { field: "lameness", instance: "stance", value: "2" }] });
    await finalizeAssessment(clin, a.id);
    const [goal] = await listGoals(clin, { episodeId });
    expect(goal).toMatchObject({ targetValue: 1, targetUnit: "score", direction: "lower", status: "open" });
    expect(goal.latest?.value).toBe(2);

    expect((await err(updateGoal(clin, g.id, { reason: "", status: "achieved", outcomeValue: "1" })))?.code).toBe("VALIDATION_ERROR");
    expect((await err(updateGoal(clin, g.id, { reason: "ارزیابی پایانی", status: "achieved" })))?.code).toBe("VALIDATION_ERROR"); // outcome required
    await updateGoal(clin, g.id, { reason: "ارزیابی پایانی", status: "achieved", outcomeValue: "1" });
    const [rev] = await listGoalRevisions(clin, g.id);
    expect(rev.reason).toBe("ارزیابی پایانی");
    expect(rev.changes.status).toEqual({ from: "open", to: "achieved" });
    expect((await err(createGoal(assistant, episodeId, { measureDefinitionId: lameness.id, targetValue: "1" })))?.code).toBe("FORBIDDEN");
  });
});
