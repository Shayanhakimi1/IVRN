import { appendUploadChunk, cancelUpload, getUploadProgress, UPLOAD_CHUNK_BYTES } from "@/modules/exercises/service";
import { errors } from "@/shared/errors/app-error";
import { api } from "@/shared/http/api";

/** How much the server already has: { received, size }. */
export const GET = api<{ uploadId: string }>(async ({ ctx, params }) => getUploadProgress(ctx, params.uploadId));

/** One piece of the file as the body, at ?offset= → { received }. */
export const PUT = api<{ uploadId: string }>(async ({ ctx, req, params, query }) => {
  const length = Number(req.headers.get("content-length") ?? 0);
  if (length > UPLOAD_CHUNK_BYTES * 2) throw errors.validation([{ field: "file", rule: "chunk" }], "تکه‌ی فایل بیش از حد بزرگ است.");
  const bytes = new Uint8Array(await req.arrayBuffer());
  return appendUploadChunk(ctx, params.uploadId, query.offset, bytes);
});

export const DELETE = api<{ uploadId: string }>(async ({ ctx, params }) => {
  await cancelUpload(ctx, params.uploadId);
  return null;
});
