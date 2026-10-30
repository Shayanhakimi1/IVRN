import { upsertField } from "@/modules/templates/service";
import { api } from "@/shared/http/api";

export const POST = api<{ id: string }>(async ({ ctx, params, body }) => upsertField(ctx, params.id, await body()), { status: 201 });
