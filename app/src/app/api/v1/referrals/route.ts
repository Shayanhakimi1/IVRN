import { createReferral, listReferrals } from "@/modules/referrals/service";
import { api } from "@/shared/http/api";

/** box=inbox (referrals to this center) | sent (referrals this center or this referrer sent). */
export const GET = api(async ({ ctx, query }) => listReferrals(ctx, query));
export const POST = api(async ({ ctx, body }) => createReferral(ctx, await body()), { status: 201 });
