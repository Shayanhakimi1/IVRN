import { createModalityDefinition } from "@/modules/modalities/service";
import { listModalityDefinitions } from "@/modules/sessions/service";
import { api } from "@/shared/http/api";

/** Services the center offers (shared ones it has not hidden, plus its own active ones). */
export const GET = api(async ({ ctx }) => listModalityDefinitions(ctx));
/** A center's own service with its technical parameters. */
export const POST = api(async ({ ctx, body }) => createModalityDefinition(ctx, await body()), { status: 201 });
