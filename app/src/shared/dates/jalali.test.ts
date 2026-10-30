import { describe, expect, it } from "vitest";
import { formatJalali, isoToJalali, isValidJalali, jalaliMonthLength, jalaliToIso } from "./jalali";

describe("Jalali conversion", () => {
  it("matches known dates", () => {
    // 1 Farvardin 1405 = 2026-03-21, so 1 Mehr = +186 days = 2026-09-23 and 18 Oct 2026 = 26 Mehr.
    // (The requirements document's cover pairs «۲۷ مهر ۱۴۰۵» with 18 October; that is off by one.)
    expect(isoToJalali("2026-10-18")).toBe("1405/07/26");
    expect(jalaliToIso("1405/07/27")).toBe("2026-10-19");
    expect(jalaliToIso("1405/07/01")).toBe("2026-09-23");
    expect(jalaliToIso("1403/01/01")).toBe("2024-03-20"); // Nowruz 1403
    expect(jalaliToIso("1404/01/01")).toBe("2025-03-21");
    expect(jalaliToIso("۱۴۰۵/۰۱/۰۱")).toBe("2026-03-21");
  });

  it("agrees with the platform's Persian calendar for every day of several years", () => {
    const fmt = new Intl.DateTimeFormat("en-US-u-ca-persian-nu-latn", {
      timeZone: "UTC",
      year: "numeric",
      month: "numeric",
      day: "numeric",
    });
    const start = Date.UTC(2023, 0, 1);
    for (let day = 0; day < 365 * 6; day++) {
      const d = new Date(start + day * 86_400_000);
      const iso = d.toISOString().slice(0, 10);
      const parts = Object.fromEntries(fmt.formatToParts(d).map((p) => [p.type, p.value]));
      const expected = `${parts.year.replace(/\D/g, "")}/${parts.month.padStart(2, "0")}/${parts.day.padStart(2, "0")}`;
      expect(isoToJalali(iso)).toBe(expected);
      expect(jalaliToIso(expected)).toBe(iso);
    }
  });

  it("validates month lengths and leap years", () => {
    expect(jalaliMonthLength(1403, 12)).toBe(30); // 1403 is a leap year
    expect(jalaliMonthLength(1404, 12)).toBe(29);
    expect(isValidJalali(1404, 12, 30)).toBe(false);
    expect(jalaliToIso("1404/12/30")).toBeNull();
    expect(jalaliToIso("1405/13/01")).toBeNull();
    expect(jalaliToIso("not a date")).toBeNull();
  });

  it("formats with Persian digits", () => {
    expect(formatJalali("2026-10-18")).toBe("۱۴۰۵/۰۷/۲۶");
    expect(formatJalali(null)).toBe("—");
  });
});
