/** Shared pieces of the day and week calendars. */

export const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
/** A session ending at midnight ends at 24:00 of its day. */
export const endMinutes = (t: string) => (t === "00:00" ? 24 * 60 : minutes(t));

/** Saturday-first Persian week. */
export const WEEK_DAYS = ["شنبه", "یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه"];
const BY_JS_DAY = ["یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه", "شنبه"];
export const weekdayOf = (iso: string) => BY_JS_DAY[new Date(`${iso}T12:00:00Z`).getUTCDay()];

/** Side-by-side lanes for overlapping sessions (approved overlaps). */
export function assignLanes<T extends { localStart: string; localEnd: string }>(items: T[]) {
  const laneEnds: number[] = [];
  const placed = [...items]
    .sort((a, b) => minutes(a.localStart) - minutes(b.localStart))
    .map((x) => {
      let lane = laneEnds.findIndex((e) => e <= minutes(x.localStart));
      if (lane === -1) lane = laneEnds.push(0) - 1;
      laneEnds[lane] = endMinutes(x.localEnd);
      return { item: x, lane };
    });
  return { placed, lanes: Math.max(1, laneEnds.length) };
}

export const BLOCK_TONE: Record<string, string> = {
  scheduled: "bg-info-50 text-ink ring-info/30",
  completed: "bg-success-50 text-success ring-success/30",
  cancelled: "bg-surface-sunk text-ink-muted ring-line line-through",
  no_show: "bg-danger-50 text-danger ring-danger/30",
  legacy_unknown: "bg-surface-sunk text-ink-muted ring-line",
};
