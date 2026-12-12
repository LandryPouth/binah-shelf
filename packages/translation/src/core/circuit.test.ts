import { describe, expect, it } from "vitest";
import { Circuit, failureKind, startOfNextMonthUtc } from "./circuit.js";

const at = (iso: string) => Date.parse(iso);

describe("Circuit (story 12-05, R4)", () => {
  it("is closed at first", () => {
    const circuit = new Circuit();
    expect(circuit.allows(at("2026-12-12T10:00:00Z"))).toBe(true);
    expect(circuit.state(at("2026-12-12T10:00:00Z"))).toEqual({ open: false });
  });

  it("456 opens until next month: no call the same month, calls resume on the 1st (UTC)", () => {
    const circuit = new Circuit();
    circuit.onFailure("quota", at("2026-12-12T10:00:00Z"));
    expect(circuit.allows(at("2026-12-12T10:00:01Z"))).toBe(false);
    expect(circuit.allows(at("2026-12-31T23:59:59Z"))).toBe(false);
    expect(circuit.state(at("2026-12-20T00:00:00Z"))).toEqual({ open: true, reason: "quota", until: at("2027-01-01T00:00:00Z") });
    expect(circuit.allows(at("2027-01-01T00:00:00Z"))).toBe(true);
    expect(circuit.state(at("2027-01-01T00:00:00Z"))).toEqual({ open: false });
  });

  it("5 transient failures within a minute open it for 60 s", () => {
    const circuit = new Circuit();
    const t0 = at("2026-12-12T10:00:00Z");
    for (let i = 0; i < 4; i++) circuit.onFailure("transient", t0 + i * 1000);
    expect(circuit.allows(t0 + 4000)).toBe(true);
    circuit.onFailure("transient", t0 + 5000);
    expect(circuit.allows(t0 + 5001)).toBe(false);
    expect(circuit.state(t0 + 6000)).toEqual({ open: true, reason: "failures", until: t0 + 65_000 });
    expect(circuit.allows(t0 + 65_000)).toBe(true);
  });

  it("failures spread over more than a minute do not open it", () => {
    const circuit = new Circuit();
    const t0 = at("2026-12-12T10:00:00Z");
    for (let i = 0; i < 10; i++) circuit.onFailure("transient", t0 + i * 20_000);
    expect(circuit.allows(t0 + 200_000)).toBe(true);
  });

  it("a success forgets the failures so far", () => {
    const circuit = new Circuit();
    const t0 = at("2026-12-12T10:00:00Z");
    for (let i = 0; i < 4; i++) circuit.onFailure("transient", t0 + i);
    circuit.onSuccess();
    circuit.onFailure("transient", t0 + 10);
    expect(circuit.allows(t0 + 11)).toBe(true);
  });

  it("other failures (a timeout, a refused key) do not count", () => {
    const circuit = new Circuit();
    const t0 = at("2026-12-12T10:00:00Z");
    for (let i = 0; i < 10; i++) circuit.onFailure("other", t0 + i);
    expect(circuit.allows(t0 + 20)).toBe(true);
  });

  it("the next month's start, in UTC, across a year", () => {
    expect(startOfNextMonthUtc(at("2026-12-31T23:30:00Z"))).toBe(at("2027-01-01T00:00:00Z"));
    expect(startOfNextMonthUtc(at("2026-02-01T00:00:00Z"))).toBe(at("2026-03-01T00:00:00Z"));
  });

  it("reads an error's kind from its `kind` (the adapters' typed errors), never its message", () => {
    expect(failureKind(Object.assign(new Error("x"), { kind: "quota" }))).toBe("quota");
    expect(failureKind(Object.assign(new Error("x"), { kind: "rate-limited" }))).toBe("transient");
    expect(failureKind(Object.assign(new Error("x"), { kind: "unavailable" }))).toBe("transient");
    expect(failureKind(Object.assign(new Error("x"), { kind: "auth" }))).toBe("other");
    expect(failureKind(new Error("456 quota exceeded"))).toBe("other");
    expect(failureKind("boom")).toBe("other");
  });
});
