"use client";

import { useState } from "react";
import { createGoalAction, updateGoalAction } from "@/app/actions/assessments";
import { formatJalali, toFaDigits } from "@/shared/dates/jalali";
import { ActionForm, FieldError, FormMessage, JalaliDateField, SelectField, SubmitButton, TextAreaField, TextField } from "@/ui/form";
import { label, options, unitLabel } from "@/ui/labels";

/** A published measure a goal can use, with this episode's latest value of it (the baseline). */
export type GoalMeasure = {
  id: string;
  code: string;
  label: string;
  unit: string | null;
  dataType: string;
  direction: string;
  min: number | null;
  max: number | null;
  decimals: number;
  levels: { value: number; labelFa: string; definitionFa?: string | null }[];
  latest: { value: number; date: string; side: string | null; limb: string | null; context: string | null } | null;
};

/**
 * Suggested goals per clinical track (design «اهداف درمانی»: ROM ↑، تحمل وزن ↑ …; requirements §6).
 * A suggestion only picks the measure and its usual direction; values are the therapist's.
 */
const SUGGESTIONS: Record<string, { code: string; text: string }[]> = {
  orthopedics: [
    { code: "joint_rom_flexion", text: "افزایش ROM فلکشن" },
    { code: "joint_rom_extension", text: "افزایش ROM اکستنشن" },
    { code: "weight_bearing_pct", text: "افزایش درصد تحمل وزن" },
    { code: "muscle_circumference", text: "افزایش محیط عضله" },
    { code: "legacy_lameness", text: "کاهش درجه لنگش" },
    { code: "legacy_pain_palpation", text: "کاهش درد در لمس" },
  ],
  neurology: [
    { code: "gait_time", text: "کاهش زمان آزمون راه رفتن" },
    { code: "gait_distance", text: "افزایش مسافت راه رفتن" },
    { code: "sit_to_stand_count", text: "افزایش تعداد برخاستن" },
    { code: "legacy_neuro_deficit", text: "بهبود درجه نقص حرکتی" },
    { code: "limb_neuro_function", text: "بهبود عملکرد اندام" },
  ],
  weight_management: [
    { code: "body_weight", text: "رسیدن به وزن هدف" },
    { code: "bcs", text: "رسیدن به BCS هدف" },
    { code: "mcs", text: "حفظ یا افزایش MCS" },
  ],
  common: [
    { code: "pain_nrs_internal", text: "کاهش امتیاز درد" },
    { code: "activity_tolerance", text: "بهبود تحمل فعالیت" },
  ],
};

const num = (v: number, d: number) => toFaDigits(v.toLocaleString("en-US", { maximumFractionDigits: Math.max(0, d) }));

