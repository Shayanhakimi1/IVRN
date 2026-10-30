import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { listAssessments } from "@/modules/assessments/service";
import { getEpisode } from "@/modules/episodes/service";
import { getCurrentOrganization } from "@/modules/organizations/service";
import { getEpisodeProgress } from "@/modules/progress/service";
import { listEpisodeSessions } from "@/modules/sessions/service";
import { formatDateTimeFa, formatJalali, todayIso, toFaDigits } from "@/shared/dates/jalali";
import { isAppError } from "@/shared/errors/app-error";
import { requirePagePermission } from "@/shared/http/guard";
import { Badge, DefinitionList, Loading } from "@/ui/components";
import { label, labels, trackText } from "@/ui/labels";
import { PrintButton } from "@/ui/print-button";
import { MeasurePanel, seriesLabel, valueOf } from "@/ui/progress/progress-panel";
import { sessionCount } from "@/ui/sessions/format";
import { clinicalEvaluationEnabled } from "@/shared/config/features";

export const metadata: Metadata = { title: "گزارش خلاصه بیمار" };

/**
 * «گزارش خلاصه بیمار» (prototype report card): baseline, latest assessment, goals and the trend
 * of each measure for one episode, laid out to print on A4 or save as PDF from the browser.
 * Only recorded data is shown; a value that was not measured stays empty.
 */
export default function EpisodeSummaryPage({ params }: PageProps<"/episodes/[id]/summary">) {
  return (
    <Suspense fallback={<Loading />}>
      <Summary params={params} />
    </Suspense>
  );
}

function Section({ title, description, children, keepTogether = false }: { title: string; description?: string; children: ReactNode; keepTogether?: boolean }) {
  return (
    <section
      className={`rounded-[15px] border border-line-soft bg-surface-raised p-5 shadow-soft sm:p-6 print:rounded-none print:border-0 print:border-t print:px-0 print:pb-0 print:shadow-none ${keepTogether ? "print:break-inside-avoid" : ""}`}
    >
      <h2 className="text-[15px] font-extrabold text-ink">{title}</h2>
      {description ? <p className="mt-0.5 text-xs text-ink-muted">{description}</p> : null}
      <div className="mt-4">{children}</div>
    </section>
  );
}

type Assessment = Awaited<ReturnType<typeof listAssessments>>["items"][number];

function AssessmentCard({ title, a }: { title: string; a: Assessment }) {
  return (
    <div className="rounded-xl bg-surface px-4 py-3 ring-1 ring-line-soft">
      <p className="text-xs text-ink-muted">{title}</p>
      <p className="mt-1 font-bold text-ink">
        <Link href={`/assessments/${a.id}`} className="hover:text-brand-600 print:no-underline">
          {label("assessmentKind", a.kind)}
        </Link>
      </p>
      <p className="num mt-0.5 text-sm text-ink-soft">{formatDateTimeFa(a.assessedAt)}</p>
      <p className="mt-0.5 text-xs text-ink-muted">
        {a.templateName} · نسخه {toFaDigits(a.versionNumber)} · {a.assessorName}
      </p>
    </div>
  );
}

