"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { dayBookingsAction, rescheduleSessionAction, scheduleSeriesAction, scheduleSessionAction } from "@/app/actions/sessions";
import { formatJalali, toFaDigits } from "@/shared/dates/jalali";
import { daySlots } from "@/shared/dates/zoned";
import { ActionForm, FieldError, FormMessage, JalaliDateSelect, SelectField, SubmitButton, TextField, useFormCtx } from "../form";
import { AlertIcon } from "../icons";
import { options } from "../labels";
import { WEEK_DAYS } from "./calendar";

type Option = { value: string; label: string };
type Slot = { id: string; patientName?: string; start: string; end: string };
type DayBookings = NonNullable<Awaited<ReturnType<typeof dayBookingsAction>>>;

/** Legacy DateReg: «از ساعت / تا ساعت» from 00:00 to 23:30. */
const slotOptions = (step: number) => daySlots(step, 0, 24 * 60).map((t) => ({ value: t, label: toFaDigits(t) }));

/** Shown after a 409: the overlapping bookings, or the same-day warning. */
function SlotWarnings() {
  const { state } = useFormCtx();
  const extra = state?.ok ? undefined : state?.extra;
  const reason = extra?.reason as string | undefined;
  if (reason === "SCHEDULE_OVERLAP") {
    const conflicts = (extra?.conflicts ?? []) as Slot[];
    return (
      <div role="alert" className="reveal space-y-3 rounded-2xl bg-amber-50 p-4 shadow-[inset_3px_0_0_var(--color-amber-500)]">
        <p className="flex items-center gap-2 font-bold text-amber-800">
          <AlertIcon className="size-5" />
          این زمان قبلاً برای همین درمانگر رزرو شده
        </p>
        <ul className="space-y-1 text-sm text-amber-800">
          {conflicts.map((c) => (
            <li key={c.id}>
              <span className="num">{toFaDigits(`${c.start} تا ${c.end}`)}</span>
              {c.patientName ? ` · ${c.patientName}` : ""}
            </li>
          ))}
        </ul>
        {extra?.canOverride ? (
          <div className="space-y-3">
            <label className="choice-chip bg-white">
              <input type="checkbox" name="confirmOverlap" className="sr-only" />
              <span aria-hidden className="choice-chip-box" />
              تداخل زمان مورد تایید است
            </label>
            <TextField label="توضیح (اختیاری)" name="overrideReason" hint="مثلاً دو بیمار روی دو تخت. در سابقه‌ی ممیزی ثبت می‌شود." />
          </div>
        ) : (
          <p className="text-sm text-amber-800">ساعت دیگری انتخاب کنید یا از مدیر یا درمانگر بخواهید تداخل را تأیید کند.</p>
        )}
      </div>
    );
  }
  if (reason === "SAME_DAY_SESSION") {
    const sessions = (extra?.sessions ?? []) as Slot[];
    return (
      <div role="alert" className="reveal space-y-3 rounded-2xl bg-amber-50 p-4 shadow-[inset_3px_0_0_var(--color-amber-500)]">
        <p className="font-bold text-amber-800">این بیمار در این روز وقت ثبت‌شده دارد</p>
        <ul className="text-sm text-amber-800">
          {sessions.map((s) => (
            <li key={s.id} className="num">
              {toFaDigits(`${s.start} تا ${s.end}`)}
            </li>
          ))}
        </ul>
        <label className="choice-chip bg-white">
          <input type="checkbox" name="confirmSameDay" className="sr-only" />
          <span aria-hidden className="choice-chip-box" />
          بله، وقت دوم در همین روز لازم است
        </label>
      </div>
    );
  }
  return null;
}

