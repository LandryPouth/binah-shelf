import { describe, expect, it } from "vitest";
import { safeNext } from "@/lib/safe-next";

describe("safeNext", () => {
  it("keeps a path of this site, with its query", () => {
    expect(safeNext("/cart")).toBe("/cart");
    expect(safeNext("/search?q=amal")).toBe("/search?q=amal");
    expect(safeNext(["/shelf", "/cart"])).toBe("/shelf");
  });

  it.each([
    "https://evil.example",
    "//evil.example",
    "/\\evil.example",
    "javascript:alert(1)",
    "evil.example",
    "/\u0000x",
    "/login",
    "/signup?next=/cart",
    "/en/login?next=/en/cart",
    "/fr/signup",
    `/${"a".repeat(2050)}`,
    "",
  ])("sends %j home", (next) => {
    expect(safeNext(next)).toBe("/");
  });

  it("keeps a localized path (story 12-01)", () => {
    expect(safeNext("/en/account?tab=1")).toBe("/en/account?tab=1");
    expect(safeNext("/english")).toBe("/english");
  });

  it("sends a missing next home", () => {
    expect(safeNext(undefined)).toBe("/");
    expect(safeNext(null)).toBe("/");
  });
});
