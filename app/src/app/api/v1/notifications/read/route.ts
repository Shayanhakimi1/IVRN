import { markRead } from "@/modules/notifications/service";
import { api } from "@/shared/http/api";

/** body: { ids?: uuid[] } — omit ids to mark everything read. */
export const POST = api(async ({ ctx, body }) => {
  await markRead(ctx, await body());
  return null;
});
