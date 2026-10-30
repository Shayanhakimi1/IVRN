import { createAssessment, listAssessments } from "@/modules/assessments/service";
import { api } from "@/shared/http/api";

export const GET = api<{ id: string }>(async ({ ctx, params, query }) => listAssessments(ctx, { ...query, episodeId: params.id }));
export const POST = api<{ id: string }>(async ({ ctx, params, body }) => createAssessment(ctx, params.id, await body()), { status: 201 });
