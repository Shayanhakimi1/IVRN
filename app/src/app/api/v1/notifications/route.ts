import { countUnread, listNotifications } from "@/modules/notifications/service";
import { api } from "@/shared/http/api";

/** The caller's notifications, newest first (`unread`, `before`, `limit`), with the unread count. */
export const GET = api(async ({ ctx, query }) => ({ ...(await listNotifications(ctx, query)), unread: await countUnread(ctx) }));
