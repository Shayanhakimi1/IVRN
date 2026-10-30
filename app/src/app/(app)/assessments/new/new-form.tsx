"use client";

import { createAssessmentAction } from "@/app/actions/assessments";
import { ActionForm, FieldError, FormMessage, JalaliDateField, SelectField, SubmitButton } from "@/ui/form";
import { options } from "@/ui/labels";

export type FormChoice = { value: string; name: string; track: string; version: string; description: string | null };

/**
 * Step ۲ «مسیر ارزیابی»: which form (common, a track, or combined) and what kind of assessment.
 * Every track form already contains the common section (requirements §6, AC-03).
 */
export function NewAssessmentForm({ episodeId, templates, today, suggested }: { episodeId: string; templates: FormChoice[]; today: string; suggested?: string }) {
  return (
    <ActionForm action={createAssessmentAction.bind(null, episodeId)} className="space-y-5">
      <FormMessage />
      <fieldset data-field="templateId">
        <legend className="mb-1 text-sm font-bold text-ink">
          انتخاب مسیر بالینی و فرم <span className="text-danger">*</span>
        </legend>
        <p className="mb-3 text-xs text-ink-muted">بخش مشترک (وزن، BCS، MCS، درد و تاریخچه) در همه‌ی فرم‌ها هست؛ فرم مسیر، فیلدهای اختصاصی همان مسیر را اضافه می‌کند.</p>
        <div className="grid gap-2.5 sm:grid-cols-2">
          {templates.map((t) => (
            <label
              key={t.value}
              className="flex cursor-pointer gap-3 rounded-xl border border-line-soft bg-white p-3.5 has-[input:checked]:border-brand-500 has-[input:checked]:bg-brand-50 has-[input:focus-visible]:ring-4 has-[input:focus-visible]:ring-brand-600/12"
            >
              <input type="radio" name="templateId" value={t.value} defaultChecked={t.value === suggested} className="mt-1 accent-brand-600" />
              <span className="min-w-0">
                <span className="block font-bold text-ink">{t.name}</span>
                <span className="num block text-xs text-ink-muted">
                  {t.track} · نسخه {t.version}
                </span>
                {t.description ? <span className="mt-1 block text-xs leading-6 text-ink-soft">{t.description}</span> : null}
              </span>
            </label>
          ))}
        </div>
        <FieldError name="templateId" />
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField label="نوع ارزیابی" name="kind" required options={options("assessmentKind")} defaultValue="initial" />
        <JalaliDateField label="تاریخ ارزیابی" name="assessedOn" defaultIso={today} hint="برای ثبت ارزیابی گذشته، تاریخ همان روز را بزنید." />
      </div>
      <SubmitButton>شروع ارزیابی (پیش‌نویس)</SubmitButton>
    </ActionForm>
  );
}
