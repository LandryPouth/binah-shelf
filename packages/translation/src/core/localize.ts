import { baseLanguage, memoryKey, normalise, nothingToTranslate } from "./normalise.js";
import type { Clock, Logger, MemoryEntry, TranslationProvider, TranslationStore } from "./ports.js";
import type { Localized, LocalizeEntry, TranslationStatus } from "./types.js";

/** Bumped when the way a text is keyed or sent changes: every older memory entry is then missed. */
export const SCHEMA_VERSION = 1;

/** The longest a page waits for the provider (story 12-04): past it, the original shows. */
export const DEFAULT_TIMEOUT_MS = 4_000;

/** The most texts one provider call carries (DeepL refuses more than 50 a request). */
export const MAX_TEXTS_PER_CALL = 50;

export type LocalizeDeps = {
  /** null: no provider configured (no key) — every field is its original, `not-configured`. */
  provider: TranslationProvider | null;
  store: TranslationStore;
  timeoutMs?: number;
  clock?: Clock;
  logger?: Logger;
  /**
   * Read the memory only (story 12-06, a list of shops): a text it does not hold is shown as
   * written, `original`, and the provider is never called, so a list never waits on it nor pays.
   */
  cacheOnly?: boolean;
};

/** A field as written: nothing translated, `status` says why. */
function asWritten(entry: LocalizeEntry, status: TranslationStatus, sourceLang = entry.sourceLang): Localized {
  return { value: entry.text, original: entry.text, sourceLang, lang: sourceLang, status };
}

/** The translation of `entry` into `target`. */
function translated(entry: LocalizeEntry, text: string, target: string, sourceLang: string, status: "translated" | "cached"): Localized {
  return { value: text, original: entry.text, sourceLang, lang: target, status };
}

/** A pending text, sent once however many fields carry it. */
type Pending = { key: string; text: string; sourceLang: string | null; indexes: number[] };

/** Rejects after `ms`, aborting `controller` (the provider stops waiting). */
function deadline(ms: number, controller: AbortController): { promise: Promise<never>; clear: () => void } {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const promise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const error = new Error(`translation timed out after ${ms} ms`);
      error.name = "TranslationTimeoutError";
      controller.abort(error);
      reject(error);
    }, ms);
  });
  return { promise, clear: () => clearTimeout(timer) };
}

/**
 * `entries` in the language `target` (story 12-04), in their order. Nothing is sent for a text
 * with no letter, one already in `target`, or when no provider is configured. Each distinct text
 * is read from the memory first, and only the missing ones are sent, once each, per source
 * language. A provider that fails or runs past `timeoutMs` leaves those fields as written
 * (`failed`): this never throws. Logs carry hashes, languages, lengths and statuses, never a text.
 */
