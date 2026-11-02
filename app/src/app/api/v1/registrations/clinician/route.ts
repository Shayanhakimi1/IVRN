import { createSession } from "@/modules/auth/service";
import { registerClinician } from "@/modules/memberships/service";
import { getDb } from "@/shared/db/client";
import { api } from "@/shared/http/api";
import { setSessionCookie } from "@/shared/http/request";

export const POST = api(
  async ({ body, meta }) => {
    const result = await registerClinician(await body(), meta);
    const session = await createSession(getDb(), {
      userId: result.userId,
      ip: meta.ip,
      userAgent: meta.userAgent,
      activeOrganizationId: result.ownOrganizationId,
    });
    await setSessionCookie(session.token, session.expiresAt);
    return result;
  },
  { auth: false, status: 201 },
);
