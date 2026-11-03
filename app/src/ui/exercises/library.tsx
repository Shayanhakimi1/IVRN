"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import {
  adoptGuideAction,
  createGuideAction,
  createOwnerLinkAction,
  deleteGuideAction,
  removeGuideMediaAction,
  revokeOwnerLinkAction,
  setGuideSharedAction,
  setGuideStatusAction,
  updateGuideAction,
} from "@/app/actions/exercises";
import { formatDateTimeFa, toFaDigits } from "@/shared/dates/jalali";
import { ConfirmCheck } from "../assessment/editors";
import { CopyLink } from "../copy-link";
import { ActionForm, FormMessage, SubmitButton, TextAreaField, TextField, useFormCtx } from "../form";
import { toast } from "../toast";

export type GuideMedia = { id: string; kind: string; caption: string | null; mimeType: string; url: string };

/** A training video plays in place (no autoplay); a photo opens full size. */
export function MediaView({ m }: { m: GuideMedia }) {
  return (
    <figure className="overflow-hidden rounded-xl bg-surface-sunk ring-1 ring-line-soft">
      {m.kind === "video" ? (
        <video controls preload="metadata" playsInline className="aspect-video w-full bg-black" aria-label={m.caption ?? "فیلم آموزشی"}>
          <source src={m.url} type={m.mimeType === "video/quicktime" ? "video/mp4" : m.mimeType} />
          مرورگر شما پخش این فیلم را پشتیبانی نمی‌کند.
        </video>
      ) : (
        <a href={m.url} target="_blank" rel="noreferrer">
          {/* eslint-disable-next-line @next/next/no-img-element -- private signed link, not optimizable */}
          <img src={m.url} alt={m.caption ?? "عکس آموزشی"} className="aspect-video w-full object-cover" loading="lazy" />
        </a>
      )}
      {m.caption ? <figcaption className="px-3 py-2 text-sm text-ink-soft">{m.caption}</figcaption> : null}
    </figure>
  );
}

function SmallSubmit({ children, variant = "secondary" }: { children: string; variant?: "secondary" | "danger" }) {
  const { pending } = useFormCtx();
  return (
    <button
      type="submit"
      disabled={pending}
      aria-busy={pending || undefined}
      className={`btn ${variant === "danger" ? "btn-ghost-danger" : "btn-secondary"} min-h-8 px-3 text-xs`}
    >
      {children}
    </button>
  );
}

export function CreateGuideForm() {
  return (
    <ActionForm action={createGuideAction} resetOnSuccess className="space-y-4">
      <TextField label="نام تمرین" name="title" required hint="همان نامی که صاحب حیوان می‌بیند؛ مثلاً «نشستن و بلند شدن روی صندلی»." />
      <TextAreaField label="توضیحات و روش اجرا" name="description" rows={4} hint="قدم‌به‌قدم، تعداد، احتیاط‌ها و نشانه‌هایی که باید تمرین را متوقف کرد." />
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton>افزودن تمرین</SubmitButton>
        <FormMessage />
      </div>
    </ActionForm>
  );
}

export function EditGuideForm({ id, title, description }: { id: string; title: string; description: string | null }) {
  return (
    <ActionForm action={updateGuideAction.bind(null, id)} className="space-y-3">
      <TextField label="نام تمرین" name="title" required defaultValue={title} />
      <TextAreaField label="توضیحات و روش اجرا" name="description" rows={4} defaultValue={description} />
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton variant="secondary">ذخیره توضیحات</SubmitButton>
        <FormMessage />
      </div>
    </ActionForm>
  );
}

const ACCEPT = "video/mp4,video/quicktime,video/webm,image/png,image/jpeg,image/webp,.mp4,.mov,.webm,.png,.jpg,.jpeg,.webp";
const ACCEPTED_EXT = /\.(mp4|m4v|mov|webm|png|jpe?g|webp)$/i;

type ApiError = { error?: { message?: string; details?: { message?: string; received?: number }[] | { received?: number } } };

class UploadFailure extends Error {
  constructor(
    message: string,
    readonly received?: number,
  ) {
    super(message);
  }
}

