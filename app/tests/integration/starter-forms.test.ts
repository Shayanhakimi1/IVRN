/** Starter forms from the prototype: imported as drafts, measures adopted, publishable once approved. */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createAssessment, finalizeAssessment, getAssessment, saveDraft } from "@/modules/assessments/service";
import type { AuthContext } from "@/modules/auth/context";
import { createEpisode } from "@/modules/episodes/service";
import { listMeasureDefinitions, publishMeasureDefinition } from "@/modules/measures/service";
import { createPatient } from "@/modules/patients/service";
import { getEpisodeProgress } from "@/modules/progress/service";
import { STARTER_TEMPLATES } from "@/modules/templates/starters";
import { createGoal } from "@/modules/goals/service";
import { ensureReadyForms } from "@/modules/templates/ready-forms";
import { getTemplate, importStarterTemplate, listStarterTemplates, listTemplates, publishVersion } from "@/modules/templates/service";
import type { AppError } from "@/shared/errors/app-error";
import { addMember, closeMigrator, contextFor, createOrganization, newEpisodeInput, newPatientInput, resetDb } from "../support/fixtures";

const err = async (p: Promise<unknown>) => (await p.then(() => null).catch((e) => e)) as AppError | null;

let admin: AuthContext;
let clin: AuthContext;

beforeEach(async () => {
  await resetDb();
  const org = await createOrganization();
  admin = await contextFor(org.adminUsername);
  clin = (await addMember(admin, org.organizationId, "clinician")).ctx;
});
afterAll(closeMigrator);

