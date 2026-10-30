import { finalizeAssessment, getAssessment } from "@/modules/assessments/service";
import { api } from "@/shared/http/api";

export const POST = api<{ id: string }>(async ({ ctx, params }) => {
  await finalizeAssessment(ctx, params.id);
  return getAssessment(ctx, params.id);
});
