import { listGoals } from "@/modules/goals/service";
import { api } from "@/shared/http/api";

export const GET = api(async ({ ctx, query }) => listGoals(ctx, query));
