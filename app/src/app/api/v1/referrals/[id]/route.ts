import { getReferral } from "@/modules/referrals/service";
import { api } from "@/shared/http/api";

export const GET = api<{ id: string }>(async ({ ctx, params }) => getReferral(ctx, params.id));
