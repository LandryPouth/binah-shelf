import { DEFAULT_MAX_REQUEST_BYTES, splitIntoBatches } from "./batches.js";
import { type Budget, type PendingCosts, type PlannedCost, type UsageToday, utcDay, withinBudget } from "./budgets.js";
import { type Circuit, failureKind } from "./circuit.js";
import { baseLanguage, memoryKey, normalise, nothingToTranslate } from "./normalise.js";
import type { Clock, Logger, MemoryEntry, TranslationProvider, TranslationStore, UsageLedger, UsageRow } from "./ports.js";
import { PROTECTED_TAG, onlyProtected, protect, restore } from "./protect.js";
import type { Localized, LocalizeEntry, TranslationStatus } from "./types.js";

/**
 * Bumped when the way a text is keyed or sent changes: every older memory entry is then missed.
 * 2 (story 12-05): texts go as XML with their phones, emails, links and amounts as ignored tags.
 */
export const SCHEMA_VERSION = 2;

/** The longest a page waits for the provider (story 12-04): past it, the original shows. */
export const DEFAULT_TIMEOUT_MS = 4_000;

/** The most texts one provider call carries (DeepL refuses more than 50 a request). */
export const MAX_TEXTS_PER_CALL = 50;

/** The author of a text no caller named: still counted, under one shared budget. */
export const UNKNOWN_AUTHOR = "unknown";

/**
 * What a text being translated right now will give (story 12-05, R2): the memory entry, or why
 * there is none. Shared by every read of the same key on this instance.
 */
export type InFlightResult = { entry: MemoryEntry } | { status: "failed" | "skipped" };

/** How long a text whose tags came back broken is not sent again (it would most likely break again). */
export const FAILED_RESTORE_PAUSE_MS = 10 * 60_000;

/** Texts whose tags the provider broke, by memory key → until when they are not sent (per instance). */
export type FailedRestores = Map<string, number>;

/** The texts being translated on this instance, by memory key: a second read waits for the first call. */
export type InFlight = Map<string, Promise<InFlightResult>>;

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
  /** The owner's switch (story 12-05, R7): false → every field as written, `disabled`, no call. Absent: on. */
  enabled?: () => Promise<boolean>;
  /** The instance's circuit (R4): open → no call, `skipped`. */
  circuit?: Circuit;
  /** The instance's texts in flight (R2): one call per key however many reads ask for it. */
  inflight?: InFlight;
  /** The instance's texts whose tags came back broken: not paid for again before their pause ends. */
  failedRestores?: FailedRestores;
  /** The register (R6), read for the budgets (R5) and written after each call. */
  usage?: UsageLedger;
  budget?: Budget;
  /** The instance's characters sent and not yet in the register: counted by the budgets (R5). */
  reserved?: PendingCosts;
  /** The byte limit of one request (R3, default 100 KiB). */
  maxRequestBytes?: number;
  /**
   * The host's screen (review round 2 of 12-05): true when a text holds a contact detail in any
   * form the host knows. Such a text is never sent, masked or not: `skipped`, nothing billed.
   */
  screen?: (text: string) => boolean;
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
type Pending = { key: string; text: string; sourceLang: string | null; author: string; indexes: number[] };

/** A pending text ready to send: its masked form and the pieces its tags stand for. */
type Prepared = Pending & { masked: string; table: string[] };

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
 * `entries` in the language `target` (stories 12-04, 12-05), in their order. Nothing is sent
 * for a text with no letter, one already in `target`, when no provider is configured, or when
 * the owner switched translation off. Each distinct text is read from the memory first; a text
 * another read of this instance is already translating waits for that call. The rest is masked
 * (phones, emails, links, amounts never leave), checked against today's budgets and the
 * circuit, sent in batches under the request limits, restored, kept in the memory batch by
 * batch, and its billed characters written to the register. Whatever fails leaves the field as
 * written with an honest status: this never throws. Logs carry hashes, languages, lengths,
 * authors and statuses, never a text.
 */
