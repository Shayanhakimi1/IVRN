// Progress logic (P5). Pure functions over a measure's points, so the rules are testable and
// identical everywhere they are shown. Rules (DESIGN_SYSTEM_FA, requirements §6):
// - A missing value is a gap, never zero; a point with no value is not drawn and not compared.
// - Change is measured from the first value of the series (or the goal's own baseline).
// - «بهبود/بدتر شدن» follows the measure's direction of betterment; a change smaller than half the
//   measure's display precision is «بدون تغییر». No clinical significance (MCID) is claimed: the
//   app reports the numeric change only, as the clinical lead has not set thresholds (D-01).

export type Direction = "higher" | "lower" | "target" | "none";

export type ProgressPoint = { date: string; value: number | null; code?: string | null; source: "assessment" | "session" };

export type SeriesSummary = {
  points: number;
  first: ProgressPoint | null;
  latest: ProgressPoint | null;
  change: number | null;
  verdict: "improved" | "worsened" | "unchanged" | "single" | "neutral" | "none";
};

/** Half a step of the measure's display precision: smaller changes are «unchanged». */
export const epsilon = (decimals: number) => 0.5 * 10 ** -Math.max(0, decimals);

export const round = (n: number, decimals: number) => {
  const f = 10 ** Math.max(0, decimals);
  return Math.round(n * f) / f;
};

export function summarize(points: ProgressPoint[], direction: Direction, decimals: number): SeriesSummary {
  const valued = points.filter((p) => p.value !== null && Number.isFinite(p.value));
  if (valued.length === 0) return { points: 0, first: null, latest: null, change: null, verdict: "none" };
  const first = valued[0];
  const latest = valued[valued.length - 1];
  if (valued.length === 1) return { points: 1, first, latest, change: null, verdict: "single" };
  const change = round(latest.value! - first.value!, decimals);
  let verdict: SeriesSummary["verdict"];
  if (Math.abs(latest.value! - first.value!) < epsilon(decimals)) verdict = "unchanged";
  else if (direction === "higher") verdict = change > 0 ? "improved" : "worsened";
  else if (direction === "lower") verdict = change < 0 ? "improved" : "worsened";
  else verdict = "neutral"; // «target» is judged against a goal, «none» has no better side
  return { points: valued.length, first, latest, change, verdict };
}

/**
 * Requirements §6.4 «نرخ کاهش وزن» (kg/week): (previous − current) ÷ days between the last two
 * measurements × 7. Positive means loss. Not computed when the two share a day or a date is invalid.
 */
export function weeklyLossRate(points: ProgressPoint[]): number | null {
  const valued = points.filter((p) => p.value !== null && Number.isFinite(p.value));
  if (valued.length < 2) return null;
  const prev = valued[valued.length - 2];
  const last = valued[valued.length - 1];
  const days = (Date.parse(`${last.date}T00:00:00Z`) - Date.parse(`${prev.date}T00:00:00Z`)) / 86_400_000;
  if (!Number.isFinite(days) || days <= 0) return null;
  return round(((prev.value! - last.value!) / days) * 7, 2);
}

export type OutcomeRow = {
  measureId: string;
  labelFa: string;
  unit: string | null;
  decimals: number;
  direction: Direction;
  episodeId: string;
  key: string;
  points: ProgressPoint[];
};

/**
 * «پیامد درمان» across cases: per measure, each case-and-side series (first vs latest value, the
 * same rule as the episode's progress card) counted as improved / unchanged / worsened, with the
 * median change. Series with one value are «فقط یک اندازه‌گیری» and do not count as an outcome.
 */
