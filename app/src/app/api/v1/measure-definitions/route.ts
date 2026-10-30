import { createMeasureDefinition, listMeasureDefinitions } from "@/modules/measures/service";
import { api } from "@/shared/http/api";

/** Measure catalog: the organization's definitions plus shared seeds not adopted yet. */
export const GET = api(async ({ ctx, query }) => listMeasureDefinitions(ctx, query));
export const POST = api(async ({ ctx, body }) => createMeasureDefinition(ctx, await body()), { status: 201 });
