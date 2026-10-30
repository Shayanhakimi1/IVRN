"use client";

import { useState } from "react";
import {
  createTemplateAction,
  deleteFieldAction,
  newDraftVersionAction,
  publishVersionAction,
  saveFieldAction,
  saveSectionsAction,
  setTemplateStatusAction,
} from "@/app/actions/assessments";
import type { Condition, FieldOption, TemplateSnapshot } from "@/shared/db/schema/assessments";
import { AssessmentFields } from "@/ui/assessment/assessment-fields";
import { ConfirmCheck } from "@/ui/assessment/editors";
import { ActionForm, FieldError, FormMessage, SelectField, SubmitButton, TextAreaField, TextField } from "@/ui/form";
import { FormSection, Full } from "@/ui/form-section";
import { label, options } from "@/ui/labels";

const cell = "w-full rounded-lg border border-line-control bg-white px-2.5 py-1.5 text-sm";

export function CreateTemplateForm() {
  return (
    <ActionForm action={createTemplateAction} className="space-y-5">
      <FormMessage />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="نام فرم" name="nameFa" required />
        <SelectField label="مسیر بالینی" name="trackCode" required options={options("templateTrack")} defaultValue="common" />
        <TextAreaField label="توضیح" name="descriptionFa" rows={2} className="sm:col-span-2" />
      </div>
      <SubmitButton>ساخت فرم و نسخه‌ی پیش‌نویس ۱</SubmitButton>
    </ActionForm>
  );
}

export function TemplateStatusButton({ id, status }: { id: string; status: string }) {
  const next = status === "active" ? "inactive" : "active";
  return (
    <ActionForm action={setTemplateStatusAction.bind(null, id, next)} className="space-y-2">
      <FormMessage />
      <SubmitButton variant="secondary">{next === "inactive" ? "غیرفعال‌سازی فرم" : "فعال‌سازی فرم"}</SubmitButton>
    </ActionForm>
  );
}

export function NewDraftButton({ templateId }: { templateId: string }) {
  return (
    <ActionForm action={newDraftVersionAction.bind(null, templateId)} className="space-y-2">
      <FormMessage />
      <SubmitButton>نسخه‌ی پیش‌نویس جدید</SubmitButton>
    </ActionForm>
  );
}

export function SectionsForm({ versionId, sections }: { versionId: string; sections: { key: string; labelFa: string }[] }) {
  const [count, setCount] = useState(sections.length + 1);
  return (
    <ActionForm action={saveSectionsAction.bind(null, versionId)} className="space-y-3">
      <FormMessage />
      <div data-field="sections" className="space-y-2">
        {Array.from({ length: count }, (_, i) => (
          <div key={i} className="grid grid-cols-[10rem_minmax(0,1fr)] gap-2">
            <input name={`sections.${i}.key`} defaultValue={sections[i]?.key ?? ""} dir="ltr" placeholder="key" aria-label={`کلید بخش ${i + 1}`} className={cell} />
            <input name={`sections.${i}.labelFa`} defaultValue={sections[i]?.labelFa ?? ""} placeholder="عنوان بخش" aria-label={`عنوان بخش ${i + 1}`} className={cell} />
          </div>
        ))}
        <FieldError name="sections" />
      </div>
      <div className="flex items-center gap-3">
        <button type="button" onClick={() => setCount((c) => c + 1)} className="text-sm font-semibold text-brand-600 hover:underline">
          افزودن بخش
        </button>
        <SubmitButton variant="secondary">ذخیره بخش‌ها</SubmitButton>
      </div>
    </ActionForm>
  );
}

export type BuilderField = {
  id: string;
  fieldKey: string;
  sectionKey: string;
  displayOrder: number;
  dataType: string;
  labelFa: string;
  helpTextFa: string | null;
  exampleFa?: string | null;
  unitCode: string | null;
  options: FieldOption[];
  validation: { min?: number; max?: number; decimals?: number; maxLength?: number };
  requiredRule: true | Condition | null;
  visibilityRule: Condition | null;
  measureDefinitionId: string | null;
  repeatPer: string;
};

const OPS = ["eq", "neq", "in", "not_in", "gt", "gte", "lt", "lte", "filled", "empty"] as const;

