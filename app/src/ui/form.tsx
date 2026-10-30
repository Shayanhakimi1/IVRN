"use client";

import {
  Fragment,
  createContext,
  startTransition,
  useActionState,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { formatJalali, isoToJalali, jalaliToIso, maskJalaliTyping, toFaDigits } from "@/shared/dates/jalali";
import type { ActionState } from "@/shared/http/action";
import { toast } from "./toast";

// ---------------------------------------------------------------------------
// ActionForm: a form that keeps every entered value after a failed submit and
// shows each error only under the field it belongs to.
//
// React resets a <form action={fn}> after every submission, wiping what the user typed.
// ActionForm submits through onSubmit instead, so nothing is reset; the server's
// field errors are matched to the rendered fields (data-field) and an error disappears
// as soon as the user edits that field.
// ---------------------------------------------------------------------------

type ServerAction = (prev: ActionState, fd: FormData) => Promise<ActionState>;

type FormCtx = {
  state: ActionState;
  pending: boolean;
  /** Errors resolved to fields that are actually rendered, minus fields edited since. */
  errorFor: (name: string) => string | undefined;
  /** Errors that match no rendered field; shown in the result toast instead. */
  orphanErrors: string[];
  /** The latest server response has been matched to the rendered fields. */
  ready: boolean;
};

const Ctx = createContext<FormCtx>({ state: null, pending: false, errorFor: () => undefined, orphanErrors: [], ready: true });
export const useFormCtx = () => useContext(Ctx);

/** Maps "owners.0.owner.mobile" to the closest rendered field ("owner.mobile" is handled by the action). */
function resolveField(key: string, fields: Set<string>): string | null {
  const parts = key.split(".");
  for (let n = parts.length; n > 0; n--) {
    const candidate = parts.slice(0, n).join(".");
    if (fields.has(candidate)) return candidate;
  }
  return null;
}

export function ActionForm({
  action,
  children,
  className,
  resetOnSuccess = false,
}: {
  action: ServerAction;
  children: ReactNode;
  className?: string;
  /** Clear the fields after a successful submit (e.g. upload forms). Never after a failure. */
  resetOnSuccess?: boolean;
}) {
  const [state, dispatch, pending] = useActionState(action, null);
  const formRef = useRef<HTMLFormElement>(null);
  const [resolved, setResolved] = useState<{
    fields: Record<string, string>;
    orphans: string[];
    from: ActionState;
  }>({
    fields: {},
    orphans: [],
    from: null,
  });
  const [edited, setEdited] = useState<Set<string>>(new Set());
  const [generation, setGeneration] = useState(0);
  const [lastSuccess, setLastSuccess] = useState<ActionState>(null);
  // Adjusting state during render (not in an effect): remount the fields after a success.
  if (resetOnSuccess && state?.ok && state !== lastSuccess) {
    setLastSuccess(state);
    setGeneration((g) => g + 1);
  }

  // After each server response: attach errors to rendered fields, then focus the first one.
  useLayoutEffect(() => {
    const form = formRef.current;
    if (!form || resolved.from === state) return;
    const rendered = new Set(
      Array.from(form.querySelectorAll<HTMLElement>("[data-field]")).map((el) => el.dataset.field!),
    );
    const fields: Record<string, string> = {};
    const orphans: string[] = [];
    for (const [key, message] of Object.entries(state?.fieldErrors ?? {})) {
      const field = resolveField(key, rendered);
      if (field) fields[field] ??= message;
      else orphans.push(message);
    }
    setResolved({ fields, orphans, from: state });
    setEdited(new Set());

    const first = Object.keys(fields)[0];
    if (first) {
      const wrapper = form.querySelector<HTMLElement>(`[data-field="${CSS.escape(first)}"]`);
      wrapper?.scrollIntoView({ block: "center", behavior: "smooth" });
      wrapper?.querySelector<HTMLElement>("input:not([type=hidden]), select, textarea")?.focus({ preventScroll: true });
    }
  }, [state, resolved.from]);

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const submitter = (e.nativeEvent as SubmitEvent).submitter ?? undefined;
    const fd = new FormData(e.currentTarget, submitter as HTMLElement | undefined);
    startTransition(() => dispatch(fd));
  }

  function onEdit(e: FormEvent<HTMLFormElement>) {
    const field = (e.target as HTMLElement).closest<HTMLElement>("[data-field]")?.dataset.field;
    if (field && resolved.fields[field] && !edited.has(field)) setEdited((s) => new Set(s).add(field));
  }

  const ctx: FormCtx = {
    state,
    pending,
    errorFor: (name) => (edited.has(name) ? undefined : resolved.fields[name]),
    orphanErrors: resolved.orphans,
    ready: resolved.from === state,
  };

  return (
    <Ctx value={ctx}>
      <form ref={formRef} onSubmit={onSubmit} onInput={onEdit} onChange={onEdit} noValidate className={className}>
        {/* Re-keying remounts the fields, which clears them (including file pickers). */}
        <Fragment key={generation}>{children}</Fragment>
      </form>
    </Ctx>
  );
}

