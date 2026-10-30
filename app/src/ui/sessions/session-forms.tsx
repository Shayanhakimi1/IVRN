"use client";

import { useState } from "react";
import {
  addModalityAction,
  cancelSessionAction,
  deleteModalityAction,
  finalizeSessionAction,
  recordSessionAction,
  updateModalityAction,
} from "@/app/actions/sessions";
import { toFaDigits } from "@/shared/dates/jalali";
import type { ModalityParameter } from "@/shared/db/schema/sessions";
import { ActionForm, Field, FormMessage, JalaliDateField, LeaveGuard, SelectField, SubmitButton, TextAreaField, TextField, useFormCtx } from "../form";
import { options } from "../labels";

// ---------------------------------------------------------------------------
// Record the session (requirements §6.5 fields)
// ---------------------------------------------------------------------------

type RecordValues = {
  status: string;
  finalized: boolean;
  startedTime: string | null;
  endedTime: string | null;
  preSessionNotes: string | null;
  preNewSymptoms: string | null;
  preFunctionStatus: string | null;
  prePainScore: number | null;
  toleranceCode: string | null;
  overallResponse: string | null;
  postSessionStatus: string | null;
  responseNotes: string | null;
  adverseEvent: string | null;
  protocolChange: string | null;
  exerciseNotes: string | null;
  nextPlan: string | null;
  followUpDate: string | null;
  needsComprehensiveAssessment: boolean;
};

/** Pain 0–10 as a row of buttons (approved prototype), with «ثبت نشده». */
function PainScale({ name, label: title, value }: { name: string; label: string; value: number | null }) {
  return (
    <fieldset data-field={name}>
      <legend className="mb-2 text-sm font-medium text-ink-soft">{title}</legend>
      <div role="radiogroup" className="flex flex-wrap gap-1.5">
        <label className="grid h-10 cursor-pointer place-items-center rounded-[9px] border border-line-control bg-white px-3 text-xs text-ink-muted has-[input:checked]:border-ink-faint has-[input:checked]:bg-surface-sunk">
          <input type="radio" name={name} value="" defaultChecked={value === null} className="sr-only" />
          ثبت نشده
        </label>
        {Array.from({ length: 11 }, (_, n) => (
          <label
            key={n}
            className="grid size-10 cursor-pointer place-items-center rounded-[9px] border border-line-control bg-white text-sm font-bold text-ink-soft has-[input:checked]:border-brand-600 has-[input:checked]:bg-brand-600 has-[input:checked]:text-white has-[input:focus-visible]:ring-4 has-[input:focus-visible]:ring-brand-600/20"
          >
            <input type="radio" name={name} value={n} defaultChecked={value === n} className="sr-only" />
            <span className="num">{toFaDigits(n)}</span>
          </label>
        ))}
      </div>
      <p className="mt-1 flex justify-between text-xs text-ink-faint">
        <span>۰ = بدون درد</span>
        <span>۱۰ = بیشترین شدت</span>
      </p>
    </fieldset>
  );
}

function FormPart({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-4 border-t border-line-soft pt-5 first:border-t-0 first:pt-0">
      <h3 className="text-sm font-extrabold text-ink">{title}</h3>
      {children}
    </section>
  );
}

function ChoiceChips({ name, label: title, choices, value, required }: { name: string; label: string; choices: { value: string; label: string }[]; value: string | null; required?: boolean }) {
  const { errorFor } = useFormCtx();
  const error = errorFor(name);
  return (
    <fieldset data-field={name}>
      <legend className="mb-2 text-sm font-medium text-ink-soft">
        {title}
        {required ? <span className="text-danger"> *</span> : null}
      </legend>
      <div role="radiogroup" className="flex flex-wrap gap-2">
        <label className="choice-chip">
          <input type="radio" name={name} value="" defaultChecked={!value} className="sr-only" />
          <span aria-hidden className="choice-chip-box rounded-full" />
          ثبت نشده
        </label>
        {choices.map((c) => (
          <label key={c.value} className="choice-chip">
            <input type="radio" name={name} value={c.value} defaultChecked={value === c.value} className="sr-only" />
            <span aria-hidden className="choice-chip-box rounded-full" />
            {c.label}
          </label>
        ))}
      </div>
      {error ? <p className="field-error mt-1.5 text-[13px] text-danger">{error}</p> : null}
    </fieldset>
  );
}

