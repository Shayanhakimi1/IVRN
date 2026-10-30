import { cancelSession, finalizeSession, rescheduleSession } from "@/modules/sessions/service";
import { errors } from "@/shared/errors/app-error";
import { api } from "@/shared/http/api";

/** action: cancel | no-show (body: reason) · finalize · reschedule (body: date, startTime, endTime, therapistId). */
export const POST = api<{ id: string; action: string }>(async ({ ctx, params, body }) => {
  switch (params.action) {
    case "cancel":
      await cancelSession(ctx, params.id, { ...((await body()) as object), kind: "cancelled" });
      return null;
    case "no-show":
      await cancelSession(ctx, params.id, { ...((await body()) as object), kind: "no_show" });
      return null;
    case "finalize":
      await finalizeSession(ctx, params.id);
      return null;
    case "reschedule":
      await rescheduleSession(ctx, params.id, await body());
      return null;
    default:
      throw errors.notFound();
  }
});
