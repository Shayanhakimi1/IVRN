import { createExport, listExports } from "@/modules/exports/service";
import { api } from "@/shared/http/api";

/** The caller's own exports in the active center (files expire after 24 hours). */
export const GET = api(async ({ ctx }) => listExports(ctx));
/** kind: patients | episodes | sessions | invoices | research · format: xlsx | csv · from/to: ISO dates. */
export const POST = api(async ({ ctx, body }) => createExport(ctx, await body()), { status: 201 });
