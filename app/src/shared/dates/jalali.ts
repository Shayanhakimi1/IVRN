/**
 * Jalali (Solar Hijri) ⇄ Gregorian conversion (algorithm of jalaali-js, MIT).
 * Dates are stored and exchanged as Gregorian ISO strings; Jalali is a presentation concern
 * (requirements §9.1, NFR-07).
 */

const BREAKS = [
  -61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097, 2192, 2262, 2324, 2394, 2456, 3178,
];

const div = (a: number, b: number) => ~~(a / b);
const mod = (a: number, b: number) => a - ~~(a / b) * b;

function jalCal(jy: number) {
  const gy = jy + 621;
  let leapJ = -14;
  let jp = BREAKS[0];
  let jump = 0;
  if (jy < jp || jy >= BREAKS[BREAKS.length - 1]) throw new RangeError(`Invalid Jalali year ${jy}`);
  for (let i = 1; i < BREAKS.length; i++) {
    const jm = BREAKS[i];
    jump = jm - jp;
    if (jy < jm) break;
    leapJ = leapJ + div(jump, 33) * 8 + div(mod(jump, 33), 4);
    jp = jm;
  }
  let n = jy - jp;
  leapJ = leapJ + div(n, 33) * 8 + div(mod(n, 33) + 3, 4);
  if (mod(jump, 33) === 4 && jump - n === 4) leapJ += 1;
  const leapG = div(gy, 4) - div((div(gy, 100) + 1) * 3, 4) - 150;
  const march = 20 + leapJ - leapG;
  if (jump - n < 6) n = n - jump + div(jump + 4, 33) * 33;
  let leap = mod(mod(n + 1, 33) - 1, 4);
  if (leap === -1) leap = 4;
  return { leap, gy, march };
}

function g2d(gy: number, gm: number, gd: number) {
  let d = div((gy + div(gm - 8, 6) + 100100) * 1461, 4) + div(153 * mod(gm + 9, 12) + 2, 5) + gd - 34840408;
  d = d - div(div(gy + 100100 + div(gm - 8, 6), 100) * 3, 4) + 752;
  return d;
}

function d2g(jdn: number) {
  let j = 4 * jdn + 139361631;
  j = j + div(div(4 * jdn + 183187720, 146097) * 3, 4) * 4 - 3908;
  const i = div(mod(j, 1461), 4) * 5 + 308;
  const gd = div(mod(i, 153), 5) + 1;
  const gm = mod(div(i, 153), 12) + 1;
  const gy = div(j, 1461) - 100100 + div(8 - gm, 6);
  return { gy, gm, gd };
}

function j2d(jy: number, jm: number, jd: number) {
  const r = jalCal(jy);
  return g2d(r.gy, 3, r.march) + (jm - 1) * 31 - div(jm, 7) * (jm - 7) + jd - 1;
}

function d2j(jdn: number) {
  const gy = d2g(jdn).gy;
  let jy = gy - 621;
  const r = jalCal(jy);
  const jdn1f = g2d(gy, 3, r.march);
  let k = jdn - jdn1f;
  if (k >= 0) {
    if (k <= 185) return { jy, jm: 1 + div(k, 31), jd: mod(k, 31) + 1 };
    k -= 186;
  } else {
    jy -= 1;
    k += 179;
    if (r.leap === 1) k += 1;
  }
  return { jy, jm: 7 + div(k, 30), jd: mod(k, 30) + 1 };
}

export const isJalaliLeapYear = (jy: number) => jalCal(jy).leap === 0;

export function jalaliMonthLength(jy: number, jm: number) {
  if (jm <= 6) return 31;
  if (jm <= 11) return 30;
  return isJalaliLeapYear(jy) ? 30 : 29;
}

export function isValidJalali(jy: number, jm: number, jd: number) {
  return jy >= 1200 && jy <= 1600 && jm >= 1 && jm <= 12 && jd >= 1 && jd <= jalaliMonthLength(jy, jm);
}

const pad = (n: number) => String(n).padStart(2, "0");

/** "1405/07/27" (any digits, `/` or `-`) → "2026-10-18"; null when invalid. */
export function jalaliToIso(value: string): string | null {
  const latin = value.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).trim();
  const m = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/.exec(latin);
  if (!m) return null;
  const [jy, jm, jd] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (!isValidJalali(jy, jm, jd)) return null;
  const { gy, gm, gd } = d2g(j2d(jy, jm, jd));
  return `${gy}-${pad(gm)}-${pad(gd)}`;
}

/** "2026-10-18" → { jy: 1405, jm: 7, jd: 27 }. */
export function isoToJalaliParts(iso: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) throw new RangeError(`Invalid ISO date ${iso}`);
  return d2j(g2d(Number(m[1]), Number(m[2]), Number(m[3])));
}

/** "2026-10-18" → "1405/07/27" (Latin digits, for inputs). */
export function isoToJalali(iso: string): string {
  const { jy, jm, jd } = isoToJalaliParts(iso);
  return `${jy}/${pad(jm)}/${pad(jd)}`;
}

const FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
export const toFaDigits = (v: string | number) => String(v).replace(/\d/g, (d) => FA_DIGITS[Number(d)]);

/** Display form with Persian digits: "۱۴۰۵/۰۷/۲۷". */
export function formatJalali(iso: string | null | undefined): string {
  if (!iso) return "—";
  return toFaDigits(isoToJalali(iso));
}

/** Today's date (Gregorian ISO) in the given IANA time zone. */
export function todayIso(timeZone = "Asia/Tehran"): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

/** Timestamp → "۱۴۰۵/۰۷/۲۷ ۱۴:۳۰" in the organization time zone. */
export function formatDateTimeFa(value: Date | string | null | undefined, timeZone = "Asia/Tehran"): string {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  const iso = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  const time = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
  return `${formatJalali(iso)} ${toFaDigits(time)}`;
}

/**
 * Shapes what is typed into a Jalali date field: «۱۴۰۵۰۷۰۱» or «14050701» → «1405/07/01». Phone
 * number keyboards have no «/», so the slashes are added after the year and the month; when the
 * user types slashes themselves (desktop, «1405/7/1») their segments are kept as typed.
 */
export function maskJalaliTyping(value: string): string {
  const v = value.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  if (/[/\-.]/.test(v)) {
    // Digits beyond a full segment (year 4, month 2) flow on into the next one.
    const parts = v.split(/[/\-.]/);
    const out: string[] = [];
    let carry = "";
    for (let i = 0; i < 3; i++) {
      if (i >= parts.length && !carry) break;
      const raw = carry + (parts[i] ?? "").replace(/\D/g, "");
      const max = i === 0 ? 4 : 2;
      out.push(raw.slice(0, max));
      carry = raw.slice(max);
    }
    return out.join("/");
  }
  const d = v.replace(/\D/g, "").slice(0, 8);
  if (d.length <= 4) return d;
  if (d.length <= 6) return `${d.slice(0, 4)}/${d.slice(4)}`;
  return `${d.slice(0, 4)}/${d.slice(4, 6)}/${d.slice(6)}`;
}