export function aggregateOutcomes(rows: OutcomeRow[]) {
  const byMeasure = new Map<string, { labelFa: string; unit: string | null; decimals: number; direction: Direction; summaries: SeriesSummary[]; cases: Set<string> }>();
  for (const r of rows) {
    const m = byMeasure.get(r.measureId) ?? { labelFa: r.labelFa, unit: r.unit, decimals: r.decimals, direction: r.direction, summaries: [], cases: new Set<string>() };
    m.summaries.push(summarize(r.points, r.direction, r.decimals));
    m.cases.add(r.episodeId);
    byMeasure.set(r.measureId, m);
  }
  const median = (xs: number[]) => {
    if (!xs.length) return null;
    const s = [...xs].sort((a, b) => a - b);
    const mid = Math.floor(s.length / 2);
    return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
  };
  return [...byMeasure.entries()]
    .map(([id, m]) => {
      const compared = m.summaries.filter((s) => s.change !== null);
      const med = median(compared.map((s) => s.change!));
      return {
        id,
        labelFa: m.labelFa,
        unit: m.unit,
        direction: m.direction,
        cases: m.cases.size,
        series: m.summaries.length,
        compared: compared.length,
        single: m.summaries.filter((s) => s.verdict === "single").length,
        improved: compared.filter((s) => s.verdict === "improved").length,
        unchanged: compared.filter((s) => s.verdict === "unchanged").length,
        worsened: compared.filter((s) => s.verdict === "worsened").length,
        neutral: compared.filter((s) => s.verdict === "neutral").length,
        medianChange: med === null ? null : round(med, m.decimals),
      };
    })
    .sort((a, b) => b.compared - a.compared || b.cases - a.cases);
}

/** Rounds halves away from zero, so +12.5 and -12.5 read as 13 and -13. */
const roundHalfAway = (n: number) => Math.sign(n) * Math.round(Math.abs(n));

export type GoalInput = { baseline: number | null; target: number; direction: Direction; status: string; dueDate: string | null };

export type GoalProgress = {
  baseline: number | null;
  latest: number | null;
  latestDate: string | null;
  /** Share of the way from baseline to target, in percent (may be < 0 or > 100); null without data. */
  percent: number | null;
  reached: boolean;
  overdue: boolean;
};

/**
 * How far the latest value has come from the baseline toward the target. «reached» compares
 * with the target in the goal's direction; for «target» goals, within half a display step.
 */
export function goalProgress(goal: GoalInput, points: ProgressPoint[], decimals: number, today: string): GoalProgress {
  const valued = points.filter((p) => p.value !== null && Number.isFinite(p.value));
  const baseline = goal.baseline ?? valued[0]?.value ?? null;
  const last = valued[valued.length - 1] ?? null;
  const latest = last?.value ?? null;
  let reached = false;
  if (latest !== null) {
    if (goal.direction === "higher") reached = latest >= goal.target - epsilon(decimals) / 2;
    else if (goal.direction === "lower") reached = latest <= goal.target + epsilon(decimals) / 2;
    else reached = Math.abs(latest - goal.target) < epsilon(decimals);
  }
  let percent: number | null = null;
  if (latest !== null && baseline !== null) {
    const distance = goal.target - baseline;
    percent = Math.abs(distance) < epsilon(decimals) ? (reached ? 100 : 0) : roundHalfAway(((latest - baseline) * 100) / distance);
  }
  const overdue = goal.status === "open" && !reached && goal.dueDate !== null && goal.dueDate < today;
  return { baseline, latest, latestDate: last?.date ?? null, percent, reached, overdue };
}

/** Series identity: side, limb and gait context of a measurement (null parts allowed). */
export const seriesKey = (s: { side: string | null; limb: string | null; context: string | null }) => `${s.side ?? ""}|${s.limb ?? ""}|${s.context ?? ""}`;

/**
 * Color slot of a series, fixed by what it is (left/right, limb, gait context), never by its rank,
 * so a series keeps its color when others are added or filtered out. A lone series uses slot 0.
 */
const FIXED_SLOT: Record<string, number> = {
  "left||": 0,
  "right||": 1,
  "bilateral||": 2,
  "|LF|": 0,
  "|RF|": 1,
  "|LH|": 2,
  "|RH|": 3,
  "||stance": 0,
  "||walk": 1,
  "||trot": 2,
};
export function seriesSlot(key: string, keysInChart: string[]): number {
  if (keysInChart.length <= 1) return 0;
  return FIXED_SLOT[key] ?? [...keysInChart].sort().indexOf(key) % 4;
}
