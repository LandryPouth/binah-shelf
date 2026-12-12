/**
 * When the provider is not asked at all (story 12-05, R4): its quota error (DeepL's 456) means
 * no call can succeed before the next period, so none is made until the 1st of next month (UTC);
 * a burst of transient failures (429, 5xx, a lost connection) stops calls for a minute. Each API
 * instance has its own (one at launch). Reads during an open circuit show the original, `skipped`.
 */

/** How a provider failure counts: `quota` opens until next month, `transient` (429, 5xx, lost connection, timeout) counts toward a burst, `other` does not count. */
export type FailureKind = "quota" | "transient" | "other";

export type CircuitState = { open: false } | { open: true; reason: "quota" | "failures"; until: number };

export type CircuitOptions = {
  /** Transient failures within `windowMs` that open the circuit (default 5). */
  failures?: number;
  windowMs?: number;
  /** How long a burst keeps it open (default 60 s). */
  openMs?: number;
};

/** Midnight UTC on the 1st of the month after `now`. */
export function startOfNextMonthUtc(now: number): number {
  const date = new Date(now);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1);
}

/** The adapters' typed errors carry a `kind` (`TranslationProviderError`); a message is never read (it may quote the text). */
export function failureKind(error: unknown): FailureKind {
  // Our own deadline: the provider was too slow, which says as much about it as a 5xx.
  if (error instanceof Error && error.name === "TranslationTimeoutError") return "transient";
  const kind = typeof error === "object" && error !== null && "kind" in error ? (error as { kind: unknown }).kind : null;
  if (kind === "quota") return "quota";
  if (kind === "rate-limited" || kind === "unavailable" || kind === "connection" || kind === "aborted") return "transient";
  return "other";
}

export class Circuit {
  private readonly failuresToOpen: number;
  private readonly windowMs: number;
  private readonly openMs: number;
  private recent: number[] = [];
  private openState: { reason: "quota" | "failures"; until: number } | null = null;

  constructor(options: CircuitOptions = {}) {
    this.failuresToOpen = options.failures ?? 5;
    this.windowMs = options.windowMs ?? 60_000;
    this.openMs = options.openMs ?? 60_000;
  }

  state(now: number): CircuitState {
    if (this.openState && now >= this.openState.until) this.openState = null;
    return this.openState ? { open: true, ...this.openState } : { open: false };
  }

  allows(now: number): boolean {
    return !this.state(now).open;
  }

  onSuccess(): void {
    this.recent = [];
  }

  onFailure(kind: FailureKind, now: number): void {
    if (kind === "quota") {
      this.openState = { reason: "quota", until: startOfNextMonthUtc(now) };
      this.recent = [];
      return;
    }
    if (kind !== "transient") return;
    this.recent = [...this.recent.filter((t) => now - t < this.windowMs), now];
    if (this.recent.length >= this.failuresToOpen) {
      // A quota cut-off already open lasts longer: a burst never shortens it.
      if (this.openState?.reason !== "quota") this.openState = { reason: "failures", until: now + this.openMs };
      this.recent = [];
    }
  }
}
