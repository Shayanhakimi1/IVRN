import { getMeasureDefinition, updateMeasureDefinition } from "@/modules/measures/service";
import { api } from "@/shared/http/api";

export const GET = api<{ id: string }>(async ({ ctx, params }) => getMeasureDefinition(ctx, params.id));
/** Only an organization's own draft can change; published definitions get a new scale version. */
export const PATCH = api<{ id: string }>(async ({ ctx, params, body }) => {
  await updateMeasureDefinition(ctx, params.id, await body());
  return getMeasureDefinition(ctx, params.id);
});
