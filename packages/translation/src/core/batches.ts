/**
 * Requests the provider accepts (story 12-05, R3): DeepL takes at most 50 texts and 128 KiB a
 * request; the default here, 100 KiB, leaves room for the rest of the body. Batches are filled
 * in order; a text that alone passes the limit is never sent (the caller shows it as written).
 */

export const DEFAULT_MAX_REQUEST_BYTES = 100 * 1024;

export type BatchLimits = { maxBytes: number; maxTexts: number };

/** What a request's texts weigh once encoded: each as a JSON string (quotes, escapes) in UTF-8, plus a separator. */
export function requestBytes(texts: readonly string[]): number {
  return texts.reduce((sum, text) => sum + textBytes(text), 0);
}

const encoder = new TextEncoder();

function textBytes(text: string): number {
  return encoder.encode(JSON.stringify(text)).length + 1;
}

/** `items` in batches whose texts (`textOf`) stay under `limits`; items too big for any batch are dropped. */
export function splitIntoBatches<T>(items: readonly T[], textOf: (item: T) => string, limits: BatchLimits): T[][] {
  const batches: T[][] = [];
  let current: T[] = [];
  let bytes = 0;
  for (const item of items) {
    const size = textBytes(textOf(item));
    if (size > limits.maxBytes) continue;
    if (current.length > 0 && (current.length >= limits.maxTexts || bytes + size > limits.maxBytes)) {
      batches.push(current);
      current = [];
      bytes = 0;
    }
    current.push(item);
    bytes += size;
  }
  if (current.length > 0) batches.push(current);
  return batches;
}
