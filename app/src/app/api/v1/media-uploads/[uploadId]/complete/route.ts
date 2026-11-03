import { completeGuideUpload } from "@/modules/exercises/service";
import { api } from "@/shared/http/api";

/** All pieces are in: body { size } (bytes actually sent); the file is checked and added to its guide → { id, kind }. */
export const POST = api<{ uploadId: string }>(async ({ ctx, params, body }) => completeGuideUpload(ctx, params.uploadId, await body()), { status: 201 });
