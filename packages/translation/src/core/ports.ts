import type { UsageToday } from "./budgets.js";

/** What one call to a provider asks: the texts' language when known (else detected), the target, an optional context. */
export type TranslateRequest = {
  /** null or undefined: the provider detects the language of each text. */
  sourceLang?: string | null;
  targetLang: string;
  /** Extra text that helps the translation, never translated nor billed (DeepL's `context`). */
  context?: string;
  /** Aborted when the caller's time is up: the provider stops waiting. */
  signal?: AbortSignal;
  /**
   * Set (story 12-05): the texts are XML, escaped, and each `<tag id="n"/>` of this name stands
   * for a protected piece (a phone, an email, a link, an amount) the provider must leave as it is.
   */
  protectedTag?: string;
};

/** One text's answer, in the order of the texts sent. */
export type ProviderResult = {
  text: string;
  /** The language the provider read (lower case, base subtag: `fr`, `en`). */
  detectedSourceLang: string;
  billedCharacters: number;
};

/**
 * A machine translator (DeepL, or the deterministic fake of tests). `name` and
 * `optionsFingerprint` are part of every memory key: a change of either misses the memory
 * instead of serving a translation made another way.
 */
export interface TranslationProvider {
  readonly name: string;
  readonly optionsFingerprint: string;
  translate(texts: string[], request: TranslateRequest): Promise<ProviderResult[]>;
}

/** A translation kept in the memory, under its key (`memoryKey`). */
export type MemoryEntry = {
  key: string;
  targetLang: string;
  text: string;
  detectedSourceLang: string;
  provider: string;
  billedCharacters: number;
};

/** Where translations are kept (the API's `TranslationMemory` table): each text is sent once per target language. */
export interface TranslationStore {
  /** The entries found among `keys` (missing ones are absent from the map). */
  getMany(keys: string[]): Promise<Map<string, MemoryEntry>>;
  /** Keeps new entries; an entry whose key is already kept is left as it is. */
  putMany(entries: MemoryEntry[]): Promise<void>;
}

/** One line of the register (story 12-05, R6): a UTC day, an author, a provider, what was billed. Never a text. */
export type UsageRow = {
  /** `YYYY-MM-DD`, UTC. */
  day: string;
  /** Whose text it was: `store:<id>` for a shop's copy. */
  author: string;
  provider: string;
  billedCharacters: number;
  /** Provider calls that carried this author's texts, and those that failed. */
  calls: number;
  failures: number;
};

/** The register of what was billed (the API's `TranslationUsage`), read for the budgets. */
export interface UsageLedger {
  /** Today's billed characters: the whole app's, and each of `authors`'. */
  today(day: string, authors: string[]): Promise<UsageToday>;
  /** Adds `rows` to the day's totals. */
  record(rows: UsageRow[]): Promise<void>;
}

/** The time, for latencies (a test may fix it). */
export interface Clock {
  now(): number;
}

/** Where warnings go. Never given a text to translate or a translation: only hashes, languages, lengths, statuses. */
export interface Logger {
  warn(message: string, meta?: Record<string, unknown>): void;
}

export const systemClock: Clock = { now: () => Date.now() };

export const silentLogger: Logger = { warn: () => {} };
