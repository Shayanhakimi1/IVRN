import { stopHomeExercise } from "@/modules/sessions/home-exercises";
import { api } from "@/shared/http/api";

export const POST = api<{ id: string }>(async ({ ctx, params, body }) => {
  await stopHomeExercise(ctx, params.id, await body());
  return null;
});
