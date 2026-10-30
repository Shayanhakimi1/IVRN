"use client";

import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { evaluate, type AnswerValue } from "@/modules/assessments/rules";
import type { SnapshotField, TemplateSnapshot } from "@/shared/db/schema/assessments";
import { isoToJalali, jalaliToIso, maskJalaliTyping, toFaDigits } from "@/shared/dates/jalali";
import { Field } from "@/ui/form";
import { label, unitLabel } from "@/ui/labels";

/**
 * Renders a published form version (its frozen snapshot) as inputs. Visibility rules run
 * live; hidden fields sit in a disabled fieldset so they are not submitted. Every field can
 * say why there is no value, which is never the same as zero (requirements §6, AC-04).
 */

export type InitialAnswer = { value: AnswerValue; missingReason: string | null };
/** Keyed by `${fieldId}|${instanceKey}`. */
export type InitialAnswers = Record<string, InitialAnswer>;

const cls =
  "field-control w-full rounded-[10px] border border-line-control bg-white px-3.5 py-2.5 text-[15px] text-ink outline-none transition-[border-color,box-shadow] duration-150 focus:border-brand-600 focus:ring-4 focus:ring-brand-600/12 disabled:bg-surface-sunk disabled:text-ink-faint";
const MISSING = ["not_assessed", "not_assessable", "not_available"] as const;

const instancesOf = (f: SnapshotField) => (f.repeatPer === "limb" ? ["LF", "RF", "LH", "RH"] : f.repeatPer === "gait_context" ? ["stance", "walk", "trot"] : [""]);
const instanceLabel = (f: SnapshotField, inst: string) => (f.repeatPer === "limb" ? label("limb", inst) : f.repeatPer === "gait_context" ? label("gait", inst) : "");
const inputName = (prefix: "a" | "m", f: SnapshotField, inst: string) => `${prefix}.${f.key}${inst ? `.${inst}` : ""}`;
const errorName = (f: SnapshotField, inst: string) => `answers.${f.key}${inst ? `.${inst}` : ""}`;

/** Reads the current form values for the condition engine (same shape the server uses). */
function readValues(form: HTMLFormElement, snapshot: TemplateSnapshot) {
  const fd = new FormData(form);
  const out: Record<string, AnswerValue | AnswerValue[]> = {};
  for (const f of snapshot.fields) {
    const read = (inst: string): AnswerValue => {
      if (fd.get(inputName("m", f, inst))) return undefined;
      if (f.type === "multi_select") return fd.getAll(`${inputName("a", f, inst)}[]`).map(String).filter(Boolean);
      const v = fd.get(inputName("a", f, inst));
      if (v === null || v === "") return undefined;
      if (f.type === "number" || f.type === "integer" || (f.type === "measurement" && f.measure?.dataType === "numeric")) return Number(v);
      if (f.type === "boolean") return v === "true";
      return String(v);
    };
    out[f.key] = f.repeatPer === "none" ? read("") : instancesOf(f).map(read);
  }
  return out;
}