/** Legacy GV_DateReg: «وقت های ثبت شده در این تاریخ», plus this patient's services that day. */
function DayBookingsTable({ data, loading }: { data: DayBookings | null; loading: boolean }) {
  if (loading) return <div className="skeleton h-24 w-full" />;
  if (!data) return null;
  const mine = data.sessions.filter((s) => s.isThisPatient);
  return (
    <div className="reveal space-y-3 rounded-2xl bg-surface p-4 ring-1 ring-line-soft">
      <p className="text-sm font-bold text-ink">وقت‌های ثبت‌شده در تاریخ {formatJalali(data.date)}</p>
      {data.sessions.length === 0 ? (
        <p className="text-sm text-ink-muted">در این تاریخ وقتی ثبت نشده است.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-lg text-right text-sm">
            <thead className="text-xs text-ink-muted">
              <tr className="border-b border-line-soft">
                <th className="px-2 py-1.5 font-medium">سرپرست</th>
                <th className="px-2 py-1.5 font-medium">نام حیوان</th>
                <th className="px-2 py-1.5 font-medium">ساعت شروع</th>
                <th className="px-2 py-1.5 font-medium">ساعت پایان</th>
                <th className="px-2 py-1.5 font-medium">تاریخ</th>
                <th className="px-2 py-1.5 font-medium">درمانگر</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line-soft">
              {data.sessions.map((s) => (
                <tr key={s.id} className={s.isThisPatient ? "bg-brand-50/70 font-semibold" : ""}>
                  <td className="px-2 py-1.5">{s.ownerName ?? "—"}</td>
                  <td className="px-2 py-1.5">{s.patientName}</td>
                  <td className="num px-2 py-1.5">{toFaDigits(s.localStart)}</td>
                  <td className="num px-2 py-1.5">{toFaDigits(s.localEnd)}</td>
                  <td className="num px-2 py-1.5">{formatJalali(s.localDate)}</td>
                  <td className="px-2 py-1.5">{s.therapistName}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {mine.length ? (
        <p className="text-sm text-brand-900">
          این بیمار در این روز وقت دارد
          {data.patientServices.length ? ` · خدمات: ${[...new Set(data.patientServices.map((x) => x.labelFa))].join("، ")}` : ""}
        </p>
      ) : null}
    </div>
  );
}

export type ServiceOption = Option & { price: number | null };

const digits = (v: string) => Number(v.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[^0-9]/g, "")) || 0;

/**
 * «انتخاب سرویس» with the fee of each chosen service: the center's price, editable only when the
 * center allows it (or for billing managers). The total is what the owner's invoice will show.
 */
function ServiceChips({ services, canEditFees }: { services: ServiceOption[]; canEditFees: boolean }) {
  const [chosen, setChosen] = useState<string[]>([]);
  const [fees, setFees] = useState<Record<string, string>>({});
  const { errorFor } = useFormCtx();
  const feeOf = (s: ServiceOption) => fees[s.value] ?? (s.price != null ? String(s.price) : "");
  const picked = services.filter((s) => chosen.includes(s.value));
  const total = picked.reduce((sum, s) => sum + digits(feeOf(s)), 0);
  return (
    <div className="space-y-3">
      <fieldset data-field="modalityDefinitionIds">
        <legend className="mb-2 text-sm font-medium text-ink-soft">انتخاب سرویس</legend>
        <div className="flex flex-wrap gap-2">
          {services.map((s) => (
            <label key={s.value} className="choice-chip">
              <input
                type="checkbox"
                name="modalityDefinitionIds[]"
                value={s.value}
                checked={chosen.includes(s.value)}
                onChange={(e) => setChosen((c) => (e.target.checked ? [...c, s.value] : c.filter((x) => x !== s.value)))}
                className="sr-only"
              />
              <span aria-hidden className="choice-chip-box" />
              {s.label}
            </label>
          ))}
        </div>
      </fieldset>
      {picked.length ? (
        <div className="reveal rounded-2xl bg-surface p-4 ring-1 ring-line-soft">
          <p className="mb-3 text-sm font-bold text-ink">هزینه‌ی خدمات این جلسه</p>
          <ul className="space-y-2.5">
            {picked.map((s) => {
              const name = `fees.${s.value}`;
              const error = errorFor(name);
              return (
                <li key={s.value} data-field={name} className="grid items-center gap-x-3 gap-y-1 sm:grid-cols-[1fr_14rem]">
                  <label htmlFor={`fee-${s.value}`} className="text-sm text-ink-soft">
                    {s.label}
                    {s.price != null && !canEditFees ? <span className="ms-1 text-xs text-ink-faint">(تعرفه‌ی مرکز)</span> : null}
                  </label>
                  <span className="relative">
                    <input
                      id={`fee-${s.value}`}
                      name={canEditFees ? name : undefined}
                      value={feeOf(s)}
                      onChange={(e) => setFees((f) => ({ ...f, [s.value]: e.target.value }))}
                      readOnly={!canEditFees}
                      inputMode="numeric"
                      placeholder={s.price == null ? "بدون تعرفه" : undefined}
                      aria-invalid={error ? true : undefined}
                      className={`ltr num w-full rounded-[10px] border bg-white py-2 pl-12 pr-3 text-left text-sm read-only:bg-surface-sunk read-only:text-ink-muted ${error ? "border-danger" : "border-line-control"}`}
                    />
                    <span aria-hidden className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-xs text-ink-faint">
                      ریال
                    </span>
                  </span>
                  {error ? <p className="field-error text-[13px] text-danger sm:col-span-2">{error}</p> : null}
                </li>
              );
            })}
          </ul>
          <p className="mt-3 flex items-center justify-between border-t border-line-soft pt-3 text-sm font-bold text-ink">
            <span>جمع هزینه‌ها</span>
            <span className="num text-brand-700">{toFaDigits(total.toLocaleString("en-US").replace(/,/g, "٬"))} ریال</span>
          </p>
        </div>
      ) : null}
    </div>
  );
}

/** Date picker + the day's bookings; refreshed after each successful booking (legacy behavior). */
function DateWithDayBookings({ episodeId }: { episodeId: string }) {
  const { state } = useFormCtx();
  const [day, setDay] = useState<DayBookings | null>(null);
  const [loading, startLoading] = useTransition();
  const iso = useRef<string | null>(null);

  function load(date: string | null) {
    iso.current = date;
    if (!date) return setDay(null);
    startLoading(async () => setDay(await dayBookingsAction(episodeId, date)));
  }

  useEffect(() => {
    if (state?.ok && iso.current) {
      const date = iso.current;
      startLoading(async () => setDay(await dayBookingsAction(episodeId, date)));
    }
  }, [state, episodeId]);

  return (
    <>
      <JalaliDateSelect label="انتخاب تاریخ" name="date" required onDateChange={load} />
      <DayBookingsTable data={day} loading={loading} />
    </>
  );
}

/** Legacy MedServiceReg «عضو هدف»: one choice for the booked services, as before. */
function TargetBodyField({ defaultValue }: { defaultValue?: string }) {
  return (
    <div className="lg:max-w-xs">
      <SelectField label="عضو هدف" name="regionCode" options={options("targetBody")} defaultValue={defaultValue} placeholder="—" />
    </div>
  );
}

export function ScheduleSessionForm(props: {
  episodeId: string;
  today: string;
  slotMinutes: number;
  ownerName: string | null;
  services: ServiceOption[];
  /** The center lets therapists change fees, or the user manages billing. */
  canEditFees: boolean;
  therapists: Option[];
  defaultTherapistId?: string;
  /** A therapist books only for themselves: their own name, not a choice. */
  lockedTherapist?: { id: string; name: string };
  /** «عضو هدف» preselected from the episode when it names a single one. */
  targetBodyCode?: string;
}) {
  const slots = slotOptions(props.slotMinutes);
  return (
    <ActionForm action={scheduleSessionAction.bind(null, props.episodeId)} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="سرپرست" name="ownerNameDisplay" defaultValue={props.ownerName ?? ""} disabled />
        <TherapistField therapists={props.therapists} defaultValue={props.defaultTherapistId} locked={props.lockedTherapist} />
      </div>
      <DateWithDayBookings episodeId={props.episodeId} />
      <div className="grid gap-4 sm:grid-cols-2 lg:max-w-xl">
        <SelectField label="از ساعت" name="startTime" required options={slots} placeholder="—" />
        <SelectField label="تا ساعت" name="endTime" required options={slots} placeholder="—" />
      </div>
      <TargetBodyField defaultValue={props.targetBodyCode} />
      <ServiceChips services={props.services} canEditFees={props.canEditFees} />
      <SlotWarnings />
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton>ثبت نوبت</SubmitButton>
        <FormMessage />
      </div>
    </ActionForm>
  );
}

type BookingProps = Parameters<typeof ScheduleSessionForm>[0];

/**
 * «نوبت دهی»: a single appointment (legacy DateReg) or a series (e.g. 10 sessions, twice a week).
 * Both stay available; the center or the therapist picks per booking.
 */
export function BookingForms(props: BookingProps) {
  const [mode, setMode] = useState<"single" | "series">("single");
  return (
    <div className="space-y-5">
      <div role="radiogroup" aria-label="نوع نوبت‌دهی" className="inline-flex gap-1 rounded-xl bg-surface p-1 ring-1 ring-line-soft">
        {(
          [
            ["single", "نوبت تکی"],
            ["series", "نوبت‌دهی سری"],
          ] as const
        ).map(([v, text]) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={mode === v}
            onClick={() => setMode(v)}
            className="rounded-lg px-4 py-2 text-sm text-ink-muted hover:text-ink aria-checked:bg-white aria-checked:font-bold aria-checked:text-brand-700 aria-checked:shadow-soft"
          >
            {text}
          </button>
        ))}
      </div>
      {mode === "single" ? <ScheduleSessionForm {...props} /> : <SeriesScheduleForm {...props} />}
    </div>
  );
}

const SERIES_REASON = { overlap: "درمانگر در این ساعت نوبت دیگری دارد", same_day: "بیمار در این روز نوبت دیگری دارد" } as const;

/** Shown when a series was refused: each conflicting date and why. */
function SeriesWarnings() {
  const { state } = useFormCtx();
  const extra = state?.ok ? undefined : state?.extra;
  if (extra?.reason !== "SERIES_CONFLICTS") return null;
  const conflicts = (extra.conflicts ?? []) as { date: string; reason: keyof typeof SERIES_REASON; with: Slot[] }[];
  if (!conflicts.length) return null;
  return (
    <div role="alert" className="reveal space-y-2 rounded-2xl bg-amber-50 p-4 shadow-[inset_3px_0_0_var(--color-amber-500)]">
      <p className="flex items-center gap-2 font-bold text-amber-800">
        <AlertIcon className="size-5" />
        این تاریخ‌ها تداخل دارند
      </p>
      <ul className="space-y-1 text-sm text-amber-800">
        {conflicts.map((c) => (
          <li key={c.date}>
            <span className="num font-semibold">{formatJalali(c.date)}</span>: {SERIES_REASON[c.reason]}
            {c.with.length ? <span className="num"> ({c.with.map((w) => `${toFaDigits(`${w.start}–${w.end}`)}${w.patientName ? ` ${w.patientName}` : ""}`).join("، ")})</span> : null}
          </li>
        ))}
      </ul>
      <p className="text-sm text-amber-800">ساعت یا روزها را عوض کنید، یا «رد کردن تاریخ‌های دارای تداخل» را بزنید تا سری در روزهای بعدی ادامه پیدا کند.</p>
    </div>
  );
}

const COUNT_OPTIONS = Array.from({ length: 39 }, (_, i) => ({ value: String(i + 2), label: `${toFaDigits(i + 2)} جلسه` }));

export function SeriesScheduleForm(props: BookingProps) {
  const slots = slotOptions(props.slotMinutes);
  return (
    <ActionForm action={scheduleSeriesAction.bind(null, props.episodeId)} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="سرپرست" name="ownerNameDisplay" defaultValue={props.ownerName ?? ""} disabled />
        <TherapistField therapists={props.therapists} defaultValue={props.defaultTherapistId} locked={props.lockedTherapist} />
      </div>
      <JalaliDateSelect label="تاریخ شروع سری" name="startDate" required defaultIso={props.today} />
      <fieldset data-field="weekdays">
        <legend className="mb-2 text-sm font-medium text-ink-soft">
          روزهای هفته <span className="text-danger">*</span>
        </legend>
        <div className="flex flex-wrap gap-2">
          {WEEK_DAYS.map((d, i) => (
            <label key={d} className="choice-chip">
              <input type="checkbox" name="weekdays[]" value={i} className="sr-only" />
              <span aria-hidden className="choice-chip-box" />
              {d}
            </label>
          ))}
        </div>
        <FieldError name="weekdays" />
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-3 lg:max-w-3xl">
        <SelectField label="تعداد جلسه‌ها" name="count" required options={COUNT_OPTIONS} defaultValue="10" />
        <SelectField label="از ساعت" name="startTime" required options={slots} placeholder="—" />
        <SelectField label="تا ساعت" name="endTime" required options={slots} placeholder="—" />
      </div>
      <TargetBodyField defaultValue={props.targetBodyCode} />
      <ServiceChips services={props.services} canEditFees={props.canEditFees} />
      <label className="choice-chip">
        <input type="checkbox" name="skipConflicts" className="sr-only" />
        <span aria-hidden className="choice-chip-box" />
        رد کردن تاریخ‌های دارای تداخل و ادامه در روزهای بعد
      </label>
      <SeriesWarnings />
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton>ثبت نوبت‌های سری</SubmitButton>
        <FormMessage />
      </div>
    </ActionForm>
  );
}

/** «درمانگر»: a choice for the center's staff; the therapist's own name, fixed, for a therapist. */
function TherapistField({ therapists, defaultValue, locked }: { therapists: Option[]; defaultValue?: string; locked?: { id: string; name: string } }) {
  if (locked) {
    return (
      <div>
        <TextField label="درمانگر" name="therapistNameDisplay" defaultValue={locked.name} disabled hint="نوبت فقط به نام خودتان ثبت می‌شود." />
        <input type="hidden" name="therapistId" value={locked.id} />
      </div>
    );
  }
  return <SelectField label="درمانگر" name="therapistId" required options={therapists} defaultValue={defaultValue} />;
}

export function RescheduleForm(props: {
  sessionId: string;
  slotMinutes: number;
  therapists: Option[];
  values: { date: string; start: string; end: string; therapistId: string };
  lockedTherapist?: { id: string; name: string };
}) {
  const slots = slotOptions(props.slotMinutes);
  return (
    <ActionForm action={rescheduleSessionAction.bind(null, props.sessionId)} className="space-y-4">
      <JalaliDateSelect label="انتخاب تاریخ" name="date" required defaultIso={props.values.date} />
      <div className="grid gap-4 sm:grid-cols-3">
        <SelectField label="از ساعت" name="startTime" required options={slots} defaultValue={props.values.start} placeholder="—" />
        <SelectField label="تا ساعت" name="endTime" required options={slots} defaultValue={props.values.end} placeholder="—" />
        <TherapistField therapists={props.therapists} defaultValue={props.values.therapistId} locked={props.lockedTherapist} />
      </div>
      <SlotWarnings />
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton variant="secondary">تغییر زمان</SubmitButton>
        <FormMessage />
      </div>
    </ActionForm>
  );
}
