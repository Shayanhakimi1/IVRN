import { getAssessment, saveDraft } from "@/modules/assessments/service";
import { api } from "@/shared/http/api";

export const GET = api<{ id: string }>(async ({ ctx, params }) => getAssessment(ctx, params.id));
/** Saves answers of a draft; incomplete is allowed. A finalized assessment answers BUSINESS_RULE. */
export const PATCH = api<{ id: string }>(async ({ ctx, params, body }) => {
  await saveDraft(ctx, params.id, await body());
  return getAssessment(ctx, params.id);
});