export function AssessmentFields({ snapshot, initial, children }: { snapshot: TemplateSnapshot; initial: InitialAnswers; children?: ReactNode }) {
  const initialValues = useMemo(() => {
    const out: Record<string, AnswerValue | AnswerValue[]> = {};
    for (const f of snapshot.fields) {
      const get = (inst: string) => {
        const a = initial[`${f.id}|${inst}`];
        return a && !a.missingReason ? a.value : undefined;
      };
      out[f.key] = f.repeatPer === "none" ? get("") : instancesOf(f).map(get);
    }
    return out;
  }, [snapshot, initial]);
  const [values, setValues] = useState(initialValues);
  const lookup = (key: string) => values[key];
  const visible = (f: SnapshotField) => !f.visibleWhen || evaluate(f.visibleWhen, lookup);
  const required = (f: SnapshotField) => f.required === true || (f.required ? evaluate(f.required, lookup) : false);

  const onChange = (e: FormEvent<HTMLDivElement>) => {
    const form = (e.target as HTMLElement).closest("form");
    if (form) setValues(readValues(form, snapshot));
  };

  // A section whose fields are all hidden (e.g. a track not covered in a combined form) is hidden too.
  const shown = snapshot.sections.filter((s) => snapshot.fields.some((f) => f.section === s.key && visible(f)));

  return (
    <div onChange={onChange} className="space-y-6">
      {shown.length > 2 ? (
        <nav aria-label="بخش‌های فرم" className="sticky top-18 z-10 -mx-1 flex gap-1.5 overflow-x-auto rounded-2xl bg-surface/95 px-1 py-2 backdrop-blur">
          {shown.map((s, i) => (
            <a
              key={s.key}
              href={`#section-${s.key}`}
              className="num shrink-0 whitespace-nowrap rounded-full border border-line-soft bg-white px-3 py-1.5 text-xs font-semibold text-ink-soft hover:border-brand-500 hover:text-brand-700"
            >
              {toFaDigits(i + 1)}. {s.labelFa}
            </a>
          ))}
        </nav>
      ) : null}
      {snapshot.sections.map((s) => {
        const fields = snapshot.fields.filter((f) => f.section === s.key);
        if (fields.length === 0) return null;
        return (
          <section
            key={s.key}
            id={`section-${s.key}`}
            hidden={!shown.includes(s)}
            className="scroll-mt-32 rounded-[15px] border border-line-soft bg-surface-raised p-5 shadow-soft sm:p-6"
          >
            <h2 className="mb-4 text-[15px] font-extrabold text-ink">{s.labelFa}</h2>
            <div className="grid gap-5 lg:grid-cols-2">
              {fields.map((f) => {
                const show = visible(f);
                return (
                  <fieldset key={f.id} disabled={!show} hidden={!show} className={f.repeatPer !== "none" || f.type === "measurement" || f.type === "text" ? "lg:col-span-2" : ""}>
                    <FieldBlock f={f} required={required(f)} initial={initial} />
                  </fieldset>
                );
              })}
            </div>
            {fields.some((f) => f.key === "initial_weight") ? <WeightChange start={values.initial_weight} current={values.weight} /> : null}
          </section>
        );
      })}
      {children}
    </div>
  );
}

const kg = (n: number) => toFaDigits(n.toLocaleString("en-US", { maximumFractionDigits: 1, minimumFractionDigits: 1 }));

/**
 * The approved prototype's «تغییر وزن نسبت به شروع» and «درصد کاهش وزن از وزن اولیه», live from the
 * form's start and current weight. Descriptive only; not computed without both values (> 0).
 */
function WeightChange({ start, current }: { start: unknown; current: unknown }) {
  const a = typeof start === "number" ? start : NaN;
  const c = typeof current === "number" ? current : NaN;
  const ok = a > 0 && c > 0;
  const d = ok ? c - a : 0;
  const p = ok ? (d / a) * 100 : 0;
  return (
    <div className="mt-5 grid gap-3 sm:grid-cols-2" aria-live="polite">
      <div className="rounded-xl bg-surface p-4 ring-1 ring-line-soft">
        <p className="text-xs text-ink-muted">تغییر وزن نسبت به شروع</p>
        <p className="num mt-1 text-xl font-extrabold text-ink" dir="ltr">
          {ok ? `${d > 0 ? "+" : d < 0 ? "−" : ""}${kg(Math.abs(d))} kg` : "—"}
        </p>
        <p className="mt-0.5 text-xs text-ink-muted">{ok ? (d < 0 ? `کاهش ${kg(-d)} کیلوگرم نسبت به پایه` : "تغییر وزن نسبت به خط پایه") : "با ثبت وزن پایه و فعلی محاسبه می‌شود."}</p>
      </div>
      <div className="rounded-xl bg-surface p-4 ring-1 ring-line-soft">
        <p className="text-xs text-ink-muted">درصد کاهش وزن از وزن اولیه</p>
        <p className="num mt-1 text-xl font-extrabold text-ink" dir="ltr">
          {ok ? `${p > 0 ? "+" : p < 0 ? "−" : ""}${toFaDigits(Math.abs(p).toFixed(1))}٪` : "—"}
        </p>
        <p className="mt-0.5 text-xs text-ink-muted">محاسبه توصیفی؛ هدف و سرعت مناسب باید برای بیمار تعیین شود.</p>
      </div>
    </div>
  );
}