/**
 * Requirements §6.5 «فرم کوتاه جلسه درمان» with the approved prototype's «جلسه» tab: before the
 * treatment, response and safety, exercises and dose, next plan. Services and selected
 * measurements are recorded in their own sections of the page.
 */
export function RecordSessionForm({ sessionId, values: v }: { sessionId: string; values: RecordValues }) {
  return (
    <ActionForm action={recordSessionAction.bind(null, sessionId)} className="space-y-5">
      <LeaveGuard />
      <FormMessage />
      <FormPart title="مشخصات جلسه">
        {v.status === "scheduled" ? (
          <>
            <input type="hidden" name="markCompletedField" value="1" />
            <label className="choice-chip">
              <input type="checkbox" name="markCompleted" className="sr-only" />
              <span aria-hidden className="choice-chip-box" />
              جلسه انجام شد
            </label>
          </>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="شروع واقعی" name="startedTime" type="time" step={300} ltr defaultValue={v.startedTime ?? ""} hint="خالی = همان ساعت نوبت" />
          <TextField label="پایان واقعی" name="endedTime" type="time" step={300} ltr defaultValue={v.endedTime ?? ""} />
        </div>
      </FormPart>

      <FormPart title="پیش از درمان">
        <TextAreaField label="علائم جدید" name="preNewSymptoms" rows={2} defaultValue={v.preNewSymptoms} placeholder="مثلاً از دیروز لنگش اندام عقب راست بیشتر شده؛ اشتها طبیعی" />
        <ChoiceChips name="preFunctionStatus" label="وضعیت عملکرد نسبت به جلسه‌ی قبل" choices={options("functionTrend")} value={v.preFunctionStatus} />
        <PainScale name="prePainScore" label="درد پیش از جلسه (در صورت ارتباط)" value={v.prePainScore} />
        <TextAreaField label="یادداشت پیش از جلسه" name="preSessionNotes" rows={2} defaultValue={v.preSessionNotes} hint="موارد احتیاط این دوره بالای صفحه آمده است." />
      </FormPart>

      <FormPart title="پاسخ و ایمنی">
        <ChoiceChips name="overallResponse" label="پاسخ کلی بیمار" choices={options("sessionResponse")} value={v.overallResponse} />
        <ChoiceChips name="toleranceCode" label="تحمل جلسه" choices={options("tolerance")} value={v.toleranceCode} required />
        <ChoiceChips name="postSessionStatus" label="وضعیت پس از جلسه" choices={options("postSessionStatus")} value={v.postSessionStatus} />
        <TextAreaField label="پاسخ بیمار" name="responseNotes" rows={2} defaultValue={v.responseNotes} placeholder="مثلاً بعد از تردمیل آبی گام‌ها بلندتر و قرینه‌تر شد" />
        <TextAreaField label="عارضه یا رویداد ناخواسته" name="adverseEvent" rows={2} defaultValue={v.adverseEvent} hint="اگر چیزی رخ نداد خالی بگذارید." />
        <TextAreaField label="دلیل توقف یا اصلاح پروتکل" name="protocolChange" rows={2} defaultValue={v.protocolChange} placeholder="مثلاً شدت لیزر به دلیل حساسیت پوست از ۸ به ۶ ژول کم شد" />
      </FormPart>

      <FormPart title="تمرین‌ها و دوز تمرین">
        <TextAreaField label="تمرین‌ها و دوز تمرین" name="exerciseNotes" rows={2} defaultValue={v.exerciseNotes} placeholder="نوع تمرین، تکرار، مدت، سطح کمک و تحمل بیمار؛ مثلاً نشستن و برخاستن ۳ ست ۸ تکرار، بدون کمک" />
      </FormPart>

      <FormPart title="برنامه بعدی">
        <TextAreaField label="برنامه جلسه بعد" name="nextPlan" rows={2} defaultValue={v.nextPlan} placeholder="هدف جلسه بعد یا ارزیابی مورد نیاز" />
        <div className="grid gap-4 sm:grid-cols-2">
          <JalaliDateField label="تاریخ پیگیری" name="followUpDate" defaultIso={v.followUpDate} />
        </div>
        <label className="choice-chip">
          <input type="checkbox" name="needsComprehensiveAssessment" defaultChecked={v.needsComprehensiveAssessment} className="sr-only" />
          <span aria-hidden className="choice-chip-box" />
          نیاز به ارزیابی جامع دارد
        </label>
        <p className="text-xs text-ink-muted">تمرین خانگی در صفحه‌ی دوره، بخش «تمرین در منزل»، تجویز می‌شود.</p>
      </FormPart>
      {v.finalized ? <TextField label="دلیل اصلاح جلسه‌ی نهایی‌شده" name="amendReason" required hint="در سابقه‌ی ممیزی ثبت می‌شود." /> : null}
      <SubmitButton>{v.finalized ? "ثبت اصلاحیه" : "ذخیره جلسه"}</SubmitButton>
    </ActionForm>
  );
}

// ---------------------------------------------------------------------------
// Services — legacy MedServiceReg.aspx «ثبت خدمات درمانی»
// ---------------------------------------------------------------------------

export type ModalityDef = { id: string; modalityCode: string; labelFa: string; parameterSchema: ModalityParameter[] };

export type ModalityRow = {
  id: string;
  labelFa: string;
  parameterSchema: ModalityParameter[];
  regionCode: string | null;
  progressRating: string | null;
  exerciseMinutes: number | null;
  feeAmount: number | null;
  performedParameters: Record<string, string | number>;
  prescribedParameters?: Record<string, string | number>;
};

/** One parameter input: «تجویزشده» (prescribed.*) or «اجراشده» (parameters.*). */
function ParameterInput({ p, prefix, value, label: title }: { p: ModalityParameter; prefix: "prescribed" | "parameters"; value: string | number | undefined; label: string }) {
  return p.type === "option" ? (
    <SelectField
      label={title}
      name={`${prefix}.${p.key}`}
      options={(p.options ?? []).map((o) => ({ value: o.value, label: o.labelFa }))}
      defaultValue={value !== undefined ? String(value) : undefined}
      placeholder="—"
    />
  ) : (
    <TextField
      label={title}
      name={`${prefix}.${p.key}`}
      type="number"
      min={p.min}
      max={p.max}
      step={p.step ?? "any"}
      ltr
      defaultValue={value !== undefined ? String(value) : ""}
    />
  );
}

/**
 * §6.5 / §6.6: each parameter as prescribed and as actually performed, side by side, with its
 * unit and range. The prescription starts from the last session's when there is one.
 */
function ParameterFields({
  schema,
  values = {},
  prescribed = {},
  open = false,
}: {
  schema: ModalityParameter[];
  values?: Record<string, string | number>;
  prescribed?: Record<string, string | number>;
  open?: boolean;
}) {
  if (schema.length === 0) return null;
  return (
    <details open={open} className="rounded-xl bg-surface px-3 py-2 ring-1 ring-line-soft">
      <summary className="cursor-pointer py-1 text-sm font-semibold text-ink-soft">پارامترهای تجویزشده و اجراشده</summary>
      <p className="pt-1 text-xs text-ink-muted">اگر همان تجویز اجرا شد، اجراشده را هم همان بنویسید؛ تفاوت این دو یعنی پروتکل در جلسه تغییر کرد.</p>
      <div className="divide-y divide-line-soft">
        {schema.map((p) => {
          const name = p.unit ? `${p.labelFa} (${p.unit})` : p.labelFa;
          return (
            <div key={p.key} className="py-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <ParameterInput p={p} prefix="prescribed" value={prescribed[p.key]} label={`${name} — تجویزشده`} />
                <ParameterInput p={p} prefix="parameters" value={values[p.key]} label={`${name} — اجراشده`} />
              </div>
              {p.min !== undefined && p.max !== undefined ? (
                <p className="num mt-1 text-xs text-ink-faint">
                  بازه‌ی مجاز: {toFaDigits(p.min)} تا {toFaDigits(p.max)}
                </p>
              ) : null}
            </div>
          );
        })}
      </div>
    </details>
  );
}

/** The legacy row fields: عضو هدف · ارزیابی پیشرفت · زمان تمرین · هزینه. */
/** Fee policy for the service forms: the center's price per service and whether it may be changed. */
export type FeePolicy = { prices: Record<string, number | null>; canEdit: boolean };

function LegacyServiceFields({ values, fee }: { values?: Partial<ModalityRow>; fee: { value: number | null | undefined; canEdit: boolean } }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <SelectField label="عضو هدف" name="regionCode" options={options("targetBody")} defaultValue={values?.regionCode} placeholder="—" />
      <SelectField label="ارزیابی پیشرفت" name="progressRating" options={options("progress")} defaultValue={values?.progressRating} placeholder="—" />
      <TextField
        label="زمان تمرین (دقیقه)"
        name="exerciseMinutes"
        type="number"
        min={1}
        max={600}
        ltr
        defaultValue={values?.exerciseMinutes != null ? String(values.exerciseMinutes) : ""}
      />
      <TextField
        label="هزینه (ریال)"
        name="feeAmount"
        inputMode="numeric"
        ltr
        readOnly={!fee.canEdit}
        defaultValue={fee.value != null ? String(fee.value) : ""}
        hint={fee.canEdit ? undefined : "تعرفه‌ی مرکز"}
      />
    </div>
  );
}

/** Lives inside the ActionForm so a successful add resets the chosen service too. */
function AddServiceFields({
  definitions,
  finalized,
  fees,
  lastPrescribed,
}: {
  definitions: ModalityDef[];
  finalized: boolean;
  fees: FeePolicy;
  lastPrescribed: Record<string, Record<string, string | number>>;
}) {
  const [selected, setSelected] = useState("");
  const def = definitions.find((d) => d.id === selected);
  return (
    <>
      <Field label="ثبت سرویس" name="modalityDefinitionId" required>
        {({ id, invalid, describedBy }) => (
          <select
            id={id}
            name="modalityDefinitionId"
            value={selected}
            onChange={(e) => setSelected(e.target.value)}
            aria-invalid={invalid || undefined}
            aria-describedby={describedBy}
            className="w-full cursor-pointer rounded-[10px] border border-line-control bg-white px-3.5 py-2.5 text-[15px] sm:max-w-sm"
          >
            <option value="">—</option>
            {definitions.map((d) => (
              <option key={d.id} value={d.id}>
                {d.labelFa}
              </option>
            ))}
          </select>
        )}
      </Field>
      {def ? (
        <div key={def.id} className="reveal space-y-4">
          <LegacyServiceFields fee={{ value: fees.prices[def.id], canEdit: fees.canEdit }} />
          <ParameterFields schema={def.parameterSchema} prescribed={lastPrescribed[def.id]} values={lastPrescribed[def.id]} open />
          {lastPrescribed[def.id] ? <p className="text-xs text-ink-muted">تجویز از جلسه‌ی قبلی همین دوره آمده است؛ هر تغییری را اصلاح کنید.</p> : null}
          {finalized ? <TextField label="دلیل اصلاح جلسه‌ی نهایی‌شده" name="amendReason" required /> : null}
        </div>
      ) : null}
    </>
  );
}

export function AddModalityForm({
  sessionId,
  definitions,
  finalized,
  fees,
  lastPrescribed = {},
}: {
  sessionId: string;
  definitions: ModalityDef[];
  finalized: boolean;
  fees: FeePolicy;
  lastPrescribed?: Record<string, Record<string, string | number>>;
}) {
  return (
    <ActionForm action={addModalityAction.bind(null, sessionId)} resetOnSuccess className="space-y-4">
      <AddServiceFields definitions={definitions} finalized={finalized} fees={fees} lastPrescribed={lastPrescribed} />
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton variant="secondary">ثبت اطلاعات</SubmitButton>
        <FormMessage />
      </div>
    </ActionForm>
  );
}

/** Fill in or correct one service row (e.g. a service chosen at booking time). */
export function EditModalityForm({ row, finalized, canEditFee }: { row: ModalityRow; finalized: boolean; canEditFee: boolean }) {
  return (
    <details className="mt-2">
      <summary className="cursor-pointer text-sm font-semibold text-brand-700">ویرایش اطلاعات این سرویس</summary>
      <ActionForm action={updateModalityAction.bind(null, row.id)} className="mt-3 space-y-4">
        <LegacyServiceFields values={row} fee={{ value: row.feeAmount, canEdit: canEditFee }} />
        <ParameterFields schema={row.parameterSchema} values={row.performedParameters} prescribed={row.prescribedParameters} />
        {finalized ? <TextField label="دلیل اصلاح جلسه‌ی نهایی‌شده" name="amendReason" required /> : null}
        <div className="flex flex-wrap items-center gap-3">
          <SubmitButton variant="secondary">ثبت اطلاعات</SubmitButton>
          <FormMessage />
        </div>
      </ActionForm>
    </details>
  );
}

function DeleteButton() {
  const { pending } = useFormCtx();
  return (
    <button type="submit" disabled={pending} className="btn btn-ghost-danger min-h-8 px-3 text-xs">
      حذف
    </button>
  );
}

export function DeleteModalityButton({ modalityId }: { modalityId: string }) {
  return (
    <ActionForm action={deleteModalityAction.bind(null, modalityId)}>
      <DeleteButton />
    </ActionForm>
  );
}

// ---------------------------------------------------------------------------
// Finalize, cancel, no-show
// ---------------------------------------------------------------------------

export function FinalizeButton({ sessionId }: { sessionId: string }) {
  return (
    <ActionForm action={finalizeSessionAction.bind(null, sessionId)} className="flex flex-wrap items-center gap-3">
      <SubmitButton>نهایی‌سازی جلسه</SubmitButton>
      <FormMessage />
    </ActionForm>
  );
}

export function CancelSessionForm({ sessionId, canNoShow, inSeries = false }: { sessionId: string; canNoShow: boolean; inSeries?: boolean }) {
  return (
    <ActionForm action={cancelSessionAction.bind(null, sessionId)} className="space-y-3">
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="نوع">
        <label className="choice-chip">
          <input type="radio" name="kind" value="cancelled" defaultChecked className="sr-only" />
          <span aria-hidden className="choice-chip-box rounded-full" />
          لغو نوبت
        </label>
        {canNoShow ? (
          <label className="choice-chip">
            <input type="radio" name="kind" value="no_show" className="sr-only" />
            <span aria-hidden className="choice-chip-box rounded-full" />
            عدم مراجعه
          </label>
        ) : null}
      </div>
      <TextField label="دلیل" name="reason" required />
      {inSeries ? (
        <label className="choice-chip">
          <input type="checkbox" name="wholeSeries" className="sr-only" />
          <span aria-hidden className="choice-chip-box" />
          نوبت‌های بعدی همین سری هم لغو شوند
        </label>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton variant="danger">ثبت</SubmitButton>
        <FormMessage />
      </div>
    </ActionForm>
  );
}
