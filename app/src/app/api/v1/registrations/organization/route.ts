import { createSession } from "@/modules/auth/service";
import { registerOrganization } from "@/modules/organizations/service";
import { getDb } from "@/shared/db/client";
import { api } from "@/shared/http/api";
import { setSessionCookie } from "@/shared/http/request";

export const POST = api(
  async ({ body, meta }) => {
    const result = await registerOrganization(await body(), meta);
    // Signed in right away; the pending organization grants no access until it is approved.
    const session = await createSession(getDb(), {
      userId: result.userId,
      ip: meta.ip,
      userAgent: meta.userAgent,
      activeOrganizationId: null,
    });
    await setSessionCookie(session.token, session.expiresAt);
    return result;
  },
  { auth: false, status: 201 },
);
