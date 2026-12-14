/** Meta's status words a message goes through, in our words; `played` (voice) and anything else are ignored. */
export type MetaStatusWord = 'SENT' | 'DELIVERED' | 'READ' | 'FAILED';

const HOUR_MS = 3600_000;
/** Older events change nothing: a code lives 10 minutes, and Meta retries for 36 h. */
export const EVENT_MAX_AGE_MS = 24 * HOUR_MS;
/** Meta's clock may be slightly ahead of ours. */
export const EVENT_MAX_SKEW_MS = 5 * 60_000;

const META_STATUSES: Readonly<Record<string, MetaStatusWord>> = {
  sent: 'SENT',
  delivered: 'DELIVERED',
  read: 'READ',
  failed: 'FAILED',
};

export function metaStatus(word: string): MetaStatusWord | null {
  return Object.hasOwn(META_STATUSES, word) ? META_STATUSES[word]! : null;
}

export type EventTiming = 'ON_TIME' | 'STALE' | 'FUTURE';

/** An event older than 24 h is stale, one more than 5 minutes ahead of our clock is from the future. */
export function eventTiming(at: Date, now: Date): EventTiming {
  const age = now.getTime() - at.getTime();
  if (age > EVENT_MAX_AGE_MS) return 'STALE';
  if (age < -EVENT_MAX_SKEW_MS) return 'FUTURE';
  return 'ON_TIME';
}
