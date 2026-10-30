import { listGoalRevisions } from "@/modules/goals/service";
import { api } from "@/shared/http/api";

export const GET = api<{ id: string }>(async ({ ctx, params }) => listGoalRevisions(ctx, params.id));
