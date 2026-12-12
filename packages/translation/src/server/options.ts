import type { Clock, Logger, TranslationProvider, TranslationStore } from "../core/ports.js";

/** What the host allows: the languages a reader may get, the fields that may be sent, the time a page waits. */
export type TranslationPolicy = {
  /** The target languages (base subtags), e.g. `["fr", "en"]`. */
  locales: string[];
  /** The fields that may be sent, e.g. `["listing.description"]`; any other is never sent. */
  fields: string[];
  /** The longest a read waits for the provider, in ms. */
  timeoutMs: number;
};

export type TranslationModuleOptions = {
  /** null: no provider configured (no key): every field stays as written, `not-configured`. */
  provider: TranslationProvider | null;
  store: TranslationStore;
  policy: TranslationPolicy;
  logger?: Logger;
  clock?: Clock;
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
  }
  if (problems.length > 0) throw new Error(`TranslationModule: invalid options: ${problems.join(", ")}`);
}
