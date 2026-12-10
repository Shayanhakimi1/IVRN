import { acceptReferral, cancelReferral, declineReferral, scheduleReferralFollowup } from "@/modules/referrals/service";
import { errors } from "@/shared/errors/app-error";
import { api } from "@/shared/http/api";

/** action: accept (target center) · decline (target, body: reason) · cancel (sender) · followup (target, body: days). */
export const POST = api<{ id: string; action: string }>(async ({ ctx, params, body }) => {
  switch (params.action) {
    case "accept":
      return acceptReferral(ctx, params.id, await body());
    case "decline":
      await declineReferral(ctx, params.id, await body());
      return null;
    case "cancel":
      await cancelReferral(ctx, params.id);
      return null;
    case "followup":
      return scheduleReferralFollowup(ctx, params.id, await body());
    default:
      throw errors.notFound();
  }
});
