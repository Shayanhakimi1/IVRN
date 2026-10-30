"use client";

import {
  addGuideMediaAction,
  createGuideAction,
  createOwnerLinkAction,
  removeGuideMediaAction,
  revokeOwnerLinkAction,
  setGuideStatusAction,
  updateGuideAction,
} from "@/app/actions/exercises";
import { formatDateTimeFa } from "@/shared/dates/jalali";
import { CopyLink } from "../copy-link";
import { ActionForm, FileField, FormMessage, SubmitButton, TextAreaField, TextField, useFormCtx } from "../form";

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
    <button type="submit" disabled={pending} aria-busy={pending || undefined} className={`btn ${variant === "danger" ? "btn-ghost-danger" : "btn-secondary"} min-h-8 px-3 text-xs`}>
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

export function UploadMediaForm({ guideId, maxMb }: { guideId: string; maxMb: number }) {
  return (
    <ActionForm action={addGuideMediaAction.bind(null, guideId)} resetOnSuccess className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
        <FileField
          label="فیلم یا عکس"
          accept="video/mp4,video/quicktime,video/webm,image/png,image/jpeg,image/webp"
          required
          hint={`فیلم MP4، MOV یا WebM، یا عکس JPG، PNG، WebP؛ حداکثر ${maxMb} مگابایت`}
        />
        <TextField label="شرح کوتاه (اختیاری)" name="caption" hint="مثلاً «نمای از کنار»" />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton>بارگذاری</SubmitButton>
        <FormMessage />
      </div>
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
