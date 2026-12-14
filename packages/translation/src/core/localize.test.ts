import { afterEach, describe, expect, it, vi } from "vitest";
import { FakeTranslationProvider } from "../testing/fake.provider.js";
import { InMemoryStore } from "../testing/memory-store.js";
import { providerContract } from "../testing/provider-contract.js";
import { DEFAULT_TIMEOUT_MS, localize, MAX_TEXTS_PER_CALL } from "./localize.js";
import { memoryKey, normalise } from "./normalise.js";
import type { Logger } from "./ports.js";

const NOTES = "Notes au crayon sur les premières pages";

function setup(options: ConstructorParameters<typeof FakeTranslationProvider>[0] = {}) {
  const provider = new FakeTranslationProvider(options);
  const store = new InMemoryStore();
  const warnings: { message: string; meta?: Record<string, unknown> }[] = [];
  const logger: Logger = { warn: (message, meta) => warnings.push({ message, meta }) };
  return { provider, store, warnings, deps: { provider, store, logger } };
}

providerContract("fake", () => new FakeTranslationProvider());

describe("memoryKey", () => {
  const parts = { text: NOTES, sourceLang: "fr", targetLang: "en", provider: "deepl", optionsFingerprint: "a", schemaVersion: 1 };

  it("is a stable sha256 hex of the normalised text", () => {
    expect(memoryKey(parts)).toMatch(/^[0-9a-f]{64}$/);
    expect(memoryKey(parts)).toBe(memoryKey({ ...parts, text: `  ${NOTES}  \r\n` }));
  });

  it("changes with every option that shapes a translation", () => {
    const base = memoryKey(parts);
    for (const change of [
      { text: `${NOTES}.` },
      { sourceLang: null },
      { targetLang: "fr" },
      { provider: "fake" },
      { optionsFingerprint: "b" },
      { schemaVersion: 2 },
    ]) {
      expect(memoryKey({ ...parts, ...change })).not.toBe(base);
    }
  });

  it("normalise keeps line breaks and trims each line's end", () => {
    expect(normalise("  Bon état \r\nCoins usés\t\n")).toBe("Bon état\nCoins usés");
  });
});