/** One simple condition (field, operator, value). The API also accepts all/any groups. */
function ConditionEditor({ prefix, keys, value }: { prefix: "vis" | "req"; keys: string[]; value: Condition | null | undefined }) {
  const simple = value && "field" in value ? value : null;
  const v = simple && "value" in simple ? (Array.isArray(simple.value) ? simple.value.join("، ") : String(simple.value)) : "";
  return (
    <div className="grid gap-2 sm:grid-cols-3" data-field={prefix === "vis" ? "visibilityRule" : "requiredRule"}>
      <select name={`${prefix}.field`} defaultValue={simple?.field ?? ""} aria-label="فیلد شرط" className={cell}>
        <option value="">بدون شرط</option>
        {keys.map((k) => (
          <option key={k} value={k}>
            {k}
          </option>
        ))}
      </select>
      <select name={`${prefix}.op`} defaultValue={simple?.op ?? "eq"} aria-label="عملگر شرط" className={cell}>
        {OPS.map((o) => (
          <option key={o} value={o}>
            {label("conditionOp", o)}
          </option>
        ))}
      </select>
      <input name={`${prefix}.value`} defaultValue={v} aria-label="مقدار شرط" placeholder="کد گزینه یا عدد؛ چند مقدار با ،" className={cell} />
      <FieldError name={prefix === "vis" ? "visibilityRule" : "requiredRule"} />
    </div>
  );
}

function OptionRows({ initial }: { initial: FieldOption[] }) {
  const [count, setCount] = useState(Math.max(initial.length + 1, 3));
  return (
    <div data-field="options" className={Full}>
      <p className="mb-2 text-sm font-medium text-ink-soft">گزینه‌ها (برای انتخاب تکی و چندتایی)</p>
      <div className="space-y-2">
        {Array.from({ length: count }, (_, i) => (
          <div key={i} className="grid grid-cols-[9rem_minmax(0,1fr)] gap-2">
            <input name={`options.${i}.code`} defaultValue={initial[i]?.code ?? ""} dir="ltr" placeholder="code" aria-label={`کد گزینه ${i + 1}`} className={cell} />
            <input name={`options.${i}.labelFa`} defaultValue={initial[i]?.labelFa ?? ""} placeholder="متن گزینه" aria-label={`متن گزینه ${i + 1}`} className={cell} />
          </div>
        ))}
      </div>
      <button type="button" onClick={() => setCount((c) => c + 1)} className="mt-2 text-sm font-semibold text-brand-600 hover:underline">
        افزودن گزینه
      </button>
      <FieldError name="options" />
    </div>
  );
}

type FieldFormProps = {
  versionId: string;
  field?: BuilderField;
  sections: { key: string; labelFa: string }[];
  otherKeys: string[];
  measures: { value: string; label: string }[];
};

export function FieldForm(props: FieldFormProps) {
  const { versionId, field } = props;
  return (
    <ActionForm action={saveFieldAction.bind(null, versionId, field?.id ?? null)} resetOnSuccess={!field} className="space-y-5">
      <FormMessage />
      {/* Inside the form so that a successful "add" remounts it: type and rule pickers reset too. */}
      <FieldFormBody {...props} />
    </ActionForm>
  );
}

