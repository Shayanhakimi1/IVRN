import { login } from "@/modules/auth/service";
import { api } from "@/shared/http/api";
import { setSessionCookie } from "@/shared/http/request";

export const POST = api(
  async ({ body, meta }) => {
    const { token, expiresAt, userId } = await login(await body(), meta);
    await setSessionCookie(token, expiresAt);
    return { userId };
  },
  { auth: false },
);
