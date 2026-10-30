import type { ReactNode } from "react";
import type { MeasureProgress, ProgressGoal, ProgressSeries } from "@/modules/progress/service";
import { seriesSlot, weeklyLossRate } from "@/modules/progress/logic";
import { formatJalali, toFaDigits } from "@/shared/dates/jalali";
import { AlertIcon, CheckCircleIcon, ClockIcon, GridIcon, PulseIcon, TrendIcon } from "../icons";
import { label, unitLabel } from "../labels";
import { Signed } from "../signed";
import { TrendChart, type TrendSeries } from "./trend-chart";

const fa = (n: number, decimals: number) => n.toLocaleString("fa-IR", { maximumFractionDigits: Math.max(0, decimals) });

export function seriesLabel(s: { side: string | null; limb: string | null; context: string | null }) {
  const parts = [s.limb ? label("limb", s.limb) : null, s.side ? label("side", s.side) : null, s.context ? label("gait", s.context) : null].filter(Boolean);
  return parts.length ? parts.join(" · ") : "مقدار";
}

const VERDICT = {
  improved: { text: "بهبود", cls: "bg-success-50 text-success", Icon: CheckCircleIcon },
  worsened: { text: "بدتر شده", cls: "bg-warning-50 text-warning", Icon: AlertIcon },
  unchanged: { text: "بدون تغییر", cls: "bg-surface-sunk text-ink-soft", Icon: TrendIcon },
  neutral: { text: "تغییر", cls: "bg-surface-sunk text-ink-soft", Icon: TrendIcon },
  single: { text: "یک اندازه‌گیری", cls: "bg-surface-sunk text-ink-muted", Icon: ClockIcon },
  none: { text: "بدون مقدار", cls: "bg-surface-sunk text-ink-muted", Icon: ClockIcon },
} as const;

/** A value as read in the measure's own terms: «۱۱۲ درجه», or an ordinal option «متوسط (۲)». */
export function valueOf(m: MeasureProgress, v: number) {
  const opt = m.dataType === "ordinal" ? m.options.find((o) => o.value === v) : undefined;
  return opt ? `${opt.labelFa} (${fa(v, 0)})` : `${fa(v, m.decimals)}${m.unit ? ` ${unitLabel(m.unit)}` : ""}`;
}

