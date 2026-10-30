"use client";

import { useId, useMemo, useState, type KeyboardEvent, type PointerEvent } from "react";
import { formatJalali, toFaDigits } from "@/shared/dates/jalali";
import { CHART, seriesColor } from "../chart-theme";
import { useWidth } from "./use-width";

/**
 * Progress over time for one measure (one unit, one axis), in the approved prototype's style
 * («روند دامنه حرکت مفصل»): time is a real scale (measurements are irregular) running left to
 * right, a lone series gets the soft area fill, points are white rings. Missing values are gaps.
 * A crosshair finds the nearest date and lists every series there; the same values are in the
 * table view. Colors are fixed per series entity.
 */
export { SERIES_COLORS } from "../chart-theme";

export type TrendPoint = { at: string; date: string; value: number | null };
export type TrendSeries = { key: string; label: string; slot: number; points: TrendPoint[] };
export type TrendTarget = { value: number; label: string };

const H = 240;
const PAD = { top: 22, right: 22, bottom: 30, left: 56 };
const INNER_H = H - PAD.top - PAD.bottom;

const fa = (n: number, decimals: number) => n.toLocaleString("fa-IR", { maximumFractionDigits: decimals, minimumFractionDigits: 0 });

/** Clean y ticks covering [lo, hi]: 4–6 steps of 1, 2 or 5 × 10^k, never finer than the measure's precision. */
function niceTicks(lo: number, hi: number, decimals: number) {
  if (hi - lo < 1e-9) {
    const pad = Math.abs(hi) > 0 ? Math.abs(hi) * 0.1 : 1;
    lo -= pad;
    hi += pad;
  }
  const raw = (hi - lo) / 5;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const minStep = 10 ** -Math.max(0, decimals);
  const step = Math.max(minStep, [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag);
  const start = Math.floor(lo / step) * step;
  const end = Math.ceil(hi / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= end + step / 2; v += step) ticks.push(Math.round(v / step) * step);
  return ticks;
}

export function TrendChart({
  title,
  unit,
  decimals = 0,
  series,
  targets = [],
  scale,
  ordinal,
}: {
  /** Accessible name; what the chart shows. */
  title: string;
  unit: string | null;
  decimals?: number;
  series: TrendSeries[];
  targets?: TrendTarget[];
  /** The measure's own range (e.g. a 0–5 scale), used when the data fits inside it. */
  scale?: { min: number | null; max: number | null };
  /** Ordinal measures: option value and its label. */
  ordinal?: { value: number; label: string }[];
}) {
  const id = useId();
  const [boxRef, W] = useWidth(640);
  const INNER_W = W - PAD.left - PAD.right;
  const yLabels = useMemo(() => (ordinal?.length ? new Map(ordinal.map((o) => [o.value, o.label])) : undefined), [ordinal]);
  const [active, setActive] = useState<number | null>(null);

  const { times, x, y, ticks } = useMemo(() => {
    const all = series.flatMap((s) => s.points.filter((p) => p.value !== null));
    const times = [...new Set(all.map((p) => p.at))].sort();
    const t0 = times.length ? Date.parse(times[0]) : 0;
    const t1 = times.length ? Date.parse(times[times.length - 1]) : 1;
    // As in the prototype: the oldest measurement on the left.
    const x = (at: string) => (t1 === t0 ? PAD.left + INNER_W / 2 : PAD.left + ((Date.parse(at) - t0) / (t1 - t0)) * INNER_W);
    const values = [...all.map((p) => p.value as number), ...targets.map((t) => t.value)];
    let lo = Math.min(...values);
    let hi = Math.max(...values);
    if (scale?.min != null && scale.max != null && lo >= scale.min && hi <= scale.max && scale.max - scale.min <= Math.max(10, (hi - lo) * 4)) {
      lo = scale.min;
      hi = scale.max;
    }
    const ticks = yLabels ? [...yLabels.keys()].sort((a, b) => a - b) : niceTicks(lo, hi, decimals);
    const yMin = Math.min(ticks[0], lo);
    const yMax = Math.max(ticks[ticks.length - 1], hi);
    const y = (v: number) => PAD.top + INNER_H - ((v - yMin) / (yMax - yMin || 1)) * INNER_H;
    return { times, x, y, ticks };
  }, [series, targets, scale, yLabels, INNER_W, decimals]);

  if (times.length === 0) return <p className="text-sm text-ink-muted">برای این معیار هنوز مقداری ثبت نشده است.</p>;

  const pathFor = (pts: TrendPoint[]) => {
    let d = "";
    let pen = false;
    for (const p of pts) {
      if (p.value === null) {
        pen = false;
        continue;
      }
      d += `${pen ? "L" : "M"}${x(p.at).toFixed(1)} ${y(p.value).toFixed(1)} `;
      pen = true;
    }
    return d.trim();
  };
  const xTickIdx = times.length <= 5 ? times.map((_, i) => i) : [0, Math.round((times.length - 1) / 3), Math.round(((times.length - 1) * 2) / 3), times.length - 1];
  const dateOf = (at: string) => series.flatMap((s) => s.points).find((p) => p.at === at)?.date ?? at.slice(0, 10);
  const valueText = (v: number) => (yLabels?.get(v) ? `${yLabels.get(v)} (${fa(v, decimals)})` : `${fa(v, decimals)}${unit ? ` ${unit}` : ""}`);

  function onMove(e: PointerEvent<SVGSVGElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    let best = 0;
    times.forEach((t, i) => {
      if (Math.abs(x(t) - px) < Math.abs(x(times[best]) - px)) best = i;
    });
    setActive(best);
  }
  function onKey(e: KeyboardEvent<SVGSVGElement>) {
    // Arrow keys follow the visual direction: right = later.
    if (e.key === "ArrowRight") setActive((a) => Math.min(times.length - 1, (a ?? -1) + 1));
    else if (e.key === "ArrowLeft") setActive((a) => Math.max(0, (a ?? times.length) - 1));
    else if (e.key === "Escape") setActive(null);
    else return;
    e.preventDefault();
  }

  const at = active !== null ? times[active] : null;
  const atX = at ? x(at) : 0;
  const readout = at
    ? series.map((s) => ({ s, p: s.points.filter((p) => p.at === at && p.value !== null).at(-1) ?? null })).filter((r) => r.p)
    : [];

  return (
    <figure className="min-w-0">
      <ul className="mb-2 flex flex-wrap justify-end gap-x-4 gap-y-1 text-xs text-ink-muted" aria-label="سری‌ها">
        {series.map((s) => (
          <li key={s.key} className="inline-flex items-center gap-1.5">
            <span aria-hidden className="size-2 rounded-full" style={{ background: seriesColor(s.slot) }} />
            {series.length > 1 ? s.label : "مقدار ثبت‌شده"}
          </li>
        ))}
        {targets.length ? (
          <li className="inline-flex items-center gap-1.5">
            <span aria-hidden className="w-4 border-t-2 border-dashed border-ink-muted" />
            هدف
          </li>
        ) : null}
      </ul>
      <div ref={boxRef} className="relative">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="block h-auto w-full touch-pan-y outline-none focus-visible:rounded-lg focus-visible:ring-2 focus-visible:ring-brand-600"
          role="img"
          aria-label={title}
          aria-describedby={`${id}-hint`}
          tabIndex={0}
          onPointerMove={onMove}
          onPointerLeave={() => setActive(null)}
          onKeyDown={onKey}
          onBlur={() => setActive(null)}
        >
          {series.length === 1 ? (
            <defs>
              <linearGradient id={`${id}-fill`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={seriesColor(series[0].slot)} stopOpacity=".24" />
                <stop offset="100%" stopColor={seriesColor(series[0].slot)} stopOpacity=".01" />
              </linearGradient>
            </defs>
          ) : null}
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke={CHART.grid} strokeWidth="1" />
              <text x={PAD.left - 10} y={y(t) + 4} fontSize="10.5" fill={CHART.label} textAnchor="end" direction="ltr" className="tabular-nums">
                {yLabels ? toFaDigits(t) : fa(t, decimals)}
              </text>
            </g>
          ))}
          {xTickIdx.map((i, k) => (
            // The first and last dates align inwards so they are never clipped at the edges.
            <text
              key={times[i]}
              x={x(times[i])}
              y={H - 8}
              fontSize="10.5"
              fill={CHART.label}
              direction="ltr"
              textAnchor={times.length === 1 ? "middle" : k === 0 ? "start" : k === xTickIdx.length - 1 ? "end" : "middle"}
              className="tabular-nums"
            >
              {formatJalali(dateOf(times[i]))}
            </text>
          ))}
          {targets.map((t) => (
            <g key={`${t.label}-${t.value}`}>
              <line x1={PAD.left} x2={W - PAD.right} y1={y(t.value)} y2={y(t.value)} stroke="#5f6f86" strokeWidth="1" strokeDasharray="5 4" />
              {/* Above the line at the left edge; in right-to-left text "end" is the left edge. */}
              <text x={PAD.left + 6} y={y(t.value) - 6} fontSize="11" fill="#2d3a4c" textAnchor="end" direction="rtl" fontWeight="600">
                {t.label}
              </text>
            </g>
          ))}
          {at ? <line x1={atX} x2={atX} y1={PAD.top} y2={PAD.top + INNER_H} stroke={CHART.guide} strokeWidth="1" /> : null}
          {series.map((s) => {
            const color = seriesColor(s.slot);
            const valued = s.points.filter((p) => p.value !== null);
            const last = valued[valued.length - 1];
            const first = valued[0];
            // Soft area under a lone unbroken series, down to the bottom of the plot (prototype «areaFill»).
            const fill =
              series.length === 1 && valued.length > 1 && !s.points.some((p) => p.value === null)
                ? `${pathFor(s.points)} L${x(last.at).toFixed(1)} ${PAD.top + INNER_H} L${x(first.at).toFixed(1)} ${PAD.top + INNER_H} Z`
                : null;
            return (
              <g key={s.key}>
                {fill ? <path d={fill} fill={`url(#${id}-fill)`} /> : null}
                <path d={pathFor(s.points)} fill="none" stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                {valued.map((p, i) => (
                  <circle key={`${p.at}-${i}`} cx={x(p.at)} cy={y(p.value!)} r={p.at === at ? 6 : series.length === 1 ? 5 : 4} fill="#fff" stroke={color} strokeWidth="3" />
                ))}
                {last ? (
                  // Direct label above the latest value, ending at it so it never runs off the right edge.
                  <text x={x(last.at) + 6} y={y(last.value!) - 12} fontSize="12" fill={CHART.ink} fontWeight="700" textAnchor="end" direction="ltr">
                    {yLabels?.get(last.value!) ?? fa(last.value!, decimals)}
                  </text>
                ) : null}
              </g>
            );
          })}
        </svg>
        {at && readout.length ? (
          <div
            role="status"
            className="pointer-events-none absolute top-1 z-10 min-w-36 rounded-xl border border-line-soft bg-white px-3 py-2 text-xs shadow-lift"
            style={atX > W / 2 ? { right: `${((W - atX) / W) * 100 + 2}%` } : { left: `${(atX / W) * 100 + 2}%` }}
          >
            <p className="num mb-1 text-ink-muted">{formatJalali(dateOf(at))}</p>
            <ul className="space-y-0.5">
              {readout.map(({ s, p }) => (
                <li key={s.key} className="flex items-center gap-2">
                  <span aria-hidden className="size-2 rounded-full" style={{ background: seriesColor(s.slot) }} />
                  <strong className="num font-bold text-ink">{valueText(p!.value!)}</strong>
                  {series.length > 1 ? <span className="text-ink-muted">{s.label}</span> : null}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
      <p id={`${id}-hint`} className="sr-only">
        با کلیدهای جهت بین تاریخ‌ها حرکت کنید. همه‌ی مقادیر در جدول زیر نمودار هم هست.
      </p>
      <details className="mt-1 text-xs text-ink-muted print:hidden">
        <summary className="cursor-pointer font-semibold text-brand-700">جدول مقادیر</summary>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-right">
            <thead>
              <tr className="border-b border-line-soft">
                <th scope="col" className="py-1.5 pe-3 font-bold">
                  تاریخ
                </th>
                {series.map((s) => (
                  <th key={s.key} scope="col" className="py-1.5 pe-3 font-bold">
                    {s.label}
                    {unit ? ` (${unit})` : ""}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {times.map((t) => (
                <tr key={t} className="border-b border-line-soft last:border-0">
                  <td className="num py-1.5 pe-3">{formatJalali(dateOf(t))}</td>
                  {series.map((s) => {
                    const p = s.points.find((q) => q.at === t);
                    return (
                      <td key={s.key} className="num py-1.5 pe-3 tabular-nums">
                        {p?.value != null ? (yLabels?.get(p.value) ?? fa(p.value, decimals)) : "—"}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
