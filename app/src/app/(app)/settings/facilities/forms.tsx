"use client";

import { createFacilityAction, updateFacilityAction } from "@/app/actions/settings";
import { ActionForm, FormMessage, SelectField, SubmitButton, TextField } from "@/ui/form";

export function CreateFacilityForm() {
  return (
    <ActionForm action={createFacilityAction} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <TextField label="نام شعبه" name="name" required />
        <TextField label="کد شعبه" name="code" required ltr hint="حروف لاتین کوچک، عدد، _ و -" />
        <TextField label="شهر" name="city" />
        <TextField label="تلفن" name="phone" ltr inputMode="tel" />
        <TextField label="آدرس" name="address" className="sm:col-span-2" />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton>افزودن شعبه</SubmitButton>
        <FormMessage />
      </div>
    </ActionForm>
  );
}

type Facility = { id: string; name: string; status: string; city: string | null; address: string | null; phone: string | null };

/** Rarely used, so it stays behind a disclosure. */
export function EditFacilityForm({ facility: f }: { facility: Facility }) {
  return (
    <details className="group mt-3">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-lg text-sm font-semibold text-brand-700 hover:underline">
        ویرایش
        <svg aria-hidden viewBox="0 0 16 16" className="size-3.5 transition-transform duration-200 group-open:rotate-180">
          <path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </summary>
      <ActionForm action={updateFacilityAction.bind(null, f.id)} className="mt-3 space-y-4">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <TextField label="نام شعبه" name="name" required defaultValue={f.name} />
          <TextField label="شهر" name="city" defaultValue={f.city ?? ""} />
          <TextField label="تلفن" name="phone" ltr inputMode="tel" defaultValue={f.phone ?? ""} />
          <TextField label="آدرس" name="address" defaultValue={f.address ?? ""} className="sm:col-span-2" />
          <SelectField
            label="وضعیت"
            name="status"
            required
            defaultValue={f.status}
            options={[
              { value: "active", label: "فعال" },
              { value: "inactive", label: "غیرفعال (دوره جدید در آن ثبت نمی‌شود)" },
            ]}
          />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <SubmitButton variant="secondary">ذخیره شعبه</SubmitButton>
          <FormMessage />
        </div>
      </ActionForm>
    </details>
  );
}
