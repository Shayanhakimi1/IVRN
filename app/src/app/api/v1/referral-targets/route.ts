import { listReferralTargets } from "@/modules/referrals/service";
import { api } from "@/shared/http/api";

/** Physiotherapy centers that accept referrals, with their active physiotherapists. */
export const GET = api(async ({ ctx }) => listReferralTargets(ctx));