export function GoalForm({ episodeId, track, measures }: { episodeId: string; track: string; measures: GoalMeasure[] }) {
  const [measureId, setMeasureId] = useState("");
  const [direction, setDirection] = useState("");
  const m = measures.find((x) => x.id === measureId);
  const suggested = (track === "combined" ? [...SUGGESTIONS.orthopedics, ...SUGGESTIONS.neurology, ...SUGGESTIONS.weight_management] : (SUGGESTIONS[track] ?? []))
    .concat(SUGGESTIONS.common)
    .map((s) => ({ ...s, measure: measures.find((x) => x.code === s.code) }))
    .filter((s) => s.measure);
  const unit = m ? (unitLabel(m.unit) ?? "امتیاز") : null;
  const ordinal = m && m.dataType !== "numeric" && m.levels.length > 0;
  const levelOptions = m ? m.levels.map((l) => ({ value: String(l.value), label: l.labelFa })) : [];

  const pick = (id: string) => {
    setMeasureId(id);
    setDirection("");
  };

  return (
    // Keyed by the measure: choosing another measure resets the values typed for the previous one.
    <ActionForm action={createGoalAction.bind(null, episodeId)} resetOnSuccess className="space-y-4">
      <FormMessage />
      {suggested.length ? (
        <div>
          <p className="mb-2 text-sm font-medium text-ink-soft">هدف‌های رایج این مسیر</p>
          <div className="flex flex-wrap gap-2">
            {suggested.map((s) => (
              <button
                key={s.code}
                type="button"
                onClick={() => pick(s.measure!.id)}
                aria-pressed={measureId === s.measure!.id}
                className="rounded-full border border-line-soft bg-white px-3 py-1.5 text-xs font-semibold text-ink-soft hover:border-brand-500 aria-pressed:border-brand-500 aria-pressed:bg-brand-50 aria-pressed:text-brand-700"
              >
                {s.text}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="sm:col-span-2" data-field="measureDefinitionId">
          <label htmlFor="goal-measure" className="mb-1.5 block text-sm font-medium text-ink-soft">
            معیار <span className="text-danger">*</span>
          </label>
          <select
            id="goal-measure"
            name="measureDefinitionId"
            required
            value={measureId}
            onChange={(e) => pick(e.target.value)}
            className="field-control w-full cursor-pointer rounded-[10px] border border-line-control bg-white px-3.5 py-2.5 text-[15px]"
          >
            <option value="">انتخاب کنید</option>
            {measures.map((x) => (
              <option key={x.id} value={x.id}>
                {x.label} ({unitLabel(x.unit) ?? "امتیاز"})
              </option>
            ))}
          </select>
          <p className="mt-1 text-xs text-ink-muted">
            {m
              ? `واحد هدف همان واحد معیار است: ${unit}${m.min != null && m.max != null ? ` · بازه ${num(m.min, m.decimals)} تا ${num(m.max, m.decimals)}` : ""}`
              : "فقط معیارهای منتشرشده؛ هیچ هدفی با واحد دیگری مقایسه نمی‌شود."}
          </p>
          <FieldError name="measureDefinitionId" />
        </div>
        <div data-field="direction">
          <label htmlFor="goal-direction" className="mb-1.5 block text-sm font-medium text-ink-soft">
            جهت بهبود
          </label>
          <select
            id="goal-direction"
            name="direction"
            value={direction}
            onChange={(e) => setDirection(e.target.value)}
            className="field-control w-full cursor-pointer rounded-[10px] border border-line-control bg-white px-3.5 py-2.5 text-[15px]"
          >
            <option value="">{m && m.direction !== "none" ? `طبق تعریف معیار (${label("direction", m.direction)})` : "انتخاب کنید"}</option>
            {options("direction")
              .filter((o) => o.value !== "none")
              .map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
          </select>
          <FieldError name="direction" />
        </div>
        <SelectField label="سمت" name="sideCode" options={options("side")} placeholder="—" />
        <SelectField label="اندام" name="limbCode" options={options("limb")} placeholder="—" />
        <SelectField label="حالت راه رفتن" name="contextCode" options={options("gait")} placeholder="—" />
      </div>
      <div key={measureId} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {ordinal ? (
          <>
            <SelectField label="مقدار پایه" name="baselineValue" options={levelOptions} placeholder="—" defaultValue={m!.latest ? String(m!.latest.value) : undefined} />
            <SelectField label="مقدار هدف" name="targetValue" required options={levelOptions} />
          </>
        ) : (
          <>
            <TextField
              label={`مقدار پایه${unit ? ` (${unit})` : ""}`}
              name="baselineValue"
              ltr
              inputMode="decimal"
              defaultValue={m?.latest ? String(m.latest.value) : undefined}
              hint={m?.latest ? `آخرین مقدار ثبت‌شده در این دوره، ${formatJalali(m.latest.date)}` : "خالی بماند تا اولین اندازه‌گیری پایه شود."}
            />
            <TextField label={`مقدار هدف${unit ? ` (${unit})` : ""}`} name="targetValue" required ltr inputMode="decimal" placeholder={m?.code === "body_weight" ? "مثلاً ۲۹٫۰" : undefined} />
          </>
        )}
        <JalaliDateField label="موعد" name="dueDate" />
      </div>
      {m?.code === "body_weight" ? (
        <div data-field="vetApproved">
          <label className="choice-chip h-auto py-2 leading-6">
            <input type="checkbox" name="vetApproved" className="sr-only" />
            <span aria-hidden className="choice-chip-box shrink-0" />
            وزن هدف را دامپزشک تأیید کرده است
          </label>
          <p className="mt-1 text-xs text-ink-muted">هدف وزن فقط با تأیید بالینی ثبت می‌شود و از BCS حساب نمی‌شود؛ نرخ کاهش برای هر بیمار جدا تعیین می‌شود.</p>
          <FieldError name="vetApproved" />
        </div>
      ) : null}
      <TextAreaField label="یادداشت" name="notes" rows={2} placeholder="مثلاً روش و شرایط اندازه‌گیری هدف؛ گونیامتر، خوابیده به پهلو" />
      <SubmitButton>ثبت هدف</SubmitButton>
    </ActionForm>
  );
}

/** Any change to a goal needs a reason and is kept as a revision. */
export function GoalUpdateForm({ goalId, status }: { goalId: string; status: string }) {
  return (
    <ActionForm action={updateGoalAction.bind(null, goalId)} className="space-y-3">
      <FormMessage />
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField label="وضعیت" name="status" options={options("goalStatus")} defaultValue={status} placeholder={label("goalStatus", status)} />
        <TextField label="مقدار نتیجه" name="outcomeValue" ltr inputMode="decimal" hint="برای «محقق شد» یا «محقق نشد» لازم است." />
        <TextField label="مقدار هدف تازه" name="targetValue" ltr inputMode="decimal" />
        <JalaliDateField label="موعد تازه" name="dueDate" />
        <TextAreaField label="دلیل تغییر" name="reason" required rows={2} className="sm:col-span-2" />
      </div>
      <SubmitButton variant="secondary">ثبت تغییر</SubmitButton>
    </ActionForm>
  );
}
