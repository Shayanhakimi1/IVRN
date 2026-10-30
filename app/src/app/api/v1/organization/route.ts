import { getCurrentOrganization, updateCurrentOrganization } from "@/modules/organizations/service";
import { api } from "@/shared/http/api";

export const GET = api(async ({ ctx }) => getCurrentOrganization(ctx));
export const PATCH = api(async ({ ctx, body }) => {
  await updateCurrentOrganization(ctx, await body());
  return getCurrentOrganization(ctx);
});