export async function localize(entries: LocalizeEntry[], target: string, deps: LocalizeDeps): Promise<Localized[]> {
  const targetLang = baseLanguage(target);
  const out: (Localized | undefined)[] = Array.from({ length: entries.length });
  const { provider, store, logger } = deps;
  const clock = deps.clock ?? { now: () => Date.now() };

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
    else pending.set(key, { key, text, sourceLang: source, author: entry.author ?? UNKNOWN_AUTHOR, indexes: [index] });
  });
  if (!provider || pending.size === 0) return out as Localized[];

  /** Every field of `item` as written, `status`. */
  const leave = (item: Pending, status: TranslationStatus) => {
    for (const index of item.indexes) out[index] = asWritten(entries[index]!, status, item.sourceLang);
  };
  /** Every field of `item` from `entry` (a memory entry, or one just made). */
  const fill = (item: Pending, entry: MemoryEntry, status: "translated" | "cached") => {
    for (const index of item.indexes) out[index] = fromProvider(entries[index]!, entry.text, entry.detectedSourceLang, targetLang, status);
  };

  // The owner's switch: off, nothing is read nor sent. Unreadable: off (a bill is worse than French).
  if (deps.enabled && !(await isEnabled(deps.enabled, logger))) {
    for (const item of pending.values()) leave(item, "disabled");
    return out as Localized[];
  }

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
    if (entry) fill(item, entry, "cached");
    // A list of shops (12-06) reads the memory only: a text it does not hold stays as written.
    else if (deps.cacheOnly) leave(item, "original");
    else missing.push(item);
  }
  if (missing.length === 0) return out as Localized[];

  // A text this instance is already translating: wait for that call. The others are claimed
  // now, before any await, so a read arriving meanwhile waits for this one.
  const inflight = deps.inflight;
  const joined: Array<[Pending, Promise<InFlightResult>]> = [];
  const owned: Pending[] = [];
  const settle = new Map<string, (result: InFlightResult) => void>();
  const claims = new Map<string, Promise<InFlightResult>>();
  /** The items whose cost this read reserved (R5) and has not released yet. */
  const reservedItems = new Set<Prepared>();
  for (const item of missing) {
    const running = inflight?.get(item.key);
    if (running) {
      joined.push([item, running]);
      continue;
    }
    owned.push(item);
    if (inflight) {
      const promise = new Promise<InFlightResult>((resolve) => settle.set(item.key, resolve));
      inflight.set(item.key, promise);
      claims.set(item.key, promise);
    }
  }
  /**
   * Answers the reads waiting on `item`. The claim itself stays until this read is done (the
   * memory written): a read arriving in between finds the answer here instead of paying again.
   */
  const finish = (item: Pending, result: InFlightResult) => {
    const resolve = settle.get(item.key);
    if (!resolve) return;
    settle.delete(item.key);
    resolve(result);
  };

  try {
    await translateOwned(await notWrittenMeanwhile(owned));
  } finally {
    // Whatever happened, no read stays waiting on a call that will not come.
    for (const item of owned) finish(item, { status: "failed" });
    for (const [key, promise] of claims) if (inflight?.get(key) === promise) inflight.delete(key);
  }
  for (const [item, running] of joined) {
    const result = await running;
    if ("entry" in result) fill(item, result.entry, "translated");
    else leave(item, result.status);
  }
  return out as Localized[];

  /**
   * The owned texts still missing from the memory, read again now that they are claimed: a read
   * whose first lookup began before another read wrote the text, and ended after that read let
   * its claim go, finds it here instead of paying again. Unreadable: all still missing.
   */
  async function notWrittenMeanwhile(items: Pending[]): Promise<Pending[]> {
    if (!inflight || items.length === 0) return items;
    let late = new Map<string, MemoryEntry>();
    try {
      late = await store.getMany(items.map((item) => item.key));
    } catch (error) {
      logger?.warn("translation memory unreadable", { error: errorName(error), keys: items.length });
    }
    return items.filter((item) => {
      const entry = late.get(item.key);
      if (!entry) return true;
      fill(item, entry, "cached");
      finish(item, { entry });
      return false;
    });
  }

  function release(items: Prepared[]): void {
    const mine = items.filter((item) => reservedItems.delete(item));
    if (mine.length > 0) deps.reserved?.release(mine.map(costOf));
  }

  async function translateOwned(items: Pending[]): Promise<void> {
    if (items.length === 0 || !provider) return;
    const skip = (item: Pending, status: "skipped" | "failed") => {
      leave(item, status);
      finish(item, { status });
    };

    // Masked: what leaves the server holds no phone, email, link or amount.
    let ready: Prepared[] = [];
    for (const item of items) {
      const pausedUntil = deps.failedRestores?.get(item.key);
      if (pausedUntil !== undefined && pausedUntil > clock.now()) {
        skip(item, "failed");
        continue;
      }
      deps.failedRestores?.delete(item.key);
      if (deps.screen && screened(deps.screen, item.text)) {
        logger?.warn("translation withheld: contact detail", { hash: item.key.slice(0, 16), author: item.author, length: item.text.length, status: "skipped" });
        skip(item, "skipped");
        continue;
      }
      const { masked, table } = protect(item.text);
      if (onlyProtected(masked)) skip(item, "skipped");
      else ready.push({ ...item, masked, table });
    }

    // Today's budgets: an author or the app past its ceiling is not sent. What this instance has
    // in flight counts too, and what passes is reserved at once (no await in between).
    if (deps.usage && deps.budget && ready.length > 0) {
      const read = await usageToday(deps.usage, utcDay(clock.now()), ready, logger);
      const today = read && deps.reserved ? deps.reserved.addTo(read) : read;
      const allowed = today ? withinBudget(ready.map(costOf), today, deps.budget) : ready.map(() => false);
      const over = ready.filter((_, i) => !allowed[i]);
      for (const item of over) {
        logger?.warn("translation over budget", { hash: item.key.slice(0, 16), author: item.author, length: item.masked.length, status: "skipped" });
        skip(item, "skipped");
      }
      ready = ready.filter((_, i) => allowed[i]);
      if (deps.reserved) {
        deps.reserved.reserve(ready.map(costOf));
        for (const item of ready) reservedItems.add(item);
      }
    }

    try {
      await sendAll(ready, skip);
    } finally {
      // Sent or not, nothing stays reserved once this read is done.
      release([...reservedItems]);
    }
  }

  async function sendAll(ready: Prepared[], skip: (item: Pending, status: "skipped" | "failed") => void): Promise<void> {
    // The circuit: after a quota error or a burst of failures, nothing is sent for a while.
    if (deps.circuit && ready.length > 0 && !deps.circuit.allows(clock.now())) {
      logger?.warn("translation circuit open", { texts: ready.length, status: "skipped" });
      for (const item of ready) skip(item, "skipped");
      return;
    }

    // One call per source language and batch, each under DeepL's limits.
    const bySource = new Map<string | null, Prepared[]>();
    for (const item of ready) bySource.set(item.sourceLang, [...(bySource.get(item.sourceLang) ?? []), item]);
    const calls: Array<[string | null, Prepared[]]> = [];
    for (const [sourceLang, group] of bySource) {
      const batches = splitIntoBatches(group, (p) => p.masked, { maxBytes: deps.maxRequestBytes ?? DEFAULT_MAX_REQUEST_BYTES, maxTexts: MAX_TEXTS_PER_CALL });
      const batched = new Set(batches.flat());
      for (const item of group) if (!batched.has(item)) skip(item, "skipped");
      for (const batch of batches) calls.push([sourceLang, batch]);
    }
    await Promise.all(calls.map(([sourceLang, batch]) => send(sourceLang, batch, skip)));
  }

  async function send(sourceLang: string | null, batch: Prepared[], skip: (item: Pending, status: "skipped" | "failed") => void): Promise<void> {
    if (!provider) return;
    const started = clock.now();
    const controller = new AbortController();
    const timer = deadline(deps.timeoutMs ?? DEFAULT_TIMEOUT_MS, controller);
    try {
      const results = await Promise.race([
        provider.translate(
          batch.map((item) => item.masked),
          { sourceLang, targetLang, signal: controller.signal, protectedTag: PROTECTED_TAG },
        ),
        timer.promise,
      ]);
      if (results.length !== batch.length)
        throw Object.assign(new Error(`provider answered ${results.length} texts for ${batch.length}`), { name: "TranslationCountMismatchError" });
      deps.circuit?.onSuccess();
      const fresh: MemoryEntry[] = [];
      batch.forEach((item, i) => {
        const result = results[i]!;
        const text = restore(result.text, item.table);
        if (text === null) {
          logger?.warn("translation restore failed", { hash: item.key.slice(0, 16), targetLang, length: item.text.length, status: "failed" });
          pauseAfterFailedRestore(deps.failedRestores, item.key, clock.now());
          return skip(item, "failed");
        }
        // A translation can word a contact the original did not (« chez gmail » → « at gmail »):
        // screened again, never shown nor kept, paused like a failed restore (it was billed).
        if (deps.screen && screened(deps.screen, text)) {
          logger?.warn("translation withheld after translation: contact detail", { hash: item.key.slice(0, 16), targetLang, length: item.text.length, status: "failed" });
          pauseAfterFailedRestore(deps.failedRestores, item.key, clock.now());
          return skip(item, "failed");
        }
        const entry: MemoryEntry = { key: item.key, targetLang, text, detectedSourceLang: baseLanguage(result.detectedSourceLang), provider: provider.name, billedCharacters: result.billedCharacters };
        fresh.push(entry);
        fill(item, entry, "translated");
        finish(item, { entry });
      });
      // Kept batch by batch: a later batch failing never loses one already paid.
      try {
        await store.putMany(fresh);
      } catch (error) {
        logger?.warn("translation memory not written", { error: errorName(error), keys: fresh.length });
      }
      await register(batch, results.map((r) => r.billedCharacters), false);
      release(batch);
    } catch (error) {
      const latencyMs = clock.now() - started;
      deps.circuit?.onFailure(failureKind(error), clock.now());
      for (const item of batch) {
        logger?.warn("translation failed", {
          hash: item.key.slice(0, 16),
          sourceLang: item.sourceLang ?? "auto",
          targetLang,
          length: item.text.length,
          status: "failed",
          latencyMs,
          error: errorName(error),
        });
        skip(item, "failed");
      }
      // A call cut short (our deadline, a lost connection) may still be billed: counted as sent.
      await register(batch, batch.map((item) => (billingUnknown(error) ? costOf(item).characters : 0)), true);
      release(batch);
    } finally {
      timer.clear();
    }
  }

  /** The register's lines for one call: each author's billed characters, one call, failed or not. */
  async function register(batch: Prepared[], billed: number[], failed: boolean): Promise<void> {
    if (!deps.usage || !provider) return;
    const byAuthor = new Map<string, number>();
    batch.forEach((item, i) => byAuthor.set(item.author, (byAuthor.get(item.author) ?? 0) + (billed[i] ?? 0)));
    const day = utcDay(clock.now());
    const rows: UsageRow[] = [...byAuthor].map(([author, billedCharacters]) => ({
      day,
      author,
      provider: provider.name,
      billedCharacters,
      calls: 1,
      failures: failed ? 1 : 0,
    }));
    try {
      await deps.usage.record(rows);
    } catch (error) {
      logger?.warn("translation usage not written", { error: errorName(error), rows: rows.length });
    }
  }
}

