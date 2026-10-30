"use client";

import Link from "next/link";
import { createPatientAction } from "@/app/actions/clinical";
import type { DuplicateCandidate } from "@/modules/patients/service";
import { ActionForm, FormMessage, JalaliDateField, SelectField, SubmitButton, TextAreaField, TextField, useFormCtx } from "@/ui/form";
import { Full, FormSection } from "@/ui/form-section";
import { AlertIcon } from "@/ui/icons";
import { label, options } from "@/ui/labels";

/** Shown when the server finds look-alike patients; the user confirms and resubmits. */
function DuplicateWarning() {
  const { state } = useFormCtx();
  const candidates = (state?.extra?.candidates ?? []) as DuplicateCandidate[];
  if (candidates.length === 0) return null;
  return (
    <div role="alert" className="reveal rounded-[20px] bg-amber-50 p-5 shadow-[inset_3px_0_0_var(--color-amber-500)]">
      <p className="flex items-center gap-2 font-bold text-amber-800">
        <AlertIcon className="size-5" />
        بیمار مشابه پیدا شد
      </p>
      <p className="mt-1 text-sm text-amber-800">
        برای جلوگیری از پرونده تکراری این موارد را بررسی کنید. اگر بیمار جدید است، گزینه زیر را بزنید و دوباره ثبت کنید.
      </p>
      <ul className="mt-3 space-y-1.5 text-sm">
        {candidates.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center gap-x-2">
            <Link href={`/patients/${c.id}`} className="font-semibold text-brand-700 hover:underline" target="_blank">
              {c.name}
            </Link>
            <span className="ltr num text-ink-muted">{c.localPatientCode}</span>
            <span className="text-ink-muted">
              {label("species", c.speciesCode)}
              {c.ownerName ? ` · صاحب: ${c.ownerName}` : ""}
            </span>
          </li>
        ))}
      </ul>
      <label className="choice-chip mt-4 bg-white">
        <input type="checkbox" name="confirmNew" className="sr-only" />
        <span aria-hidden className="choice-chip-box" />
        بررسی کردم؛ این بیمار جدید است
      </label>
    </div>
  );
}

export type PatientDefaults = {
  patient: {
    name: string;
    speciesCode: string;
    speciesOther: string | null;
    sexCode: string;
    birthDate: string | null;
    breed: string | null;
    ageText: string | null;
    neuterStatus: string;
  };
  owner: { fullName: string; phone: string | null; mobile: string; address: string | null } | null;
};

/** Field names, labels and order follow the legacy Admission.aspx «فرم پذیرش» (create and edit). */
export function PatientFields({ defaults }: { defaults?: PatientDefaults }) {
  const p = defaults?.patient;
  const o = defaults?.owner;
  return (
    <>
      <FormSection title="مشخصات بیمار" columns={3}>
        <TextField label="نام حیوان" name="patient.name" required defaultValue={p?.name} />
        <SelectField label="گونه حیوان" name="patient.speciesCode" required options={options("species")} defaultValue={p?.speciesCode} />
        <TextField label="نام گونه (اگر سایر)" name="patient.speciesOther" defaultValue={p?.speciesOther ?? undefined} />
        <SelectField label="جنسیت" name="patient.sexCode" required options={options("sex")} defaultValue={p?.sexCode} />
        <JalaliDateField label="تاریخ تولد" name="patient.birthDate" hint="اگر دقیق نمی‌دانید خالی بگذارید و سن را بنویسید." defaultIso={p?.birthDate} />
        <TextField label="نژاد" name="patient.breed" defaultValue={p?.breed ?? undefined} />
        <TextField
          label="سن"
          name="patient.ageText"
          maxLength={50}
          placeholder="مثلاً ۳ یا ۸ ماه"
          hint="فقط عدد بنویسید تا «سال» حساب شود؛ برای ماه، واحد را هم بنویسید."
          defaultValue={p?.ageText ?? undefined}
        />
        <SelectField label="عقیم شده" name="patient.neuterStatus" options={options("neuter")} placeholder="—" defaultValue={p?.neuterStatus} />
      </FormSection>
      {defaults && !o ? null : (
        <FormSection title="مشخصات سرپرست" columns={3}>
          <TextField label="نام و نام خانوادگی سرپرست بیمار" name="owner.fullName" required defaultValue={o?.fullName} />
          <TextField label="تلفن تماس" name="owner.phone" ltr inputMode="tel" defaultValue={o?.phone ?? undefined} />
          <TextField label="شماره همراه" name="owner.mobile" required ltr inputMode="tel" placeholder="09xxxxxxxxx" defaultValue={o?.mobile} />
          <TextAreaField label="آدرس" name="owner.address" rows={2} className={Full} defaultValue={o?.address} />
        </FormSection>
      )}
    </>
  );
}

export function PatientForm() {
  return (
    <ActionForm action={createPatientAction} className="space-y-6">
      <FormMessage />
      <DuplicateWarning />
      <PatientFields />
      <SubmitButton>ثبت و ادامه</SubmitButton>
    </ActionForm>
  );
}
