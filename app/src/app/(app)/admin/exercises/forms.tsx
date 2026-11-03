"use client";

import { platformDeleteGuideAction, platformRemoveMediaAction, platformSetSharedAction, setCenterUploadAccessAction } from "@/app/actions/exercises";
import { ConfirmCheck } from "@/ui/assessment/editors";
import { ActionForm, FormMessage, SubmitButton, TextField, useFormCtx } from "@/ui/form";

function Small({ children, danger = false }: { children: string; danger?: boolean }) {
  const { pending } = useFormCtx();
  return (
    <button
      type="submit"
      disabled={pending}
      aria-busy={pending || undefined}
      className={`btn ${danger ? "btn-ghost-danger" : "btn-secondary"} min-h-8 px-3 text-xs`}
    >
      {children}
    </button>
  );
}

/** Removes one video or photo everywhere it plays (copies in other centers too). */
export function PlatformRemoveMedia({ fileId }: { fileId: string }) {
  return (
    <details className="group">
      <summary className="cursor-pointer list-none text-xs font-semibold text-danger hover:underline">حذف این فایل</summary>
      <ActionForm action={platformRemoveMediaAction.bind(null, fileId)} className="mt-2 space-y-2 rounded-xl bg-surface p-3 ring-1 ring-line-soft">
        <TextField label="دلیل (اختیاری)" name="reason" />
        <Small danger>حذف از همه‌ی مراکز</Small>
        <FormMessage />
      </ActionForm>
    </details>
  );
}

export function PlatformDeleteGuide({ guideId }: { guideId: string }) {
  return (
    <details className="group">
      <summary className="cursor-pointer list-none text-sm font-semibold text-danger hover:underline">حذف تمرین</summary>
      <ActionForm action={platformDeleteGuideAction.bind(null, guideId)} className="mt-3 space-y-3 rounded-xl bg-surface p-3 ring-1 ring-line-soft">
        <TextField label="دلیل (اختیاری)" name="reason" hint="در گزارش ممیزی ثبت می‌شود." />
        <p className="text-sm leading-7 text-ink-muted">تمرین و همه‌ی فایل‌هایش حذف می‌شود؛ مراکزی که آن را اضافه کرده‌اند فقط متن تمرین را نگه می‌دارند.</p>
        <ConfirmCheck>این تمرین و فایل‌هایش حذف شود.</ConfirmCheck>
        <SubmitButton variant="danger">حذف تمرین</SubmitButton>
        <FormMessage />
      </ActionForm>
    </details>
  );
}

export function PlatformShareToggle({ guideId, shared }: { guideId: string; shared: boolean }) {
  return (
    <ActionForm action={platformSetSharedAction.bind(null, guideId, !shared)}>
      <Small>{shared ? "توقف نمایش به مراکز دیگر" : "نمایش به مراکز دیگر"}</Small>
    </ActionForm>
  );
}

export function UploadAccessToggle({ organizationId, allowed }: { organizationId: string; allowed: boolean }) {
  return (
    <ActionForm action={setCenterUploadAccessAction.bind(null, organizationId, !allowed)}>
      <Small danger={allowed}>{allowed ? "بستن بارگذاری" : "اجازه‌ی بارگذاری"}</Small>
    </ActionForm>
  );
}
