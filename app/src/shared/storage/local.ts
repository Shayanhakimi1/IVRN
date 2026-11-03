import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, open, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { env } from "@/shared/config/env";

/**
 * Private file storage on the local disk (behind the app, never served directly).
 * Keys are generated here ("2026/10/<uuid>") and validated on read, so no user input
 * ever reaches a file path.
 */
const KEY = /^\d{4}\/\d{2}\/[0-9a-f-]{36}$/;

function resolve(key: string): string {
  if (!KEY.test(key)) throw new Error("invalid storage key");
  return path.join(env().UPLOAD_DIR, ...key.split("/"));
}

export async function storeBytes(bytes: Uint8Array): Promise<{ key: string; sha256: string }> {
  const now = new Date();
  const key = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, "0")}/${randomUUID()}`;
  const file = resolve(key);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, bytes, { flag: "wx" });
  return { key, sha256: createHash("sha256").update(bytes).digest("hex") };
}

function newKey() {
  const now = new Date();
  return `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, "0")}/${randomUUID()}`;
}

export class TooLargeError extends Error {}

/**
 * Writes a request body to disk as it arrives (large training videos never sit in memory).
 * Keeps the first bytes for type sniffing; stops and removes the partial file past `maxBytes`.
 */
export async function storeStream(
  body: ReadableStream<Uint8Array>,
  maxBytes: number,
): Promise<{ key: string; sha256: string; size: number; head: Uint8Array }> {
  const key = newKey();
  const file = resolve(key);
  await mkdir(path.dirname(file), { recursive: true });
  const out = createWriteStream(file, { flags: "wx" });
  const hash = createHash("sha256");
  const head = new Uint8Array(32);
  let headLength = 0;
  let size = 0;
  const reader = body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) throw new TooLargeError();
      if (headLength < head.length) {
        const take = Math.min(head.length - headLength, value.byteLength);
        head.set(value.subarray(0, take), headLength);
        headLength += take;
      }
      hash.update(value);
      if (!out.write(value)) await new Promise<void>((r) => out.once("drain", () => r()));
    }
    await new Promise<void>((r, j) => out.end((err?: Error | null) => (err ? j(err) : r())));
    return { key, sha256: hash.digest("hex"), size, head: head.subarray(0, headLength) };
  } catch (e) {
    await reader.cancel().catch(() => {});
    out.destroy();
    await rm(file, { force: true });
    throw e;
  }
}

export function readBytes(key: string): Promise<Buffer> {
  return readFile(resolve(key));
}

/** Bytes [start, end] (inclusive) of a stored file, for HTTP range requests (video playback). */
export async function readRange(key: string, start: number, end: number): Promise<Buffer> {
  const handle = await open(resolve(key), "r");
  try {
    const length = end - start + 1;
    const buf = Buffer.alloc(length);
    const { bytesRead } = await handle.read(buf, 0, length, start);
    return buf.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

export async function removeBytes(key: string): Promise<void> {
  await rm(resolve(key), { force: true });
}
