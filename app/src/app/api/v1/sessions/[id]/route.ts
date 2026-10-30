import { getSession, recordSession } from "@/modules/sessions/service";
import { api } from "@/shared/http/api";

export const GET = api<{ id: string }>(async ({ ctx, params }) => getSession(ctx, params.id));

/** Record what happened (notes, tolerance, actual times, completion). Finalized sessions need `amendReason`. */
export const PATCH = api<{ id: string }>(async ({ ctx, params, body }) => {
  await recordSession(ctx, params.id, await body());
  return getSession(ctx, params.id);
});
