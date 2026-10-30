import { listAssessments } from "@/modules/assessments/service";
import { api } from "@/shared/http/api";

export const GET = api(async ({ ctx, query }) => listAssessments(ctx, query));
