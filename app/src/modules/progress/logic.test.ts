import { describe, expect, it } from "vitest";
import { goalProgress, seriesKey, seriesSlot, summarize, weeklyLossRate, type ProgressPoint } from "./logic";

describe("weekly weight-loss rate (requirements §6.4)", () => {
  const w = (date: string, value: number | null): ProgressPoint => ({ date, value, source: "assessment" });
  it("is (previous − current) ÷ days × 7 between the last two weights; positive is a loss", () => {
    expect(weeklyLossRate([w("2026-10-01", 30), w("2026-10-15", 29)])).toBe(0.5);
    expect(weeklyLossRate([w("2026-10-01", 30), w("2026-10-08", 30.7)])).toBe(-0.7); // a gain
    expect(weeklyLossRate([w("2026-09-01", 32), w("2026-10-01", 30), w("2026-10-08", 29.3)])).toBe(0.7); // last two only
  });
  it("is not computed for a zero gap, a single value or gaps in the data", () => {
    expect(weeklyLossRate([w("2026-10-01", 30), w("2026-10-01", 29.5)])).toBeNull();
    expect(weeklyLossRate([w("2026-10-01", 30)])).toBeNull();
    expect(weeklyLossRate([w("2026-10-01", 30), w("2026-10-08", null)])).toBeNull(); // missing is not zero
    expect(weeklyLossRate([w("not-a-date", 30), w("2026-10-08", 29)])).toBeNull();
  });
});

const pts = (...values: (number | null)[]): ProgressPoint[] => values.map((value, i) => ({ date: `2026-10-${String(i + 1).padStart(2, "0")}`, value, source: "assessment" }));

describe("progress logic", () => {
  it("compares the latest value with the first, in the measure's direction", () => {
    expect(summarize(pts(2, 3, 4), "higher", 0)).toMatchObject({ change: 2, verdict: "improved", points: 3 });
    expect(summarize(pts(2, 3, 4), "lower", 0)).toMatchObject({ verdict: "worsened" });
    expect(summarize(pts(30.25, 30.2), "lower", 1)).toMatchObject({ change: -0.1, verdict: "improved" });
    expect(summarize(pts(30.21, 30.24), "higher", 1)).toMatchObject({ verdict: "unchanged" }); // below display precision
    expect(summarize(pts(5, 7), "none", 0).verdict).toBe("neutral");
  });

  it("a missing value is a gap, never zero", () => {
    expect(summarize(pts(null, 4, null, 6, null), "higher", 0)).toMatchObject({ points: 2, change: 2, first: { value: 4 }, latest: { value: 6 } });
    expect(summarize(pts(null, 3), "higher", 0).verdict).toBe("single");
    expect(summarize(pts(null), "higher", 0).verdict).toBe("none");
  });

  it("goal progress runs from the goal's baseline (or the first value) to its target", () => {
    const g = { baseline: 90, target: 130, direction: "higher" as const, status: "open", dueDate: "2026-12-01" };
    expect(goalProgress(g, pts(95, 110), 0, "2026-10-20")).toMatchObject({ percent: 50, reached: false, overdue: false, latest: 110 });
    expect(goalProgress(g, pts(95, 131), 0, "2026-10-20")).toMatchObject({ reached: true, percent: 103 });
    expect(goalProgress({ ...g, baseline: null }, pts(100, 115), 0, "2026-10-20").percent).toBe(50);
    expect(goalProgress(g, pts(95, 85), 0, "2026-10-20").percent).toBe(-13); // moved away from the target
    expect(goalProgress(g, pts(95), 0, "2026-12-02").overdue).toBe(true);
    expect(goalProgress(g, [], 0, "2026-10-20")).toMatchObject({ latest: null, percent: null, reached: false });
    const weight = { baseline: 34, target: 30, direction: "target" as const, status: "open", dueDate: null };
    expect(goalProgress(weight, pts(34, 30.04), 1, "2026-10-20")).toMatchObject({ reached: true, percent: 99 });
  });

  it("a series keeps its color by what it is, not by its rank", () => {
    const right = seriesKey({ side: "right", limb: null, context: null });
    const left = seriesKey({ side: "left", limb: null, context: null });
    expect(seriesSlot(right, [left, right])).toBe(seriesSlot(right, [right, left, seriesKey({ side: "bilateral", limb: null, context: null })]));
    expect(seriesSlot(right, [right])).toBe(0);
    expect(seriesSlot("|RH|", ["|LF|", "|RH|"])).toBe(3);
  });
});
