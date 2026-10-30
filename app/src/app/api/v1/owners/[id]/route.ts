import { getOwner, updateOwner } from "@/modules/patients/service";
import { api } from "@/shared/http/api";

export const GET = api<{ id: string }>(async ({ ctx, params }) => getOwner(ctx, params.id));
export const PATCH = api<{ id: string }>(async ({ ctx, params, body }) => {
  await updateOwner(ctx, params.id, await body());
  return getOwner(ctx, params.id);
});
