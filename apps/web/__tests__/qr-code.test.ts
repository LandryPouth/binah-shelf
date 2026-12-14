import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { encodeQr, qrSvgPath } from "@/lib/qr-code";

const URI = "otpauth://totp/Binah%20Shelf:admin%40example.cm?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=Binah%20Shelf&algorithm=SHA1&digits=6&period=30";

const fingerprint = (matrix: boolean[][]) =>
  createHash("sha256")
    .update(matrix.map((row) => row.map((dark) => (dark ? "1" : "0")).join("")).join("\n"))
    .digest("hex");

/** The 7×7 finder pattern at (x, y): dark ring, light ring, dark 3×3 centre. */
function hasFinder(matrix: boolean[][], x: number, y: number): boolean {
  for (let dy = 0; dy < 7; dy++)
    for (let dx = 0; dx < 7; dx++) {
      const ring = Math.max(Math.abs(dx - 3), Math.abs(dy - 3));
      if (matrix[y + dy]![x + dx] !== (ring !== 2)) return false;
    }
  return true;
}

describe("the QR code of the admin's otpauth URI (story 10-07)", () => {
  it("picks the smallest version at level M: 21 modules for a short text, 49 (version 8) for the URI", () => {
    expect(encodeQr("hello world")).toHaveLength(21);
    const matrix = encodeQr(URI);
    expect(matrix).toHaveLength(49);
    expect(matrix.every((row) => row.length === 49)).toBe(true);
  });

  it("draws the three finder patterns and the timing lines", () => {
    const matrix = encodeQr(URI);
    const n = matrix.length;
    expect(hasFinder(matrix, 0, 0)).toBe(true);
    expect(hasFinder(matrix, n - 7, 0)).toBe(true);
    expect(hasFinder(matrix, 0, n - 7)).toBe(true);
    for (let i = 8; i < n - 8; i++) {
      expect(matrix[6]![i]).toBe(i % 2 === 0);
      expect(matrix[i]![6]).toBe(i % 2 === 0);
    }
  });

  // These matrices were decoded back to their text by jsQR (1.4.0) when the encoder was written,
  // with texts up to version 26 and UTF-8 bytes: the fingerprints keep them from drifting.
  it("draws the same modules as the codes a reader decoded", () => {
    expect(fingerprint(encodeQr(URI))).toBe("16182a6a685079eb0a98449179221af30cf014f14fa7972543d825fff51039e6");
    expect(fingerprint(encodeQr("hello world"))).toBe("dacd0c28a982027781bf2a5cbc27015edec43aae516ee026250ad033bac0214a");
  });

  it("refuses a text past version 40", () => {
    expect(() => encodeQr("x".repeat(2400))).toThrow("Text too long");
  });

  it("is one SVG path of unit squares inside a quiet zone of 4 modules", () => {
    const matrix = encodeQr("hello world");
    const { path, size } = qrSvgPath(matrix);
    expect(size).toBe(29);
    const dark = matrix.flat().filter(Boolean).length;
    expect(path.match(/M/g)).toHaveLength(dark);
    expect(path.startsWith("M4 4h1v1h-1z")).toBe(true);
  });
});
