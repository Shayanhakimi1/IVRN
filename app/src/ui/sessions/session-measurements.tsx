"use client";

import { useState } from "react";
import { addSessionMeasurementAction, withdrawSessionMeasurementAction } from "@/app/actions/sessions";
import { toFaDigits } from "@/shared/dates/jalali";
import type { MeasureOption } from "@/shared/db/schema/assessments";
import { ActionForm, FieldError, FormMessage, SelectField, SubmitButton, TextField, useFormCtx } from "../form";
import type { GoalMeasure } from "../goals/goal-forms";
import { label, options, unitLabel } from "../labels";

type Row = {
  id: string;
  labelFa: string;
  unit: string | null;
  valueNumeric: number | null;
  valueCode: string | null;
  options: MeasureOption[];
  side: string | null;
  limb: string | null;
  context: string | null;
  measuredBy: string;
};

const shown = (r: Row) => {
  if (r.valueCode) return r.options.find((o) => o.code === r.valueCode)?.labelFa ?? r.valueCode;
  return r.valueNumeric === null ? "—" : `${toFaDigits(r.valueNumeric.toLocaleString("en-US", { maximumFractionDigits: 2 }))}${r.unit && r.unit !== "score" ? ` ${unitLabel(r.unit)}` : ""}`;
};

function WithdrawButton() {
  const { pending } = useFormCtx();
  return (
    <button type="submit" disabled={pending} className="btn btn-ghost-danger min-h-8 px-3 text-xs">
      کنار گذاشتن
    </button>
  );
}

/**
 * §6.5 «اندازه‌گیری عملکرد»: a few measures from the episode's plan (its goals first), each value
 * a clinical measurement of this session that joins the «روند بهبود» series.
 */
export function SessionMeasurements({
  sessionId,
  rows,
  measures,
  canRecord,
}: {
  sessionId: string;
  rows: Row[];
  measures: (GoalMeasure & { planned: boolean })[];
  canRecord: boolean;
}) {
  const [measureId, setMeasureId] = useState("");
  const m = measures.find((x) => x.id === measureId);
  const ordinal = m && m.dataType !== "numeric" && m.levels.length > 0;

  return (
    <div className="space-y-4">
      {rows.length === 0 ? (
        <p className="text-sm text-ink-muted">در این جلسه اندازه‌گیری ثبت نشده است.</p>
      ) : (
        <ul className="divide-y divide-line-soft">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5 text-sm">
              <span className="font-semibold text-ink">{r.labelFa}</span>
              {r.side || r.limb || r.context ? (
                <span className="text-xs text-ink-muted">
                  {[r.side ? label("side", r.side) : null, r.limb ? label("limb", r.limb) : null, r.context ? label("gait", r.context) : null].filter(Boolean).join(" · ")}
                </span>
              ) : null}
              <span className="num font-bold text-brand-700">{shown(r)}</span>
              <span className="text-xs text-ink-faint">{r.measuredBy}</span>
              {canRecord ? (
                <ActionForm action={withdrawSessionMeasurementAction.bind(null, r.id)} className="ms-auto">
                  <WithdrawButton />
                </ActionForm>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {canRecord && measures.length ? (
        <ActionForm action={addSessionMeasurementAction.bind(null, sessionId)} resetOnSuccess className="space-y-4 rounded-2xl bg-surface p-4 ring-1 ring-line-soft">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="sm:col-span-2" data-field="measureDefinitionId">
              <label htmlFor="session-measure" className="mb-1.5 block text-sm font-medium text-ink-soft">
                معیار <span className="text-danger">*</span>
              </label>
              <select
                id="session-measure"
                name="measureDefinitionId"
                value={measureId}
                onChange={(e) => setMeasureId(e.target.value)}
                className="field-control w-full cursor-pointer rounded-[10px] border border-line-control bg-white px-3.5 py-2.5 text-[15px]"
              >
                <option value="">انتخاب کنید</option>
                {measures.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.label}
                    {x.planned ? " · هدف دوره" : ""}
                  </option>
                ))}
              </select>
              <FieldError name="measureDefinitionId" />
            </div>
            <div key={measureId}>
              {ordinal ? (
                <SelectField label="مقدار" name="value" required options={m!.levels.map((l) => ({ value: String(l.value), label: l.labelFa }))} />
              ) : (
                <TextField
                  label={`مقدار${m?.unit ? ` (${unitLabel(m.unit)})` : ""}`}
                  name="value"
                  required
                  ltr
                  inputMode="decimal"
                  hint={m && m.min != null && m.max != null ? `بازه ${toFaDigits(m.min)} تا ${toFaDigits(m.max)}` : undefined}
                />
              )}
            </div>
            <SelectField label="سمت" name="sideCode" options={options("side")} placeholder="—" />
            <SelectField label="اندام" name="limbCode" options={options("limb")} placeholder="—" />
            <SelectField label="حالت راه رفتن" name="contextCode" options={options("gait")} placeholder="—" />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <SubmitButton variant="secondary">ثبت اندازه‌گیری</SubmitButton>
            <FormMessage />
          </div>
        </ActionForm>
      ) : null}
    </div>
  );
}
