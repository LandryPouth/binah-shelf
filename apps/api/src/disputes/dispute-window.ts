import { DISPUTE_REASON_KEYS, DISPUTE_REASONS, DISPUTE_RULES, type DisputeReason } from './dispute-rules.js';
import type { DisputeStatus, OrderStatus } from '../generated/prisma/enums.js';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** What the window of a dispute is counted from: the order's status and its dates (server time only). */
export type WindowFacts = { status: OrderStatus; acceptedAt: Date | null; readyAt: Date | null; handedOverAt: Date | null };

/** When the shop committed to the parcel: the earlier of its acceptance and its « prête » (story 09-04, NOT_HANDED_OVER). */
export function committedAt(order: WindowFacts): Date | null {
  const dates = [order.acceptedAt, order.readyAt].filter((date): date is Date => date !== null);
  return dates.length === 0 ? null : new Date(Math.min(...dates.map((date) => date.getTime())));
}

/** The last instant a reason after the handover may be opened, that instant included (rule R4: 24 h). */
export function handoverWindowEnd(handedOverAt: Date): Date {
  return new Date(handedOverAt.getTime() + DISPUTE_RULES.windowHours * HOUR);
}

/**
 * Whether `reason` may be opened on the order now (rule R4): a reason after the handover within 24 h
 * of `handedOverAt`, `NOT_HANDED_OVER` on an accepted or ready order 3 days after the shop committed.
 * Anything else (unpaid, paid not accepted, cancelled, expired, past the window): closed.
 */
export function windowOpenFor(reason: DisputeReason, order: WindowFacts, now: Date): boolean {
  if (DISPUTE_REASONS[reason].when === 'AFTER_HANDOVER') {
    if (order.status !== 'HANDED_OVER' || !order.handedOverAt) return false;
    return now >= order.handedOverAt && now <= handoverWindowEnd(order.handedOverAt);
  }
  if (order.status !== 'ACCEPTED' && order.status !== 'READY_FOR_HANDOVER') return false;
  const from = committedAt(order);
  return from !== null && now.getTime() - from.getTime() >= DISPUTE_RULES.notHandedOverDays * DAY;
}

/** The reasons the reader may open now, in the shared order (none: no « Signaler un problème »). */
export function openableReasons(order: WindowFacts, now: Date): DisputeReason[] {
  return DISPUTE_REASON_KEYS.filter((reason) => windowOpenFor(reason, order, now));
}

/**
 * The order lines a dispute is about: every line for a reason that concerns the whole parcel; else the
 * lines sent (each an order line, once, at least one), or the only line of a one-book order. Null: refused.
 */
export function disputeItems(reason: DisputeReason, orderItemIds: readonly string[], sent: readonly string[]): string[] | null {
  if (DISPUTE_REASONS[reason].allItems) return [...orderItemIds];
  if (sent.length === 0) return orderItemIds.length === 1 ? [...orderItemIds] : null;
  if (new Set(sent).size !== sent.length || sent.some((id) => !orderItemIds.includes(id))) return null;
  return [...sent];
}

/** A reason that needs a photo (rule R4: wrong book, condition, damage), sent without one. */
export function photosMissing(reason: DisputeReason, photos: number): boolean {
  return photos < DISPUTE_REASONS[reason].photos.min;
}

/**
 * « Rembourser »: every line of the order is `REFUND_ALL`; lines among the dispute's are `REFUND_ITEMS`.
 * Anything else (none, a line twice, a line outside the dispute short of the whole order): null.
 */
export function refundOf(
  orderItemIds: readonly string[],
  disputeItemIds: readonly string[],
  sent: readonly string[],
): { outcome: 'REFUND_ALL' | 'REFUND_ITEMS'; refundItemIds: string[] } | null {
  if (sent.length === 0 || new Set(sent).size !== sent.length) return null;
  if (sent.length === orderItemIds.length && sent.every((id) => orderItemIds.includes(id))) return { outcome: 'REFUND_ALL', refundItemIds: [...orderItemIds].sort() };
  if (sent.every((id) => disputeItemIds.includes(id))) return { outcome: 'REFUND_ITEMS', refundItemIds: [...sent] };
  return null;
}

/** A party may ask for Binah Shelf's help 24 h after the opening (rule R4), not before. */
export function canEscalate(dispute: { openedAt: Date }, now: Date): boolean {
  return now.getTime() - dispute.openedAt.getTime() >= DISPUTE_RULES.escalateAfterHours * HOUR;
}

/** The sweep's rule: the shop silent 48 h after the opening, or 3 days unsettled. Only OPEN or SHOP_ANSWERED. */
export function escalationDue(dispute: { status: DisputeStatus; shopAnsweredAt: Date | null; openedAt: Date }, now: Date): boolean {
  if (dispute.status !== 'OPEN' && dispute.status !== 'SHOP_ANSWERED') return false;
  const age = now.getTime() - dispute.openedAt.getTime();
  if (dispute.shopAnsweredAt === null && age >= DISPUTE_RULES.shopSilenceHours * HOUR) return true;
  return age >= DISPUTE_RULES.unsettledDays * DAY;
}
