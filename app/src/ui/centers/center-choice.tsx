"use client";

import { useState } from "react";
import { addOwnCenterAction } from "@/app/actions/auth";
import { ActionForm, FormMessage, SelectField, SubmitButton, TextField } from "../form";

type Center = { value: string; label: string };
type Mode = "existing" | "new" | "later";

const OWN_CENTER_HINT =
  "برای درمانگر سیار یا مستقل: مرکزی که در پت فیزیو ثبت نشده یا ثبت نمی‌شود. همین حالا فعال می‌شود و همه‌ی دسترسی‌ها را در آن دارید؛ پرونده‌هایش فقط برای خودتان است.";

/** The two fields of a center that is not in Pet Physio. */
function OwnCenterFields() {
  return (
    <div className="grid gap-x-5 gap-y-5 sm:grid-cols-2">
      <TextField label="نام مرکز" name="newCenter.name" required placeholder="مثلاً کلینیک دامپزشکی ..." />
      <TextField label="شهر" name="newCenter.city" />
    </div>
  );
}

/**
 * «مرکز محل کار» of the clinician sign-up: a registered center (membership request), a center
 * that is not in Pet Physio (registered with the therapist as its admin), or later.
 */
export function CenterChoice({ centers }: { centers: Center[] }) {
  const [mode, setMode] = useState<Mode>(centers.length ? "existing" : "new");
  const choices: { value: Mode; title: string; text: string }[] = [
    ...(centers.length ? [{ value: "existing" as const, title: "یکی از مراکز ثبت‌شده", text: "درخواست عضویت برای مدیر همان مرکز فرستاده می‌شود." }] : []),
    { value: "new", title: "مرکز من در فهرست نیست", text: "درمانگر سیار یا مستقل؛ نام مرکز را بنویسید و همین حالا شروع کنید." },
    { value: "later", title: "بعداً انتخاب می‌کنم", text: "از داشبورد مرکز را انتخاب یا اضافه کنید." },
  ];
  return (
    <div className="space-y-4 sm:col-span-full">
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-ink-soft">مرکز محل کار</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {choices.map((c) => (
            <label
              key={c.value}
              className="flex cursor-pointer flex-col gap-1 rounded-2xl bg-surface p-4 ring-1 ring-line-soft transition-shadow has-[:checked]:bg-brand-50 has-[:checked]:ring-2 has-[:checked]:ring-brand-600 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-600"
            >
              <span className="flex items-center gap-2 font-bold text-ink">
                <input
                  type="radio"
                  name="centerMode"
                  value={c.value}
                  checked={mode === c.value}
                  onChange={() => setMode(c.value)}
                  className="size-4 accent-brand-600"
                />
                {c.title}
              </span>
              <span className="text-xs leading-6 text-ink-muted">{c.text}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {mode === "existing" ? <SelectField label="مرکز ثبت‌شده" name="organizationId" options={centers} required /> : null}
      {mode === "new" ? (
        <div className="space-y-2">
          <OwnCenterFields />
          <p className="text-xs leading-6 text-ink-muted">{OWN_CENTER_HINT}</p>
        </div>
      ) : null}
    </div>
  );
}

/** Dashboard «افزودن مرکز»: register a center that is not in Pet Physio and open it. */
export function OwnCenterForm() {
  return (
    <ActionForm action={addOwnCenterAction} className="space-y-4">
      <FormMessage />
      <OwnCenterFields />
      <p className="text-xs leading-6 text-ink-muted">{OWN_CENTER_HINT}</p>
      <SubmitButton>ثبت مرکز و شروع کار</SubmitButton>
    </ActionForm>
  );
}
