import { updateModalityDefinition } from "@/modules/modalities/service";
import { api } from "@/shared/http/api";

/** Edits a center service; new parameters on a used service create a new version (returned id). */
export const PUT = api<{ id: string }>(async ({ ctx, params, body }) => updateModalityDefinition(ctx, params.id, await body()));
