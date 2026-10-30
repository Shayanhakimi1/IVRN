import { downloadExport } from "@/modules/exports/service";
import { api } from "@/shared/http/api";

/**
 * The file itself: only for the person who created it, through their session, until it expires.
 * Each download is audited. Never cached and never shown inline.
 */
export const GET = api<{ id: string }>(async ({ ctx, params }) => {
  const file = await downloadExport(ctx, params.id);
  return new Response(new Uint8Array(file.bytes), {
    headers: {
      "content-type": file.mimeType,
      "content-length": String(file.bytes.byteLength),
      "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
      "cache-control": "no-store, private",
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
    },
  });
});
