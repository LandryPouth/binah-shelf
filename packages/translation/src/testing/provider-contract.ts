import { describe, expect, it } from "vitest";
import type { TranslationProvider } from "../core/ports.js";

/**
 * What every provider must do (story 12-04), run against each adapter a test can build without a
 * network: one answer per text, in order; a detected language; billed characters; a name and a
 * fingerprint for the memory key.
 */
export function providerContract(name: string, build: () => TranslationProvider): void {
  describe(`${name} provider contract`, () => {
    it("answers one result per text, in order, with a detected language and billed characters", async () => {
      const provider = build();
      const results = await provider.translate(["Bon état", "Notes au crayon"], { sourceLang: "fr", targetLang: "en" });
      expect(results).toHaveLength(2);
      for (const result of results) {
        expect(typeof result.text).toBe("string");
        expect(result.detectedSourceLang).toMatch(/^[a-z]{2}/);
        expect(result.billedCharacters).toBeGreaterThanOrEqual(0);
      }
      expect(results[0]!.text).not.toBe(results[1]!.text);
    });

    it("detects the language of a text sent without one", async () => {
      const [result] = await build().translate(["Notes au crayon"], { sourceLang: null, targetLang: "en" });
      expect(result!.detectedSourceLang).toBe("fr");
    });

    it("has a name and a fingerprint for the memory key", () => {
      const provider = build();
      expect(provider.name).not.toBe("");
      expect(provider.optionsFingerprint).not.toBe("");
    });
  });
}