// ---------------------------------------------------------------------------
// Fields
// ---------------------------------------------------------------------------

const controlCls =
  "field-control w-full rounded-[10px] border bg-white px-3.5 py-2.5 text-[15px] text-ink outline-none transition-[border-color,box-shadow] duration-150 placeholder:text-ink-faint focus:border-brand-600 focus:ring-4 focus:ring-brand-600/12 disabled:bg-surface-sunk read-only:bg-surface-sunk read-only:text-ink-muted";

export function FieldError({ name, id }: { name: string; id?: string }) {
  const msg = useFormCtx().errorFor(name);
  return msg ? (
    <p id={id ?? `${name}-error`} className="field-error mt-1.5 flex items-start gap-1.5 text-[13px] text-danger">
      <svg aria-hidden viewBox="0 0 16 16" className="mt-0.75 size-3.5 shrink-0 fill-current">
        <path d="M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13Zm-.75 3.25h1.5v4.5h-1.5v-4.5Zm0 5.75h1.5V12h-1.5v-1.5Z" />
      </svg>
      {msg}
    </p>
  ) : null;
}

type FieldProps = {
  label: string;
  name: string;
  required?: boolean;
  hint?: string;
  className?: string;
  children: (a11y: { id: string; invalid: boolean; describedBy?: string }) => ReactNode;
};

export function Field({ label, name, required, hint, className = "", children }: FieldProps) {
  const invalid = Boolean(useFormCtx().errorFor(name));
  // Unique per instance: the same field name can appear in several forms on one page.
  const id = useId();
  const describedBy = [invalid ? `${id}-error` : null, hint && !invalid ? `${id}-hint` : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className={className} data-field={name} data-invalid={invalid || undefined}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-ink-soft">
        {label}
        {required ? (
          <span className="text-danger" aria-hidden>
            {" "}
            *
          </span>
        ) : null}
      </label>
      {children({ id, invalid, describedBy })}
      {hint && !invalid ? (
        <p id={`${id}-hint`} className="mt-1.5 text-xs text-ink-muted">
          {hint}
        </p>
      ) : null}
      <FieldError name={name} id={`${id}-error`} />
    </div>
  );
}

const invalidCls = (invalid: boolean) =>
  invalid ? "border-danger ring-4 ring-danger/10 focus:border-danger focus:ring-danger/15" : "border-line-control";

type InputProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, "name"> & {
  label: string;
  name: string;
  hint?: string;
  ltr?: boolean;
};

export function TextField({ label, name, hint, ltr, required, className, ...rest }: InputProps) {
  return (
    <Field label={label} name={name} required={required} hint={hint} className={className}>
      {({ id, invalid, describedBy }) => (
        <input
          id={id}
          name={name}
          aria-required={required || undefined}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          className={`${controlCls} ${invalidCls(invalid)} ${ltr ? "ltr text-left" : ""}`}
          {...rest}
        />
      )}
    </Field>
  );
}

export function TextAreaField({
  label,
  name,
  hint,
  required,
  rows = 3,
  defaultValue,
  className,
  placeholder,
}: {
  label: string;
  name: string;
  hint?: string;
  required?: boolean;
  rows?: number;
  defaultValue?: string | null;
  className?: string;
  /** An example shown inside the empty field. */
  placeholder?: string;
}) {
  return (
    <Field label={label} name={name} required={required} hint={hint} className={className}>
      {({ id, invalid, describedBy }) => (
        <textarea
          id={id}
          name={name}
          rows={rows}
          placeholder={placeholder}
          aria-required={required || undefined}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          defaultValue={defaultValue ?? undefined}
          className={`${controlCls} ${invalidCls(invalid)} block resize-y leading-7`}
        />
      )}
    </Field>
  );
}

