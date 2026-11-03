import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { appendFile, mkdir, open, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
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

// ---------------------------------------------------------------------------
// Uploads in pieces: a phone sends a large video in small chunks, each retried on its own when the
// mobile connection drops. The pieces gather under incoming/<id> and become a stored file at the end.
// ---------------------------------------------------------------------------

const INCOMING_ID = /^[0-9a-f-]{36}$/;

function incoming(id: string) {
  if (!INCOMING_ID.test(id)) throw new Error("invalid upload id");
  const dir = path.join(env().UPLOAD_DIR, "incoming");
  return { dir, part: path.join(dir, `${id}.part`), meta: path.join(dir, `${id}.json`) };
}

export async function startIncoming(meta: Record<string, unknown>): Promise<string> {
  const id = randomUUID();
  const p = incoming(id);
  await mkdir(p.dir, { recursive: true });
  await writeFile(p.part, new Uint8Array(0), { flag: "wx" });
  await writeFile(p.meta, JSON.stringify(meta), { flag: "wx" });
  return id;
}

export async function readIncoming<T>(id: string): Promise<{ meta: T; received: number } | null> {
  if (!INCOMING_ID.test(id)) return null;
  const p = incoming(id);
  try {
    const [meta, s] = await Promise.all([readFile(p.meta, "utf8"), stat(p.part)]);
    return { meta: JSON.parse(meta) as T, received: s.size };
  } catch {
    return null;
  }
}

/** Appends a chunk at `offset`. A chunk sent twice (a retry after a lost reply) is accepted once. */
export async function appendIncoming(id: string, offset: number, bytes: Uint8Array): Promise<number> {
  const p = incoming(id);
  const { size } = await stat(p.part);
  if (offset + bytes.byteLength <= size) return size;
  if (offset !== size) return -1;
  await appendFile(p.part, bytes);
  return size + bytes.byteLength;
}

/** Turns a finished incoming upload into a stored file: its key, hash, size and first bytes. */
export async function finishIncoming(id: string): Promise<{ key: string; sha256: string; size: number; head: Uint8Array }> {
  const p = incoming(id);
  const hash = createHash("sha256");
  const head = new Uint8Array(32);
  let headLength = 0;
  let size = 0;
  for await (const chunk of createReadStream(p.part) as AsyncIterable<Buffer>) {
    if (headLength < head.length) {
      const take = Math.min(head.length - headLength, chunk.byteLength);
      head.set(chunk.subarray(0, take), headLength);
      headLength += take;
    }
    size += chunk.byteLength;
    hash.update(chunk);
  }
  const key = newKey();
  const file = resolve(key);
  await mkdir(path.dirname(file), { recursive: true });
  await rename(p.part, file);
  await rm(p.meta, { force: true });
  return { key, sha256: hash.digest("hex"), size, head: head.subarray(0, headLength) };
}

export async function dropIncoming(id: string): Promise<void> {
  if (!INCOMING_ID.test(id)) return;
  const p = incoming(id);
  await Promise.all([rm(p.part, { force: true }), rm(p.meta, { force: true })]);
}

/** Removes uploads abandoned for more than a day. */
export async function pruneIncoming(maxAgeMs = 24 * 60 * 60 * 1000): Promise<void> {
  const dir = path.join(env().UPLOAD_DIR, "incoming");
  const names = await readdir(dir).catch(() => [] as string[]);
  const cutoff = Date.now() - maxAgeMs;
  await Promise.all(
    names.map(async (n) => {
      const f = path.join(dir, n);
      const s = await stat(f).catch(() => null);
      if (s && s.mtimeMs < cutoff) await rm(f, { force: true });
    }),
  );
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