/** One API call; throws UploadFailure with the server's message, or a network error. */
async function call<T>(method: string, url: string, body?: BodyInit, contentType?: string, timeoutMs = 90_000): Promise<T> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), timeoutMs);
  try {
    const res = await fetch(url, { method, body, headers: contentType ? { "content-type": contentType } : undefined, signal: abort.signal });
    const json = (await res.json().catch(() => ({}))) as ApiError & { data?: T };
    if (res.ok) return json.data as T;
    const d = json.error?.details;
    const fieldMessage = Array.isArray(d) ? d.find((x) => x.message)?.message : undefined;
    const received = !Array.isArray(d) ? d?.received : undefined;
    throw new UploadFailure(fieldMessage ?? json.error?.message ?? "بارگذاری انجام نشد.", received);
  } finally {
    clearTimeout(timer);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const unreadable = (e: unknown) =>
  `مرورگر گوشی نتوانست این فایل را بخواند. فایل را یک بار دیگر انتخاب کنید؛ اگر تکرار شد، فیلم را از برنامه‌ی «فایل‌ها» (Files) گوشی انتخاب کنید، نه از گالری. (${e instanceof Error ? e.name : "read"})`;

/**
 * Reads the file from start to end, in pieces of `size` bytes, skipping what the server already
 * has. Reading in order works for every phone gallery; jumping to an offset (slice) does not:
 * some Android galleries hand the browser a file that can only be read from the beginning.
 */
async function* readPieces(file: File, size: number, skip: number): AsyncGenerator<Uint8Array> {
  let reader: ReadableStreamDefaultReader<Uint8Array>;
  try {
    reader = file.stream().getReader();
  } catch (e) {
    throw new UploadFailure(unreadable(e));
  }
  const buf = new Uint8Array(size);
  let fill = 0;
  let pos = 0;
  for (;;) {
    let r: ReadableStreamReadResult<Uint8Array>;
    try {
      r = await reader.read();
    } catch (e) {
      throw new UploadFailure(unreadable(e));
    }
    if (r.done) break;
    let chunk = r.value;
    if (pos + chunk.byteLength <= skip) {
      pos += chunk.byteLength;
      continue;
    }
    if (pos < skip) {
      chunk = chunk.subarray(skip - pos);
      pos = skip;
    }
    while (chunk.byteLength) {
      const take = Math.min(size - fill, chunk.byteLength);
      buf.set(chunk.subarray(0, take), fill);
      fill += take;
      pos += take;
      chunk = chunk.subarray(take);
      if (fill === size) {
        yield buf.slice(0, fill);
        fill = 0;
      }
    }
  }
  if (fill) yield buf.slice(0, fill);
}

/**
 * Upload of a training video or photo, in small pieces: a phone on mobile data often loses the
 * connection during a long upload, so each piece is retried on its own and a stopped upload
 * continues from where it stopped. Size and type are checked here first, and again on the server
 * from the file's own bytes.
 */
export function UploadMediaForm({ guideId, maxMb }: { guideId: string; maxMb: number }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [caption, setCaption] = useState("");
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  // An upload stopped by a lost connection continues with the same file.
  const pendingUpload = useRef<{ fileKey: string; uploadId: string; chunkSize: number } | null>(null);

  function choose(f: File | null) {
    setError(null);
    pendingUpload.current = null;
    if (f && f.size > maxMb * 1024 * 1024) {
      setError(
        `حجم این فایل ${toFaDigits((f.size / 1024 / 1024).toFixed(0))} مگابایت است؛ حداکثر ${toFaDigits(maxMb)} مگابایت مجاز است. فیلم را کوتاه‌تر کنید یا با کیفیت پایین‌تر بگیرید.`,
      );
    } else if (f && !(f.type.startsWith("video/") || f.type.startsWith("image/") || ACCEPTED_EXT.test(f.name))) {
      setError("نوع فایل پذیرفته نیست؛ فیلم MP4، MOV یا WebM، یا عکس JPG، PNG، WebP انتخاب کنید.");
    }
    setFile(f);
  }

  /** Sends one piece, retrying a lost connection; returns how much the server now has. */
  async function sendPiece(uploadId: string, offset: number, piece: Uint8Array<ArrayBuffer>): Promise<number> {
    for (let attempt = 1; ; attempt++) {
      try {
        return (await call<{ received: number }>("PUT", `/api/v1/media-uploads/${uploadId}?offset=${offset}`, piece, "application/octet-stream")).received;
      } catch (e) {
        // The server has a different amount (a reply was lost): continue from there.
        if (e instanceof UploadFailure && e.received !== undefined) return e.received;
        if (e instanceof UploadFailure || attempt >= 8) throw e;
        await sleep(Math.min(1000 * 2 ** (attempt - 1), 15_000));
        try {
          return await syncedOffset(uploadId, offset, piece.byteLength);
        } catch {
          // Still offline: try the piece again.
        }
      }
    }
  }

  /** After a lost reply: if the piece did arrive, move on; otherwise send it again. */
  async function syncedOffset(uploadId: string, offset: number, length: number): Promise<number> {
    const { received } = await call<{ received: number }>("GET", `/api/v1/media-uploads/${uploadId}`);
    if (received >= offset + length) return received;
    throw new Error("piece missing");
  }

  async function upload() {
    if (!file) return setError("فایلی انتخاب نشده است.");
    if (error && !pendingUpload.current) return;
    setError(null);
    setProgress(0);
    const fileKey = `${file.name}:${file.size}:${file.lastModified}`;
    try {
      let job = pendingUpload.current?.fileKey === fileKey ? pendingUpload.current : null;
      let offset = 0;
      if (job) {
        offset = (await call<{ received: number }>("GET", `/api/v1/media-uploads/${job.uploadId}`).catch(() => null))?.received ?? -1;
        if (offset < 0) job = null;
      }
      if (!job) {
        const started = await call<{ uploadId: string; chunkSize: number }>(
          "POST",
          `/api/v1/exercise-guides/${guideId}/uploads`,
          JSON.stringify({ name: file.name, size: file.size, caption: caption.trim() || undefined }),
          "application/json",
        );
        job = { fileKey, uploadId: started.uploadId, chunkSize: started.chunkSize };
        offset = 0;
      }
      pendingUpload.current = job;
      setProgress(Math.floor((offset / file.size) * 100));
      for await (const piece of readPieces(file, job.chunkSize, offset)) {
        const received = await sendPiece(job.uploadId, offset, piece as Uint8Array<ArrayBuffer>);
        // Out of step with the server: stop here; «بارگذاری» again continues from what it has.
        if (received !== offset + piece.byteLength) throw new Error("resync");
        offset = received;
        setProgress(Math.min(99, Math.floor((offset / file.size) * 100)));
      }
      setProgress(100);
      // The size the phone reported can differ from what it actually gave; the server keeps what arrived.
      await call("POST", `/api/v1/media-uploads/${job.uploadId}/complete`, JSON.stringify({ size: offset }), "application/json", 180_000);
      pendingUpload.current = null;
      toast("success", file.type.startsWith("image/") ? "عکس بارگذاری شد." : "فیلم بارگذاری شد.");
      setFile(null);
      setCaption("");
      if (input.current) input.current.value = "";
      router.refresh();
    } catch (e) {
      if (e instanceof UploadFailure) {
        pendingUpload.current = null;
        setError(e.message);
      } else {
        setError("اینترنت چند بار قطع شد و بارگذاری متوقف شد. وقتی اتصال برقرار شد، دوباره «بارگذاری» را بزنید تا از همان‌جا ادامه دهد.");
      }
    } finally {
      setProgress(null);
    }
  }

  const busy = progress !== null;
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
        <div data-field="file">
          <span className="mb-1.5 block text-sm font-semibold text-ink">
            فیلم یا عکس <span className="text-danger">*</span>
          </span>
          <label
            className={`flex cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed px-4 py-6 text-center transition-colors duration-150 hover:border-brand-500 hover:bg-brand-50/50 has-[input:focus-visible]:border-brand-600 ${
              error ? "border-danger/60 bg-danger-50/40" : "border-line-control bg-white"
            }`}
          >
            <input ref={input} type="file" accept={ACCEPT} disabled={busy} className="sr-only" onChange={(e) => choose(e.currentTarget.files?.[0] ?? null)} />
            {file ? (
              <>
                <span className="max-w-full truncate font-semibold text-ink">{file.name}</span>
                <span className="num text-xs text-ink-muted">{toFaDigits((file.size / 1024 / 1024).toFixed(1))} مگابایت · برای تغییر کلیک کنید</span>
              </>
            ) : (
              <>
                <span className="font-semibold text-brand-700">انتخاب فایل</span>
                <span className="text-xs text-ink-muted">برای انتخاب کلیک کنید</span>
              </>
            )}
          </label>
          <p className="mt-1.5 text-xs text-ink-muted">فیلم MP4، MOV یا WebM، یا عکس JPG، PNG، WebP؛ حداکثر {toFaDigits(maxMb)} مگابایت</p>
          {error ? (
            <p role="alert" className="mt-1.5 text-sm text-danger">
              {error}
            </p>
          ) : null}
        </div>
        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold text-ink">شرح کوتاه (اختیاری)</span>
          <input
            value={caption}
            onChange={(e) => setCaption(e.currentTarget.value)}
            disabled={busy}
            maxLength={300}
            className="field-control w-full rounded-[10px] border border-line-control bg-white px-3.5 py-2.5 text-[15px] text-ink outline-none focus:border-brand-600 focus:ring-4 focus:ring-brand-600/12"
          />
          <span className="mt-1.5 block text-xs text-ink-muted">مثلاً «نمای از کنار»</span>
        </label>
      </div>
      {busy ? (
        <div role="progressbar" aria-label="پیشرفت بارگذاری" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} className="space-y-1">
          <div className="h-2 overflow-hidden rounded-full bg-surface-sunk">
            <div className="h-full rounded-full bg-brand-600 transition-[width] duration-200" style={{ width: `${progress}%` }} />
          </div>
          <p className="num text-xs text-ink-muted">
            در حال بارگذاری… {toFaDigits(progress)}٪{progress === 100 ? " · در حال ذخیره" : ""}
          </p>
        </div>
      ) : null}
      <button type="button" onClick={upload} disabled={busy || !file} aria-busy={busy || undefined} className="btn btn-primary">
        {busy ? <span aria-hidden className="btn-spinner" /> : null}
        بارگذاری
      </button>
    </div>
  );
}

