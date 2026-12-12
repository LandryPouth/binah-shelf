/** High-volume, low-value paths: never traced (the host's and the uptime checks). */
const EXCLUDED_PATHS = ['/v1/health', '/health'];

/**
 * `SENTRY_TRACES_SAMPLE_RATE` read as a share in [0, 1]; 0 when unset or malformed: tracing is
 * off by default and is switched on by the owner, never by a deploy.
 */
export function sampleRate(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === '') return 0;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return 0;
  return Math.min(1, Math.max(0, parsed));
}

/**
 * Decides when a transaction starts whether it is sampled. Never throws: a failure here must
 * not fail the request it measures (the transaction is dropped instead).
 */
export function tracesSampler({
  name,
  parentSampled,
}: {
  name: string;
  parentSampled?: boolean;
}): number {
  try {
    const path = name.replace(/^[A-Z]+ /, '').split('?')[0] ?? '';
    if (EXCLUDED_PATHS.some((excluded) => path === excluded || path.startsWith(`${excluded}/`)))
      return 0;
    if (parentSampled === false) return 0;
    // An inbound `sentry-trace` header cannot raise the rate: anyone can send one.
    return sampleRate(process.env.SENTRY_TRACES_SAMPLE_RATE);
  } catch {
    return 0;
  }
}
