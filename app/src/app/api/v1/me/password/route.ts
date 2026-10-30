import { changePassword } from "@/modules/auth/passwords";
import { api } from "@/shared/http/api";

export const POST = api(async ({ ctx, body }) => {
  await changePassword(ctx, await body());
  return null;
});
