import { describe, expect, it } from "vitest";
import { jalaliToIso, maskJalaliTyping } from "./jalali";

describe("maskJalaliTyping (phone keyboards have no «/»)", () => {
  it("adds the slashes while digits are typed", () => {
    const typed = "14050701".split("").reduce<string[]>((acc, ch) => [...acc, maskJalaliTyping((acc.at(-1) ?? "") + ch)], []);
    expect(typed).toEqual(["1", "14", "140", "1405", "1405/0", "1405/07", "1405/07/0", "1405/07/01"]);
    expect(jalaliToIso(typed.at(-1)!)).toBe("2026-09-23");
  });
  it("accepts Persian digits and stops at a full date", () => {
    expect(maskJalaliTyping("۱۴۰۵۰۷۰۱")).toBe("1405/07/01");
    expect(maskJalaliTyping("140507019")).toBe("1405/07/01");
  });
  it("keeps the user's own slashes and backspacing works", () => {
    expect(maskJalaliTyping("1405/7/1")).toBe("1405/7/1");
    expect(maskJalaliTyping("1405-07-01")).toBe("1405/07/01");
    expect(maskJalaliTyping("1405/")).toBe("1405/");
    expect(maskJalaliTyping("1405")).toBe("1405");
    expect(maskJalaliTyping("")).toBe("");
  });
});
