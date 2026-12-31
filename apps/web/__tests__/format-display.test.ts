import { describe, expect, it } from "vitest";
import { doualaDayOrNull, formatFor, memberSinceOf, NO_DATE } from "@/lib/format";
import { doualaTime } from "@/lib/orders";

/**
 * A date a screen cannot read shows a dash, never « Invalid Date » nor a crashed segment
 * (story 12-03, review 2 P2-2). The shared module itself still throws: that is its tests' business.
 */
describe("dates on a screen when the value is not a date", () => {
  const bad = "not-a-date";

  it("every date writer of the page's formatter shows a dash", () => {
    for (const locale of ["fr", "en"]) {
      const format = formatFor(locale);
      for (const write of [format.date, format.dayMonth, format.time, format.dateTime, format.clockAt, format.weekdayDate]) {
        expect(write(bad)).toBe(NO_DATE);
      }
      expect(format.calendarDay("2026-13-45")).toBe(NO_DATE);
      expect(format.monthYear("2026-13-45")).toBe(NO_DATE);
    }
  });

  it("a real date is still written as before", () => {
    expect(formatFor("en").dateTime("2026-12-11T23:30:00Z")).toBe("12 Dec 2026, 00:30");
    expect(formatFor("fr").time("2026-12-11T23:30:00Z")).toBe("00:30");
  });

  it("« member since », the order's hold time and the day key do not throw", () => {
    expect(memberSinceOf(formatFor("en"), bad)).toBe(NO_DATE);
    expect(memberSinceOf(formatFor("en"), "2026-11-03T10:00:00Z")).toBe("November 2026");
    expect(doualaTime(bad, "fr")).toBe(NO_DATE);
    expect(doualaTime(bad, "en")).toBe(NO_DATE);
    expect(doualaDayOrNull(bad)).toBeNull();
    expect(doualaDayOrNull("2026-12-11T23:30:00Z")).toBe("2026-12-12");
  });
});

describe("a time in a sentence (story 08-11)", () => {
  it("holds no space a phone could cut the line at, in French and in English", () => {
    for (const locale of ["fr", "en"]) expect(doualaTime("2026-12-07T02:09:00Z", locale)).not.toContain(" ");
    expect(doualaTime("2026-12-07T02:09:00Z", "fr")).toBe("3\u00a0h\u00a009");
    expect(doualaTime("2026-12-07T02:09:00Z", "en")).toBe("03:09");
  });
});