function FieldFormBody({ field, sections, otherKeys, measures }: FieldFormProps) {
  const [type, setType] = useState(field?.dataType ?? "text");
  const [required, setRequired] = useState(field?.requiredRule === true ? "always" : field?.requiredRule ? "when" : "none");
  const selects = type === "single_select" || type === "multi_select";
  return (
    <>
      <FormSection title={field ? `ویرایش «${field.labelFa}»` : "فیلد جدید"} columns={3}>
        <TextField label="کلید پایدار" name="fieldKey" required ltr defaultValue={field?.fieldKey} hint="حروف کوچک لاتین، عدد و _" />
        <TextField label="عنوان فارسی" name="labelFa" required defaultValue={field?.labelFa} />
        <SelectField label="بخش" name="sectionKey" required options={sections.map((s) => ({ value: s.key, label: s.labelFa }))} defaultValue={field?.sectionKey ?? sections[0]?.key} />
        <div data-field="dataType">
          <label className="mb-1.5 block text-sm font-medium text-ink-soft" htmlFor={`type-${field?.id ?? "new"}`}>
            نوع داده <span className="text-danger">*</span>
          </label>
          <select id={`type-${field?.id ?? "new"}`} name="dataType" value={type} onChange={(e) => setType(e.target.value)} className={`${cell} py-2.5`}>
            {options("fieldType").map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
        <SelectField label="تکرار" name="repeatPer" options={options("repeatPer")} defaultValue={field?.repeatPer ?? "none"} placeholder="یک‌بار" />
        <TextField label="ترتیب نمایش" name="displayOrder" ltr inputMode="numeric" defaultValue={field ? String(field.displayOrder) : ""} hint="خالی = انتهای فرم" />
        {type === "measurement" ? (
          <SelectField
            label="معیار بالینی"
            name="measureDefinitionId"
            required
            options={measures}
            defaultValue={field?.measureDefinitionId}
            className="sm:col-span-2"
            hint="واحد، دامنه و سطح‌ها از معیار می‌آید. معیار پیش‌نویس تا انتشار در فرم منتشرشده پذیرفته نمی‌شود."
          />
        ) : (
          <TextField label="واحد" name="unitCode" ltr defaultValue={field?.unitCode ?? ""} hint={type === "number" ? "برای عدد الزامی است (مثل kg، cm، deg، min)" : undefined} />
        )}
        {type === "number" || type === "integer" ? (
          <>
            <TextField label="حداقل" name="validation.min" ltr inputMode="decimal" defaultValue={field?.validation.min ?? ""} />
            <TextField label="حداکثر" name="validation.max" ltr inputMode="decimal" defaultValue={field?.validation.max ?? ""} />
            {type === "number" ? <TextField label="رقم اعشار" name="validation.decimals" ltr inputMode="numeric" defaultValue={field?.validation.decimals ?? ""} /> : null}
          </>
        ) : null}
        {type === "text" ? <TextField label="حداکثر طول متن" name="validation.maxLength" ltr inputMode="numeric" defaultValue={field?.validation.maxLength ?? ""} /> : null}
        {selects ? <OptionRows initial={field?.options ?? []} /> : null}
        <TextAreaField label="راهنمای فیلد" name="helpTextFa" rows={2} defaultValue={field?.helpTextFa} className={Full} hint="زیر فیلد نمایش داده می‌شود: چه چیزی، چطور و با چه ابزاری اندازه‌گیری یا نوشته شود." />
        <TextField
          label="مثال داخل فیلد"
          name="exampleFa"
          defaultValue={field?.exampleFa ?? ""}
          className={Full}
          hint="تا درمانگر چیزی ننوشته، کم‌رنگ داخل فیلد دیده می‌شود؛ مثلاً «۲۴٫۵» یا «لنگش در شروع حرکت کمتر شده است». برای عددی خالی بماند، بازه و واحد خودکار نمایش داده می‌شود."
        />
        <div className={Full}>
          <p className="mb-2 text-sm font-medium text-ink-soft">نمایش وقتی…</p>
          <ConditionEditor prefix="vis" keys={otherKeys} value={field?.visibilityRule} />
        </div>
        <div className={Full}>
          <label className="mb-2 block text-sm font-medium text-ink-soft" htmlFor={`req-${field?.id ?? "new"}`}>
            الزامی بودن
          </label>
          <select id={`req-${field?.id ?? "new"}`} name="required" value={required} onChange={(e) => setRequired(e.target.value)} className={`${cell} mb-2 max-w-xs py-2.5`}>
            <option value="none">اختیاری</option>
            <option value="always">همیشه الزامی</option>
            <option value="when">الزامی وقتی…</option>
          </select>
          {required === "when" ? <ConditionEditor prefix="req" keys={otherKeys} value={field?.requiredRule === true ? null : field?.requiredRule} /> : null}
        </div>
      </FormSection>
      <SubmitButton>{field ? "ذخیره فیلد" : "افزودن فیلد"}</SubmitButton>
    </>
  );
}

export function DeleteFieldButton({ versionId, fieldId }: { versionId: string; fieldId: string }) {
  return (
    <ActionForm action={deleteFieldAction.bind(null, versionId, fieldId)} className="space-y-2">
      <FormMessage />
      <SubmitButton variant="ghost-danger">حذف فیلد</SubmitButton>
    </ActionForm>
  );
}

export function PublishForm({ templateId, versionId }: { templateId: string; versionId: string }) {
  return (
    <ActionForm action={publishVersionAction.bind(null, templateId, versionId)} className="space-y-3">
      <FormMessage />
      <ConfirmCheck>فرم را بازبینی کردم. نسخه‌ی منتشرشده تغییرناپذیر است و ارزیابی‌های بعدی به آن وصل می‌شوند.</ConfirmCheck>
      <SubmitButton>انتشار این نسخه</SubmitButton>
    </ActionForm>
  );
}

/** How the published form looks to the clinician (inputs disabled, nothing is submitted). */
export function FormPreview({ snapshot }: { snapshot: TemplateSnapshot }) {
  return (
    <form onSubmit={(e) => e.preventDefault()} aria-label="پیش‌نمایش فرم">
      <fieldset disabled className="contents">
        <AssessmentFields snapshot={snapshot} initial={{}} />
      </fieldset>
    </form>
  );
}
