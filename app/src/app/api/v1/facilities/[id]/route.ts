import { updateFacility } from "@/modules/organizations/service";
import { api } from "@/shared/http/api";

export const PATCH = api<{ id: string }>(async ({ ctx, params, body }) => {
  await updateFacility(ctx, params.id, await body());
  return null;
});
