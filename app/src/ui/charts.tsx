"use client";

import { useId, useState, type KeyboardEvent, type PointerEvent } from "react";
import { CHART, seriesColor } from "./chart-theme";
import { useWidth } from "./progress/use-width";

/**
 * Category line chart in the approved prototype's style («روند جلسات و ارزیابی‌ها»): time runs
 * left to right like the prototype, the y axis starts at zero, a missing value is a gap (never
 * zero), one series gets the soft area fill. Every category is a hover/focus target with a
 * readout, and the raw values are always in the table view.
 */
export type ChartSeries = { key: string; label: string; slot: number; values: (number | null)[] };

const BASE_PAD = { top: 16, right: 18, bottom: 34, left: 48 };

function compactMoney(n: number) {
  if (n >= 1e9) return `${(n / 1e9).toLocaleString("fa-IR", { maximumFractionDigits: 1 })} میلیارد`;
  if (n >= 1e6) return `${(n / 1e6).toLocaleString("fa-IR", { maximumFractionDigits: 1 })} میلیون`;
  return n.toLocaleString("fa-IR");
}

function niceMax(max: number) {
  if (max <= 4) return 4;
  const mag = 10 ** Math.floor(Math.log10(max));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s * 4 >= max) ?? 10 * mag;
  return step * 4;
}

export function ChartLegend({ items }: { items: { key: string; label: string; slot: number }[] }) {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted" aria-label="سری‌ها">
      {items.map((s) => (
        <li key={s.key} className="inline-flex items-center gap-1.5">
          <span aria-hidden className="size-2 rounded-full" style={{ background: seriesColor(s.slot) }} />
          {s.label}
        </li>
      ))}
    </ul>
  );
}

