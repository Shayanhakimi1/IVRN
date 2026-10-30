import { amendAssessment } from "@/modules/assessments/service";
import { api } from "@/shared/http/api";

/** Reasoned correction of a finalized assessment; the original answers are kept. */
export const POST = api<{ id: string }>(async ({ ctx, params, body }) => amendAssessment(ctx, params.id, await body()), { status: 201 });
