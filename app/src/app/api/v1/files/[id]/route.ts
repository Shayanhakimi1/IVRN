import type { NextRequest } from "next/server";
import { recordAudit } from "@/modules/audit/service";
import { loadFileForDownload } from "@/modules/files/service";
import { getDb } from "@/shared/db/client";
import { getRequestMeta } from "@/shared/http/request";
import { logger } from "@/shared/logging/logger";
import { readBytes, readRange } from "@/shared/storage/local";
import { verifyFileUrl } from "@/shared/storage/signed-url";

const notFound = () => new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });
/** Largest piece of a video sent for an open-ended range («bytes=N-»). */
const RANGE_CHUNK = 2 * 1024 * 1024;

/**
 * Serves a private file through a time-limited signed link. The link was issued only
 * after a permission check; without a valid, unexpired signature the file does not exist.
 */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/v1/files/[id]">) {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return notFound();
  const claims = verifyFileUrl(id, req.nextUrl.searchParams);
  if (!claims) return notFound();
  const file = await loadFileForDownload(id);
  if (!file) return notFound();

  // Videos are played in pieces (and must be, for Safari): answer a byte range with 206.
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? "");
  if (range && file.mimeType.startsWith("video/")) {
    const size = file.sizeBytes;
    let start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2] || 0));
    let end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : Math.min(start + RANGE_CHUNK - 1, size - 1);
    if (!range[1]) end = size - 1;
    if (start >= size || start > end) {
      return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}`, "cache-control": "no-store" } });
    }
    start = Math.max(0, start);
    let chunk: Buffer;
    try {
      chunk = await readRange(file.storageKey, start, end);
    } catch (e) {
      logger.error({ err: e, fileId: id }, "stored file missing");
      return notFound();
    }
    return new Response(new Uint8Array(chunk), {
      status: 206,
      headers: {
        "content-type": file.mimeType,
        "content-length": String(chunk.byteLength),
        "content-range": `bytes ${start}-${start + chunk.byteLength - 1}/${size}`,
        "accept-ranges": "bytes",
        "x-content-type-options": "nosniff",
        "cache-control": "private, no-store",
        "referrer-policy": "no-referrer",
      },
    });
  }

  let bytes: Buffer;
  try {
    bytes = await readBytes(file.storageKey);
  } catch (e) {
    logger.error({ err: e, fileId: id }, "stored file missing");
    return notFound();
  }

  const meta = await getRequestMeta();
  if (file.purpose === "clinician_document") {
    await recordAudit(getDb(), {
      action: "file.download",
      actorUserId: claims.viewer,
      entityType: "file",
      entityId: id,
      requestId: meta.requestId,
      ip: meta.ip,
    });
  }

  const encodedName = encodeURIComponent(file.originalName);
  return new Response(new Uint8Array(bytes), {
    headers: {
      "content-type": file.mimeType,
      "content-length": String(bytes.byteLength),
      "content-disposition": `${claims.disposition}; filename*=UTF-8''${encodedName}`,
      "x-content-type-options": "nosniff",
      // A document opened inline cannot run scripts or reach anything else.
      "content-security-policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
      "cache-control": file.purpose === "organization_logo" ? "private, max-age=600" : "private, no-store",
      "referrer-policy": "no-referrer",
      ...(file.mimeType.startsWith("video/") ? { "accept-ranges": "bytes" } : {}),
    },
  });
}
