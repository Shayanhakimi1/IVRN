import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { can } from "@/modules/auth/context";
import { getOutcomes } from "@/modules/progress/service";
import { getCenterReport } from "@/modules/reports/service";
import { CLINICAL_TRACKS } from "@/shared/db/schema/codes";
import { formatJalali, isoToJalali, jalaliToIso, todayIso, toFaDigits } from "@/shared/dates/jalali";
import { addDaysIso } from "@/shared/dates/zoned";
import { isAppError } from "@/shared/errors/app-error";
import { requirePagePermission } from "@/shared/http/guard";
import { Card, KpiCard, Loading, PageHeader, Table, Td, Tr } from "@/ui/components";
import { CalendarIcon, FolderIcon, PriceIcon, PulseIcon, TargetIcon } from "@/ui/icons";
import { label } from "@/ui/labels";
import { rial } from "@/ui/money";
import { LineChart } from "@/ui/charts";
import { OutcomesTable } from "@/ui/progress/outcomes";
import { JalaliTextInput } from "@/ui/jalali-text-input";
import { clinicalEvaluationEnabled } from "@/shared/config/features";

export const metadata: Metadata = { title: "گزارش‌ها و تحلیل" };

export default function ReportsPage({ searchParams }: PageProps<"/reports">) {
  return (
    <Suspense fallback={<Loading />}>
      <Reports searchParams={searchParams} />
    </Suspense>
  );
}

const PRESETS = [
  { days: 30, text: "۳۰ روز اخیر" },
  { days: 90, text: "۹۰ روز اخیر" },
  { days: 365, text: "یک سال اخیر" },
];

type Income = NonNullable<Awaited<ReturnType<typeof getCenterReport>>["income"]>;

/**
 * «درآمد جلسه‌ها»: owners pay at the center after each session, so income is the fees of the
 * services of completed sessions in the range — not invoices, which are only for viewing.
 */
function IncomeSection({ income }: { income: Income }) {
  return (
    <section aria-labelledby="income-title" className="space-y-5">
      <div>
        <h2 id="income-title" className="text-lg font-extrabold text-ink">
          درآمد جلسه‌ها
        </h2>
        <p className="mt-0.5 text-sm text-ink-muted">
          جمع هزینه‌ی خدمات جلسه‌های انجام‌شده در این بازه. صاحب حیوان پس از هر جلسه در مرکز پرداخت می‌کند و فاکتور فقط برای مشاهده است.
        </p>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <KpiCard
          label="درآمد این بازه"
          value={rial(income.total)}
          hint={`${toFaDigits(income.sessions)} جلسه‌ی انجام‌شده`}
          icon={<PriceIcon className="size-4.5" />}
        />
        <KpiCard
          label="میانگین هر جلسه"
          value={income.perSession === null ? "—" : rial(income.perSession)}
          hint="جمع تقسیم بر تعداد جلسه‌ها"
          icon={<CalendarIcon className="size-4.5" />}
          tone="blue"
        />
        <KpiCard label="کیس‌ها" value={income.cases} hint="دوره‌هایی که در این بازه جلسه داشتند" icon={<FolderIcon className="size-4.5" />} tone="purple" />
        <KpiCard
          label="جلسه‌ی بدون هزینه"
          value={income.unpricedSessions}
          hint={income.unpricedSessions ? "خدمت یا هزینه‌ی خدمت ثبت نشده؛ در جمع حساب نشده" : "همه‌ی جلسه‌ها هزینه دارند"}
          icon={<TargetIcon className="size-4.5" />}
          tone="amber"
        />
      </div>
      <Card title="درآمد در هر ماه">
        <LineChart
          title="جمع هزینه‌ی خدمات جلسه‌های انجام‌شده در هر ماه شمسی"
          labels={income.byMonth.map((m) => m.label)}
          series={[
            {
              key: "total",
              label: "درآمد جلسه‌ها",
              slot: 0,
              values: income.byMonth.map((m) => m.total),
            },
          ]}
          kind="money"
          unit="ریال"
        />
      </Card>
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <Card title="درآمد هر درمانگر">
          {income.byTherapist.length === 0 ? (
            <p className="text-sm text-ink-muted">جلسه‌ی انجام‌شده‌ای در این بازه نیست.</p>
          ) : (
            <Table head={["درمانگر", "جلسه", "درآمد"]}>
              {income.byTherapist.map((t) => (
                <Tr key={t.id}>
                  <Td className="font-semibold">{t.name}</Td>
                  <Td className="num tabular-nums">{toFaDigits(t.sessions)}</Td>
                  <Td className="num tabular-nums">{rial(t.total)}</Td>
                </Tr>
              ))}
            </Table>
          )}
        </Card>
        <Card title="درآمد هر خدمت">
          {income.byService.length === 0 ? (
            <p className="text-sm text-ink-muted">خدمتی ثبت نشده است.</p>
          ) : (
            <Table head={["خدمت", "تعداد", "درآمد"]}>
              {income.byService.map((s) => (
                <Tr key={s.label}>
                  <Td className="font-semibold">{s.label}</Td>
                  <Td className="num tabular-nums">{toFaDigits(s.count)}</Td>
                  <Td className="num tabular-nums">{rial(s.total)}</Td>
                </Tr>
              ))}
            </Table>
          )}
        </Card>
      </div>
      <Card title="کیس‌ها" description="جلسه‌های انجام‌شده‌ی هر دوره در این بازه و جمع هزینه‌ی آن‌ها؛ بیشترین بالا (حداکثر ۳۰ کیس).">
        {income.byCase.length === 0 ? (
          <p className="text-sm text-ink-muted">کیسی در این بازه جلسه نداشته است.</p>
        ) : (
          <Table head={["بیمار", "جلسه‌ی انجام‌شده", "جمع هزینه"]}>
            {income.byCase.map((e) => (
              <Tr key={e.episodeId}>
                <Td>
                  <Link href={`/episodes/${e.episodeId}`} className="font-bold text-ink hover:text-brand-600">
                    {e.name}
                  </Link>
                  <span className="ltr num block text-xs text-ink-faint">{e.code}</span>
                </Td>
                <Td className="num tabular-nums">{toFaDigits(e.sessions)}</Td>
                <Td className="num tabular-nums">{rial(e.total)}</Td>
              </Tr>
            ))}
          </Table>
        )}
      </Card>
    </section>
  );
}

