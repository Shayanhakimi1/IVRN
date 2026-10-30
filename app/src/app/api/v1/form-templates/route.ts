import { createTemplate, listTemplates } from "@/modules/templates/service";
import { api } from "@/shared/http/api";

export const GET = api(async ({ ctx, query }) => listTemplates(ctx, query));
export const POST = api(async ({ ctx, body }) => createTemplate(ctx, await body()), { status: 201 });