export async function localize(entries: LocalizeEntry[], target: string, deps: LocalizeDeps): Promise<Localized[]> {
  const targetLang = baseLanguage(target);
  const out: (Localized | undefined)[] = Array.from({ length: entries.length });
  const { provider, store } = deps;
  const logger = deps.logger;
  const clock = deps.clock ?? { now: () => Date.now() };
  const timeoutMs = deps.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  const pending = new Map<string, Pending>();
  entries.forEach((entry, index) => {
    const source = entry.sourceLang ? baseLanguage(entry.sourceLang) : null;
    const text = normalise(entry.text);
    if (text === "" || nothingToTranslate(text)) return void (out[index] = asWritten(entry, "skipped", source));
    if (source === targetLang) return void (out[index] = asWritten(entry, "same-language", source));
    if (!provider) return void (out[index] = asWritten(entry, "not-configured", source));
    const key = memoryKey({ text, sourceLang: source, targetLang, provider: provider.name, optionsFingerprint: provider.optionsFingerprint, schemaVersion: SCHEMA_VERSION });
    const known = pending.get(key);
    if (known) known.indexes.push(index);
    else pending.set(key, { key, text, sourceLang: source, indexes: [index] });
  });
  if (!provider || pending.size === 0) return out as Localized[];

  // The memory first: a text translated before is never sent again.
  let kept = new Map<string, MemoryEntry>();
  try {
    kept = await store.getMany([...pending.keys()]);
  } catch (error) {
    logger?.warn("translation memory unreadable", { error: errorName(error), keys: pending.size });
  }
  const missing: Pending[] = [];
  for (const item of pending.values()) {
    const entry = kept.get(item.key);
    if (!entry && deps.cacheOnly) {
      for (const index of item.indexes) out[index] = asWritten(entries[index]!, "original", item.sourceLang);
      continue;
    }
    if (!entry) {
      missing.push(item);
      continue;
    }
    for (const index of item.indexes) out[index] = fromProvider(entries[index]!, entry.text, entry.detectedSourceLang, targetLang, "cached");
  }

  // The rest, one call per source language (a call has one source, or none: detected).
  const bySource = new Map<string | null, Pending[]>();
  for (const item of missing) bySource.set(item.sourceLang, [...(bySource.get(item.sourceLang) ?? []), item]);
  // DeepL takes at most 50 texts a request: a longer list goes in several calls.
  const calls: Array<[string | null, Pending[]]> = [];
  for (const [sourceLang, items] of bySource)
    for (let start = 0; start < items.length; start += MAX_TEXTS_PER_CALL) calls.push([sourceLang, items.slice(start, start + MAX_TEXTS_PER_CALL)]);
  await Promise.all(
    calls.map(async ([sourceLang, items]) => {
      const started = clock.now();
      const controller = new AbortController();
      const timer = deadline(timeoutMs, controller);
      try {
        const results = await Promise.race([
          provider.translate(items.map((item) => item.text), { sourceLang, targetLang, signal: controller.signal }),
          timer.promise,
        ]);
        if (results.length !== items.length) throw new Error(`provider answered ${results.length} texts for ${items.length}`);
        const fresh: MemoryEntry[] = items.map((item, i) => ({
          key: item.key,
          targetLang,
          text: results[i]!.text,
          detectedSourceLang: baseLanguage(results[i]!.detectedSourceLang),
          provider: provider.name,
          billedCharacters: results[i]!.billedCharacters,
        }));
        items.forEach((item, i) => {
          for (const index of item.indexes) out[index] = fromProvider(entries[index]!, fresh[i]!.text, fresh[i]!.detectedSourceLang, targetLang, "translated");
        });
        try {
          await store.putMany(fresh);
        } catch (error) {
          logger?.warn("translation memory not written", { error: errorName(error), keys: fresh.length });
        }
      } catch (error) {
        const latencyMs = clock.now() - started;
        for (const item of items) {
          logger?.warn("translation failed", {
            hash: item.key.slice(0, 16),
            sourceLang: item.sourceLang ?? "auto",
            targetLang,
            length: item.text.length,
            status: "failed",
            latencyMs,
            error: errorName(error),
          });
          for (const index of item.indexes) out[index] = asWritten(entries[index]!, "failed", item.sourceLang);
        }
      } finally {
        timer.clear();
      }
    }),
  );
  return out as Localized[];
}

/**
 * A provider's (or the memory's) answer for `entry`: its translation, unless the provider read
 * the text as already in `target` (a field of unknown language written in the reader's): then
 * as written, `same-language`, its detected language now known.
 */
function fromProvider(entry: LocalizeEntry, text: string, detected: string, target: string, status: "translated" | "cached"): Localized {
  const source = entry.sourceLang ? baseLanguage(entry.sourceLang) : baseLanguage(detected) || null;
  if (source === target) return asWritten(entry, "same-language", source);
  return translated(entry, text, target, source ?? detected, status);
}

/** An error's class name, never its message (a provider's message may quote the text). */
function errorName(error: unknown): string {
  return error instanceof Error ? error.name : typeof error;
}