export function LineChart({
  title,
  labels,
  series,
  unit,
  kind = "count",
  height = 260,
  emptyText = "در این بازه داده‌ای ثبت نشده است.",
}: {
  /** Accessible name of the chart. */
  title: string;
  labels: string[];
  series: ChartSeries[];
  unit?: string;
  /** «money» compacts large rial amounts on the axis (۱٫۲ میلیون). */
  kind?: "count" | "money";
  height?: number;
  emptyText?: string;
}) {
  const id = useId();
  const [boxRef, W] = useWidth(640);
  const [active, setActive] = useState<number | null>(null);
  const H = height;
  const format = kind === "money" ? compactMoney : (n: number) => n.toLocaleString("fa-IR");
  const all = series.flatMap((s) => s.values.filter((v): v is number => v !== null));
  const max = niceMax(Math.max(0, ...all));
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => max * t);
  // The axis labels sit in the left margin: widen it for long ones («۱۲٫۵ میلیون»).
  const PAD = { ...BASE_PAD, left: Math.max(BASE_PAD.left, 18 + Math.max(...ticks.map((t) => format(t).length)) * 6.4) };
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const n = labels.length;
  const x = (i: number) => (n <= 1 ? PAD.left + innerW / 2 : PAD.left + (i * innerW) / (n - 1));
  const y = (v: number) => PAD.top + innerH - (v / max) * innerH;
  const band = n <= 1 ? innerW : innerW / (n - 1);
  // Keep x labels apart: about one per 64px, always including the last.
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(innerW / 64))));
  const showLabel = (i: number) => i === n - 1 || (i % every === 0 && n - 1 - i >= every / 2);
  const empty = all.every((v) => v === 0) || all.length === 0;

  /** Runs of consecutive values; a null breaks the line. */
  const runs = (values: (number | null)[]) => {
    const out: { i: number; v: number }[][] = [];
    let cur: { i: number; v: number }[] = [];
    values.forEach((v, i) => {
      if (v === null) {
        if (cur.length) out.push(cur);
        cur = [];
      } else cur.push({ i, v });
    });
    if (cur.length) out.push(cur);
    return out;
  };
  const line = (run: { i: number; v: number }[]) => run.map((p, k) => `${k ? "L" : "M"}${x(p.i).toFixed(1)} ${y(p.v).toFixed(1)}`).join(" ");
  const area = (run: { i: number; v: number }[]) =>
    `${line(run)} L${x(run[run.length - 1].i).toFixed(1)} ${y(0).toFixed(1)} L${x(run[0].i).toFixed(1)} ${y(0).toFixed(1)} Z`;

  function onMove(e: PointerEvent<SVGSVGElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    setActive(Math.max(0, Math.min(n - 1, Math.round((px - PAD.left) / band))));
  }
  function onKey(e: KeyboardEvent<SVGSVGElement>) {
    if (e.key === "ArrowRight") setActive((a) => Math.min(n - 1, (a ?? -1) + 1));
    else if (e.key === "ArrowLeft") setActive((a) => Math.max(0, (a ?? n) - 1));
    else if (e.key === "Escape") setActive(null);
    else return;
    e.preventDefault();
  }
  const describe = (i: number) => `${labels[i]}: ${series.map((s) => `${s.label} ${s.values[i] === null ? "—" : format(s.values[i] as number)}`).join("، ")}`;
  const ax = active !== null ? x(active) : 0;

  return (
    <figure className="min-w-0">
      {empty ? (
        <p className="py-10 text-center text-sm text-ink-muted">{emptyText}</p>
      ) : (
        <div ref={boxRef} className="relative">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="block h-auto w-full touch-pan-y outline-none focus-visible:rounded-lg focus-visible:ring-2 focus-visible:ring-brand-600"
            role="group"
            aria-label={title}
            aria-describedby={`${id}-hint`}
            tabIndex={0}
            onPointerMove={onMove}
            onPointerLeave={() => setActive(null)}
            onKeyDown={onKey}
            onBlur={() => setActive(null)}
          >
            <defs>
              <linearGradient id={`${id}-fill`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={seriesColor(series[0]?.slot ?? 0)} stopOpacity=".24" />
                <stop offset="100%" stopColor={seriesColor(series[0]?.slot ?? 0)} stopOpacity=".01" />
              </linearGradient>
            </defs>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke={CHART.grid} strokeWidth="1" />
                <text x={PAD.left - 10} y={y(t) + 4} fontSize="10.5" fill={CHART.label} textAnchor="end" direction="ltr" className="tabular-nums">
                  {format(t)}
                </text>
              </g>
            ))}
            {labels.map((l, i) =>
              showLabel(i) ? (
                <text key={`${l}-${i}`} x={x(i)} y={H - 10} fontSize="10.5" fill={CHART.label} textAnchor="middle">
                  {l}
                </text>
              ) : null,
            )}
            {active !== null ? <line x1={ax} x2={ax} y1={PAD.top} y2={PAD.top + innerH} stroke={CHART.guide} strokeWidth="1" /> : null}
            {series.length === 1 ? runs(series[0].values).map((r, k) => (r.length > 1 ? <path key={k} d={area(r)} fill={`url(#${id}-fill)`} /> : null)) : null}
            {series.map((s) => {
              const color = seriesColor(s.slot);
              return (
                <g key={s.key}>
                  {runs(s.values).map((r, k) => (
                    <path key={k} d={line(r)} fill="none" stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                  ))}
                  {/* Points only where they stay readable; the active one always. */}
                  {s.values.map((v, i) =>
                    v === null || (n > 16 && active !== i) ? null : (
                      <circle key={i} cx={x(i)} cy={y(v)} r={active === i ? 5.5 : series.length === 1 ? 5 : 4} fill="#fff" stroke={color} strokeWidth="3" />
                    ),
                  )}
                </g>
              );
            })}
            {labels.map((l, i) => (
              <rect
                key={`hit-${l}-${i}`}
                x={x(i) - band / 2}
                y={PAD.top}
                width={band}
                height={innerH}
                fill="transparent"
                role="img"
                aria-label={describe(i)}
                tabIndex={-1}
                onPointerEnter={() => setActive(i)}
              />
            ))}
          </svg>
          {active !== null ? (
            <div
              role="status"
              className="pointer-events-none absolute top-1 z-10 min-w-36 rounded-xl border border-line-soft bg-white px-3 py-2 text-xs shadow-lift"
              style={ax > W / 2 ? { right: `${((W - ax) / W) * 100 + 2}%` } : { left: `${(ax / W) * 100 + 2}%` }}
            >
              <p className="mb-1 text-ink-muted">{labels[active]}</p>
              <ul className="space-y-0.5">
                {series.map((s) => (
                  <li key={s.key} className="flex items-center gap-2">
                    <span aria-hidden className="size-2 rounded-full" style={{ background: seriesColor(s.slot) }} />
                    <strong className="num font-bold text-ink">{s.values[active] === null ? "—" : format(s.values[active] as number)}</strong>
                    <span className="text-ink-muted">{s.label}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      )}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <ChartLegend items={series} />
        <details className="text-xs text-ink-muted">
          <summary className="cursor-pointer font-semibold text-brand-700">جدول مقادیر{unit ? ` (${unit})` : ""}</summary>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-right">
              <thead>
                <tr className="border-b border-line-soft">
                  <th scope="col" className="py-1.5 pe-3 font-bold">
                    دوره
                  </th>
                  {series.map((s) => (
                    <th key={s.key} scope="col" className="py-1.5 pe-3 font-bold">
                      {s.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {labels.map((l, i) => (
                  <tr key={`${l}-${i}`} className="border-b border-line-soft last:border-0">
                    <td className="py-1.5 pe-3">{l}</td>
                    {series.map((s) => (
                      <td key={s.key} className="num py-1.5 pe-3 tabular-nums">
                        {s.values[i] === null ? "—" : format(s.values[i] as number)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </div>
      <p id={`${id}-hint`} className="sr-only">
        با کلیدهای جهت بین دوره‌ها حرکت کنید. همه‌ی مقادیر در جدول مقادیر هم هست.
      </p>
    </figure>
  );
}