async function isEnabled(enabled: () => Promise<boolean>, logger: Logger | undefined): Promise<boolean> {
  try {
    return await enabled();
  } catch (error) {
    logger?.warn("translation switch unreadable: treated as off", { error: errorName(error) });
    return false;
  }
}

/** Today's usage of the authors of `items`; null when the register cannot be read (nothing is sent then). */
async function usageToday(usage: UsageLedger, day: string, items: Pending[], logger: Logger | undefined): Promise<UsageToday | null> {
  try {
    return await usage.today(day, [...new Set(items.map((item) => item.author))]);
  } catch (error) {
    logger?.warn("translation usage unreadable: nothing sent", { error: errorName(error) });
    return null;
  }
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

/** Bounded: past this many, the oldest pause is dropped (the text is then simply tried again). */
const MAX_FAILED_RESTORES = 10_000;

function pauseAfterFailedRestore(failed: FailedRestores | undefined, key: string, now: number): void {
  if (!failed) return;
  failed.delete(key);
  failed.set(key, now + FAILED_RESTORE_PAUSE_MS);
  if (failed.size > MAX_FAILED_RESTORES) failed.delete(failed.keys().next().value!);
}

/** What sending `item` costs, as the budgets count it: its masked characters. */
function costOf(item: Prepared): PlannedCost {
  return { author: item.author, characters: characterCount(item.masked) };
}

/** Whether a failed call may still have been billed: our deadline fired, the request was cut, or the answer was short. */
function billingUnknown(error: unknown): boolean {
  // A provider that answered the wrong number of texts did answer: it may have billed them.
  if (error instanceof Error && (error.name === "TranslationTimeoutError" || error.name === "TranslationCountMismatchError")) return true;
  const kind = typeof error === "object" && error !== null && "kind" in error ? (error as { kind: unknown }).kind : null;
  return kind === "aborted" || kind === "connection";
}

/** Whether the host's screen flags `text`; a screen that throws flags it (never sent unchecked). */
function screened(screen: (text: string) => boolean, text: string): boolean {
  try {
    return screen(text);
  } catch {
    return true;
  }
}

/** The characters DeepL bills: code points (an emoji is one, not two UTF-16 units). */
export function characterCount(text: string): number {
  let count = 0;
  for (const _ of text) count += 1;
  return count;
}

/** An error's class name, never its message (a provider's message may quote the text). */
function errorName(error: unknown): string {
  return error instanceof Error ? error.name : typeof error;
}
