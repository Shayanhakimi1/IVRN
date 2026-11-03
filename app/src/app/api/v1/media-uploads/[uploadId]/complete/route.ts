import { completeGuideUpload } from "@/modules/exercises/service";
import { api } from "@/shared/http/api";

/** All pieces are in: the file is checked and added to its guide → { id, kind }. */
export const POST = api<{ uploadId: string }>(async ({ ctx, params }) => completeGuideUpload(ctx, params.uploadId), { status: 201 });
