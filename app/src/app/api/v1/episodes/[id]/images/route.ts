import { listEpisodeImages } from "@/modules/referrals/service";
import { api } from "@/shared/http/api";

/** Diagnostic imaging of the episode: read-only here; images are uploaded by the referring surgeon. */
export const GET = api<{ id: string }>(async ({ ctx, params }) => listEpisodeImages(ctx, params.id));
