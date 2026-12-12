import type { ProviderResult, TranslateRequest, TranslationProvider } from "../core/ports.js";

export type FakeProviderOptions = {
  /** How long each call takes, in ms (0: at once). */
  latencyMs?: number;
  /** Set: every call fails with it. */
  failWith?: Error | null;
  /** The language reported for a text sent without one (default `fr`). */
  detectedSourceLang?: string;
};

/**
 * A deterministic translator for tests and development (story 12-04): `[en] <text>`, the
 * latency and failures it is told, and the calls it got. Never reaches a network. The API
 * refuses it in production.
 */
export class FakeTranslationProvider implements TranslationProvider {
  readonly name = "fake";
  readonly optionsFingerprint = "fake:v1";
  /** Each call's texts and request, in order. */
  readonly calls: { texts: string[]; request: TranslateRequest }[] = [];
  private options: Required<FakeProviderOptions>;

  constructor(options: FakeProviderOptions = {}) {
    this.options = { latencyMs: 0, failWith: null, detectedSourceLang: "fr", ...options };
  }

  /** Changes how the next calls behave. */
  configure(options: FakeProviderOptions): void {
    this.options = { ...this.options, ...options };
  }

  /** The number of texts sent so far. */
  get textsSent(): number {
    return this.calls.reduce((sum, call) => sum + call.texts.length, 0);
  }

  async translate(texts: string[], request: TranslateRequest): Promise<ProviderResult[]> {
    this.calls.push({ texts: [...texts], request: { ...request, signal: undefined } });
    if (this.options.latencyMs > 0) await wait(this.options.latencyMs, request.signal);
    if (this.options.failWith) throw this.options.failWith;
    return texts.map((text) => ({
      text: `[${request.targetLang}] ${text}`,
      detectedSourceLang: request.sourceLang ?? this.options.detectedSourceLang,
      billedCharacters: text.length,
    }));
  }
}

/** Resolves after `ms`, or rejects as soon as `signal` aborts. */
function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(signal.reason);
      },
      { once: true },
    );
  });
}