function FieldBlock({ f, required, initial }: { f: SnapshotField; required: boolean; initial: InitialAnswers }) {
  const unit = f.measure ? f.measure.unit : f.unit;
  const guide = f.measure?.definitionFa;
  if (f.repeatPer === "none") {
    return <Instance f={f} inst="" title={f.labelFa} required={required} unit={unit} guide={guide} initial={initial[`${f.id}|`]} />;
  }
  return (
    <div className="rounded-xl border border-line-soft p-4">
      <p className="text-sm font-bold text-ink-soft">
        {f.labelFa}
        {required ? <span className="text-danger"> *</span> : null}
        {unit ? <span className="ms-2 text-xs font-normal text-ink-muted">واحد: {unitLabel(unit)}</span> : null}
      </p>
      {f.helpFa ? <p className="mt-1 text-xs text-ink-muted">{f.helpFa}</p> : null}
      {guide ? <Guide text={guide} /> : null}
      <div className="mt-3 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {instancesOf(f).map((inst) => (
          <Instance key={inst} f={f} inst={inst} title={instanceLabel(f, inst)} required={required} unit={null} initial={initial[`${f.id}|${inst}`]} compact />
        ))}
      </div>
    </div>
  );
}

/** How to measure or score: in view when short, one tap away when long. */
function Guide({ text }: { text: string }) {
  if (text.length <= 220) {
    return (
      <p className="mt-2 rounded-lg bg-info-50 px-3 py-2 text-xs leading-6 text-ink-soft">
        <span className="font-bold text-info">راهنما: </span>
        {text}
      </p>
    );
  }
  return (
    <details className="mt-2 rounded-lg bg-info-50 px-3 py-2 text-xs text-ink-soft">
      <summary className="cursor-pointer font-bold text-info">راهنمای اندازه‌گیری و نمره‌دهی</summary>
      <p className="mt-1 whitespace-pre-line leading-6">{text}</p>
    </details>
  );
}

/**
 * Text inside the empty input: the form's example. A number input is left-to-right, so it shows
 * only the example number (e.g. «۲۴٫۵» of «مثلاً ۲۴٫۵»); the allowed range is in the hint below.
 */
function placeholderOf(f: SnapshotField) {
  if (!f.exampleFa) return undefined;
  const numeric = f.type === "number" || f.type === "integer" || (f.type === "measurement" && f.measure?.dataType === "numeric");
  if (!numeric) return f.exampleFa;
  return /[0-9۰-۹][0-9۰-۹.٫/]*/.exec(f.exampleFa)?.[0];
}

