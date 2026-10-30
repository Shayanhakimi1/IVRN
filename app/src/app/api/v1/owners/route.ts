import { searchOwners } from "@/modules/patients/service";
import { api } from "@/shared/http/api";

export const GET = api(async ({ ctx, query }) => searchOwners(ctx, query));
