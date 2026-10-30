import { deleteHomeExercise } from "@/modules/sessions/home-exercises";
import { api } from "@/shared/http/api";

/** Only on the day of registration (legacy rule); later, stop it with a reason. */
export const DELETE = api<{ id: string }>(async ({ ctx, params }) => {
  await deleteHomeExercise(ctx, params.id);
  return null;
});