function Instance({
  f,
  inst,
  title,
  required,
  unit,
  guide,
  initial,
  compact = false,
}: {
  f: SnapshotField;
  inst: string;
  title: string;
  required: boolean;
  unit: string | null;
  guide?: string | null;
  initial?: InitialAnswer;
  compact?: boolean;
}) {
  const [missing, setMissing] = useState(initial?.missingReason ?? "");
  const hint = [f.helpFa && !compact ? f.helpFa : null, unit ? `واحد: ${unitLabel(unit)}` : null, rangeHint(f)].filter(Boolean).join(" · ") || undefined;
  return (
    <Field label={title} name={errorName(f, inst)} required={required && !compact} hint={hint}>
      {({ id, invalid, describedBy }) => (
        <div className="space-y-2">
          {guide ? <Guide text={guide} /> : null}
          <ValueInput f={f} inst={inst} id={id} invalid={invalid} describedBy={describedBy} disabled={Boolean(missing)} initial={initial} placeholder={placeholderOf(f)} />
          <label className="flex items-center gap-2 text-xs text-ink-muted">
            <span className="shrink-0">بدون مقدار:</span>
            <select
              name={inputName("m", f, inst)}
              value={missing}
              onChange={(e) => setMissing(e.target.value)}
              className="rounded-lg border border-line-control bg-white px-2 py-1 text-xs"
              aria-label={`علت نبود مقدار برای ${f.labelFa}${inst ? ` (${title})` : ""}`}
            >
              <option value="">مقدار ثبت می‌شود</option>
              {MISSING.map((m) => (
                <option key={m} value={m}>
                  {label("missing", m)}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
    </Field>
  );
}

function rangeHint(f: SnapshotField) {
  const min = f.measure ? f.measure.min : f.validation.min;
  const max = f.measure ? f.measure.max : f.validation.max;
  if (f.type === "measurement" && f.measure?.dataType !== "numeric") return null;
  if (min == null && max == null) return null;
  return `بازه: ${toFaDigits(min ?? "…")} تا ${toFaDigits(max ?? "…")}`;
}

function ValueInput({
  f,
  inst,
  id,
  invalid,
  describedBy,
  disabled,
  initial,
  placeholder,
}: {
  f: SnapshotField;
  inst: string;
  id: string;
  invalid: boolean;
  describedBy?: string;
  disabled: boolean;
  initial?: InitialAnswer;
  placeholder?: string;
}) {
  const name = inputName("a", f, inst);
  const v = initial && !initial.missingReason ? initial.value : undefined;
  const common = { id, "aria-invalid": invalid || undefined, "aria-describedby": describedBy, disabled };
  const border = invalid ? "border-danger" : "";

  const options: { code: string; labelFa: string; definitionFa?: string | null }[] =
    f.type === "measurement" ? (f.measure?.options ?? []).map((o) => ({ code: o.code, labelFa: o.labelFa, definitionFa: o.definitionFa })) : f.options;
  const isNumeric = f.type === "number" || f.type === "integer" || (f.type === "measurement" && f.measure?.dataType === "numeric");

  // A short whole-number scale (e.g. pain 0–10) is a row of buttons, as in the approved prototype.
  const min = f.measure ? f.measure.min : f.validation.min;
  const max = f.measure ? f.measure.max : f.validation.max;
  const decimals = f.measure ? f.measure.decimals : (f.validation.decimals ?? (f.type === "integer" ? 0 : 1));
  if (isNumeric && min != null && max != null && decimals === 0 && max - min <= 10 && max > min) {
    const steps = Array.from({ length: max - min + 1 }, (_, i) => min + i);
    return (
      <div role="radiogroup" aria-labelledby={id} aria-describedby={describedBy} className="flex flex-wrap gap-1.5">
        {steps.map((n) => (
          <label
            key={n}
            className="grid size-10 cursor-pointer place-items-center rounded-[9px] border border-line-control bg-white text-sm font-bold text-ink-soft has-[input:checked]:border-brand-600 has-[input:checked]:bg-brand-600 has-[input:checked]:text-white has-[input:disabled]:cursor-not-allowed has-[input:disabled]:opacity-50 has-[input:focus-visible]:ring-4 has-[input:focus-visible]:ring-brand-600/20"
          >
            <input type="radio" name={name} value={n} defaultChecked={v !== undefined && Number(v) === n} disabled={disabled} className="sr-only" />
            <span className="num">{toFaDigits(n)}</span>
          </label>
        ))}
      </div>
    );
  }
  if (isNumeric) {
    return (
      <input
        {...common}
        name={name}
        defaultValue={v === undefined || v === null ? "" : String(v)}
        inputMode="decimal"
        dir="ltr"
        placeholder={placeholder}
        className={`${cls} ${border} text-start placeholder:text-ink-faint`}
      />
    );
  }
  if (f.type === "text") {
    return <textarea {...common} name={name} defaultValue={typeof v === "string" ? v : ""} rows={2} placeholder={placeholder} className={`${cls} ${border} placeholder:text-ink-faint`} />;
  }
  if (f.type === "time") return <input {...common} name={name} defaultValue={typeof v === "string" ? v : ""} placeholder="09:30" dir="ltr" className={`${cls} ${border} text-start`} />;
  if (f.type === "date") return <DateInput {...common} name={name} initialIso={typeof v === "string" ? v : null} className={`${cls} ${border}`} />;
  if (f.type === "boolean") {
    return (
      <div role="radiogroup" aria-labelledby={id} className="flex gap-2">
        {[
          ["true", "بله"],
          ["false", "خیر"],
        ].map(([val, text]) => (
          <label key={val} className="choice-chip">
            <input type="radio" name={name} value={val} defaultChecked={String(v) === val} disabled={disabled} className="sr-only" />
            <span aria-hidden className="choice-chip-box rounded-full!" />
            {text}
          </label>
        ))}
      </div>
    );
  }
  if (f.type === "multi_select") {
    const chosen = Array.isArray(v) ? v.map(String) : [];
    return (
      <div className="flex flex-wrap gap-2" aria-describedby={describedBy}>
        <input type="hidden" name={`${name}[]`} value="" disabled={disabled} />
        {options.map((o) => (
          <label key={o.code} className="choice-chip">
            <input type="checkbox" name={`${name}[]`} value={o.code} defaultChecked={chosen.includes(o.code)} disabled={disabled} className="sr-only" />
            <span aria-hidden className="choice-chip-box" />
            {o.labelFa}
          </label>
        ))}
      </div>
    );
  }
  // single_select, or an ordinal/code measurement: each level with its meaning.
  if (f.type === "measurement") {
    return (
      <div role="radiogroup" aria-describedby={describedBy} className="grid gap-1.5">
        {options.map((o) => (
          <label
            key={o.code}
            className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-line-soft px-3 py-2 text-sm has-[input:checked]:border-brand-500 has-[input:checked]:bg-brand-50 has-[input:disabled]:cursor-not-allowed has-[input:disabled]:opacity-60"
          >
            <input type="radio" name={name} value={o.code} defaultChecked={v !== undefined && String(v) === o.code} disabled={disabled} className="mt-1 accent-brand-600" />
            <span>
              {/* English scale wording (the previous system's) reads left to right; Persian and bare numbers stay right. */}
              <span dir={/[A-Za-z]/.test(o.labelFa) ? "ltr" : "rtl"} className="block text-start font-semibold">
                {o.labelFa}
              </span>
              {o.definitionFa ? <span className="block text-xs text-ink-muted">{o.definitionFa}</span> : null}
            </span>
          </label>
        ))}
      </div>
    );
  }
  return (
    <select {...common} name={name} defaultValue={typeof v === "string" ? v : ""} className={`${cls} ${border} cursor-pointer`}>
      <option value="">انتخاب کنید</option>
      {options.map((o) => (
        <option key={o.code} value={o.code}>
          {o.labelFa}
        </option>
      ))}
    </select>
  );
}

/** Jalali text input that submits ISO (the API contract), same as JalaliDateField. */
function DateInput({ name, initialIso, className, ...rest }: { name: string; initialIso: string | null; className: string; id: string; disabled: boolean }) {
  const [text, setText] = useState(initialIso ? isoToJalali(initialIso) : "");
  const iso = text.trim() ? jalaliToIso(text) : "";
  return (
    <>
      <input {...rest} value={text} onChange={(e) => setText(maskJalaliTyping(e.target.value))} inputMode="numeric" maxLength={10} placeholder="سال/ماه/روز" className={className} />
      <input type="hidden" name={name} value={iso ?? ""} disabled={rest.disabled} />
    </>
  );
}
