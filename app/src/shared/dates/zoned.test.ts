import { describe, expect, it } from "vitest";
import { addDaysIso, daySlots, utcToZoned, zonedDayRange, zonedToUtc } from "./zoned";

describe("zoned time", () => {
  it("converts Tehran wall time to UTC and back (Iran is +03:30 without DST)", () => {
    const utc = zonedToUtc("2026-10-18", "09:30", "Asia/Tehran");
    expect(utc.toISOString()).toBe("2026-10-18T06:00:00.000Z");
    expect(utcToZoned(utc, "Asia/Tehran")).toEqual({ dateIso: "2026-10-18", time: "09:30" });
    // Summer: still +03:30 since Iran abolished DST in 2022.
    expect(zonedToUtc("2026-07-01", "00:15", "Asia/Tehran").toISOString()).toBe("2026-06-30T20:45:00.000Z");
  });

  it("handles a zone with DST", () => {
    expect(zonedToUtc("2026-07-01", "12:00", "Europe/Berlin").toISOString()).toBe("2026-07-01T10:00:00.000Z");
    expect(zonedToUtc("2026-01-15", "12:00", "Europe/Berlin").toISOString()).toBe("2026-01-15T11:00:00.000Z");
  });

  it("gives day bounds, date arithmetic and slots", () => {
    const { from, to } = zonedDayRange("2026-10-18", "Asia/Tehran");
    expect(from.toISOString()).toBe("2026-10-17T20:30:00.000Z");
    expect(to.toISOString()).toBe("2026-10-18T20:30:00.000Z");
    expect(addDaysIso("2026-12-31", 1)).toBe("2027-01-01");
    expect(daySlots(30, 8 * 60, 10 * 60)).toEqual(["08:00", "08:30", "09:00", "09:30"]);
  });
});
