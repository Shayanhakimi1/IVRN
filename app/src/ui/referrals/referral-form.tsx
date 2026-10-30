"use client";

import { useState } from "react";
import { createReferralAction } from "@/app/actions/referrals";
import { PatientFields } from "@/app/(app)/patients/new/patient-form";
import { ActionForm, CheckboxGroup, Field, FormMessage, JalaliDateField, SelectField, SubmitButton, TextAreaField, TextField } from "../form";
import { Full, FormSection } from "../form-section";
import { ImageIcon, PlusIcon } from "../icons";
import { options } from "../labels";

export type ReferralTarget = { id: string; name: string; city: string | null; therapists: { id: string; fullName: string }[] };

const MAX_ROWS = 8;
const ACCEPT = "image/jpeg,image/png,image/webp,application/pdf";

/** «مقصد ارجاع»: the physiotherapy center, then (optionally) one of its physiotherapists. */
function TargetFields({ targets, defaultTargetId }: { targets: ReferralTarget[]; defaultTargetId?: string }) {
  const [targetId, setTargetId] = useState(defaultTargetId ?? (targets.length === 1 ? targets[0].id : ""));
  const target = targets.find((t) => t.id === targetId);
  return (
    <FormSection title="مقصد ارجاع" description="مرکز فیزیوتراپی و در صورت تمایل، فیزیوتراپیستی که بیمار را می‌پذیرد.">
      <Field label="مرکز فیزیوتراپی" name="targetOrganizationId" required>
        {({ id, invalid, describedBy }) => (
          <select
            id={id}
            name="targetOrganizationId"
            value={targetId}
            onChange={(e) => setTargetId(e.target.value)}
            aria-required
            aria-invalid={invalid || undefined}
            aria-describedby={describedBy}
            className={`field-control w-full cursor-pointer rounded-[10px] border bg-white px-3.5 py-2.5 text-[15px] ${invalid ? "border-danger" : "border-line-control"}`}
          >
            <option value="">انتخاب کنید</option>
            {targets.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
                {t.city ? ` (${t.city})` : ""}
              </option>
            ))}
          </select>
        )}
      </Field>
      {/* Re-keyed per center so a therapist of another center is never submitted. */}
      <SelectField
        key={targetId}
        label="فیزیوتراپیست"
        name="targetTherapistId"
        options={(target?.therapists ?? []).map((t) => ({ value: t.id, label: t.fullName }))}
        placeholder={target ? "هر فیزیوتراپیست مرکز" : "ابتدا مرکز را انتخاب کنید"}
        hint="اگر خالی بماند، فیزیوتراپیست‌های مرکز ارجاع را می‌بینند و یکی آن را می‌پذیرد."
      />
    </FormSection>
  );
}

