/**
 * Wall-clock time in an IANA time zone ⇄ UTC instants, using the platform's tz database
 * (no hard-coded offsets: Iran's rules have changed before and may again).
 */

function partsIn(instant: Date, timeZone: string) {
  const f = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const p = Object.fromEntries(f.formatToParts(instant).map((x) => [x.type, x.value]));
  return { y: Number(p.year), mo: Number(p.month), d: Number(p.day), h: Number(p.hour), mi: Number(p.minute), s: Number(p.second) };
}

/** Offset (ms) of the zone at a given instant: local wall time minus UTC. */
function offsetAt(instant: Date, timeZone: string): number {
  const p = partsIn(instant, timeZone);
  return Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s) - Math.floor(instant.getTime() / 1000) * 1000;
}

/** "2026-10-18" + "09:30" in Asia/Tehran → the UTC instant. */
export function zonedToUtc(dateIso: string, time: string, timeZone: string): Date {
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso);
  const tm = /^(\d{1,2}):(\d{2})$/.exec(time);
  if (!dm || !tm) throw new RangeError(`invalid local date/time ${dateIso} ${time}`);
  const wall = Date.UTC(Number(dm[1]), Number(dm[2]) - 1, Number(dm[3]), Number(tm[1]), Number(tm[2]));
  // Two passes settle the offset around a DST change.
  let guess = wall - offsetAt(new Date(wall), timeZone);
  guess = wall - offsetAt(new Date(guess), timeZone);
  return new Date(guess);
}

/** UTC instant → local calendar date ("2026-10-18") and time ("09:30") in the zone. */
export function utcToZoned(instant: Date, timeZone: string): { dateIso: string; time: string } {
  const p = partsIn(instant, timeZone);
  const pad = (n: number) => String(n).padStart(2, "0");
  return { dateIso: `${p.y}-${pad(p.mo)}-${pad(p.d)}`, time: `${pad(p.h)}:${pad(p.mi)}` };
}

/** UTC bounds [start, end) of a local calendar day. */
export function zonedDayRange(dateIso: string, timeZone: string): { from: Date; to: Date } {
  const from = zonedToUtc(dateIso, "00:00", timeZone);
  const next = new Date(Date.UTC(Number(dateIso.slice(0, 4)), Number(dateIso.slice(5, 7)) - 1, Number(dateIso.slice(8, 10)) + 1));
  const nextIso = next.toISOString().slice(0, 10);
  return { from, to: zonedToUtc(nextIso, "00:00", timeZone) };
}

/** Adds days to an ISO date ("2026-10-18", 1 → "2026-10-19"). */
export function addDaysIso(dateIso: string, days: number): string {
  const d = new Date(`${dateIso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Time slots of a day ("00:00", "00:30", …) for a given step. */
export function daySlots(stepMinutes = 30, from = 0, to = 24 * 60): string[] {
  const out: string[] = [];
  for (let m = from; m < to; m += stepMinutes) out.push(`${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);
  return out;
}
