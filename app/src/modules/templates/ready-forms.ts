import "server-only";
import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { auditFromCtx, recordAudit } from "@/modules/audit/service";
import { requireOrg, type AuthContext } from "@/modules/auth/context";
import { publishMeasureDefinition } from "@/modules/measures/service";
import { getDb } from "@/shared/db/client";
import { assessmentFields, assessmentTemplates, assessmentTemplateVersions, clinicalMeasureDefinitions } from "@/shared/db/schema";
import { importStarterTemplate, publishVersion } from "./service";
import { STARTER_TEMPLATES } from "./starters";

/**
 * Every center has the ready assessment forms (requirements §6: common, orthopedics, neurology,
 * weight management, osteoarthritis follow-up, combined) installed and published, so a therapist
 * can assess on any track from day one (owner's request, 2 آبان 1405).
 *
 * A form the center already has with a published version is left alone (the center manages it
 * through new versions, or deactivates it). A form imported but never published gets the current
 * content in its open draft and is published. Runs on the first visit that needs it; idempotent.
 */
export async function ensureReadyForms(ctx: AuthContext): Promise<number> {
  const c = requireOrg(ctx);
  const db = getDb();
  const names = STARTER_TEMPLATES.map((s) => s.nameFa);
  const templates = await db
    .select({ id: assessmentTemplates.id, nameFa: assessmentTemplates.nameFa })
    .from(assessmentTemplates)
    .where(and(eq(assessmentTemplates.organizationId, c.organizationId), inArray(assessmentTemplates.nameFa, names)));
  const published = new Set(
    templates.length
      ? (
          await db
            .select({ templateId: assessmentTemplateVersions.templateId })
            .from(assessmentTemplateVersions)
            .where(and(inArray(assessmentTemplateVersions.templateId, templates.map((t) => t.id)), eq(assessmentTemplateVersions.status, "published")))
        ).map((r) => r.templateId)
      : [],
  );
  const missing = STARTER_TEMPLATES.filter((s) => {
    const t = templates.find((x) => x.nameFa === s.nameFa);
    return !t || !published.has(t.id);
  });
  if (missing.length === 0) return 0;

  // A system step on the center's behalf: the viewer need not manage forms themselves; the audit
  // trail names them and marks the step as automatic.
  const sys: AuthContext = { ...c, permissions: new Set([...c.permissions, "template.manage", "template.publish"]) };
  let installed = 0;
  for (const s of missing) {
    const exists = templates.some((t) => t.nameFa === s.nameFa);
    const { id, draftVersionId } = await importStarterTemplate(sys, s.key, exists ? { update: true, replaceDraft: true } : {});
    // The center's draft measures this version uses are published first (a form cannot reference drafts).
    const measures = await db
      .selectDistinct({ id: clinicalMeasureDefinitions.id })
      .from(assessmentFields)
      .innerJoin(clinicalMeasureDefinitions, eq(clinicalMeasureDefinitions.id, assessmentFields.measureDefinitionId))
      .where(
        and(
          eq(assessmentFields.templateVersionId, draftVersionId),
          isNotNull(assessmentFields.measureDefinitionId),
          eq(clinicalMeasureDefinitions.organizationId, c.organizationId),
          eq(clinicalMeasureDefinitions.status, "draft"),
        ),
      );
    for (const m of measures) await publishMeasureDefinition(sys, m.id);
    await publishVersion(sys, draftVersionId);
    await recordAudit(db, { ...auditFromCtx(c), action: "template.auto_install", entityType: "assessment_template", entityId: id, metadata: { starter: s.key } });
    installed++;
  }
  return installed;
}