/** «حذف تمرین»: for whoever made it, or the center admin; asks for an explicit tick. */
export function DeleteGuideForm({ guideId }: { guideId: string }) {
  return (
    <details className="group">
      <summary className="cursor-pointer list-none text-sm font-semibold text-danger hover:underline">حذف تمرین</summary>
      <ActionForm action={deleteGuideAction.bind(null, guideId)} className="mt-3 space-y-3 rounded-xl bg-surface p-3 ring-1 ring-line-soft">
        <p className="text-sm leading-7 text-ink-muted">
          تمرین با همه‌ی فیلم‌ها و عکس‌هایش حذف می‌شود. تمرین‌هایی که با آن تجویز شده‌اند می‌مانند، ولی دیگر فیلم ندارند. اگر فقط نمی‌خواهید در فهرست باشد،
          «بایگانی» را بزنید.
        </p>
        <ConfirmCheck>این تمرین و فایل‌هایش حذف شود.</ConfirmCheck>
        <SubmitButton variant="danger">حذف تمرین</SubmitButton>
        <FormMessage />
      </ActionForm>
    </details>
  );
}

/** The center admin shows (or stops showing) a guide to other centers. */
export function ShareGuideButton({ guideId, shared }: { guideId: string; shared: boolean }) {
  return (
    <ActionForm action={setGuideSharedAction.bind(null, guideId, !shared)}>
      <SmallSubmit>{shared ? "توقف نمایش به مراکز دیگر" : "نمایش به مراکز دیگر"}</SmallSubmit>
    </ActionForm>
  );
}

