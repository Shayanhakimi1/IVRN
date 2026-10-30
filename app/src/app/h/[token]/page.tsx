import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { loadOwnerProgram } from "@/modules/exercises/service";
import { formatJalali, toFaDigits } from "@/shared/dates/jalali";
import { MediaView } from "@/ui/exercises/library";
import { WEEK_DAYS } from "@/ui/sessions/calendar";

// The link is the authorization: never indexed, never sent on as a referrer (headers in next.config).
export const metadata: Metadata = { title: "برنامه‌ی تمرین در منزل", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default function OwnerProgramPage({ params }: PageProps<"/h/[token]">) {
  return (
    <main className="min-h-dvh bg-surface px-4 py-6 sm:py-12">
      <Suspense fallback={<div className="skeleton mx-auto h-[36rem] max-w-2xl rounded-[24px]" />}>
        <Program params={params} />
      </Suspense>
    </main>
  );
}

const dose = (x: { sets: number | null; repetitions: number | null; durationMinutes: number | null; timesPerDay: number | null; sessionsCount: number | null }) =>
  [
    x.sets ? `${toFaDigits(x.sets)} ست` : null,
    x.repetitions ? `${toFaDigits(x.repetitions)} تکرار در روز` : null,
    x.durationMinutes ? `${toFaDigits(x.durationMinutes)} دقیقه` : null,
    x.timesPerDay ? `${toFaDigits(x.timesPerDay)} بار در روز` : null,
    x.sessionsCount ? `${toFaDigits(x.sessionsCount)} جلسه` : null,
  ].filter((v): v is string => Boolean(v));

/**
 * The owner's view of the home-exercise program: each active exercise with how much, how often,
 * the center's explanation and its training videos and photos, and the next appointments.
 */
async function Program({ params }: { params: PageProps<"/h/[token]">["params"] }) {
  const { token } = await params;
  const p = await loadOwnerProgram(token);
  if (!p) notFound();

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <header className="overflow-hidden rounded-[24px] bg-navy-900 px-6 pb-6 pt-7 text-white">
        <p className="text-xs text-navy-300">{p.centerName}</p>
        <h1 className="mt-1 text-2xl font-extrabold leading-snug">برنامه‌ی تمرین در منزل {p.petName}</h1>
        <p className="mt-2 text-sm leading-7 text-navy-200">تمرین‌ها را طبق همین برنامه انجام دهید. اگر حین تمرین درد یا ناراحتی دیدید، تمرین را متوقف کنید و با مرکز تماس بگیرید.</p>
        {p.centerPhone ? (
          <a href={`tel:${p.centerPhone}`} className="btn btn-on-dark mt-4 min-h-10">
            تماس با مرکز <span className="ltr num">{toFaDigits(p.centerPhone)}</span>
          </a>
        ) : null}
      </header>

      {p.discharged ? (
        <p role="status" className="rounded-2xl bg-success-50 px-4 py-3 text-sm text-success">
          دوره‌ی درمان {p.petName} به پایان رسیده است. اگر مرکز تمرینی را برای ادامه در منزل گذاشته، پایین آمده است.
        </p>
      ) : null}

      {p.upcoming.length ? (
        <section aria-labelledby="next-title" className="rounded-[20px] bg-white p-5 ring-1 ring-line-soft">
          <h2 id="next-title" className="text-[15px] font-extrabold text-ink">
            نوبت‌های بعدی
          </h2>
          <ul className="mt-3 divide-y divide-line-soft">
            {p.upcoming.map((u) => (
              <li key={`${u.date}-${u.start}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5 text-sm">
                <span className="min-w-20 text-ink-muted">{WEEK_DAYS[(new Date(`${u.date}T12:00:00Z`).getUTCDay() + 1) % 7]}</span>
                <span className="num font-bold text-ink">{formatJalali(u.date)}</span>
                <span className="num ltr text-ink-soft">{toFaDigits(`${u.start}–${u.end}`)}</span>
                <span className="text-ink-muted">{u.therapistName}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {p.exercises.length === 0 ? (
        <p className="rounded-[20px] bg-white p-6 text-center text-sm text-ink-muted ring-1 ring-line-soft">فعلاً تمرینی برای انجام در منزل تعیین نشده است.</p>
      ) : (
        <ol className="space-y-5">
          {p.exercises.map((x, i) => {
            const amounts = dose(x);
            return (
              <li key={x.id} className="rounded-[20px] bg-white p-5 ring-1 ring-line-soft sm:p-6">
                <div className="flex items-start gap-3">
                  <span aria-hidden className="num grid size-9 shrink-0 place-items-center rounded-full bg-brand-50 text-sm font-extrabold text-brand-700 ring-1 ring-brand-200">
                    {toFaDigits(i + 1)}
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-lg font-extrabold leading-snug text-ink">{x.guideTitle ?? x.name}</h2>
                    {x.guideTitle && x.guideTitle !== x.name ? <p className="text-sm text-ink-muted">{x.name}</p> : null}
                  </div>
                </div>
                {amounts.length ? (
                  <ul aria-label="مقدار تمرین" className="mt-3 flex flex-wrap gap-1.5">
                    {amounts.map((a) => (
                      <li key={a} className="num rounded-lg bg-surface px-2.5 py-1 text-sm font-semibold text-ink-soft">
                        {a}
                      </li>
                    ))}
                  </ul>
                ) : null}
                {x.instructions ? <p className="mt-3 whitespace-pre-line text-[15px] leading-8 text-ink">{x.instructions}</p> : null}
                {x.guideDescription ? <p className="mt-3 whitespace-pre-line text-[15px] leading-8 text-ink-soft">{x.guideDescription}</p> : null}
                {x.media.length ? (
                  <div className="mt-4 grid gap-3">
                    {x.media.map((m) => (
                      <MediaView key={m.id} m={m} />
                    ))}
                  </div>
                ) : null}
                {x.endDate ? <p className="num mt-3 text-xs text-ink-muted">تا {formatJalali(x.endDate)}</p> : null}
              </li>
            );
          })}
        </ol>
      )}
      <p className="text-center text-[11px] text-ink-faint">{p.centerName} · سامانه‌ی پت فیزیو</p>
    </div>
  );
}
