import { startGuideUpload } from "@/modules/exercises/service";
import { api } from "@/shared/http/api";

/** Starts an upload in pieces: body { name, size, caption? } → { uploadId, chunkSize, received }. */
export const POST = api<{ id: string }>(async ({ ctx, params, body }) => startGuideUpload(ctx, params.id, await body()), { status: 201 });
