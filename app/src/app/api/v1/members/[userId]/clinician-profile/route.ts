import { getMemberProfile } from "@/modules/memberships/service";
import { api } from "@/shared/http/api";

export const GET = api<{ userId: string }>(async ({ ctx, params }) => getMemberProfile(ctx, params.userId));
