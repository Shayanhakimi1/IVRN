import { createGoal, listGoals } from "@/modules/goals/service";
import { api } from "@/shared/http/api";

export const GET = api<{ id: string }>(async ({ ctx, params }) => listGoals(ctx, { episodeId: params.id }));
export const POST = api<{ id: string }>(async ({ ctx, params, body }) => createGoal(ctx, params.id, await body()), { status: 201 });