/** «1405/07/01» (as typed) or an ISO date from the query string → ISO, or undefined. */
const parseDate = (v: unknown) => (typeof v !== "string" || !v ? undefined : /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : (jalaliToIso(v) ?? undefined));

async function Reports({ searchParams }: { searchParams: PageProps<"/reports">["searchParams"] }) {
  const ctx = await requirePagePermission("report.view");
  const sp = await searchParams;
  const today = todayIso();
  const days = Number(sp.days);
  const preset = PRESETS.some((p) => p.days === days) ? days : null;
  const custom = !preset && Boolean(sp.from || sp.to);
  const from = preset ? addDaysIso(today, -(preset - 1)) : parseDate(sp.from);
  const to = preset ? today : parseDate(sp.to);
  // An inverted custom range falls back to the default 90 days rather than failing the page.
  const report = await getCenterReport(ctx, { from, to }).catch((e) => {
    if (isAppError(e) && e.code === "VALIDATION_ERROR") return getCenterReport(ctx, {});
    throw e;
  });
  const k = report.kpi;
  const track = typeof sp.track === "string" && (CLINICAL_TRACKS as readonly string[]).includes(sp.track) ? sp.track : undefined;
  const evaluation = clinicalEvaluationEnabled();
  const outcomes = can(ctx, "episode.read") && evaluation ? await getOutcomes(ctx, { from: report.from, to: report.to, track }) : null;
  const current = preset ?? (custom ? null : 90);
  const weekLabel = (iso: string) => formatJalali(iso).split("/").slice(1).join("/");

  return (
    <div className="space-y-5">
      <PageHeader title="گزارش‌ها و تحلیل" description="آنچه در بازه‌ی انتخاب‌شده ثبت شده است. هفته از شنبه شروع می‌شود و ماه‌ها شمسی‌اند." />

      {/* One filter row above everything it scopes. */}
      <form className="flex flex-wrap items-center gap-2 rounded-2xl bg-surface-raised p-3 shadow-soft">
        <nav aria-label="بازه‌ی آماده" className="flex flex-wrap gap-1">
          {PRESETS.map((p) => (
            <Link
              key={p.days}
              href={`/reports?days=${p.days}`}
              aria-current={current === p.days ? "page" : undefined}
              className="rounded-lg px-3 py-2 text-sm text-ink-muted hover:bg-surface hover:text-ink aria-[current=page]:bg-brand-50 aria-[current=page]:font-bold aria-[current=page]:text-brand-700"
            >
              {p.text}
            </Link>
          ))}
        </nav>
        <span aria-hidden className="mx-1 hidden h-8 w-px bg-line-soft sm:block" />
        <label className="flex items-center gap-2 text-sm text-ink-muted">
          از
          <JalaliTextInput
            name="from"
            defaultValue={isoToJalali(report.from)}
            className="ltr w-28 rounded-lg border border-line-control bg-white px-2 py-1.5 text-sm"
          />
        </label>
        <label className="flex items-center gap-2 text-sm text-ink-muted">
          تا
          <JalaliTextInput
            name="to"
            defaultValue={isoToJalali(report.to)}
            className="ltr w-28 rounded-lg border border-line-control bg-white px-2 py-1.5 text-sm"
          />
        </label>
        <button className="btn btn-secondary min-h-9 px-3 text-sm">اعمال</button>
        <span className="num ms-auto text-xs text-ink-muted">
          {formatJalali(report.from)} تا {formatJalali(report.to)}
        </span>
      </form>

      <div className={`grid grid-cols-2 gap-3 sm:gap-4 ${evaluation ? "xl:grid-cols-4" : "xl:grid-cols-3"}`}>
        <KpiCard label="دوره‌های فعال" value={k.activeEpisodes} hint="هم‌اکنون" icon={<FolderIcon className="size-4.5" />} href="/episodes?status=active" />
        <KpiCard
          label="دوره‌های تازه"
          value={k.newEpisodes}
          hint={`${toFaDigits(k.discharged)} ترخیص در همین بازه`}
          icon={<PulseIcon className="size-4.5" />}
          tone="blue"
        />
        <KpiCard
          label="جلسه‌های انجام‌شده"
          value={k.sessionsCompleted}
          hint={k.attendanceRate === null ? "جلسه‌ای ثبت نشده" : `حضور ${toFaDigits(k.attendanceRate)}٪ (${toFaDigits(k.sessionsMissed)} لغو یا عدم مراجعه)`}
          icon={<CalendarIcon className="size-4.5" />}
          tone="purple"
        />
        {evaluation ? (
          <KpiCard
            label="اهداف محقق‌شده"
            value={k.goalsDecided ? `${toFaDigits(k.goalsAchieved)} از ${toFaDigits(k.goalsDecided)}` : "—"}
            hint="اهدافی که در این بازه تعیین‌تکلیف شدند"
            icon={<TargetIcon className="size-4.5" />}
            tone="amber"
          />
        ) : null}
      </div>

      <div className="grid items-start gap-5 xl:grid-cols-2">
        <Card title="جلسه‌ها در هر هفته" description="انجام‌شده در برابر لغو یا عدم مراجعه؛ نوبت‌های باز جدا شمرده می‌شوند.">
          <LineChart
            title="تعداد جلسه‌های انجام‌شده و لغوشده در هر هفته"
            labels={report.weeks.map((w) => weekLabel(w.start))}
            series={[
              {
                key: "completed",
                label: "انجام‌شده",
                slot: 0,
                values: report.weeks.map((w) => w.completed),
              },
              {
                key: "missed",
                label: "لغو یا عدم مراجعه",
                slot: 2,
                values: report.weeks.map((w) => w.missed),
              },
            ]}
            unit="جلسه"
          />
        </Card>
        <Card title="دوره‌های تازه در هر ماه" description="بر اساس مسیر بالینی اصلی دوره.">
          <LineChart
            title="تعداد دوره‌های تازه در هر ماه شمسی به تفکیک مسیر بالینی"
            labels={report.months.map((m) => m.label)}
            series={CLINICAL_TRACKS.map((t, i) => ({
              key: t,
              label: label("track", t),
              slot: i,
              values: report.months.map((m) => m.byTrack[t] ?? 0),
            })).filter((s) => s.values.some((v) => v > 0))}
            unit="دوره"
          />
        </Card>
      </div>

      <Card title="کار درمانگران" description="جلسه‌های هر درمانگر در این بازه.">
        {report.therapists.length === 0 ? (
          <p className="text-sm text-ink-muted">در این بازه جلسه‌ای ثبت نشده است.</p>
        ) : (
          <Table head={["درمانگر", "انجام‌شده", "لغو یا عدم مراجعه", "نوبت باز", "بیماران"]}>
            {report.therapists.map((t) => (
              <Tr key={t.id}>
                <Td className="font-semibold">{t.name}</Td>
                <Td className="num tabular-nums">{toFaDigits(t.completed)}</Td>
                <Td className="num tabular-nums">{toFaDigits(t.missed)}</Td>
                <Td className="num tabular-nums">{toFaDigits(t.scheduled)}</Td>
                <Td className="num tabular-nums">{toFaDigits(t.patients)}</Td>
              </Tr>
            ))}
          </Table>
        )}
      </Card>

      {outcomes ? (
        <Card
          title="پیامد درمان"
          description="برای کیس‌هایی که در این بازه دوره‌ی باز داشتند: در هر معیار، اولین و آخرین اندازه‌گیری هر کیس (و هر سمت یا اندام) با جهت بهبود همان معیار مقایسه شده است. تغییر کمتر از دقت نمایش معیار «بدون تغییر» است و معنای بالینی تغییر را درمانگر تعیین می‌کند."
          actions={
            <form className="flex items-center gap-2">
              <input type="hidden" name="from" value={report.from} />
              <input type="hidden" name="to" value={report.to} />
              <label className="sr-only" htmlFor="outcome-track">
                مسیر بالینی
              </label>
              <select
                id="outcome-track"
                name="track"
                defaultValue={track ?? ""}
                className="cursor-pointer rounded-lg border border-line-control bg-white px-2 py-1.5 text-sm"
              >
                <option value="">همه‌ی مسیرها</option>
                {CLINICAL_TRACKS.map((t) => (
                  <option key={t} value={t}>
                    {label("track", t)}
                  </option>
                ))}
              </select>
              <button className="btn btn-secondary min-h-9 px-3 text-sm">اعمال</button>
            </form>
          }
        >
          {outcomes.length === 0 ? <p className="text-sm text-ink-muted">در این بازه اندازه‌گیری عددی ثبت نشده است.</p> : <OutcomesTable items={outcomes} />}
        </Card>
      ) : null}

      {report.income && can(ctx, "billing.manage") ? <IncomeSection income={report.income} /> : null}
    </div>
  );
}
