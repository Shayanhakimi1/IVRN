"use client";

import { removeLogoAction, uploadLogoAction } from "@/app/actions/files";
import { ActionForm, FileField, FormMessage, SubmitButton, useFormCtx } from "@/ui/form";
import { BrandMark } from "@/ui/illustrations";

function RemoveButton() {
  const { pending } = useFormCtx();
  return (
    <button type="submit" disabled={pending} className="btn btn-ghost-danger min-h-9 px-3 text-sm">
      حذف لوگو
    </button>
  );
}

export function LogoSettings({ logoUrl }: { logoUrl: string | null }) {
  return (
    <div className="grid gap-6 sm:grid-cols-[auto_1fr] sm:items-start">
      <div className="flex flex-col items-center gap-3">
        <div className="grid size-28 place-items-center overflow-hidden rounded-3xl bg-surface ring-1 ring-line-soft">
          {logoUrl ? (
            // Signed, short-lived private URL — not suitable for next/image optimization.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoUrl} alt="لوگوی فعلی مرکز" className="size-full object-contain p-2" />
          ) : (
            <BrandMark className="size-12 opacity-40" />
          )}
        </div>
        {logoUrl ? (
          <ActionForm action={removeLogoAction}>
            <RemoveButton />
          </ActionForm>
        ) : null}
      </div>
      <ActionForm action={uploadLogoAction} resetOnSuccess className="space-y-4">
        <FileField label="لوگوی جدید" accept="image/png,image/jpeg,image/webp" required hint="PNG، JPG یا WebP، حداکثر ۲ مگابایت؛ ترجیحاً مربعی" />
        <div className="flex flex-wrap items-center gap-3">
          <SubmitButton>ذخیره لوگو</SubmitButton>
          <FormMessage />
        </div>
      </ActionForm>
    </div>
  );
}