export function SelectField({
  label,
  name,
  options,
  required,
  placeholder = "انتخاب کنید",
  defaultValue,
  hint,
  className,
}: {
  label: string;
  name: string;
  options: { value: string; label: string }[];
  required?: boolean;
  placeholder?: string;
  defaultValue?: string | null;
  hint?: string;
  className?: string;
}) {
  return (
    <Field label={label} name={name} required={required} hint={hint} className={className}>
      {({ id, invalid, describedBy }) => (
        <select
          id={id}
          name={name}
          aria-required={required || undefined}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          defaultValue={defaultValue ?? ""}
          className={`${controlCls} ${invalidCls(invalid)} cursor-pointer`}
        >
          <option value="">{placeholder}</option>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

export function CheckboxGroup({
  label,
  name,
  options,
  defaultValues = [],
  required,
  className,
}: {
  label: string;
  name: string;
  options: { value: string; label: string }[];
  defaultValues?: readonly string[];
  required?: boolean;
  className?: string;
}) {
  const invalid = Boolean(useFormCtx().errorFor(name));
  return (
    <fieldset className={className} data-field={name} aria-invalid={invalid || undefined}>
      <legend className="mb-2 text-sm font-medium text-ink-soft">
        {label}
        {required ? <span className="text-danger"> *</span> : null}
      </legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <label key={o.value} className={`choice-chip ${invalid ? "border-danger/50" : ""}`}>
            <input type="checkbox" name={`${name}[]`} value={o.value} defaultChecked={defaultValues.includes(o.value)} className="sr-only" />
            <span aria-hidden className="choice-chip-box" />
            {o.label}
          </label>
        ))}
      </div>
      <FieldError name={name} />
    </fieldset>
  );
}

/**
 * Jalali date input. The user types «۱۴۰۵/۰۷/۲۶»; a hidden field carries the Gregorian ISO
 * date the API expects. Text that is not a valid date is sent as-is so the server reports it
 * instead of silently dropping it.
 */
export function JalaliDateField({
  label,
  name,
  required,
  defaultIso,
  hint,
  className,
}: {
  label: string;
  name: string;
  required?: boolean;
  defaultIso?: string | null;
  hint?: string;
  className?: string;
}) {
  const [text, setText] = useState(defaultIso ? isoToJalali(defaultIso) : "");
  const iso = text.trim() ? jalaliToIso(text) : "";
  const invalidLocal = text.trim() !== "" && !iso;
  return (
    <Field label={label} name={name} required={required} hint={iso ? undefined : (hint ?? "مثال: ۱۴۰۵/۰۷/۲۶")} className={className}>
      {({ id, invalid, describedBy }) => (
        <>
          <input
            id={id}
            inputMode="numeric"
            autoComplete="off"
            placeholder="سال/ماه/روز"
            maxLength={10}
            value={text}
            onChange={(e) => setText(maskJalaliTyping(e.target.value))}
            aria-required={required || undefined}
            aria-invalid={invalid || invalidLocal || undefined}
            aria-describedby={describedBy}
            className={`${controlCls} ${invalidCls(invalid || invalidLocal)} ltr text-left tabular-nums`}
          />
          <input type="hidden" name={name} value={invalidLocal ? text : (iso ?? "")} />
          {invalidLocal && !invalid ? <p className="mt-1.5 text-[13px] text-danger">تاریخ شمسی معتبر نیست.</p> : null}
          {iso ? <p className="mt-1.5 text-xs text-ink-muted">{formatJalali(iso)}</p> : null}
        </>
      )}
    </Field>
  );
}

// ---------------------------------------------------------------------------
// Buttons & messages
// ---------------------------------------------------------------------------

const BUTTON_VARIANTS = {
  primary: "btn btn-primary",
  danger: "btn btn-danger",
  secondary: "btn btn-secondary",
  "ghost-danger": "btn btn-ghost-danger",
} as const;

export function SubmitButton({
  children,
  variant = "primary",
  name,
  value,
}: {
  children: ReactNode;
  variant?: keyof typeof BUTTON_VARIANTS;
  name?: string;
  value?: string;
}) {
  const { pending } = useFormCtx();
  return (
    <button type="submit" name={name} value={value} disabled={pending} aria-busy={pending || undefined} className={BUTTON_VARIANTS[variant]}>
      {pending ? <span aria-hidden className="btn-spinner" /> : null}
      {children}
    </button>
  );
}

/**
 * The result of a submit, as a toast: green for success, red for a failure. Field errors are not
 * repeated here: each stays under its own field (and the first wrong field gets focus); the toast
 * only says how many fields need fixing, plus any error that belongs to no rendered field.
 */
const announced = new WeakSet<object>();
export function FormMessage() {
  const { state, orphanErrors, ready } = useFormCtx();
  useEffect(() => {
    if (!state || !ready || announced.has(state)) return;
    announced.add(state);
    if (state.ok) {
      if (state.message) toast("success", state.message);
      return;
    }
    const fieldCount = Object.keys(state.fieldErrors ?? {}).length - orphanErrors.length;
    if (fieldCount > 0) {
      toast(
        "error",
        fieldCount > 1 ? `${toFaDigits(fieldCount)} مورد از فرم را اصلاح کنید.` : "یک مورد از فرم را اصلاح کنید.",
        orphanErrors.join(" ") || "خطای هر فیلد زیر همان فیلد نوشته شده است.",
      );
    } else {
      toast("error", orphanErrors.join(" ") || state.message || "عملیات انجام نشد.");
    }
  }, [state, ready, orphanErrors]);
  return null;
}

export { toFaDigits };

/**
 * Warns before leaving a form with unsaved changes (QA «فرم تغییرکرده قبل از خروج هشدار دهد»):
 * on reload or closing the tab, and on following a link out of the page. Saving clears it; a
 * failed save keeps it. Place it inside an ActionForm.
 */
export function LeaveGuard() {
  const { state } = useFormCtx();
  const marker = useRef<HTMLSpanElement>(null);
  const dirty = useRef(false);

  useEffect(() => {
    const form = marker.current?.closest("form");
    if (!form) return;
    const mark = () => {
      dirty.current = true;
    };
    const clear = () => {
      dirty.current = false;
    };
    const beforeUnload = (e: BeforeUnloadEvent) => {
      if (!dirty.current) return;
      e.preventDefault();
      e.returnValue = "";
    };
    const onClick = (e: MouseEvent) => {
      if (!dirty.current || e.defaultPrevented) return;
      const a = (e.target as HTMLElement | null)?.closest("a[href]");
      if (!a || a.getAttribute("href")?.startsWith("#") || (a as HTMLAnchorElement).target === "_blank") return;
      if (!window.confirm("تغییرات ذخیره‌نشده از بین می‌رود. صفحه را ترک می‌کنید؟")) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    form.addEventListener("input", mark);
    form.addEventListener("change", mark);
    form.addEventListener("submit", clear);
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      form.removeEventListener("input", mark);
      form.removeEventListener("change", mark);
      form.removeEventListener("submit", clear);
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, []);

  // A failed save leaves the entered values unsaved.
  useEffect(() => {
    if (state && !state.ok) dirty.current = true;
  }, [state]);

  return <span ref={marker} hidden />;
}

/** File picker styled as a drop area; shows the chosen file's name and size. */
export function FileField({
  label,
  name = "file",
  accept,
  hint,
  required,
  className,
}: {
  label: string;
  name?: string;
  accept: string;
  hint?: string;
  required?: boolean;
  className?: string;
}) {
  const [chosen, setChosen] = useState<{ name: string; size: number } | null>(null);
  return (
    <Field label={label} name={name} required={required} hint={hint} className={className}>
      {({ id, invalid, describedBy }) => (
        <label
          htmlFor={id}
          className={`flex cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed px-4 py-6 text-center transition-colors duration-150 hover:border-brand-500 hover:bg-brand-50/50 has-[input:focus-visible]:border-brand-600 ${
            invalid ? "border-danger/60 bg-danger-50/40" : "border-line-control bg-white"
          }`}
        >
          <input
            id={id}
            name={name}
            type="file"
            accept={accept}
            aria-invalid={invalid || undefined}
            aria-describedby={describedBy}
            className="sr-only"
            onChange={(e) => {
              const f = e.currentTarget.files?.[0];
              setChosen(f ? { name: f.name, size: f.size } : null);
            }}
          />
          {chosen ? (
            <>
              <span className="max-w-full truncate font-semibold text-ink">{chosen.name}</span>
              <span className="num text-xs text-ink-muted">{toFaDigits((chosen.size / 1024 / 1024).toFixed(2))} مگابایت · برای تغییر کلیک کنید</span>
            </>
          ) : (
            <>
              <span className="font-semibold text-brand-700">انتخاب فایل</span>
              <span className="text-xs text-ink-muted">برای انتخاب کلیک کنید</span>
            </>
          )}
        </label>
      )}
    </Field>
  );
}

/**
 * Legacy DateReg date picker: «روز / ماه / سال» dropdowns (years from 1403). A hidden field
 * carries the Gregorian ISO date; an impossible day (e.g. 31 Mehr) is reported, not dropped.
 */
export function JalaliDateSelect({
  label,
  name,
  required,
  defaultIso,
  onDateChange,
  className,
}: {
  label: string;
  name: string;
  required?: boolean;
  defaultIso?: string | null;
  /** Called with the ISO date whenever a complete, valid date is chosen. */
  onDateChange?: (iso: string | null) => void;
  className?: string;
}) {
  const initial = defaultIso ? isoToJalali(defaultIso).split("/") : ["", "", ""];
  const [parts, setParts] = useState({ y: initial[0], m: initial[1], d: initial[2] });
  const complete = Boolean(parts.y && parts.m && parts.d);
  const iso = complete ? jalaliToIso(`${parts.y}/${parts.m}/${parts.d}`) : null;
  const invalidLocal = complete && !iso;
  const currentYear = Number((defaultIso ? isoToJalali(defaultIso) : "1405").slice(0, 4));
  const years = Array.from({ length: Math.max(1414, currentYear + 5) - 1403 + 1 }, (_, i) => String(1403 + i));
  const pad = (n: number) => String(n).padStart(2, "0");

  function change(key: "y" | "m" | "d", value: string) {
    const next = { ...parts, [key]: value };
    setParts(next);
    const nextIso = next.y && next.m && next.d ? jalaliToIso(`${next.y}/${next.m}/${next.d}`) : null;
    onDateChange?.(nextIso);
  }

  const selectCls = (invalid: boolean) =>
    `rounded-[10px] border bg-white px-2.5 py-2.5 text-[15px] cursor-pointer outline-none focus:border-brand-600 focus:ring-4 focus:ring-brand-600/12 ${invalid ? "border-danger" : "border-line-control"}`;

  return (
    <Field label={label} name={name} required={required} className={className}>
      {({ id, invalid, describedBy }) => (
        <>
          <div className="flex flex-wrap items-center gap-2 text-sm text-ink-soft" role="group" aria-describedby={describedBy}>
            <span>روز</span>
            <select id={id} aria-label="روز" value={parts.d} onChange={(e) => change("d", e.target.value)} className={selectCls(invalid || invalidLocal)}>
              <option value="">—</option>
              {Array.from({ length: 31 }, (_, i) => (
                <option key={i} value={pad(i + 1)}>
                  {toFaDigits(pad(i + 1))}
                </option>
              ))}
            </select>
            <span>ماه</span>
            <select aria-label="ماه" value={parts.m} onChange={(e) => change("m", e.target.value)} className={selectCls(invalid || invalidLocal)}>
              <option value="">—</option>
              {Array.from({ length: 12 }, (_, i) => (
                <option key={i} value={pad(i + 1)}>
                  {toFaDigits(pad(i + 1))}
                </option>
              ))}
            </select>
            <span>سال</span>
            <select aria-label="سال" value={parts.y} onChange={(e) => change("y", e.target.value)} className={selectCls(invalid || invalidLocal)}>
              <option value="">—</option>
              {years.map((y) => (
                <option key={y} value={y}>
                  {toFaDigits(y)}
                </option>
              ))}
            </select>
          </div>
          <input type="hidden" name={name} value={invalidLocal ? `${parts.y}/${parts.m}/${parts.d}` : (iso ?? "")} />
          {invalidLocal && !invalid ? <p className="mt-1.5 text-[13px] text-danger">این روز در این ماه وجود ندارد.</p> : null}
        </>
      )}
    </Field>
  );
}
