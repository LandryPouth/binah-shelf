import { describe, expect, it } from "vitest";
import { districtKey, formatHour, pickupSlotLabel } from "./delivery.ts";

describe("delivery copy", () => {
  it("writes hours and slots in French typography", () => {
    expect(formatHour(9 * 60)).toBe("9 h");
    expect(formatHour(17 * 60 + 30)).toBe("17 h 30");
    expect(pickupSlotLabel({ date: "2026-12-11", weekday: 5, today: true, from: 1050, to: 1140 })).toBe("Aujourd’hui · 17 h 30 – 19 h");
    expect(pickupSlotLabel({ date: "2026-12-12", weekday: 6, today: false, from: 540, to: 720 })).toBe("Samedi · 9 h – 12 h");
  });

  it("compares districts without case or accents", () => {
    expect(districtKey("  Étoa-Méki ")).toBe(districtKey("etoa-meki"));
    expect(districtKey("Bastos")).not.toBe(districtKey("Nlongkak"));
  });
});
