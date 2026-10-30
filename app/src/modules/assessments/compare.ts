import "server-only";
import { eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { requireOrg, type AuthContext } from "@/modules/auth/context";
import { getDb } from "@/shared/db/client";
import { assessments, assessmentTemplateVersions } from "@/shared/db/schema";
import type { SnapshotField } from "@/shared/db/schema/assessments";
import { parseInput } from "@/shared/validation/text";
import { getAssessment, listAssessments, type AnswerView } from "./service";

// «مقایسه‌ی ارزیابی‌ها»: every field of a form — not only those tied to a measure — side by side
// for two finalized assessments of the episode (by default the first and the latest of the same
// form), so the change in each finding is visible. Fields are matched by their key, so two
// versions of the same form compare too.

export const instancesOf = (f: SnapshotField) => (f.repeatPer === "limb" ? ["LF", "RF", "LH", "RH"] : f.repeatPer === "gait_context" ? ["stance", "walk", "trot"] : [""]);

export type CompareRow = {
  sectionLabel: string;
  key: string;
  instance: string;
  field: SnapshotField;
  fromField: SnapshotField | null;
  from: AnswerView | null;
  to: AnswerView | null;
  change: "same" | "changed" | "added" | "removed";
  /** Numeric difference (later − earlier) when both are numbers. */
  delta: number | null;
};

const sameAnswer = (a: AnswerView | null, b: AnswerView | null) => JSON.stringify([a?.value ?? null, a?.missingReason ?? null]) === JSON.stringify([b?.value ?? null, b?.missingReason ?? null]);
const hasValue = (a: AnswerView | null | undefined) => Boolean(a && (a.missingReason || (a.value !== undefined && a.value !== null && a.value !== "")));

export async function compareAssessments(ctx: AuthContext, episodeId: string, raw?: unknown) {
  const c = requireOrg(ctx, "episode.read");
  const eid = parseInput(z.uuid(), episodeId);
  const input = parseInput(z.object({ from: z.uuid().optional().catch(undefined), to: z.uuid().optional().catch(undefined) }), raw ?? {});
  const { items } = await listAssessments(c, { episodeId: eid, status: "finalized", limit: 100 });
  const list = [...items].sort((a, b) => a.assessedAt.getTime() - b.assessedAt.getTime());
  if (list.length < 2) return { list, from: null, to: null, rows: [] as CompareRow[], changed: 0 };

  const templates = new Map(
    (
      await getDb()
        .select({ id: assessments.id, templateId: assessmentTemplateVersions.templateId })
        .from(assessments)
        .innerJoin(assessmentTemplateVersions, eq(assessmentTemplateVersions.id, assessments.templateVersionId))
        .where(inArray(assessments.id, list.map((a) => a.id)))
    ).map((r) => [r.id, r.templateId]),
  );
  const toItem = list.find((a) => a.id === input.to) ?? list[list.length - 1];
  const fromItem =
    list.find((a) => a.id === input.from && a.id !== toItem.id) ??
    list.find((a) => a.id !== toItem.id && templates.get(a.id) === templates.get(toItem.id)) ??
    list.find((a) => a.id !== toItem.id)!;
  const [earlier, later] = fromItem.assessedAt <= toItem.assessedAt ? [fromItem, toItem] : [toItem, fromItem];
  const [A, B] = await Promise.all([getAssessment(c, earlier.id), getAssessment(c, later.id)]);

  const find = (answers: AnswerView[], f: SnapshotField | null, inst: string) => (f ? (answers.find((a) => a.fieldId === f.id && a.instanceKey === inst) ?? null) : null);
  const rows: CompareRow[] = [];
  const seen = new Set<string>();
  const push = (f: SnapshotField, sectionLabel: string, other: SnapshotField | null, laterSide: boolean) => {
    for (const inst of instancesOf(f)) {
      const id = `${f.key}|${inst}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const fromField = laterSide ? other : f;
      const toField = laterSide ? f : other;
      const from = find(A.answers, fromField, inst);
      const to = find(B.answers, toField, inst);
      if (!hasValue(from) && !hasValue(to)) continue;
      const change = !hasValue(from) ? "added" : !hasValue(to) ? "removed" : sameAnswer(from, to) ? "same" : "changed";
      const delta = typeof from?.value === "number" && typeof to?.value === "number" ? Math.round((to.value - from.value) * 1e4) / 1e4 : null;
      rows.push({ sectionLabel, key: f.key, instance: inst, field: toField ?? f, fromField, from, to, change, delta });
    }
  };
  for (const s of B.snapshot.sections) {
    for (const f of B.snapshot.fields.filter((x) => x.section === s.key).sort((a, b) => a.order - b.order)) {
      push(f, s.labelFa, A.snapshot.fields.find((x) => x.key === f.key) ?? null, true);
    }
  }
  // Fields only in the earlier form version.
  for (const f of A.snapshot.fields) push(f, A.snapshot.sections.find((s) => s.key === f.section)?.labelFa ?? "", null, false);

  return {
    list,
    from: { ...earlier, nameFa: A.snapshot.nameFa },
    to: { ...later, nameFa: B.snapshot.nameFa },
    rows,
    changed: rows.filter((r) => r.change !== "same").length,
  };
}
