"use client";

import Link from "next/link";
import { acceptReferralAction, cancelReferralAction, declineReferralAction, scheduleReferralFollowupAction } from "@/app/actions/referrals";
import type { DuplicateCandidate } from "@/modules/patients/service";
import { ActionForm, CheckboxGroup, FormMessage, JalaliDateField, SelectField, SubmitButton, TextAreaField, useFormCtx } from "../form";
import { AlertIcon } from "../icons";
import { label, options } from "../labels";

type Option = { value: string; label: string };

/** After a 409: the look-alike patients; the physiotherapist joins one or confirms a new record. */
function DuplicateChoice() {
  const { state } = useFormCtx();
  const candidates = (state?.ok ? [] : (state?.extra?.candidates ?? [])) as DuplicateCandidate[];
  if (candidates.length === 0) return null;
  return (
    <fieldset role="alert" className="reveal rounded-[20px] bg-amber-50 p-5 shadow-[inset_3px_0_0_var(--color-amber-500)]">
      <legend className="sr-only">بیمار مشابه</legend>
      <p className="flex items-center gap-2 font-bold text-amber-800">
        <AlertIcon className="size-5" />
        این بیمار شاید قبلاً در مرکز پرونده دارد
      </p>
      <p className="mt-1 text-sm text-amber-800">اگر همان بیمار است، دوره‌ی تازه به پرونده‌ی موجود اضافه می‌شود. در غیر این صورت «بیمار جدید است» را انتخاب کنید.</p>
      <div className="mt-3 space-y-2">
        {candidates.map((c) => (
          <label key={c.id} className="flex cursor-pointer items-center gap-3 rounded-xl bg-white px-3 py-2.5 text-sm ring-1 ring-amber-100 has-[:checked]:ring-2 has-[:checked]:ring-brand-600">
            <input type="radio" name="existingPatientId" value={c.id} className="size-4 accent-brand-600" />
            <span>
              افزودن به پرونده‌ی <strong>{c.name}</strong> <span className="ltr num text-ink-muted">{c.localPatientCode}</span>
              <span className="text-ink-muted">
                {" "}
                · {label("species", c.speciesCode)}
                {c.ownerName ? ` · صاحب: ${c.ownerName}` : ""}
              </span>
            </span>
            <Link href={`/patients/${c.id}`} target="_blank" className="ms-auto text-xs font-semibold text-brand-700 hover:underline">
              دیدن پرونده
            </Link>
          </label>
        ))}
        <label className="flex cursor-pointer items-center gap-3 rounded-xl bg-white px-3 py-2.5 text-sm ring-1 ring-amber-100 has-[:checked]:ring-2 has-[:checked]:ring-brand-600">
          <input type="radio" name="existingPatientId" value="new" className="size-4 accent-brand-600" />
          بررسی کردم؛ بیمار جدید است
        </label>
      </div>
    </fieldset>
  );
}

export function AcceptReferralForm(props: { referralId: string; today: string; clinicians: Option[]; facilities: Option[]; defaultClinicianId?: string }) {
  return (
    <ActionForm action={acceptReferralAction.bind(null, props.referralId)} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <CheckboxGroup
          label="مسیر بالینی"
          name="tracks"
          required
          options={options("track").filter((o) => o.value !== "combined")}
          className="sm:col-span-2 lg:col-span-3"
        />
        <JalaliDateField label="تاریخ شروع دوره" name="startDate" required defaultIso={props.today} />
        <SelectField label="درمانگر مسئول" name="responsibleClinicianId" required options={props.clinicians} defaultValue={props.defaultClinicianId} />
        {props.facilities.length > 1 ? <SelectField label="شعبه" name="facilityId" required options={props.facilities} /> : null}
      </div>
      <DuplicateChoice />
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton>پذیرش و تشکیل پرونده</SubmitButton>
        <FormMessage />
      </div>
    </ActionForm>
  );
}

export function DeclineReferralForm({ referralId }: { referralId: string }) {
  return (
    <ActionForm action={declineReferralAction.bind(null, referralId)} className="space-y-3">
      <TextAreaField label="دلیل رد ارجاع" name="reason" required rows={2} hint="برای ارجاع‌دهنده نمایش داده می‌شود؛ مثلاً ظرفیت تکمیل است یا مرکز دیگری مناسب‌تر است." />
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton variant="ghost-danger">رد ارجاع</SubmitButton>
        <FormMessage />
      </div>
    </ActionForm>
  );
}

export function CancelReferralButton({ referralId }: { referralId: string }) {
  return (
    <ActionForm action={cancelReferralAction.bind(null, referralId)} className="flex flex-wrap items-center gap-3">
      <SubmitButton variant="ghost-danger">لغو این ارجاع</SubmitButton>
      <FormMessage />
    </ActionForm>
  );
}

export function ReferralFollowupForm({ referralId, currentDays }: { referralId: string; currentDays: number | null }) {
  return (
    <div className="space-y-3">
      <ActionForm action={scheduleReferralFollowupAction.bind(null, referralId)} className="space-y-3">
        <div className="flex flex-wrap gap-3">
          {[
            { days: 7, label: "۱ هفته بعد (۷ روز)" },
            { days: 14, label: "۲ هفته بعد (۱۴ روز)" },
          ].map((opt) => (
            <label
              key={opt.days}
              className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-line-control bg-white px-4 py-2.5 text-sm font-medium text-ink has-[:checked]:border-brand-600 has-[:checked]:bg-brand-50 has-[:checked]:font-bold has-[:checked]:text-brand-700"
            >
              <input
                type="radio"
                name="days"
                value={String(opt.days)}
                defaultChecked={currentDays === opt.days}
                required
                className="size-4 accent-brand-600"
              />
              <span>{opt.label}</span>
            </label>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <SubmitButton variant="secondary">{currentDays ? "به‌روزرسانی زمان پیگیری" : "ثبت زمان پیگیری"}</SubmitButton>
          <FormMessage />
        </div>
      </ActionForm>
      {currentDays ? (
        <ActionForm action={scheduleReferralFollowupAction.bind(null, referralId)}>
          <input type="hidden" name="days" value="clear" />
          <SubmitButton variant="ghost-danger">لغو یادآوری پیگیری</SubmitButton>
          <FormMessage />
        </ActionForm>
      ) : null}
    </div>
  );
}
