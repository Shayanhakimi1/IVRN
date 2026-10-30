"use client";

import Link from "next/link";
import { issueInvoiceAction, voidInvoiceAction } from "@/app/actions/billing";
import type { DayBilling } from "@/modules/billing/service";
import { formatDateTimeFa, formatJalali, toFaDigits } from "@/shared/dates/jalali";
import { StatusBadge } from "../components";
import { CopyLink } from "../copy-link";
import { ActionForm, FormMessage, SubmitButton, TextField } from "../form";
import { AlertIcon, ReceiptIcon } from "../icons";
import { label } from "../labels";
import { rial } from "../money";

function VoidForm({ invoiceId }: { invoiceId: string }) {
  return (
    <details className="mt-2">
      <summary className="cursor-pointer text-xs font-semibold text-danger">ابطال فاکتور</summary>
      <ActionForm action={voidInvoiceAction.bind(null, invoiceId)} className="mt-2 flex flex-wrap items-end gap-3">
        <TextField label="دلیل ابطال" name="reason" required className="min-w-56 flex-1" />
        <SubmitButton variant="ghost-danger">ابطال</SubmitButton>
        <FormMessage />
      </ActionForm>
    </details>
  );
}

/**
 * The invoice of one session day, exactly as the owner will see it: the day's services with the
 * fee of each and the total. After the session it is issued and its link sent right away.
 */
export function DayInvoice({ day, canVoid }: { day: DayBilling; canVoid: boolean }) {
  const issued = day.invoices.filter((i) => i.status === "issued");
  const voided = day.invoices.filter((i) => i.status === "void");
  return (
    <div className="space-y-4">
      <div className="overflow-x-auto rounded-2xl ring-1 ring-line-soft">
        <table className="w-full min-w-md text-right text-sm">
          <caption className="sr-only">خدمات و هزینه‌های جلسه‌ی {formatJalali(day.localDate)}</caption>
          <thead className="bg-surface text-xs text-ink-muted">
            <tr>
              <th scope="col" className="px-4 py-2 font-medium">خدمت</th>
              <th scope="col" className="px-4 py-2 font-medium">عضو هدف</th>
              <th scope="col" className="px-4 py-2 text-left font-medium">هزینه</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line-soft">
            {day.services.map((s) => (
              <tr key={s.id}>
                <td className="px-4 py-2.5">
                  {s.labelFa}
                  {day.invoices.length && !s.invoiced ? <span className="ms-2 text-xs text-amber-800">فاکتورنشده</span> : null}
                </td>
                <td className="px-4 py-2.5">{s.regionCode ? label("targetBody", s.regionCode) : "—"}</td>
                <td className="num whitespace-nowrap px-4 py-2.5 text-left">{s.feeAmount != null ? rial(s.feeAmount) : <span className="text-warning">بدون هزینه</span>}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t-2 border-line-soft bg-brand-50/60 font-bold">
            <tr>
              <td colSpan={2} className="px-4 py-3">
                جمع هزینه‌ی جلسه‌ی {formatJalali(day.localDate)} ({toFaDigits(day.services.length)} خدمت)
              </td>
              <td className="num whitespace-nowrap px-4 py-3 text-left text-brand-700">{rial(day.total)}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      {issued.map((inv) => (
        <div key={inv.id}>
          <CopyLink url={inv.url} title={`فاکتور شماره‌ی ${toFaDigits(inv.number)} · ${rial(inv.totalAmount)}`} open>
            این لینک را برای صاحب حیوان بفرستید. بدون ورود باز می‌شود و فاکتور را با نام مرکز، تاریخ، خدمات و جمع هزینه نشان می‌دهد و به‌صورت تصویر ذخیره می‌شود.
            <span className="num ms-1 text-xs text-ink-faint">صدور: {formatDateTimeFa(inv.issuedAt)}</span>
          </CopyLink>
          {canVoid ? <VoidForm invoiceId={inv.id} /> : null}
        </div>
      ))}

      {day.pendingCount > 0 ? (
        day.unpriced.length ? (
          <p role="note" className="flex items-start gap-2 rounded-xl bg-warning-50 px-4 py-3 text-sm text-warning">
            <AlertIcon className="mt-0.5 size-4 shrink-0" />
            هزینه‌ی {day.unpriced.join("، ")} ثبت نشده است. پیش از صدور فاکتور، آن را در خدمات جلسه وارد کنید.
          </p>
        ) : !day.ended ? (
          <p className="text-sm text-ink-muted">پس از پایان جلسه، فاکتور همین روز صادر و لینکش ساخته می‌شود.</p>
        ) : (
          <ActionForm action={issueInvoiceAction.bind(null, day.sessionId)} className="flex flex-wrap items-center gap-3">
            <SubmitButton>
              <ReceiptIcon className="size-4" />
              {issued.length ? `صدور فاکتور تکمیلی (${rial(day.pendingTotal)})` : "صدور فاکتور و ساخت لینک"}
            </SubmitButton>
            <FormMessage />
          </ActionForm>
        )
      ) : null}

      {voided.length ? (
        <ul className="space-y-1 text-xs text-ink-muted">
          {voided.map((inv) => (
            <li key={inv.id}>
              فاکتور <span className="num">{toFaDigits(inv.number)}</span> ({rial(inv.totalAmount)}) باطل شد{inv.voidReason ? `: ${inv.voidReason}` : ""}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

const dayState = (d: DayBilling) =>
  d.pendingCount === 0
    ? ({ tone: "green", text: "فاکتور شد" } as const)
    : d.ended
      ? ({ tone: "amber", text: "آماده‌ی فاکتور" } as const)
      : ({ tone: "neutral", text: "نوبت آینده" } as const);

/** Episode «صورت‌حساب»: one collapsible invoice per session day, open while it still needs one. */
export function EpisodeBilling({ days, canVoid }: { days: DayBilling[]; canVoid: boolean }) {
  if (days.length === 0) {
    return <p className="text-sm text-ink-muted">هنوز خدمتی برای جلسه‌های این دوره ثبت نشده است. هزینه‌ها هنگام نوبت‌دهی یا ثبت خدمت جلسه وارد می‌شوند.</p>;
  }
  return (
    <ul className="space-y-3">
      {days.map((d) => {
        const st = dayState(d);
        return (
          <li key={d.sessionId}>
            <details open={d.ended && d.pendingCount > 0} className="group rounded-2xl bg-surface ring-1 ring-line-soft">
              <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 [&::-webkit-details-marker]:hidden">
                <span className="num font-bold text-ink">{formatJalali(d.localDate)}</span>
                <span className="text-sm text-ink-muted">{toFaDigits(d.services.length)} خدمت</span>
                <span className="num text-sm font-semibold text-ink">{rial(d.total)}</span>
                <span className="ms-auto flex items-center gap-2">
                  <StatusBadge tone={st.tone}>{st.text}</StatusBadge>
                  <svg aria-hidden viewBox="0 0 16 16" className="size-4 text-ink-muted transition-transform duration-200 group-open:rotate-180">
                    <path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
              </summary>
              <div className="border-t border-line-soft bg-surface-raised px-4 py-4">
                <DayInvoice day={d} canVoid={canVoid} />
                <Link href={`/sessions/${d.sessionId}`} className="mt-3 inline-block text-xs font-semibold text-brand-700 hover:underline">
                  صفحه‌ی جلسه
                </Link>
              </div>
            </details>
          </li>
        );
      })}
    </ul>
  );
}
