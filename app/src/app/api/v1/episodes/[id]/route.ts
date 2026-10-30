import { getEpisode, updateEpisode } from "@/modules/episodes/service";
import { api } from "@/shared/http/api";

export const GET = api<{ id: string }>(async ({ ctx, params }) => getEpisode(ctx, params.id));
export const PATCH = api<{ id: string }>(async ({ ctx, params, body }) => {
  await updateEpisode(ctx, params.id, await body());
  return getEpisode(ctx, params.id);
});