export function AdoptGuideButton({ guideId }: { guideId: string }) {
  return (
    <ActionForm action={adoptGuideAction.bind(null, guideId)}>
      <SubmitButton>افزودن به فیلم‌های مرکز ما</SubmitButton>
    </ActionForm>
  );
}

export function RemoveMediaButton({ mediaId }: { mediaId: string }) {
  return (
    <ActionForm action={removeGuideMediaAction.bind(null, mediaId)}>
      <SmallSubmit variant="danger">حذف فایل</SmallSubmit>
    </ActionForm>
  );
}

export function GuideStatusButton({ guideId, archived }: { guideId: string; archived: boolean }) {
  return (
    <ActionForm action={setGuideStatusAction.bind(null, guideId, archived ? "active" : "archived")}>
      <SmallSubmit>{archived ? "فعال‌سازی دوباره" : "بایگانی"}</SmallSubmit>
    </ActionForm>
  );
}

/**
 * «لینک برنامه‌ی تمرین برای صاحب حیوان»: the owner opens the active home exercises, with the
 * center's videos and photos, without an account. A new link replaces the old one.
 */
export function OwnerLinkPanel({
  episodeId,
  link,
  canManage,
}: {
  episodeId: string;
  link: { url: string; createdAt: Date | string; lastOpenedAt: Date | string | null } | null;
  canManage: boolean;
}) {
  return (
    <div className="space-y-3">
      {link ? (
        <CopyLink url={link.url} title="لینک برنامه‌ی تمرین" open>
          ساخته‌شده در {formatDateTimeFa(link.createdAt)}
          {link.lastOpenedAt ? ` · آخرین بازدید صاحب حیوان ${formatDateTimeFa(link.lastOpenedAt)}` : " · هنوز باز نشده"}
        </CopyLink>
      ) : (
        <p className="text-sm text-ink-muted">هنوز لینکی ساخته نشده است.</p>
      )}
      {canManage ? (
        <div className="flex flex-wrap items-center gap-2">
          <ActionForm action={createOwnerLinkAction.bind(null, episodeId)}>
            <SubmitButton variant={link ? "secondary" : "primary"}>{link ? "ساخت لینک تازه" : "ساخت لینک برای صاحب حیوان"}</SubmitButton>
          </ActionForm>
          {link ? (
            <ActionForm action={revokeOwnerLinkAction.bind(null, episodeId)}>
              <SmallSubmit variant="danger">غیرفعال کردن لینک</SmallSubmit>
            </ActionForm>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
