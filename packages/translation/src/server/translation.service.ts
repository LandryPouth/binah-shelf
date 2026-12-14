import { Inject, Injectable } from "@nestjs/common";
import { PendingCosts } from "../core/budgets.js";
import { Circuit, type CircuitState } from "../core/circuit.js";
import { type FailedRestores, type InFlight, localize } from "../core/localize.js";
import { baseLanguage } from "../core/normalise.js";
import { silentLogger, type Logger } from "../core/ports.js";
import type { Localized, LocalizeEntry } from "../core/types.js";
import { type TranslationModuleOptions, validateOptions } from "./options.js";
import { TRANSLATION_OPTIONS } from "./translation.module-definition.js";

/** A field to localise, named as the policy names it (`listing.description`). */
export type FieldEntry = LocalizeEntry & { field: string };

/**
 * Localises fields for a reader (story 12-04) under the host's policy: a field or a language the
 * policy does not name is never sent (`skipped`). With no provider, it says so once in the logs
 * and every field stays as written. Holds this instance's guardrails (story 12-05): the circuit
 * the texts in flight and the characters sent but not yet registered; the switch, the register and the budgets come from the host.
 */
@Injectable()
export class TranslationService {
  private readonly options: TranslationModuleOptions;
  private readonly logger: Logger;
  private readonly circuit = new Circuit();
  private readonly inflight: InFlight = new Map();
  private readonly reserved = new PendingCosts();
  private readonly failedRestores: FailedRestores = new Map();

  constructor(@Inject(TRANSLATION_OPTIONS) options: TranslationModuleOptions) {
    validateOptions(options);
    this.options = options;
    this.logger = options.logger ?? silentLogger;
    if (!options.provider) this.logger.warn("content translation not configured: every text is shown as written");
  }

  /** Whether a provider is configured. */
  get configured(): boolean {
    return this.options.provider !== null;
  }

  /** The circuit of this instance now (open after a quota error or a burst of failures). */
  circuitState(): CircuitState {
    return this.circuit.state((this.options.clock ?? { now: () => Date.now() }).now());
  }

  /** `options.cacheOnly`: the memory only, the provider never called (story 12-06: lists). */
  async localize(entries: FieldEntry[], target: string, options: { cacheOnly?: boolean } = {}): Promise<Localized[]> {
    const { policy } = this.options;
    const targetLang = baseLanguage(target);
    const allowed = policy.locales.includes(targetLang);
    const sendable = entries.map((entry) => allowed && policy.fields.includes(entry.field));
    const sent = entries.filter((_, i) => sendable[i]);
    const results = await localize(sent, targetLang, {
      provider: this.options.provider,
      store: this.options.store,
      timeoutMs: policy.timeoutMs,
      logger: this.logger,
      ...(options.cacheOnly ? { cacheOnly: true } : {}),
      circuit: this.circuit,
      inflight: this.inflight,
      reserved: this.reserved,
      failedRestores: this.failedRestores,
      ...(this.options.clock ? { clock: this.options.clock } : {}),
      ...(this.options.enabled ? { enabled: this.options.enabled } : {}),
      ...(this.options.usage ? { usage: this.options.usage } : {}),
      ...(this.options.screen ? { screen: this.options.screen } : {}),
      ...(policy.budget ? { budget: policy.budget } : {}),
      ...(policy.maxRequestBytes ? { maxRequestBytes: policy.maxRequestBytes } : {}),
    });
    let next = 0;
    return entries.map((entry, i) => {
      if (sendable[i]) return results[next++]!;
      const source = entry.sourceLang ? baseLanguage(entry.sourceLang) : null;
      return { value: entry.text, original: entry.text, sourceLang: source, lang: source, status: "skipped" };
    });
  }
}
