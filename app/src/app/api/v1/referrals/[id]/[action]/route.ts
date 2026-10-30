import { acceptReferral, cancelReferral, declineReferral } from "@/modules/referrals/service";
import { errors } from "@/shared/errors/app-error";
import { api } from "@/shared/http/api";

/** action: accept (target center) · decline (target, body: reason) · cancel (sender). */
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
    default:
      throw errors.notFound();
  }
});