describe("starter forms", () => {
  it("every starter form imports as a valid draft with its measures adopted as drafts", async () => {
    expect((await err(importStarterTemplate(clin, "common")))?.code).toBe("FORBIDDEN");
    for (const s of STARTER_TEMPLATES) {
      const r = await importStarterTemplate(admin, s.key);
      const t = await getTemplate(admin, r.id);
      expect(t.template.nameFa).toBe(s.nameFa);
    }
    expect((await listStarterTemplates(admin)).every((s) => s.imported)).toBe(true);
    expect((await err(importStarterTemplate(admin, "common")))?.code).toBe("CONFLICT");
    expect((await err(importStarterTemplate(admin, "nope")))?.code).toBe("NOT_FOUND");
    // Shared measures were adopted once each (the second form reuses the center's draft).
    const own = (await listMeasureDefinitions(admin)).filter((m) => m.organizationId);
    expect(new Set(own.map((m) => m.measureCode)).size).toBe(own.length);
    expect(own.every((m) => m.status === "draft")).toBe(true);
    // Every level of BCS says what it means (1 = لاغری شدید … 5 = ایده‌آل … 9 = چاقی شدید).
    const bcs = own.find((m) => m.measureCode === "bcs")!;
    expect(bcs.options).toHaveLength(9);
    expect(bcs.options.every((o) => o.definitionFa)).toBe(true);
    expect(bcs.options.find((o) => o.code === "5")?.definitionFa).toMatch(/^ایده‌آل/);
    expect(bcs.definitionFa).toMatch(/۵ ایده‌آل است/);
  });

  it("every starter form publishes once its measures are approved, and each track form carries the common section", async () => {
    for (const s of STARTER_TEMPLATES) await importStarterTemplate(admin, s.key);
    for (const m of (await listMeasureDefinitions(admin)).filter((x) => x.organizationId)) await publishMeasureDefinition(admin, m.id);
    for (const t of (await listTemplates(admin)).filter((x) => x.draft)) await publishVersion(admin, t.draft!.id);
    const published = await listTemplates(admin);
    expect(published.filter((t) => t.latestPublished)).toHaveLength(STARTER_TEMPLATES.length);
    for (const s of STARTER_TEMPLATES) {
      const keys = s.fields.map((f) => f.fieldKey);
      // The approved prototype's common tab and §6 level (a), in every form.
      expect(keys).toEqual(expect.arrayContaining(["diagnosis_group", "assessor", "weight", "bcs", "mcs", "general_status", "rehab_goals", "pain_instrument", "pain_score", "activity_tolerance", "after_activity", "common_notes"]));
    }
    // The previous system's five scales are all in use, the gait-dependent ones per Stance/Walk/Trot.
    const all = STARTER_TEMPLATES.flatMap((s) => s.fields);
    for (const code of ["legacy_lameness", "legacy_limb_use", "legacy_neuro_deficit", "legacy_pain_palpation", "legacy_spinal_reflex"]) {
      expect(all.some((f) => f.measureCode === code)).toBe(true);
    }
    expect(all.find((f) => f.measureCode === "legacy_lameness")?.repeatPer).toBe("gait_context");

    // A starter already imported takes the latest content as the next draft version.
    const ortho = published.find((t) => t.nameFa === "ارزیابی ارتوپدی")!;
    const updated = await importStarterTemplate(admin, "orthopedic", { update: true });
    expect(updated).toMatchObject({ id: ortho.id, versionNumber: 2 });
    expect((await err(importStarterTemplate(admin, "orthopedic", { update: true })))?.code).toBe("BUSINESS_RULE"); // one open draft at a time
  });

  it("every center gets the ready forms installed and published, once (owner's request)", async () => {
    // An admin imported the orthopedic form earlier but never published it: it is refreshed and published.
    await importStarterTemplate(admin, "orthopedic");
    expect(await ensureReadyForms(clin)).toBe(STARTER_TEMPLATES.length); // a therapist's visit is enough
    expect(await ensureReadyForms(clin)).toBe(0); // idempotent
    const list = await listTemplates(admin);
    expect(list.filter((t) => t.latestPublished)).toHaveLength(STARTER_TEMPLATES.length);
    expect(list.filter((t) => t.nameFa === "ارزیابی ارتوپدی")).toHaveLength(1); // not duplicated
    // A therapist can assess an orthopedic episode at once, and set a goal on the new measure.
    const p = await createPatient(clin, newPatientInput());
    const e = await createEpisode(clin, p.id, { ...newEpisodeInput(), primaryTrack: "orthopedics" });
    const ortho = list.find((t) => t.nameFa === "ارزیابی ارتوپدی")!;
    const a = await createAssessment(clin, e.id, { templateId: ortho.id, kind: "initial" });
    await saveDraft(clin, a.id, {
      answers: [
        { field: "ortho_region", value: ["stifle"] },
        { field: "weight_bearing", value: "instrument" },
        { field: "weight_bearing_pct", value: "40" },
        { field: "weight_bearing_method", value: "صفحه‌ی نیرو" },
        { field: "lameness", instance: "walk", value: "2" },
        { field: "pain_instrument", value: "internal_nrs" },
        { field: "pain_score", value: "4" },
      ],
    });
    await finalizeAssessment(clin, a.id);
    const bearing = (await getEpisodeProgress(clin, e.id)).find((m) => m.code === "weight_bearing_pct")!;
    expect(bearing.series[0].points[0].value).toBe(40);
    await createGoal(clin, e.id, { measureDefinitionId: bearing.id, baselineValue: "40", targetValue: "75" });
  });

  it("the combined form asks only for the tracks this assessment covers (AC-03)", async () => {
    const r = await importStarterTemplate(admin, "combined");
    for (const m of (await listMeasureDefinitions(admin)).filter((x) => x.organizationId)) await publishMeasureDefinition(admin, m.id);
    await publishVersion(admin, r.draftVersionId);
    const p = await createPatient(clin, newPatientInput());
    const e = await createEpisode(clin, p.id, { ...newEpisodeInput(), primaryTrack: "combined" });
    const a = await createAssessment(clin, e.id, { templateId: r.id, kind: "initial" });
    await saveDraft(clin, a.id, { answers: [{ field: "primary_track", value: "neurology" }, { field: "tracks", value: ["neurology"] }] });
    // Neurology covered: its required field is missing; orthopedics and weight are not asked for.
    const gaps = ((await err(finalizeAssessment(clin, a.id)))?.details as { field: string }[]).map((d) => d.field);
    expect(gaps).toContain("answers.mobility");
    expect(gaps).not.toContain("answers.ortho_region");
    expect(gaps).not.toContain("answers.weight");
    await saveDraft(clin, a.id, { answers: [{ field: "mobility", value: "assisted" }] });
    await finalizeAssessment(clin, a.id);
  });

  it("the neurology form publishes once its measures are approved, and records per limb", async () => {
    const r = await importStarterTemplate(admin, "neurologic");
    const t = await getTemplate(admin, r.id);
    const blocked = await err(publishVersion(admin, r.draftVersionId)); // measures still drafts
    expect(blocked?.code).toBe("VALIDATION_ERROR");
    expect((blocked?.details as { rule: string }[]).every((d) => d.rule === "measure")).toBe(true);
    const own = (await listMeasureDefinitions(admin)).filter((m) => m.organizationId);
    for (const m of own) await publishMeasureDefinition(admin, m.id);
    await publishVersion(admin, r.draftVersionId);

    const p = await createPatient(clin, newPatientInput());
    const e = await createEpisode(clin, p.id, { ...newEpisodeInput(), primaryTrack: "neurology" });
    const a = await createAssessment(clin, e.id, { templateId: t.template.id, kind: "initial" });
    await saveDraft(clin, a.id, {
      answers: [
        { field: "mobility", value: "assisted" },
        { field: "limb_function", instance: "LH", value: "2" },
        { field: "limb_function", instance: "RH", value: "3" },
        { field: "limb_function", instance: "LF", missing: "not_assessable" },
        { field: "gait_time", value: "14.5" },
      ],
    });
    // Guidance travels with the published form: the field's example and the measure's guide.
    const { snapshot } = await getAssessment(clin, a.id);
    const gaitField = snapshot.fields.find((f) => f.key === "gait_time")!;
    expect(gaitField.exampleFa).toBe("مثلاً ۱۲٫۵");
    expect(gaitField.measure?.definitionFa).toMatch(/مسافت ثابت/);
    expect(snapshot.fields.find((f) => f.key === "limb_function")!.measure!.options.every((o) => o.definitionFa)).toBe(true);
    await finalizeAssessment(clin, a.id);
    const progress = await getEpisodeProgress(clin, e.id);
    const limbs = progress.find((m) => m.code === "limb_neuro_function")!;
    expect(limbs.series.map((s) => s.limb).sort()).toEqual(["LH", "RH"]); // not assessable is not a zero
    expect(progress.find((m) => m.code === "gait_time")!.series[0].points[0].value).toBe(14.5);
  });
});
