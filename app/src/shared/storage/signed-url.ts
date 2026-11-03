import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "@/shared/config/env";

/**
 * Time-limited file links (requirements §11.2). A link is issued only after the viewer's
 * permission was checked; it names the viewer so downloads are audited against them.
 */
export type Disposition = "inline" | "attachment";

type Claims = { fileId: string; viewer: string; exp: number; disposition: Disposition };

const payload = (c: Claims) => `${c.fileId}.${c.viewer}.${c.exp}.${c.disposition}`;
const mac = (data: string) => createHmac("sha256", env().FILE_URL_SECRET).update(data).digest("base64url");

export function signFileUrl(fileId: string, viewer: string, ttlSeconds: number, disposition: Disposition = "inline"): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const sig = mac(payload({ fileId, viewer, exp, disposition }));
  const qs = new URLSearchParams({ v: viewer, e: String(exp), d: disposition, s: sig });
  return `/api/v1/files/${fileId}?${qs}`;
}

/** Returns the claims of a valid, unexpired link, or null. */
export function verifyFileUrl(fileId: string, q: URLSearchParams): Claims | null {
  const viewer = q.get("v") ?? "";
  const exp = Number(q.get("e"));
  const disposition = q.get("d") === "attachment" ? "attachment" : "inline";
  const sig = q.get("s") ?? "";
  if (!viewer || !Number.isInteger(exp) || exp < Math.floor(Date.now() / 1000)) return null;
  const expected = Buffer.from(mac(payload({ fileId, viewer, exp, disposition })));
  const given = Buffer.from(sig);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  return { fileId, viewer, exp, disposition };
}