describe("localize", () => {
  afterEach(() => vi.useRealTimers());

  it("translates a French text for an English reader, and keeps the original", async () => {
    const { deps, provider } = setup();
    const [field] = await localize([{ text: NOTES, sourceLang: "fr" }], "en", deps);
    expect(field).toEqual({ value: `[en] ${NOTES}`, original: NOTES, sourceLang: "fr", lang: "en", status: "translated" });
    expect(provider.calls).toHaveLength(1);
  });

  it("reads a second time from the memory: the provider is not called again", async () => {
    const { deps, provider } = setup();
    await localize([{ text: NOTES, sourceLang: "fr" }], "en", deps);
    const [field] = await localize([{ text: NOTES, sourceLang: "fr" }], "en", deps);
    expect(field).toMatchObject({ value: `[en] ${NOTES}`, status: "cached", lang: "en" });
    expect(provider.calls).toHaveLength(1);
  });

  it("never sends a text already in the reader's language", async () => {
    const { deps, provider } = setup();
    const [field] = await localize([{ text: NOTES, sourceLang: "fr" }], "fr", deps);
    expect(field).toEqual({ value: NOTES, original: NOTES, sourceLang: "fr", lang: "fr", status: "same-language" });
    expect(provider.calls).toHaveLength(0);
  });

  it("compares base languages: fr-CM is French", async () => {
    const { deps, provider } = setup();
    const [field] = await localize([{ text: NOTES, sourceLang: "fr-CM" }], "fr", deps);
    expect(field!.status).toBe("same-language");
    expect(provider.calls).toHaveLength(0);
  });

  it("without a provider, every field is its original, not-configured", async () => {
    const { store } = setup();
    const [field] = await localize([{ text: NOTES, sourceLang: "fr" }], "en", { provider: null, store });
    expect(field).toEqual({ value: NOTES, original: NOTES, sourceLang: "fr", lang: "fr", status: "not-configured" });
    expect(store.reads).toBe(0);
  });

  it("never sends digits, emoji or an empty text", async () => {
    const { deps, provider } = setup();
    const fields = await localize(
      [
        { text: "  ", sourceLang: "fr" },
        { text: "12 / 2024 — 3", sourceLang: "fr" },
        { text: "📚✨", sourceLang: null },
      ],
      "en",
      deps,
    );
    expect(fields.map((f) => f.status)).toEqual(["skipped", "skipped", "skipped"]);
    expect(fields.map((f) => f.value)).toEqual(["  ", "12 / 2024 — 3", "📚✨"]);
    expect(provider.calls).toHaveLength(0);
  });

  it("sends two fields with the same text once, and keeps one memory entry", async () => {
    const { deps, provider, store } = setup();
    const fields = await localize(
      [
        { text: NOTES, sourceLang: "fr" },
        { text: `${NOTES}  `, sourceLang: "fr" },
      ],
      "en",
      deps,
    );
    expect(fields.map((f) => f.status)).toEqual(["translated", "translated"]);
    expect(fields[1]!.original).toBe(`${NOTES}  `);
    expect(provider.textsSent).toBe(1);
    expect(store.entries.size).toBe(1);
  });

  it("sends more than 50 new texts in calls of 50 at most, and keeps their order", async () => {
    const { deps, provider } = setup();
    const texts = Array.from({ length: MAX_TEXTS_PER_CALL * 2 + 1 }, (_, i) => `Note ${i} sur l'état`);
    const fields = await localize(texts.map((text) => ({ text, sourceLang: "fr" })), "en", deps);
    expect(provider.calls.map((call) => call.texts.length)).toEqual([MAX_TEXTS_PER_CALL, MAX_TEXTS_PER_CALL, 1]);
    expect(fields.map((f) => f.value)).toEqual(texts.map((text) => `[en] ${text}`));
  });

  it("sends a text of unknown language as auto, and keeps the detected language", async () => {
    const { deps, provider, store } = setup({ detectedSourceLang: "fr" });
    const [field] = await localize([{ text: NOTES, sourceLang: null }], "en", deps);
    expect(provider.calls[0]!.request.sourceLang).toBeNull();
    expect(field).toMatchObject({ status: "translated", sourceLang: "fr", lang: "en" });
    expect([...store.entries.values()][0]!.detectedSourceLang).toBe("fr");
  });

  it("an unknown-language text the provider reads as the reader's language shows as written", async () => {
    const { deps } = setup({ detectedSourceLang: "en" });
    const [field] = await localize([{ text: "Light pencil notes", sourceLang: null }], "en", deps);
    expect(field).toMatchObject({ value: "Light pencil notes", status: "same-language", sourceLang: "en", lang: "en" });
  });

  it("a provider error leaves the original, failed, and logs no text", async () => {
    const { deps, warnings } = setup({ failWith: new Error(`DeepL refused « ${NOTES} »`) });
    const [field] = await localize([{ text: NOTES, sourceLang: "fr" }], "en", deps);
    expect(field).toEqual({ value: NOTES, original: NOTES, sourceLang: "fr", lang: "fr", status: "failed" });
    expect(warnings).toHaveLength(1);
    expect(JSON.stringify(warnings)).not.toContain("crayon");
    expect(warnings[0]!.meta).toMatchObject({ sourceLang: "fr", targetLang: "en", length: NOTES.length, status: "failed", error: "Error" });
    expect(warnings[0]!.meta!.hash).toMatch(/^[0-9a-f]{16}$/);
  });

  it("timeout falls back to original failed: past 4 s the page gets the original, the call is aborted", async () => {
    vi.useFakeTimers();
    const { deps, provider, warnings } = setup({ latencyMs: 60_000 });
    const pending = localize([{ text: NOTES, sourceLang: "fr" }], "en", deps);
    await vi.advanceTimersByTimeAsync(DEFAULT_TIMEOUT_MS);
    const [field] = await pending;
    expect(field).toMatchObject({ value: NOTES, status: "failed" });
    expect(warnings[0]!.meta).toMatchObject({ error: "TranslationTimeoutError", latencyMs: DEFAULT_TIMEOUT_MS });
    expect(JSON.stringify(warnings)).not.toContain("crayon");
    expect(provider.calls).toHaveLength(1);
  });

  it("a failure is not remembered: the next read tries again", async () => {
    const { deps, provider, store } = setup({ failWith: new Error("down") });
    await localize([{ text: NOTES, sourceLang: "fr" }], "en", deps);
    expect(store.entries.size).toBe(0);
    provider.configure({ failWith: null });
    const [field] = await localize([{ text: NOTES, sourceLang: "fr" }], "en", deps);
    expect(field!.status).toBe("translated");
  });

  it("an unreadable memory still translates, and says so without a text", async () => {
    const { deps, store, warnings } = setup();
    store.failReads = true;
    const [field] = await localize([{ text: NOTES, sourceLang: "fr" }], "en", deps);
    expect(field!.status).toBe("translated");
    expect(warnings[0]!.message).toBe("translation memory unreadable");
  });

  it("keeps the order of the fields across statuses", async () => {
    const { deps } = setup();
    const fields = await localize(
      [
        { text: "Coins usés", sourceLang: "fr" },
        { text: "Already English", sourceLang: "en" },
        { text: "42", sourceLang: "fr" },
      ],
      "en",
      deps,
    );
    expect(fields.map((f) => [f.value, f.status])).toEqual([
      ["[en] Coins usés", "translated"],
      ["Already English", "same-language"],
      ["42", "skipped"],
    ]);
  });

  describe("cacheOnly (story 12-06: a list never waits on the provider)", () => {
    it("cacheOnly never calls provider: a miss is the original, status original, no label", async () => {
      const { deps, provider } = setup();
      const [field] = await localize([{ text: NOTES, sourceLang: "fr" }], "en", { ...deps, cacheOnly: true });
      expect(field).toEqual({ value: NOTES, original: NOTES, sourceLang: "fr", lang: "fr", status: "original" });
      expect(provider.calls).toHaveLength(0);
    });

    it("cacheOnly reads what the memory holds: a text translated before shows translated, cached", async () => {
      const { deps, provider } = setup();
      await localize([{ text: NOTES, sourceLang: "fr" }], "en", deps);
      const fields = await localize(
        [
          { text: NOTES, sourceLang: "fr" },
          { text: "Coins usés", sourceLang: "fr" },
          { text: "Already English", sourceLang: "en" },
        ],
        "en",
        { ...deps, cacheOnly: true },
      );
      expect(fields.map((f) => [f.value, f.status])).toEqual([
        [`[en] ${NOTES}`, "cached"],
        ["Coins usés", "original"],
        ["Already English", "same-language"],
      ]);
      expect(provider.calls).toHaveLength(1);
    });

    it("cacheOnly with an unreadable memory: originals, nothing sent", async () => {
      const { deps, provider, store } = setup();
      vi.spyOn(store, "getMany").mockRejectedValue(new Error("down"));
      const [field] = await localize([{ text: NOTES, sourceLang: "fr" }], "en", { ...deps, cacheOnly: true });
      expect(field).toMatchObject({ value: NOTES, status: "original" });
      expect(provider.calls).toHaveLength(0);
    });
  });
});
