import { getVersion, updateSections } from "@/modules/templates/service";
import { api } from "@/shared/http/api";

export const GET = api<{ id: string }>(async ({ ctx, params }) => getVersion(ctx, params.id));
/** Sections of a draft; a published version answers 409/422. */
export const PATCH = api<{ id: string }>(async ({ ctx, params, body }) => {
  await updateSections(ctx, params.id, await body());
  return getVersion(ctx, params.id);
});
