"use client";

import { deleteDocumentAction, uploadDocumentAction } from "@/app/actions/files";
import { formatDateTimeFa, toFaDigits } from "@/shared/dates/jalali";
import { ActionForm, FileField, FormMessage, SelectField, SubmitButton, useFormCtx } from "./form";
import { ClipboardIcon } from "./icons";
import { label, options } from "./labels";

export type DocumentItem = {
  id: string;
  documentKind: string | null;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: Date | string;
  viewUrl: string;
  downloadUrl: string;
};

const size = (bytes: number) => (bytes < 1024 * 1024 ? `${toFaDigits(Math.ceil(bytes / 1024))} کیلوبایت` : `${toFaDigits((bytes / 1024 / 1024).toFixed(1))} مگابایت`);

function DeleteButton() {
  const { pending } = useFormCtx();
  return (
    <button type="submit" disabled={pending} className="btn btn-ghost-danger min-h-9 px-3 text-sm">
      حذف
    </button>
  );
}

/** A list of documents with view/download links; `deletable` for the owner's own list. */
export function DocumentList({ documents, deletable = false }: { documents: DocumentItem[]; deletable?: boolean }) {
  if (documents.length === 0) return <p className="text-sm text-ink-muted">مدرکی بارگذاری نشده است.</p>;
  return (
    <ul className="divide-y divide-line-soft">
      {documents.map((d) => (
        <li key={d.id} className="flex flex-wrap items-center gap-3 py-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600">
            <ClipboardIcon className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-ink">{label("documentKind", d.documentKind)}</p>
            <p className="truncate text-xs text-ink-muted">
              <span dir="auto">{d.originalName}</span> · {size(d.sizeBytes)} · {formatDateTimeFa(d.createdAt)}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <a href={d.viewUrl} target="_blank" rel="noopener noreferrer" className="btn btn-secondary min-h-9 px-3 text-sm">
              مشاهده
            </a>
            <a href={d.downloadUrl} className="btn btn-secondary min-h-9 px-3 text-sm">
              دانلود
            </a>
            {deletable ? (
              <ActionForm action={deleteDocumentAction.bind(null, d.id)}>
                <DeleteButton />
              </ActionForm>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

export function UploadDocumentForm() {
  return (
    <ActionForm action={uploadDocumentAction} resetOnSuccess className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-[1fr_2fr]">
        <SelectField label="نوع مدرک" name="documentKind" required options={options("documentKind")} />
        <FileField label="فایل" accept="application/pdf,image/png,image/jpeg,image/webp" required hint="PDF یا تصویر (PNG، JPG، WebP)، حداکثر ۸ مگابایت" />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton>بارگذاری مدرک</SubmitButton>
        <FormMessage />
      </div>
    </ActionForm>
  );
}
