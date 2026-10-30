"use client";

import { useState } from "react";
import { createModalityAction, setModalityHiddenAction, setModalityStatusAction, updateModalityDefinitionAction } from "@/app/actions/modalities";
import type { ModalityParameter } from "@/shared/db/schema/sessions";
import { ActionForm, Field, FormMessage, SubmitButton, TextAreaField, TextField, useFormCtx } from "../form";
import { PlusIcon } from "../icons";

/** One technical parameter: name, number (unit, range, step) or a list of options. */
function ParameterRow({ index, initial, onRemove }: { index: number; initial?: ModalityParameter; onRemove: () => void }) {
  const [type, setType] = useState<"number" | "option">(initial?.type ?? "number");
  const n = `parameters.${index}`;
  return (
    <li className="space-y-3 rounded-2xl bg-surface p-4 ring-1 ring-line-soft">
      {initial ? <input type="hidden" name={`${n}.key`} value={initial.key} /> : null}
      <div className="grid gap-3 sm:grid-cols-[1fr_12rem]">
        <TextField label="نام پارامتر" name={`${n}.labelFa`} required defaultValue={initial?.labelFa} placeholder="مثلاً شدت" />
        <Field label="نوع" name={`${n}.type`}>
          {({ id }) => (
            <select
              id={id}
              name={`${n}.type`}
              value={type}
              onChange={(e) => setType(e.target.value as typeof type)}
              className="w-full cursor-pointer rounded-[10px] border border-line-control bg-white px-3.5 py-2.5 text-[15px]"
            >
              <option value="number">عددی</option>
              <option value="option">انتخابی</option>
            </select>
          )}
        </Field>
      </div>
      {type === "number" ? (
        <div className="grid gap-3 sm:grid-cols-4">
          <TextField label="واحد" name={`${n}.unit`} ltr defaultValue={initial?.unit} placeholder="W/cm²" />
          <TextField label="حداقل" name={`${n}.min`} ltr inputMode="decimal" defaultValue={initial?.min?.toString()} />
          <TextField label="حداکثر" name={`${n}.max`} ltr inputMode="decimal" defaultValue={initial?.max?.toString()} />
          <TextField label="گام" name={`${n}.step`} ltr inputMode="decimal" defaultValue={initial?.step?.toString()} />
        </div>
      ) : (
        <TextAreaField
          label="گزینه‌ها"
          name={`${n}.options`}
          rows={3}
          hint="هر گزینه در یک خط؛ مثلاً پیوسته و پالسی."
          defaultValue={initial?.options?.map((o) => o.labelFa).join("\n")}
        />
      )}
      <button type="button" onClick={onRemove} className="btn btn-ghost-danger min-h-9 px-3 text-sm">
        حذف پارامتر
      </button>
    </li>
  );
}

/** Lives inside the ActionForm, so a successful create clears the rows too. */
function DefinitionFields({ initial }: { initial?: { labelFa: string; sortOrder: number; parameterSchema: ModalityParameter[] } }) {
  const [rows, setRows] = useState(() => (initial?.parameterSchema ?? []).map((p, i) => ({ id: i, p: p as ModalityParameter | undefined })));
  const next = rows.length ? Math.max(...rows.map((r) => r.id)) + 1 : 0;
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-[1fr_10rem]">
        <TextField label="نام خدمت" name="labelFa" required defaultValue={initial?.labelFa} placeholder="مثلاً هیدروتراپی در استخر" />
        <TextField label="ترتیب نمایش" name="sortOrder" type="number" min={1} max={999} ltr defaultValue={initial?.sortOrder?.toString() ?? ""} hint="عدد کمتر، بالاتر" />
      </div>
      <fieldset className="space-y-3">
        <legend className="text-sm font-medium text-ink-soft">پارامترهای فنی (اختیاری)</legend>
        <p className="text-xs text-ink-muted">آنچه درمانگر هنگام ثبت این خدمت در جلسه وارد می‌کند. هر مقدار با همین بازه در سرور بررسی می‌شود.</p>
        {rows.length ? (
          <ul className="space-y-3">
            {rows.map((r) => (
              <ParameterRow key={r.id} index={r.id} initial={r.p} onRemove={() => setRows(rows.filter((x) => x.id !== r.id))} />
            ))}
          </ul>
        ) : null}
        {rows.length < 12 ? (
          <button type="button" onClick={() => setRows([...rows, { id: next, p: undefined }])} className="btn btn-secondary min-h-10 gap-1.5 text-sm">
            <PlusIcon className="size-4" />
            افزودن پارامتر
          </button>
        ) : null}
      </fieldset>
    </div>
  );
}

export function CreateModalityForm() {
  return (
    <ActionForm action={createModalityAction} resetOnSuccess className="space-y-4">
      <DefinitionFields />
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton>افزودن خدمت</SubmitButton>
        <FormMessage />
      </div>
    </ActionForm>
  );
}

export function EditModalityForm({ id, initial, used }: { id: string; initial: { labelFa: string; sortOrder: number; parameterSchema: ModalityParameter[] }; used: boolean }) {
  return (
    <ActionForm action={updateModalityDefinitionAction.bind(null, id)} className="space-y-4">
      {used ? (
        <p className="rounded-xl bg-info-50 px-4 py-3 text-sm text-ink-soft">
          این خدمت در جلسه‌ها ثبت شده است. تغییر نام و ترتیب همین‌جا اعمال می‌شود؛ تغییر پارامترها نسخه‌ی تازه می‌سازد و جلسه‌های قبلی با نسخه‌ی قبلی خوانده می‌شوند.
        </p>
      ) : null}
      <DefinitionFields initial={initial} />
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton>ذخیره خدمت</SubmitButton>
        <FormMessage />
      </div>
    </ActionForm>
  );
}

function ActionButton({ label, variant = "secondary" }: { label: string; variant?: "secondary" | "ghost-danger" }) {
  const { pending } = useFormCtx();
  return (
    <button type="submit" disabled={pending} className={`btn ${variant === "secondary" ? "btn-secondary" : "btn-ghost-danger"} min-h-9 px-3 text-sm`}>
      {label}
    </button>
  );
}

export function HideModalityButton({ id, hidden }: { id: string; hidden: boolean }) {
  return (
    <ActionForm action={setModalityHiddenAction.bind(null, id, !hidden)} className="flex flex-wrap items-center gap-2">
      <ActionButton label={hidden ? "ارائه در این مرکز" : "این مرکز ارائه نمی‌دهد"} variant={hidden ? "secondary" : "ghost-danger"} />
      <FormMessage />
    </ActionForm>
  );
}

export function ModalityStatusButton({ id, status }: { id: string; status: string }) {
  return (
    <ActionForm action={setModalityStatusAction.bind(null, id, status === "active" ? "retired" : "active")} className="flex flex-wrap items-center gap-2">
      <ActionButton label={status === "active" ? "بایگانی" : "فعال‌سازی دوباره"} variant={status === "active" ? "ghost-danger" : "secondary"} />
      <FormMessage />
    </ActionForm>
  );
}
