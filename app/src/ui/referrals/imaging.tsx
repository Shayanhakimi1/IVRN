"use client";

import { formatDateTimeFa, formatJalali } from "@/shared/dates/jalali";
import { ActionForm, FileField, FormMessage, JalaliDateField, SelectField, SubmitButton, TextField } from "../form";
import { ClipboardIcon } from "../icons";
import { label, options } from "../labels";
import type { ActionState } from "@/shared/http/action";

export type ImageItem = {
  id: string;
  kind: string;
  caption: string | null;
  takenOn: string | null;
  createdAt: Date | string;
  mimeType: string;
  originalName: string;
  url: string;
  fromReferral?: boolean;
};

/** «تصویربرداری تشخیصی»: thumbnails for images, a tile for PDF reports; each opens full size. */
export function ImageGallery({ images, empty = "تصویری ثبت نشده است." }: { images: ImageItem[]; empty?: string }) {
  if (images.length === 0) return <p className="text-sm text-ink-muted">{empty}</p>;
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {images.map((img) => {
        const title = img.caption || label("imagingKind", img.kind);
        return (
          <li key={img.id} className="overflow-hidden rounded-2xl bg-surface ring-1 ring-line-soft">
            <a href={img.url} target="_blank" rel="noopener noreferrer" className="group block focus-visible:outline-offset-[-3px]">
              <span className="relative block aspect-[4/3] overflow-hidden bg-navy-900">
                {img.mimeType.startsWith("image/") ? (
                  // eslint-disable-next-line @next/next/no-img-element -- signed, short-lived URLs; no optimizer
                  <img src={img.url} alt={title} loading="lazy" className="size-full object-contain transition-transform duration-300 group-hover:scale-[1.03]" />
                ) : (
                  <span className="grid size-full place-items-center bg-surface-sunk text-ink-muted">
                    <span className="flex flex-col items-center gap-1 text-sm">
                      <ClipboardIcon className="size-8" />
                      گزارش PDF
                    </span>
                  </span>
                )}
                <span className="absolute start-2 top-2 rounded-lg bg-white/90 px-2 py-0.5 text-xs font-semibold text-ink">{label("imagingKind", img.kind)}</span>
              </span>
              <span className="block px-3 py-2.5">
                <span className="block truncate text-sm font-semibold text-ink" title={title}>
                  {title}
                </span>
                <span className="num block text-xs text-ink-muted">
                  {img.takenOn ? formatJalali(img.takenOn) : formatDateTimeFa(img.createdAt)}
                  {img.fromReferral ? " · از ارجاع" : ""}
                </span>
              </span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}

type Action = (prev: ActionState, fd: FormData) => Promise<ActionState>;

export function ImageUploadForm({ action }: { action: Action }) {
  return (
    <ActionForm action={action} resetOnSuccess className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[1.3fr_1fr]">
        <FileField label="فایل تصویر یا گزارش" accept="image/jpeg,image/png,image/webp,application/pdf" hint="JPG، PNG، WebP یا PDF تا ۱۵ مگابایت" required className="sm:row-span-2" />
        <SelectField label="نوع تصویربرداری" name="kind" required options={options("imagingKind")} />
        <JalaliDateField label="تاریخ تصویربرداری" name="takenOn" />
        <TextField label="توضیح تصویر" name="caption" className="sm:col-span-full" />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton variant="secondary">افزودن تصویر</SubmitButton>
        <FormMessage />
      </div>
    </ActionForm>
  );
}
