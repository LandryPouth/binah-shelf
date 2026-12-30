import { describe, expect, it } from "vitest";
import { base32Decode, totpCode } from "./totp";

describe("totpCode", () => {
  // RFC 6238 appendix B, SHA-1 secret "12345678901234567890": the last 6 of the 8-digit values.
  const secret = Buffer.from("12345678901234567890", "ascii");
  it.each([
    [59, "287082"],
    [1111111109, "081804"],
    [1234567890, "005924"],
    [2000000000, "279037"],
  ])("at %i s gives %s", (seconds, code) => {
    expect(totpCode(secret, seconds * 1000)).toBe(code);
  });
});

describe("base32Decode", () => {
  it("reads the RFC 4648 alphabet, case and padding ignored", () => {
    expect(base32Decode("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ")).toEqual(Buffer.from("12345678901234567890", "ascii"));
    expect(base32Decode("mzxw6===")).toEqual(Buffer.from("foo", "ascii"));
  });
  it("refuses anything else", () => {
    expect(() => base32Decode("0189")).toThrow();
  });
});
