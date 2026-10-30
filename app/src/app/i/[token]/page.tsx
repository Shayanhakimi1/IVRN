import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getPublicInvoice } from "@/modules/billing/service";
import { formatJalali, toFaDigits } from "@/shared/dates/jalali";
import { label } from "@/ui/labels";
import { rial, toman } from "@/ui/money";
import { ReceiptActions } from "./actions";

// The link is the authorization: never indexed, never sent on as a referrer (headers in next.config).
export const metadata: Metadata = { title: "فاکتور خدمات", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default function PublicInvoicePage({ params }: PageProps<"/i/[token]">) {
  return (
    <main className="min-h-dvh bg-surface px-4 py-8 sm:py-14 print:bg-white print:p-0">
      <Suspense fallback={<div className="skeleton mx-auto h-[36rem] max-w-lg rounded-[24px]" />}>
        <Invoice params={params} />
      </Suspense>
    </main>
  );
}

async function Invoice({ params }: { params: PageProps<"/i/[token]">["params"] }) {
  const { token } = await params;
  const inv = await getPublicInvoice(token);
  if (!inv) notFound();
  const { center, patient, owner, lines } = inv.snapshot;
  const isVoid = inv.status === "void";

  return (
    <div className="mx-auto max-w-lg">
      {/* Captured as the image: everything the owner needs, nothing clinical. */}
      <article id="receipt" className="relative overflow-hidden rounded-[24px] bg-white text-ink shadow-[0_18px_50px_-24px_rgba(18,39,68,0.35)] ring-1 ring-line-soft print:shadow-none print:ring-0">
        <header className="bg-navy-900 px-6 pb-6 pt-7 text-white">
          <p className="text-xs text-navy-300">فاکتور خدمات فیزیوتراپی</p>
          <h1 className="mt-1 text-xl font-extrabold leading-snug">{center.name}</h1>
          <p className="mt-1 text-xs leading-6 text-navy-200">
            {[center.city, center.address].filter(Boolean).join("، ")}
            {center.phone ? (
              <>
                {" · "}
                <span className="ltr num inline-block">{toFaDigits(center.phone)}</span>
              </>
            ) : null}
          </p>
        </header>

        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-b border-dashed border-line-control px-6 py-5 text-sm">
          <div>
            <dt className="text-xs text-ink-muted">شماره فاکتور</dt>
            <dd className="num font-bold">{toFaDigits(inv.number)}</dd>
          </div>
          <div>
            <dt className="text-xs text-ink-muted">تاریخ صدور</dt>
            <dd className="num font-bold">
              {formatJalali(inv.issuedLocal.dateIso)} <span className="font-normal text-ink-muted">{toFaDigits(inv.issuedLocal.time)}</span>
            </dd>
          </div>
          <div>
            <dt className="text-xs text-ink-muted">بیمار</dt>
            <dd className="font-bold">
              {patient.name} <span className="font-normal text-ink-muted">({label("species", patient.species)})</span>
            </dd>
          </div>
          <div>
            <dt className="text-xs text-ink-muted">سرپرست</dt>
            <dd className="font-bold">{owner.fullName ?? "—"}</dd>
          </div>
          <div className="col-span-2">
            <dt className="text-xs text-ink-muted">شماره پرونده</dt>
            <dd className="ltr num text-right">{toFaDigits(patient.code)}</dd>
          </div>
        </dl>

        <div className="px-6 py-5">
          <table className="w-full text-right text-sm">
            <caption className="sr-only">خدمات و هزینه‌ها</caption>
            <thead>
              <tr className="text-xs text-ink-muted">
                <th scope="col" className="pb-2 font-medium">خدمت</th>
                <th scope="col" className="pb-2 text-left font-medium">مبلغ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line-soft">
              {lines.map((l, i) => (
                <tr key={i}>
                  <td className="py-2.5 pe-3">
                    <span className="font-semibold">{l.service}</span>
                    <span className="num block text-xs text-ink-muted">
                      {formatJalali(l.date)}
                      {l.target ? ` · ${label("targetBody", l.target)}` : ""}
                    </span>
                  </td>
                  <td className="num whitespace-nowrap py-2.5 text-left">{rial(l.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <footer className="mx-6 mb-6 rounded-2xl bg-brand-50 px-5 py-4">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-sm font-bold text-brand-900">جمع کل ({toFaDigits(lines.length)} خدمت)</span>
            <span className="num text-lg font-extrabold text-brand-700">{rial(inv.totalAmount)}</span>
          </div>
          <p className="num mt-0.5 text-left text-xs text-brand-900/70">معادل {toman(inv.totalAmount)}</p>
        </footer>

        {isVoid ? (
          <div aria-hidden className="pointer-events-none absolute inset-0 grid place-items-center">
            <span className="-rotate-12 rounded-2xl border-4 border-danger/70 px-6 py-2 text-3xl font-extrabold text-danger/70">باطل شده</span>
          </div>
        ) : null}
        <p className="border-t border-line-soft px-6 py-3 text-center text-[11px] text-ink-faint">صادرشده در سامانه‌ی پت فیزیو</p>
      </article>

      {isVoid ? (
        <p role="alert" className="mt-4 rounded-2xl bg-warning-50 px-4 py-3 text-sm text-warning">
          این فاکتور از طرف مرکز باطل شده است. برای فاکتور درست با {center.name} تماس بگیرید.
        </p>
      ) : null}
      <ReceiptActions fileName={`factor-${inv.number}`} />
    </div>
  );
}