function Verdict({ s }: { s: ProgressSeries }) {
  const v = VERDICT[s.summary.verdict];
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-lg px-2 py-0.5 text-xs font-semibold ${v.cls}`}>
      <v.Icon className="size-3.5" />
      {v.text}
    </span>
  );
}

const SOURCE = { assessment: "ارزیابی", session: "جلسه" } as const;

const TILE_TONES = {
  blue: "bg-[#eaf3fa] text-[#285d82]",
  green: "bg-[#e8f7f3] text-[#21a391]",
  purple: "bg-[#f0edfa] text-[#8a78c4]",
  orange: "bg-[#fff4e6] text-[#e5a04e]",
} as const;

/** Approved prototype report tile: label, big value, teal note, soft square icon. */
function Tile({ title, value, note, icon, tone }: { title: string; value: ReactNode; note?: ReactNode; icon: ReactNode; tone: keyof typeof TILE_TONES }) {
  return (
    <div className="flex min-w-0 items-center justify-between gap-3 rounded-[15px] border border-line-soft bg-surface-raised px-4 py-3.5 shadow-soft print:break-inside-avoid print:shadow-none">
      <div className="min-w-0 flex-1">
        <p className="text-xs text-ink-muted">{title}</p>
        <p className="num mt-0.5 truncate text-xl font-extrabold leading-snug text-ink" title={typeof value === "string" ? value : undefined}>
          {value}
        </p>
        {note ? <div className="num mt-1 text-xs text-[#168674]">{note}</div> : null}
      </div>
      <span aria-hidden className={`grid size-10 shrink-0 place-items-center rounded-[12px] [&>svg]:size-4.5 ${TILE_TONES[tone]}`}>
        {icon}
      </span>
    </div>
  );
}

/**
 * «مقدار پایه / مقدار فعلی / تغییر نسبت به پایه / اندازه‌گیری‌ها»: tiles for a measure with one
 * series; one row per series (side, limb, gait) in a table when there are several.
 */
export function MeasureSummary({ m }: { m: MeasureProgress }) {
  const valued = m.series.filter((s) => s.summary.latest);
  if (valued.length === 0) return null;
  const change = (s: ProgressSeries): ReactNode =>
    s.summary.change !== null ? (
      <>
        <Signed value={s.summary.change} decimals={m.decimals} />
        {m.unit && m.dataType !== "ordinal" ? ` ${unitLabel(m.unit)}` : ""}
      </>
    ) : (
      "—"
    );
  // Prototype «مدیریت وزن»: weight change also as a percentage of the baseline weight.
  const percent = (s: ProgressSeries) => {
    const { first, change: d } = s.summary;
    if (m.unit !== "kg" || d === null || !first?.value || first.value <= 0) return null;
    return (
      <>
        <Signed value={Math.round((d * 1000) / first.value) / 10} decimals={1} />٪
      </>
    );
  };
  // §6.4: weekly loss between the last two weights (a negative rate is a gain).
  const rate = (s: ProgressSeries) => {
    if (m.unit !== "kg") return null;
    const r = weeklyLossRate(s.points);
    if (r === null) return null;
    return r >= 0 ? `کاهش ${toFaDigits(r.toLocaleString("en-US", { maximumFractionDigits: 2 }))} کیلوگرم در هفته` : `افزایش ${toFaDigits(Math.abs(r).toLocaleString("en-US", { maximumFractionDigits: 2 }))} کیلوگرم در هفته`;
  };

  if (m.series.length === 1) {
    const s = m.series[0];
    const { first, latest, points } = s.summary;
    return (
      <div className="mb-4 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <Tile title="مقدار پایه" value={valueOf(m, first!.value!)} note={`اولین اندازه‌گیری · ${formatJalali(first!.date)}`} icon={<PulseIcon />} tone="blue" />
        <Tile title="مقدار فعلی" value={valueOf(m, latest!.value!)} note={`آخرین ${SOURCE[latest!.source]} · ${formatJalali(latest!.date)}`} icon={<CheckCircleIcon />} tone="green" />
        <Tile
          title="تغییر نسبت به پایه"
          icon={<TrendIcon />}
          tone="purple"
          value={change(s)}
          note={
            <span className="flex flex-wrap items-center gap-1.5">
              <Verdict s={s} />
              {percent(s) ? <span>{percent(s)} نسبت به پایه</span> : null}
              {rate(s) ? <span>· آخرین نرخ: {rate(s)}</span> : null}
            </span>
          }
        />
        <Tile title="اندازه‌گیری‌ها" icon={<GridIcon />} tone="orange" value={toFaDigits(points)} note={points > 1 ? `از ${formatJalali(first!.date)} تا ${formatJalali(latest!.date)}` : "برای مقایسه دست‌کم دو مقدار لازم است"} />
      </div>
    );
  }

  return (
    <div className="mb-4 overflow-x-auto">
      <table className="w-full min-w-136 text-right text-sm">
        <thead className="text-xs text-ink-muted">
          <tr className="border-b border-line-soft">
            {["سری", "مقدار پایه", "مقدار فعلی", "تغییر نسبت به پایه", "اندازه‌گیری"].map((h) => (
              <th key={h} scope="col" className="py-2 pe-3 font-bold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line-soft">
          {m.series.map((s) => (
            <tr key={s.key}>
              <th scope="row" className="py-2 pe-3 font-semibold text-ink">
                {seriesLabel(s)}
              </th>
              <td className="num py-2 pe-3 text-ink-soft">{s.summary.first ? valueOf(m, s.summary.first.value!) : "—"}</td>
              <td className="num py-2 pe-3 text-ink-soft">{s.summary.latest ? valueOf(m, s.summary.latest.value!) : "—"}</td>
              <td className="num py-2 pe-3">
                <span className="me-2 font-bold text-ink">{change(s)}</span>
                {percent(s) ? <span className="me-2 text-xs text-ink-muted">({percent(s)})</span> : null}
                {rate(s) ? <span className="me-2 block text-xs text-ink-muted">{rate(s)}</span> : null}
                <Verdict s={s} />
              </td>
              <td className="num py-2 pe-3 text-ink-muted">{toFaDigits(s.summary.points)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function GoalLine({ m, g }: { m: MeasureProgress; g: ProgressGoal }) {
  const p = g.progress;
  const width = p.percent === null ? 0 : Math.max(0, Math.min(100, p.percent));
  const done = p.reached || g.status === "achieved";
  return (
    <li className="rounded-xl bg-surface px-4 py-3 ring-1 ring-line-soft">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <span className="font-bold text-ink">
          هدف: {valueOf(m, g.target)}
          {m.series.length > 1 || g.side || g.limb || g.context ? <span className="ms-1 font-normal text-ink-muted">· {seriesLabel(g)}</span> : null}
        </span>
        <span className="text-xs text-ink-muted">{label("direction", g.direction)}</span>
        {g.dueDate ? <span className="num text-xs text-ink-muted">موعد {formatJalali(g.dueDate)}</span> : null}
        <span className="ms-auto flex items-center gap-1.5">
          {done ? (
            <span className="inline-flex items-center gap-1 rounded-lg bg-success-50 px-2 py-0.5 text-xs font-semibold text-success">
              <CheckCircleIcon className="size-3.5" />
              {g.status === "achieved" ? "محقق شد" : "به هدف رسید"}
            </span>
          ) : null}
          {p.overdue ? (
            <span className="inline-flex items-center gap-1 rounded-lg bg-warning-50 px-2 py-0.5 text-xs font-semibold text-warning">
              <AlertIcon className="size-3.5" />
              موعد گذشته
            </span>
          ) : null}
        </span>
      </div>
      {/* Meter: the share of the way from baseline to target; the track is a lighter step of the same hue. */}
      <div className="mt-2 flex items-center gap-3">
        <div
          role="meter"
          aria-label="پیشرفت به سوی هدف"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={width}
          aria-valuetext={p.percent === null ? "داده موجود نیست" : `${toFaDigits(p.percent)} درصد مسیر`}
          className="h-[7px] flex-1 overflow-hidden rounded-full bg-surface-sunk"
        >
          <div className={`h-full rounded-full ${done ? "bg-success" : "bg-[linear-gradient(90deg,#2e7fa0,#2bb39e)]"}`} style={{ width: `${width}%` }} />
        </div>
        <span className="num w-28 text-xs text-ink-soft">
          {p.percent === null ? "بدون اندازه‌گیری" : `${toFaDigits(p.percent)}٪ مسیر`}
          {p.baseline !== null && p.latest !== null ? <span className="block text-ink-muted">{`${valueOf(m, p.baseline)} ← ${valueOf(m, p.latest)}`}</span> : null}
        </span>
      </div>
    </li>
  );
}

/** More than four series (e.g. four limbs × three gaits) become small multiples per gait. */
function chartGroups(m: MeasureProgress): { title: string | null; series: ProgressSeries[] }[] {
  if (m.series.length <= 4) return [{ title: null, series: m.series }];
  const by = new Map<string, ProgressSeries[]>();
  for (const s of m.series) by.set(s.context ?? "", [...(by.get(s.context ?? "") ?? []), s]);
  return [...by.entries()].map(([ctx, list]) => ({ title: ctx ? label("gait", ctx) : "بدون حالت", series: list.map((s) => ({ ...s, context: null })) }));
}

export function MeasurePanel({ m, showGoals = true }: { m: MeasureProgress; showGoals?: boolean }) {
  const chartable = m.dataType !== "code" && m.series.some((s) => s.points.some((p) => p.value !== null));
  return (
    <section className="rounded-2xl bg-surface-raised p-5 ring-1 ring-line-soft print:break-inside-avoid">
      <header className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="font-extrabold text-ink">{m.labelFa}</h3>
        {m.unit ? <span className="text-xs text-ink-muted">واحد: {unitLabel(m.unit)}</span> : null}
        <span className="text-xs text-ink-muted">{label("direction", m.direction)}</span>
      </header>
      {m.series.length === 0 ? (
        <p className="mb-3 text-sm text-ink-muted">برای این هدف هنوز اندازه‌گیری‌ای ثبت نشده است.</p>
      ) : m.dataType !== "code" ? (
        <MeasureSummary m={m} />
      ) : null}
      {chartable ? (
        <div className={chartGroups(m).length > 1 ? "grid gap-4 lg:grid-cols-2" : ""}>
          {chartGroups(m).map((g) => {
            const keys = g.series.map((s) => s.key);
            const series: TrendSeries[] = g.series.map((s) => ({ key: s.key, label: seriesLabel(s), slot: seriesSlot(s.key, keys), points: s.points }));
            const targets = m.goals
              .filter((goal) => keys.includes(goal.seriesKey) || m.series.length <= 1)
              .map((goal) => ({ value: goal.target, label: `هدف ${fa(goal.target, m.decimals)}` }));
            return (
              <div key={g.title ?? "all"}>
                {g.title ? <p className="mb-1 text-xs font-bold text-ink-soft">{g.title}</p> : null}
                <TrendChart
                  title={`روند ${m.labelFa}${g.title ? ` (${g.title})` : ""}`}
                  unit={unitLabel(m.unit)}
                  decimals={m.decimals}
                  series={series}
                  targets={targets}
                  scale={{ min: m.min, max: m.max }}
                  ordinal={m.dataType === "ordinal" ? m.options.map((o) => ({ value: o.value, label: o.labelFa })) : undefined}
                />
              </div>
            );
          })}
        </div>
      ) : m.dataType === "code" && m.series.length ? (
        <ul className="space-y-1 text-sm">
          {m.series.flatMap((s) =>
            s.points.map((p, i) => (
              <li key={`${s.key}-${i}`} className="flex gap-3">
                <span className="num text-ink-muted">{formatJalali(p.date)}</span>
                <span className="text-ink">{m.options.find((o) => o.code === p.code)?.labelFa ?? p.code ?? "—"}</span>
              </li>
            )),
          )}
        </ul>
      ) : null}
      {showGoals && m.goals.length ? (
        <ul className="mt-4 space-y-2">
          {m.goals.map((g) => (
            <GoalLine key={g.id} m={m} g={g} />
          ))}
        </ul>
      ) : null}
    </section>
  );
}

export function ProgressPanel({ measures }: { measures: MeasureProgress[] }) {
  if (measures.length === 0) {
    return <p className="text-sm text-ink-muted">هنوز معیاری اندازه‌گیری نشده است. مقادیر از ارزیابی‌های نهایی‌شده و اهداف درمان می‌آیند.</p>;
  }
  return (
    <div className="space-y-4">
      {measures.map((m) => (
        <MeasurePanel key={m.id} m={m} />
      ))}
      <p className="text-xs leading-6 text-ink-muted">
        «بهبود» یعنی تغییر عددی در جهت بهتر معیار از اولین اندازه‌گیری؛ معنای بالینی تغییر (حداقل تفاوت مهم) را مسئول بالینی تعیین می‌کند.
      </p>
    </div>
  );
}
