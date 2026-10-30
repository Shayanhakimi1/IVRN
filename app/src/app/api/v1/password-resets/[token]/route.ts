import { describeResetLink, resetPasswordWithToken } from "@/modules/auth/passwords";
import { errors } from "@/shared/errors/app-error";
import { api } from "@/shared/http/api";

/** Whose password the link resets (404 when the link is expired or used). */
export const GET = api<{ token: string }, false>(
  async ({ params }) => {
    const target = await describeResetLink(params.token);
    if (!target) throw errors.notFound();
    return target;
  },
  { auth: false },
);

export const POST = api<{ token: string }, false>(
  async ({ params, body, meta }) => resetPasswordWithToken(params.token, await body(), meta),
  { auth: false },
);
