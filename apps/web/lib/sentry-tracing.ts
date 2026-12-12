/**
 * `NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE` read as a share in [0, 1]; 0 when unset or malformed:
 * tracing is off by default (story 14-01). `NEXT_PUBLIC_` because the browser reads it too.
 */
export function sampleRate(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === "") return 0;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return 0;
  return Math.min(1, Math.max(0, parsed));
}

/**
 * The configured rate; a parent that is not sampled stops the trace, a sampled one never raises
 * the rate (an inbound `sentry-trace` header can be sent by anyone). Never throws.
 */
export function tracesSampler({ parentSampled }: { parentSampled?: boolean }): number {
  try {
    if (parentSampled === false) return 0;
    return sampleRate(process.env.NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE);
  } catch {
    return 0;
  }
}
