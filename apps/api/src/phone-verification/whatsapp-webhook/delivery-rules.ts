/** Where WhatsApp says a sent code is (`PhoneVerification.deliveryStatus`, CHECK in the migration). */
export type PhoneDeliveryStatus = 'SENT' | 'DELIVERED' | 'READ' | 'FAILED';

const HOUR_MS = 3600_000;
/** Older events change nothing: a code lives 10 minutes, and Meta retries for 36 h. */
export const EVENT_MAX_AGE_MS = 24 * HOUR_MS;
/** Meta's clock may be slightly ahead of ours. */
export const EVENT_MAX_SKEW_MS = 5 * 60_000;

/** Meta's status words a code goes through; `played` (voice) and anything else are ignored. */
const META_STATUSES: Readonly<Record<string, PhoneDeliveryStatus>> = {
  sent: 'SENT',
  delivered: 'DELIVERED',
  read: 'READ',
  failed: 'FAILED',
};

export function metaStatus(word: string): PhoneDeliveryStatus | null {
  return Object.hasOwn(META_STATUSES, word) ? META_STATUSES[word]! : null;
}

/**
 * sent → delivered → read; failed from sent only. Failed and delivered are both final for a
 * failure (décidé par l’humain le 02/12): a code WhatsApp delivered is not « undelivered » later.
 */
const RANK: Readonly<Record<PhoneDeliveryStatus, number>> = { SENT: 0, DELIVERED: 1, READ: 2, FAILED: 3 };
const ORDER: readonly PhoneDeliveryStatus[] = ['SENT', 'DELIVERED', 'READ', 'FAILED'];

/** Whether a code at `from` may move to `to`: only forward, never out of FAILED, FAILED only from SENT. */
export function movesForward(from: PhoneDeliveryStatus, to: PhoneDeliveryStatus): boolean {
  if (to === 'FAILED') return from === 'SENT';
  return from !== 'FAILED' && RANK[to] > RANK[from];
}

/** The statuses an update to `to` may start from: the database condition of the forward move. */
export function previousStatusesFor(to: PhoneDeliveryStatus): PhoneDeliveryStatus[] {
  return ORDER.filter((from) => movesForward(from, to));
}

export type EventTiming = 'ON_TIME' | 'STALE' | 'FUTURE';

/** An event older than 24 h is stale, one more than 5 minutes ahead of our clock is from the future. */
export function eventTiming(at: Date, now: Date): EventTiming {
  const age = now.getTime() - at.getTime();
  if (age > EVENT_MAX_AGE_MS) return 'STALE';
  if (age < -EVENT_MAX_SKEW_MS) return 'FUTURE';
  return 'ON_TIME';
}
