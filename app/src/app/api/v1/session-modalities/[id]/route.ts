import { deleteModality, updateModality } from "@/modules/sessions/service";
import { api } from "@/shared/http/api";

/** Fill in or correct a service row (عضو هدف، ارزیابی پیشرفت، زمان تمرین، هزینه، پارامترها). */
export const PATCH = api<{ id: string }>(async ({ ctx, params, body }) => {
  await updateModality(ctx, params.id, await body());
  return null;
});

/** Only before the session is finalized. */
export const DELETE = api<{ id: string }>(async ({ ctx, params }) => {
  await deleteModality(ctx, params.id);
  return null;
});
