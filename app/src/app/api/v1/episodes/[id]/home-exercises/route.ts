import { listHomeExercises, prescribeHomeExercise } from "@/modules/sessions/home-exercises";
import { api } from "@/shared/http/api";

export const GET = api<{ id: string }>(async ({ ctx, params }) => listHomeExercises(ctx, params.id));
export const POST = api<{ id: string }>(async ({ ctx, params, body }) => prescribeHomeExercise(ctx, params.id, await body()), { status: 201 });
