import { deleteMyDocument } from "@/modules/files/service";
import { api } from "@/shared/http/api";

export const DELETE = api<{ id: string }>(async ({ ctx, params }) => {
  await deleteMyDocument(ctx, params.id);
  return null;
});
