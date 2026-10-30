"use client";

import { useState } from "react";
import { createMeasureAction, measureCommandAction, updateMeasureAction } from "@/app/actions/assessments";
import type { MeasureOption } from "@/shared/db/schema/assessments";
import { ConfirmCheck } from "@/ui/assessment/editors";
import { ActionForm, FieldError, FormMessage, SelectField, SubmitButton, TextAreaField, TextField } from "@/ui/form";
import { FormSection, Full } from "@/ui/form-section";
import { options } from "@/ui/labels";

export type MeasureDefaults = {
  measureCode: string;
  labelFa: string;
  dataType: string;
  unitCode: string | null;
  min: number | null;
  max: number | null;
  decimals: number;
  options: MeasureOption[];
  directionOfBetterment: string;
  definitionFa: string | null;
  sourceReference: string | null;
};

const cell = "w-full rounded-lg border border-line-control bg-white px-2.5 py-1.5 text-sm";

/** Levels of an ordinal scale: code, numeric value, wording and optional guide text. */
function OptionRows({ initial }: { initial: MeasureOption[] }) {
  const [count, setCount] = useState(Math.max(initial.length + 1, 3));
  return (
    <div className={Full} data-field="options">
      <p className="mb-2 text-sm font-medium text-ink-soft">سطح‌های مقیاس (برای ترتیبی و کدی)</p>
      <div className="overflow-x-auto rounded-xl border border-line-soft">
        <table className="w-full min-w-[40rem] text-right text-sm">
          <thead className="bg-[#fafbfd] text-xs text-ink-muted">
            <tr>
              <th className="px-3 py-2 font-bold">کد</th>
              <th className="px-3 py-2 font-bold">مقدار عددی</th>
              <th className="px-3 py-2 font-bold">متن سطح</th>
              <th className="px-3 py-2 font-bold">راهنمای سطح (اختیاری)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line-soft">
            {Array.from({ length: count }, (_, i) => {
              const o = initial[i];
              return (
                <tr key={i}>
                  <td className="w-24 px-2 py-1.5">
                    <input name={`options.${i}.code`} defaultValue={o?.code ?? ""} dir="ltr" aria-label={`کد سطح ${i + 1}`} className={cell} />
                  </td>
                  <td className="w-28 px-2 py-1.5">
                    <input name={`options.${i}.value`} defaultValue={o ? String(o.value) : ""} dir="ltr" inputMode="decimal" aria-label={`مقدار سطح ${i + 1}`} className={cell} />
                  </td>
                  <td className="px-2 py-1.5">
                    <input name={`options.${i}.labelFa`} defaultValue={o?.labelFa ?? ""} aria-label={`متن سطح ${i + 1}`} className={cell} />
                  </td>
                  <td className="px-2 py-1.5">
                    <input name={`options.${i}.definitionFa`} defaultValue={o?.definitionFa ?? ""} aria-label={`راهنمای سطح ${i + 1}`} className={cell} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <button type="button" onClick={() => setCount((c) => c + 1)} className="mt-2 text-sm font-semibold text-brand-600 hover:underline">
        افزودن سطح
      </button>
      <FieldError name="options" />
    </div>
  );
}

export function MeasureForm({ id, defaults }: { id?: string; defaults?: MeasureDefaults }) {
  const action = id ? updateMeasureAction.bind(null, id) : createMeasureAction;
  return (
    <ActionForm action={action} className="space-y-6">
      <FormMessage />
      <FormSection title="تعریف معیار" columns={3}>
        {id ? (
          <input type="hidden" name="measureCode" value={defaults?.measureCode} />
        ) : (
          <TextField label="کد پایدار" name="measureCode" required ltr hint="فقط حروف کوچک لاتین، عدد و _؛ پس از ساخت تغییر نمی‌کند." />
        )}
        <TextField label="عنوان فارسی" name="labelFa" required defaultValue={defaults?.labelFa} className={id ? "sm:col-span-2" : undefined} />
        <SelectField label="نوع داده" name="dataType" required options={options("measureType")} defaultValue={defaults?.dataType ?? "numeric"} />
        <TextField label="واحد" name="unitCode" ltr defaultValue={defaults?.unitCode ?? ""} hint="مثل kg، cm، deg. برای مقیاس ترتیبی: score" />
        <SelectField label="جهت بهبود" name="directionOfBetterment" required options={options("direction")} defaultValue={defaults?.directionOfBetterment ?? "none"} />
        <TextField label="حداقل" name="min" ltr inputMode="decimal" defaultValue={defaults?.min ?? ""} />
        <TextField label="حداکثر" name="max" ltr inputMode="decimal" defaultValue={defaults?.max ?? ""} />
        <TextField label="رقم اعشار" name="decimals" ltr inputMode="numeric" defaultValue={String(defaults?.decimals ?? 0)} />
        <OptionRows initial={defaults?.options ?? []} />
        <TextAreaField label="راهنمای مقیاس (نمایش کنار فرم)" name="definitionFa" rows={3} defaultValue={defaults?.definitionFa} className={Full} />
        <TextAreaField label="منبع و یادداشت تأیید" name="sourceReference" rows={2} defaultValue={defaults?.sourceReference} className={Full} />
      </FormSection>
      <SubmitButton>{id ? "ذخیره پیش‌نویس" : "ساخت پیش‌نویس معیار"}</SubmitButton>
    </ActionForm>
  );
}

export function MeasureCommand({
  id,
  command,
  label,
  confirm,
  variant = "primary",
}: {
  id: string;
  command: "adopt" | "publish" | "new-version" | "retire";
  label: string;
  confirm?: string;
  variant?: "primary" | "secondary";
}) {
  return (
    <ActionForm action={measureCommandAction.bind(null, id, command)} className="space-y-3">
      <FormMessage />
      {confirm ? <ConfirmCheck>{confirm}</ConfirmCheck> : null}
      <SubmitButton variant={variant}>{label}</SubmitButton>
    </ActionForm>
  );
}
