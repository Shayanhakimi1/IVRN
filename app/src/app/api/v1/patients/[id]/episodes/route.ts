import { createEpisode, listEpisodes } from "@/modules/episodes/service";
import { api } from "@/shared/http/api";

export const GET = api<{ id: string }>(async ({ ctx, params, query }) =>
  listEpisodes(ctx, { ...query, patientId: params.id }),
);
export const POST = api<{ id: string }>(async ({ ctx, params, body }) => createEpisode(ctx, params.id, await body()), {
  status: 201,
});
