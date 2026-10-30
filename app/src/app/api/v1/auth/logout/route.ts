import { recordAudit } from "@/modules/audit/service";
import { revokeSession } from "@/modules/auth/service";
import { getDb } from "@/shared/db/client";
import { api } from "@/shared/http/api";
import { clearSessionCookie, getSessionToken } from "@/shared/http/request";

export const POST = api(
  async ({ ctx, meta }) => {
    await revokeSession(await getSessionToken());
    await clearSessionCookie();
    if (ctx) {
      await recordAudit(getDb(), {
        action: "auth.logout",
        actorUserId: ctx.userId,
        organizationId: ctx.organizationId,
        requestId: meta.requestId,
        ip: meta.ip,
      });
    }
    return null;
  },
  { auth: false },
);
