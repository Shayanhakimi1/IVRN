"use client";

import { updatePricesAction } from "@/app/actions/billing";
import { ActionForm, FormMessage, SubmitButton, useFormCtx } from "@/ui/form";

type Service = { id: string; labelFa: string; price: number | null };

function PriceRow({ s }: { s: Service }) {
  const name = `prices.${s.id}`;
  const error = useFormCtx().errorFor(name);
  return (
    <li data-field={name} className="grid items-center gap-x-4 gap-y-1 px-4 py-3 sm:grid-cols-[1fr_16rem]">
      <label htmlFor={`price-${s.id}`} className="font-medium text-ink">
        {s.labelFa}
      </label>
      <span className="relative">
        <input
          id={`price-${s.id}`}
          name={name}
          defaultValue={s.price != null ? String(s.price) : ""}
          inputMode="numeric"
          placeholder="بدون تعرفه"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `price-${s.id}-error` : undefined}
          className={`ltr num w-full rounded-[10px] border bg-white py-2.5 pl-12 pr-3 text-left text-[15px] outline-none focus:border-brand-600 focus:ring-4 focus:ring-brand-600/12 ${error ? "border-danger" : "border-line-control"}`}
        />
        <span aria-hidden className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-xs text-ink-faint">
          ریال
        </span>
      </span>
      {error ? (
        <p id={`price-${s.id}-error`} className="field-error text-[13px] text-danger sm:col-span-2">
          {error}
        </p>
      ) : null}
    </li>
  );
}

export function PriceListForm({ services, therapistCanEditFees }: { services: Service[]; therapistCanEditFees: boolean }) {
  return (
    <ActionForm action={updatePricesAction} className="space-y-6">
      <FormMessage />
      <section className="rounded-[20px] bg-surface-raised shadow-soft">
        <div className="border-b border-line-soft px-5 py-4">
          <h2 className="text-base font-bold text-ink">تعرفه‌ی هر خدمت</h2>
          <p className="mt-0.5 text-sm text-ink-muted">مبلغ به ریال و بدون اعشار. خالی‌گذاشتن یعنی این خدمت تعرفه ندارد و هزینه‌اش هنگام ثبت وارد می‌شود.</p>
        </div>
        <ul className="divide-y divide-line-soft">
          {services.map((s) => (
            <PriceRow key={s.id} s={s} />
          ))}
        </ul>
      </section>
      <section className="rounded-[20px] bg-surface-raised p-5 shadow-soft">
        <h2 className="text-base font-bold text-ink">اجازه‌ی تغییر هزینه</h2>
        <p className="mb-4 mt-0.5 text-sm text-ink-muted">
          به‌طور پیش‌فرض هزینه‌ها همان تعرفه‌ی مرکز است و فقط مدیر مرکز یا مدیر شعبه آن را تغییر می‌دهد. اگر درمانگران باید بتوانند هزینه را برای یک بیمار
          تغییر دهند (تخفیف، خدمت ترکیبی…)، این گزینه را روشن کنید. هر تغییر در ممیزی ثبت می‌شود.
        </p>
        <label className="choice-chip">
          <input type="checkbox" name="therapistCanEditFees" defaultChecked={therapistCanEditFees} className="sr-only" />
          <span aria-hidden className="choice-chip-box" />
          درمانگران می‌توانند هزینه‌ی خدمت را هنگام نوبت‌دهی و ثبت جلسه تغییر دهند
        </label>
      </section>
      <SubmitButton>ذخیره تعرفه‌ها</SubmitButton>
    </ActionForm>
  );
}
