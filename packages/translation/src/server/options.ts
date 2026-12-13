import type { Budget } from "../core/budgets.js";
import type { Clock, Logger, TranslationProvider, TranslationStore, UsageLedger } from "../core/ports.js";

/** What the host allows: the languages a reader may get, the fields that may be sent, the time a page waits. */
export type TranslationPolicy = {
  /** The target languages (base subtags), e.g. `["fr", "en"]`. */
  locales: string[];
  /** The fields that may be sent, e.g. `["listing.description"]`; any other is never sent. */
  fields: string[];
  /** The longest a read waits for the provider, in ms. */
  timeoutMs: number;
  /** Billed characters a day, for the app and for one author (story 12-05); absent: no ceiling. */
  budget?: Budget;
  /** The byte limit of one provider request (story 12-05, default 100 KiB). */
  maxRequestBytes?: number;
};

export type TranslationModuleOptions = {
  /** null: no provider configured (no key): every field stays as written, `not-configured`. */
  provider: TranslationProvider | null;
  store: TranslationStore;
  policy: TranslationPolicy;
  logger?: Logger;
  clock?: Clock;
  /** The register of billed characters (story 12-05): read for the budgets, written after each call. */
  usage?: UsageLedger;
  /** The owner's switch (story 12-05): false → nothing translated, `disabled`. Absent: on. */
  enabled?: () => Promise<boolean>;
  /** The host's contact screen (review round 2 of 12-05): true → the text is never sent, `skipped`. */
  screen?: (text: string) => boolean;
};

/** Refuses a missing or unusable configuration at start-up, naming what is wrong (never a value). */
export function validateOptions(options: Partial<TranslationModuleOptions> | undefined): asserts options is TranslationModuleOptions {
  const problems: string[] = [];
  if (!options) throw new Error("TranslationModule: options are required");
  if (options.provider === undefined) problems.push("provider (null when none is configured)");
  if (!options.store || typeof options.store.getMany !== "function" || typeof options.store.putMany !== "function") problems.push("store");
  const policy = options.policy;
  if (!policy) problems.push("policy");
  else {
    if (!Array.isArray(policy.locales) || policy.locales.length === 0 || policy.locales.some((l) => !/^[a-z]{2}$/.test(l)))
      problems.push("policy.locales (base language codes, at least one)");
    if (!Array.isArray(policy.fields) || policy.fields.length === 0 || policy.fields.some((f) => typeof f !== "string" || f === ""))
      problems.push("policy.fields (at least one)");
    if (!Number.isInteger(policy.timeoutMs) || policy.timeoutMs <= 0 || policy.timeoutMs > 30_000) problems.push("policy.timeoutMs (1–30000 ms)");
    if (policy.budget) {
      const { appDailyCharacters: app, authorDailyCharacters: author } = policy.budget;
      if (!Number.isInteger(app) || app <= 0 || !Number.isInteger(author) || author <= 0 || author > app)
        problems.push("policy.budget (positive whole numbers, the author's at most the app's)");
    }
    if (policy.maxRequestBytes !== undefined && (!Number.isInteger(policy.maxRequestBytes) || policy.maxRequestBytes < 1024 || policy.maxRequestBytes > 128 * 1024))
      problems.push("policy.maxRequestBytes (1 KiB–128 KiB)");
  }
  if (options.policy?.budget && !options.usage) problems.push("usage (a budget needs the register)");
  if (problems.length > 0) throw new Error(`TranslationModule: invalid options: ${problems.join(", ")}`);
}
