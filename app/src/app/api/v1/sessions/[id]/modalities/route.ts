import { addModality } from "@/modules/sessions/service";
import { api } from "@/shared/http/api";

export const POST = api<{ id: string }>(async ({ ctx, params, body }) => addModality(ctx, params.id, await body()), { status: 201 });