async function Summary({ params }: { params: PageProps<"/episodes/[id]/summary">["params"] }) {
  const ctx = await requirePagePermission("episode.read");
  const { id } = await params;
  const data = await getEpisode(ctx, id).catch((err) => {
    if (isAppError(err) && (err.code === "NOT_FOUND" || err.code === "VALIDATION_ERROR")) notFound();
    throw err;
  });
  const { episode: e, patient } = data;
  // Clinical evaluation is held back for the next release: the report shows sessions only.
  const evaluation = clinicalEvaluationEnabled();
  const [org, progress, assessmentList, sessions] = await Promise.all([
    getCurrentOrganization(ctx),
    evaluation ? getEpisodeProgress(ctx, e.id) : Promise.resolve([]),
    evaluation ? listAssessments(ctx, { episodeId: e.id, status: "finalized", limit: 100 }) : Promise.resolve({ items: [], nextCursor: null }),
    listEpisodeSessions(ctx, e.id),
  ]);

  const assessed = [...assessmentList.items].sort((a, b) => a.assessedAt.getTime() - b.assessedAt.getTime());
  const baseline = assessed[0];
  const latest = assessed.length > 1 ? assessed[assessed.length - 1] : undefined;
  const goals = progress.flatMap((m) => m.goals.map((g) => ({ m, g })));
  const measured = progress.filter((m) => m.series.some((s) => s.points.length));
  const completed = sessions.filter((s) => s.status === "completed");
  const tolerance = (["good", "moderate", "poor"] as const)
    .map((code) => ({ code, n: completed.filter((s) => s.toleranceCode === code).length }))
    .filter((t) => t.n);
  const unrated = completed.length - tolerance.reduce((n, t) => n + t.n, 0);
  const count = (status: string) => sessions.filter((s) => s.status === status).length;

  return (
    <article className="mx-auto max-w-4xl space-y-5 print:max-w-none print:space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={`/episodes/${e.id}`} className="text-sm text-ink-muted hover:text-ink">
          بازگشت به دوره درمان {patient.name}
        </Link>
        <PrintButton />
      </div>

      <header className="rounded-[15px] border border-line-soft bg-surface-raised p-5 shadow-soft sm:p-6 print:border-0 print:p-0 print:shadow-none">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-4 border-b border-line-soft pb-4">
          <div>
            <p className="eyebrow mb-1">{org.name}</p>
            <h1 className="text-[1.45rem] font-extrabold leading-snug text-ink">گزارش خلاصه بیمار</h1>
            <p className="mt-1 text-sm text-ink-muted">
              {patient.name} · پرونده <span className="ltr num inline-block">{patient.localPatientCode}</span> · {trackText(e)}
            </p>
          </div>
          <div className="text-sm text-ink-soft">
            <p className="num">تاریخ گزارش: {formatJalali(todayIso(org.timezone))}</p>
            <p className="mt-1">
              وضعیت دوره: <Badge tone={e.status === "active" ? "green" : e.status === "paused" ? "amber" : "neutral"}>{label("episodeStatus", e.status)}</Badge>
            </p>
          </div>
        </div>
        <DefinitionList
          items={[
            {
              label: "بیمار",
              value: `${patient.name} · ${patient.speciesCode === "other" ? (patient.speciesOther ?? "سایر") : label("species", patient.speciesCode)}${patient.breed ? ` · ${patient.breed}` : ""}`,
            },
            { label: "جنسیت", value: label("sex", patient.sexCode) },
            { label: "سرپرست", value: data.ownerName },
            { label: "تشخیص", value: e.diagnosisText },
            { label: "عضو هدف", value: e.targetBodyCode ? labels("targetBody", e.targetBodyCodes, e.targetBodyCode) : null },
            { label: "درمانگر مسئول", value: data.clinicianName },
            { label: "شروع دوره", value: formatJalali(e.startDate) },
            {
              label: e.endDate ? "پایان دوره" : "جلسه‌ها",
              value: e.endDate ? formatJalali(e.endDate) : data.sessionsPlanned ? `جلسه ${sessionCount(data.sessionsDone, data.sessionsPlanned)}` : "بدون نوبت",
            },
            { label: "شعبه", value: data.facilityName },
          ]}
        />
      </header>

      {evaluation ? (
        <>
          <Section
            title="خط پایه و آخرین ارزیابی"
            description="ارزیابی‌های نهایی‌شده‌ی این دوره. مقدار پایه‌ی هر معیار اولین مقدار ثبت‌شده‌ی آن است."
            keepTogether
          >
            {baseline ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <AssessmentCard title="خط پایه (اولین ارزیابی)" a={baseline} />
                {latest ? (
                  <AssessmentCard title="آخرین ارزیابی" a={latest} />
                ) : (
                  <p className="self-center text-sm text-ink-muted">هنوز ارزیابی دیگری پس از خط پایه نهایی نشده است.</p>
                )}
              </div>
            ) : (
              <p className="text-sm text-ink-muted">هنوز ارزیابی نهایی‌شده‌ای برای این دوره ثبت نشده است.</p>
            )}
            {assessed.length > 2 ? <p className="num mt-3 text-xs text-ink-muted">در مجموع {toFaDigits(assessed.length)} ارزیابی نهایی‌شده.</p> : null}
          </Section>

          <Section title="اهداف درمان" description="درصد مسیر از مقدار پایه تا مقدار هدف، با آخرین اندازه‌گیری." keepTogether>
            {goals.length === 0 ? (
              <p className="text-sm text-ink-muted">هدفی برای این دوره ثبت نشده است.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-136 text-right text-sm">
                  <thead className="text-xs text-ink-muted">
                    <tr className="border-b border-line-soft">
                      {["معیار", "هدف", "پایه ← فعلی", "پیشرفت", "موعد", "وضعیت"].map((h) => (
                        <th key={h} scope="col" className="py-2 pe-3 font-bold">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line-soft">
                    {goals.map(({ m, g }) => {
                      const p = g.progress;
                      const width = p.percent === null ? 0 : Math.max(0, Math.min(100, p.percent));
                      const done = p.reached || g.status === "achieved";
                      return (
                        <tr key={g.id} className="align-top">
                          <th scope="row" className="py-2.5 pe-3 font-semibold text-ink">
                            {m.labelFa}
                            {g.side || g.limb || g.context ? <span className="block text-xs font-normal text-ink-muted">{seriesLabel(g)}</span> : null}
                          </th>
                          <td className="num py-2.5 pe-3 text-ink">{valueOf(m, g.target)}</td>
                          <td className="num py-2.5 pe-3 text-ink-soft">
                            {p.baseline !== null && p.latest !== null ? `${valueOf(m, p.baseline)} ← ${valueOf(m, p.latest)}` : "—"}
                          </td>
                          <td className="py-2.5 pe-3">
                            <div className="flex min-w-32 items-center gap-2">
                              <div
                                role="meter"
                                aria-label={`پیشرفت هدف ${m.labelFa}`}
                                aria-valuemin={0}
                                aria-valuemax={100}
                                aria-valuenow={width}
                                className="h-2 flex-1 overflow-hidden rounded-full bg-brand-100"
                              >
                                <div className={`h-full rounded-full ${done ? "bg-success" : "bg-brand-600"}`} style={{ width: `${width}%` }} />
                              </div>
                              <span className="num w-12 text-xs text-ink-soft">{p.percent === null ? "—" : `${toFaDigits(p.percent)}٪`}</span>
                            </div>
                          </td>
                          <td className="num whitespace-nowrap py-2.5 pe-3 text-ink-muted">{g.dueDate ? formatJalali(g.dueDate) : "—"}</td>
                          <td className="py-2.5 pe-3">
                            {done ? (
                              <Badge tone="green">{g.status === "achieved" ? "محقق شد" : "به هدف رسید"}</Badge>
                            ) : p.overdue ? (
                              <Badge tone="amber">موعد گذشته</Badge>
                            ) : (
                              <Badge>{label("goalStatus", g.status)}</Badge>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Section>

          <Section title="روند شاخص‌ها" description="مقدار پایه، مقدار فعلی و تغییر هر معیار، با نمودار مقادیر در طول دوره.">
            {measured.length === 0 ? (
              <p className="text-sm text-ink-muted">هنوز معیاری اندازه‌گیری نشده است.</p>
            ) : (
              <div className="space-y-4">
                {measured.map((m) => (
                  <MeasurePanel key={m.id} m={m} showGoals={false} />
                ))}
              </div>
            )}
          </Section>
        </>
      ) : null}

      <Section title="جلسه‌های درمان" keepTogether>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { k: "انجام‌شده از نوبت‌ها", v: data.sessionsPlanned ? sessionCount(data.sessionsDone, data.sessionsPlanned) : "—" },
            { k: "لغوشده", v: toFaDigits(count("cancelled")) },
            { k: "عدم مراجعه", v: toFaDigits(count("no_show")) },
            { k: "آخرین جلسه‌ی انجام‌شده", v: completed.length ? formatJalali(completed[completed.length - 1].localDate) : "—" },
          ].map((x) => (
            <div key={x.k} className="rounded-xl bg-surface px-3.5 py-3 ring-1 ring-line-soft">
              <dt className="text-xs text-ink-muted">{x.k}</dt>
              <dd className="num mt-1 text-lg font-extrabold text-ink">{x.v}</dd>
            </div>
          ))}
        </dl>
        {completed.length ? (
          <p className="num mt-3 text-sm text-ink-soft">
            تحمل جلسه:{" "}
            {tolerance.length
              ? [...tolerance.map((t) => `${label("tolerance", t.code)} ${toFaDigits(t.n)}`), ...(unrated ? [`بدون ثبت ${toFaDigits(unrated)}`] : [])].join(
                  " · ",
                )
              : "ثبت نشده"}
          </p>
        ) : null}
      </Section>

      <footer className="space-y-1 px-1 text-xs leading-6 text-ink-muted">
        <p>این گزارش فقط از داده‌های ثبت‌شده در سامانه ساخته شده است. مقداری که اندازه‌گیری نشده خالی مانده و صفر فرض نشده است.</p>
        <p>«بهبود» یعنی تغییر عددی در جهت بهتر معیار نسبت به اولین اندازه‌گیری؛ معنای بالینی تغییر (حداقل تفاوت مهم) را مسئول بالینی تعیین می‌کند.</p>
        <p className="num">
          {org.name} · {formatDateTimeFa(new Date(), org.timezone)}
        </p>
      </footer>
    </article>
  );
}
