import { listMemberships } from "@/modules/memberships/service";
import { api } from "@/shared/http/api";

export const GET = api(async ({ ctx, query }) => listMemberships(ctx, query.status));
