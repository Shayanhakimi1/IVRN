"use client";

import { useState } from "react";
import type { ActivityDay } from "@/modules/dashboard/service";
import { formatJalali, isoToJalaliParts, toFaDigits } from "@/shared/dates/jalali";
import { LineChart } from "@/ui/charts";

const MONTHS = ["فروردین", "اردیبهشت", "خرداد", "تیر", "مرداد", "شهریور", "مهر", "آبان", "آذر", "دی", "بهمن", "اسفند"];

const PERIODS = {
  "6m": "۶ ماه اخیر",
  "12w": "۱۲ هفته اخیر",
  "14d": "۱۴ روز اخیر",
} as const;
type Period = keyof typeof PERIODS;

type Bucket = { label: string; sessions: number; assessments: number };

/** Saturday on or before the date (Persian week). */
function weekStart(iso: string) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 1) % 7));
  return d.toISOString().slice(0, 10);
}

function group(days: ActivityDay[], keyOf: (iso: string) => string, labelOf: (key: string) => string, take: number): Bucket[] {
  const map = new Map<string, Bucket>();
  for (const d of days) {
    const k = keyOf(d.date);
    const b = map.get(k) ?? { label: labelOf(k), sessions: 0, assessments: 0 };
    b.sessions += d.sessions;
    b.assessments += d.assessments;
    map.set(k, b);
  }
  return [...map.values()].slice(-take);
}

function buckets(days: ActivityDay[], period: Period): Bucket[] {
  if (period === "14d") return group(days.slice(-14), (d) => d, (d) => formatJalali(d).split("/").slice(1).join("/"), 14);
  if (period === "12w") return group(days, weekStart, (d) => formatJalali(d).split("/").slice(1).join("/"), 12);
  return group(
    days,
    (d) => {
      const { jy, jm } = isoToJalaliParts(d);
      return `${jy}-${jm}`;
    },
    (k) => MONTHS[Number(k.split("-")[1]) - 1],
    6,
  );
}

/**
 * Approved prototype «روند جلسات و ارزیابی‌ها»: completed sessions and finalized assessments,
 * with a period select in the card head. `days` covers the longest period (about six months).
 */
export function ActivityChart({ days, mine, withAssessments = true }: { days: ActivityDay[]; mine: boolean; withAssessments?: boolean }) {
  const [period, setPeriod] = useState<Period>("6m");
  const data = buckets(days, period);
  const total = data.reduce((s, b) => s + b.sessions, 0);
  return (
    <section className="rounded-[15px] border border-line-soft bg-surface-raised p-5 shadow-soft sm:p-6">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-extrabold text-ink">{withAssessments ? "روند جلسات و ارزیابی‌ها" : "روند جلسات"}</h2>
          <p className="mt-0.5 text-xs text-ink-muted">
            {mine ? "کار خود شما" : "کل مرکز"} · {toFaDigits(total)} جلسه‌ی انجام‌شده در {PERIODS[period]}
          </p>
        </div>
        <label className="sr-only" htmlFor="activity-period">
          بازه‌ی نمودار
        </label>
        <select
          id="activity-period"
          value={period}
          onChange={(e) => setPeriod(e.target.value as Period)}
          className="min-h-10 rounded-xl border border-line bg-white px-3 text-sm text-ink"
        >
          {(Object.keys(PERIODS) as Period[]).map((p) => (
            <option key={p} value={p}>
              {PERIODS[p]}
            </option>
          ))}
        </select>
      </div>
      <LineChart
        title={`تعداد جلسات انجام‌شده و ارزیابی‌های ثبت‌شده در ${PERIODS[period]}`}
        labels={data.map((b) => b.label)}
        series={[
          { key: "sessions", label: "جلسات انجام‌شده", slot: 0, values: data.map((b) => b.sessions) },
          ...(withAssessments ? [{ key: "assessments", label: "ارزیابی‌های ثبت‌شده", slot: 1, values: data.map((b) => b.assessments) }] : []),
        ]}
        unit="تعداد"
        height={280}
        emptyText="در این بازه جلسه یا ارزیابی ثبت‌شده‌ای نیست."
      />
    </section>
  );
}
