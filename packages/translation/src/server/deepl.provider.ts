import deepl from "deepl-node";
import { DEFAULT_TIMEOUT_MS, characterCount } from "../core/localize.js";
import { baseLanguage } from "../core/normalise.js";
import type { ProviderResult, TranslateRequest, TranslationProvider } from "../core/ports.js";

/** Why a call to the translator failed, without its message (it may quote the text). */
/** `unavailable`: a 5xx DeepL says may pass on a retry (story 12-05: counted toward the circuit's burst). */
export type TranslationErrorKind = "quota" | "auth" | "rate-limited" | "unavailable" | "connection" | "aborted" | "unknown";

/** A provider failure, typed: `kind` says what went wrong, the cause is kept for debugging only. */
export class TranslationProviderError extends Error {
  override readonly name = "TranslationProviderError";
  constructor(
    readonly kind: TranslationErrorKind,
    options?: { cause?: unknown },
  ) {
    super(`translation provider failed: ${kind}`, options);
  }
}

/** The DeepL client calls this adapter makes (a test passes its own). */
export type DeepLTranslator = Pick<InstanceType<typeof deepl.DeepLClient>, "translateText">;

export type DeepLProviderOptions = {
  authKey: string;
  /** Each request's limit, in ms (default 4 s); the caller's signal may stop it sooner. */
  timeoutMs?: number;
  /** Replaces the real client (tests: never a network call). */
  client?: DeepLTranslator;
};

/**
 * The target DeepL is asked for: `en` alone is deprecated by DeepL, so British English (Cameroon's
 * English); any other language as given.
 */
function deeplTarget(lang: string): deepl.TargetLanguageCode {
  const base = baseLanguage(lang);
  return (base === "en" ? "en-GB" : base) as deepl.TargetLanguageCode;
}

/** What DeepL is asked for, apart from the text: part of every memory key (`optionsFingerprint`). */
const OPTIONS = { model: "default", formality: "default", tagHandling: "xml", ignoreTags: "x", glossary: "none", context: "none", en: "en-GB" } as const;

/**
 * DeepL behind the provider port (story 12-04), with `deepl-node`'s `DeepLClient`: each
 * request limited to `timeoutMs`, at most one retry, no platform info sent, the caller's abort
 * signal passed on. Protected texts (story 12-05) go as XML with the protected tag ignored, so
 * a phone, an email, a link or an amount never reaches DeepL; the core restores and unescapes
 * them, and the web renders the result as text, never HTML. Errors become `TranslationProviderError`s.
 */
export class DeepLProvider implements TranslationProvider {
  readonly name = "deepl";
  readonly optionsFingerprint = JSON.stringify(OPTIONS);
  private readonly client: DeepLTranslator;

  constructor(options: DeepLProviderOptions) {
    if (!options.authKey.trim()) throw new Error("DeepLProvider needs an auth key");
    this.client =
      options.client ??
      new deepl.DeepLClient(options.authKey, {
        maxRetries: 1,
        minTimeout: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
        sendPlatformInfo: false,
      });
  }

  async translate(texts: string[], request: TranslateRequest): Promise<ProviderResult[]> {
    try {
      const source = request.sourceLang ? (baseLanguage(request.sourceLang) as deepl.SourceLanguageCode) : null;
      const results = await this.client.translateText(texts, source, deeplTarget(request.targetLang), {
        ...(request.protectedTag ? { tagHandling: "xml" as const, ignoreTags: [request.protectedTag] } : {}),
        ...(request.context ? { context: request.context } : {}),
        ...(request.signal ? { signal: request.signal } : {}),
      });
      return results.map((result, i) => ({
        text: result.text,
        detectedSourceLang: baseLanguage(result.detectedSourceLang),
        // Absent from the answer: what was sent, as the budgets count it (never 0, which would hide a spend).
        billedCharacters: result.billedCharacters ?? characterCount(texts[i] ?? ""),
      }));
    } catch (error) {
      throw new TranslationProviderError(kindOf(error, request.signal), { cause: error });
    }
  }
}

function kindOf(error: unknown, signal?: AbortSignal): TranslationErrorKind {
  if (signal?.aborted) return "aborted";
  if (error instanceof deepl.QuotaExceededError) return "quota";
  if (error instanceof deepl.AuthorizationError) return "auth";
  if (error instanceof deepl.TooManyRequestsError) return "rate-limited";
  if (error instanceof deepl.ConnectionError) return "connection";
  // A 5xx (or another failure DeepL marks retryable) after the client's own retry.
  if (error instanceof deepl.DeepLError && error.shouldRetry) return "unavailable";
  return "unknown";
}
