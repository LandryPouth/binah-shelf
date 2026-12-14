/** Where WhatsApp says a sent code is (`PhoneVerification.deliveryStatus`, CHECK in the migration). */
export type PhoneDeliveryStatus = 'SENT' | 'DELIVERED' | 'READ' | 'FAILED';

/** Meta's status words and the timing of its events, shared by every owner of messages (story 11-02). */
export { EVENT_MAX_AGE_MS, EVENT_MAX_SKEW_MS, eventTiming, type EventTiming, metaStatus } from '../../meta-webhook/public/index.js';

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
