import { describe, expect, it } from "vitest";
import { requestBytes, splitIntoBatches } from "./batches.js";

const texts = (n: number, size: number) => Array.from({ length: n }, (_, i) => `${i}`.padEnd(size, "é"));

describe("splitIntoBatches (story 12-05, R3)", () => {
  it("keeps every batch under the byte limit and at most 50 texts", () => {
    const items = texts(300, 1500);
    const batches = splitIntoBatches(items, (t) => t, { maxBytes: 100 * 1024, maxTexts: 50 });
    expect(batches.flat()).toEqual(items);
    for (const batch of batches) {
      expect(batch.length).toBeLessThanOrEqual(50);
      expect(requestBytes(batch)).toBeLessThanOrEqual(100 * 1024);
    }
    // 1 500 « é » ≈ 3 KB each: the byte limit, not the count, cuts these batches.
    expect(batches.length).toBeGreaterThan(300 / 50);
  });

  it("counts bytes, not characters: accented text fills a batch sooner", () => {
    const ascii = splitIntoBatches(texts(40, 3000).map((t) => t.replace(/é/g, "e")), (t) => t, { maxBytes: 64 * 1024, maxTexts: 50 });
    const accented = splitIntoBatches(texts(40, 3000), (t) => t, { maxBytes: 64 * 1024, maxTexts: 50 });
    expect(accented.length).toBeGreaterThan(ascii.length);
  });

  it("short texts are cut by the count", () => {
    expect(splitIntoBatches(texts(120, 10), (t) => t, { maxBytes: 100 * 1024, maxTexts: 50 }).map((b) => b.length)).toEqual([50, 50, 20]);
  });

  it("a text too big for any request is left out (the caller shows it as written)", () => {
    const huge = "a".repeat(200 * 1024);
    const batches = splitIntoBatches(["court", huge, "autre"], (t) => t, { maxBytes: 100 * 1024, maxTexts: 50 });
    expect(batches).toEqual([["court", "autre"]]);
  });
});
