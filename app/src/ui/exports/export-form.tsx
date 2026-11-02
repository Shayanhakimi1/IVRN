"use client";

import { useState } from "react";
import { createExportAction } from "@/app/actions/exports";
import { ActionForm, FormMessage, JalaliDateField, SubmitButton } from "../form";
import { ShieldIcon } from "../icons";

const ABOUT: Record<string, string> = {
  patients: "کد پرونده، مشخصات حیوان، سرپرست و شماره تماس (اگر اجازه‌ی دیدن سرپرست دارید). بازه: تاریخ ثبت پرونده.",
  episodes: "هر دوره با تشخیص، مسیر بالینی، درمانگر، شعبه، تاریخ‌ها، وضعیت و تعداد جلسه. بازه: تاریخ شروع دوره.",
  sessions: "هر نوبت با ساعت، درمانگر، وضعیت، تحمل، خدمات، جمع هزینه و شماره فاکتور. بازه: تاریخ جلسه.",
  invoices: "شماره، تاریخ صدور و جلسه، بیمار، سرپرست، مبلغ و وضعیت فاکتورها. بازه: تاریخ صدور.",
  research:
    "چهار جدول پیوسته (دوره‌ها، اندازه‌گیری‌ها، جلسه‌ها، اهداف) با کد پژوهشی به جای بیمار؛ بدون نام، سرپرست، تلفن، کارکنان، متن آزاد و تاریخ دقیق. زمان به روز از شروع دوره است.",
};

/** Research set without clinical evaluation (held back): no measurements or goals tables. */
const RESEARCH_WITHOUT_EVALUATION =
  "دو جدول پیوسته (دوره‌ها و جلسه‌ها) با کد پژوهشی به جای بیمار؛ بدون نام، سرپرست، تلفن، کارکنان، متن آزاد و تاریخ دقیق. زمان به روز از شروع دوره است.";

export function ExportForm({ kinds, evaluation }: { kinds: { kind: string; title: string }[]; evaluation: boolean }) {
  const [kind, setKind] = useState(kinds[0]?.kind ?? "");
  return (
    <ActionForm action={createExportAction} className="space-y-5">
      <fieldset data-field="kind">
        <legend className="mb-2 text-sm font-medium text-ink-soft">نوع خروجی</legend>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {kinds.map((k) => (
            <label
              key={k.kind}
              className="flex cursor-pointer flex-col gap-1 rounded-2xl bg-surface p-4 ring-1 ring-line-soft transition-shadow has-[:checked]:bg-brand-50 has-[:checked]:ring-2 has-[:checked]:ring-brand-600 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-600"
            >
              <span className="flex items-center gap-2 font-bold text-ink">
                <input type="radio" name="kind" value={k.kind} checked={kind === k.kind} onChange={() => setKind(k.kind)} className="size-4 accent-brand-600" />
                {k.title}
                {k.kind === "research" ? <ShieldIcon className="size-4 text-info" /> : null}
              </span>
              <span className="text-xs leading-6 text-ink-muted">{k.kind === "research" && !evaluation ? RESEARCH_WITHOUT_EVALUATION : ABOUT[k.kind]}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-3">
        <fieldset data-field="format">
          <legend className="mb-2 text-sm font-medium text-ink-soft">قالب فایل</legend>
          <div className="flex flex-wrap gap-2">
            {[
              { v: "xlsx", t: "اکسل (XLSX)" },
              { v: "csv", t: "CSV" },
            ].map((f) => (
              <label key={f.v} className="choice-chip">
                <input type="radio" name="format" value={f.v} defaultChecked={f.v === "xlsx"} className="sr-only" />
                <span aria-hidden className="choice-chip-box" />
                {f.t}
              </label>
            ))}
          </div>
        </fieldset>
        <JalaliDateField label="از تاریخ" name="from" hint="خالی: از ابتدا" />
        <JalaliDateField label="تا تاریخ" name="to" hint="خالی: تا امروز" />
      </div>
      {kind === "research" ? (
        <p className="rounded-xl bg-info-50 px-4 py-3 text-sm leading-7 text-ink-soft">
          کد پژوهشی هر بیمار و دوره در این مرکز ثابت است (خروجی‌های بعدی هم همان کد را دارند) و از آن نمی‌توان به پرونده رسید. با این حال، نژاد کمیاب یا ترکیب ویژگی‌ها در
          نمونه‌ی کوچک ممکن است بیمار را شناسایی کند؛ پیش از انتشار بررسی کنید.
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton>ساخت خروجی</SubmitButton>
        <FormMessage />
      </div>
    </ActionForm>
  );
}