/** One «تصویربرداری تشخیصی» row: file, kind, date, caption. */
function ImageRow({ index, onRemove }: { index: number; onRemove?: () => void }) {
  const [fileName, setFileName] = useState("");
  return (
    <li className="grid gap-4 rounded-2xl bg-surface p-4 ring-1 ring-line-soft sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr]">
      <Field label="فایل تصویر یا گزارش" name={`images.${index}.file`} hint="JPG، PNG، WebP یا PDF تا ۱۵ مگابایت">
        {({ id, invalid, describedBy }) => (
          <label
            htmlFor={id}
            className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-[10px] border border-dashed bg-white px-3.5 py-2 text-sm ${invalid ? "border-danger" : "border-line-control"} hover:border-brand-600 has-[input:focus-visible]:border-brand-600 has-[input:focus-visible]:ring-4 has-[input:focus-visible]:ring-brand-600/12`}
          >
            <ImageIcon className="size-5 shrink-0 text-brand-600" />
            <span className={`truncate ${fileName ? "text-ink" : "text-ink-faint"}`}>{fileName || "انتخاب فایل"}</span>
            <input
              id={id}
              type="file"
              name={`images.${index}.file`}
              accept={ACCEPT}
              aria-invalid={invalid || undefined}
              aria-describedby={describedBy}
              onChange={(e) => setFileName(e.target.files?.[0]?.name ?? "")}
              className="sr-only"
            />
          </label>
        )}
      </Field>
      <SelectField label="نوع تصویربرداری" name={`images.${index}.kind`} options={options("imagingKind")} placeholder="—" />
      <JalaliDateField label="تاریخ تصویربرداری" name={`images.${index}.takenOn`} />
      <TextField label="توضیح تصویر" name={`images.${index}.caption`} placeholder="مثلاً زانوی راست، نمای جانبی" className="sm:col-span-full lg:col-span-2" />
      {onRemove ? (
        <div className="flex items-end">
          <button type="button" onClick={onRemove} className="btn btn-ghost-danger min-h-10 px-3 text-sm">
            حذف این ردیف
          </button>
        </div>
      ) : null}
    </li>
  );
}

function ImagingSection() {
  // Stable keys, so removing a row keeps the files chosen in the others.
  const [rows, setRows] = useState([0]);
  const next = Math.max(...rows) + 1;
  return (
    <FormSection
      title="تصویربرداری تشخیصی"
      description="رادیوگرافی، سونوگرافی، اکو و سایر تصاویر یا گزارش‌های تشخیصی. بعد از ارسال هم از صفحه‌ی ارجاع می‌توانید تصویر اضافه کنید."
    >
      <ul className={`${Full} space-y-3`}>
        {rows.map((r) => (
          <ImageRow key={r} index={r} onRemove={rows.length > 1 ? () => setRows(rows.filter((x) => x !== r)) : undefined} />
        ))}
      </ul>
      {rows.length < MAX_ROWS ? (
        <div className={Full}>
          <button type="button" onClick={() => setRows([...rows, next])} className="btn btn-secondary min-h-10 gap-1.5 text-sm">
            <PlusIcon className="size-4" />
            افزودن تصویر دیگر
          </button>
        </div>
      ) : null}
    </FormSection>
  );
}

/** Field names, labels and order of the admission form (legacy Admission.aspx) plus imaging. */
export function ReferralForm({ targets, defaultTargetId }: { targets: ReferralTarget[]; defaultTargetId?: string }) {
  return (
    <ActionForm action={createReferralAction} className="space-y-6">
      <FormMessage />
      <TargetFields targets={targets} defaultTargetId={defaultTargetId} />
      <PatientFields />
      <FormSection title="اطلاعات پذیرش" columns={3}>
        <TextField label="وزن (کیلوگرم)" name="clinical.weightKg" inputMode="decimal" ltr />
        <SelectField label="ارجاع" name="clinical.referralSource" options={options("referral")} placeholder="—" hint="خالی: بخش جراحی همین مرکز، یا «سایر»." />
        <CheckboxGroup label="عضو هدف" name="clinical.targetBodyCodes" options={options("targetBody")} className={Full} />
        <TextAreaField label="عمل جراحی انجام شده" name="clinical.surgeryPerformed" rows={2} className={Full} />
        <TextAreaField label="تشخیص" name="clinical.diagnosisText" required rows={2} className={Full} />
        <JalaliDateField label="تاریخ جراحی" name="clinical.surgeryDate" />
        <JalaliDateField label="تاریخ شروع علائم" name="clinical.onsetDate" />
      </FormSection>
      <FormSection title="اطلاعات جراحی" columns={3}>
        <TextAreaField label="History" name="clinical.historyText" className={Full} />
        <TextAreaField label="Animal Finding" name="clinical.findingsText" className={Full} />
        <TextAreaField label="Surgery Description" name="clinical.surgeryDescription" className={Full} />
        <TextAreaField label="Note" name="clinical.notes" rows={2} className={Full} />
        <TextAreaField label="Prescription" name="clinical.prescription" rows={2} className={Full} />
        <TextAreaField label="داروهای اعلام‌شده" name="clinical.medications" rows={2} className={Full} />
        <TextAreaField label="موارد احتیاط یا منع درمان" name="clinical.precautions" rows={2} className={Full} />
      </FormSection>
      <ImagingSection />
      <FormSection title="یادداشت برای فیزیوتراپیست" columns={2}>
        <TextAreaField
          label="توضیح ارجاع"
          name="referrerNote"
          rows={3}
          className={Full}
          hint="مثلاً محدودیت حرکتی بعد از عمل، زمان شروع فیزیوتراپی، یا نکته‌ای که باید رعایت شود."
        />
      </FormSection>
      <SubmitButton>ارسال ارجاع</SubmitButton>
    </ActionForm>
  );
}
