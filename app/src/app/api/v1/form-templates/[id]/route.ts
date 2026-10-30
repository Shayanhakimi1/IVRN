import { getTemplate, updateTemplate } from "@/modules/templates/service";
import { api } from "@/shared/http/api";

export const GET = api<{ id: string }>(async ({ ctx, params }) => getTemplate(ctx, params.id));
/** Name, description, or status (inactive stops new assessments; history is untouched). */
export const PATCH = api<{ id: string }>(async ({ ctx, params, body }) => {
  await updateTemplate(ctx, params.id, await body());
  return getTemplate(ctx, params.id);
});
