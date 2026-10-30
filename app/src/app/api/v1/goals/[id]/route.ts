import { listGoalRevisions, updateGoal } from "@/modules/goals/service";
import { api } from "@/shared/http/api";

/** Changes need a reason; each one is kept as a revision. */
export const PATCH = api<{ id: string }>(async ({ ctx, params, body }) => {
  await updateGoal(ctx, params.id, await body());
  return listGoalRevisions(ctx, params.id);
});
