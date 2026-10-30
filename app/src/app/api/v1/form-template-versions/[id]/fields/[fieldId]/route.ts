import { deleteField, upsertField } from "@/modules/templates/service";
import { api } from "@/shared/http/api";

export const PATCH = api<{ id: string; fieldId: string }>(async ({ ctx, params, body }) => upsertField(ctx, params.id, await body(), params.fieldId));
export const DELETE = api<{ id: string; fieldId: string }>(async ({ ctx, params }) => {
  await deleteField(ctx, params.id, params.fieldId);
  return null;
});
