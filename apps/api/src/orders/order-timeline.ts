import type { OrderStatus } from '../generated/prisma/enums.js';

/** The four steps of an order's life a reader and its shop follow (story 09-02, board Suivi). */
export const TIMELINE_STEPS = ['PAID', 'ACCEPTED', 'READY_FOR_HANDOVER', 'HANDED_OVER'] as const;
export type TimelineStepKey = (typeof TIMELINE_STEPS)[number];
/** `done`: reached and passed; `current`: where the order stands; `upcoming`: not reached yet. */
export type TimelineStepState = 'done' | 'current' | 'upcoming';
/** How an order ends without being bought: only ever before payment (07-05, 07-02). */
export type TimelineEndStatus = Extract<OrderStatus, 'CANCELLED' | 'PAYMENT_EXPIRED'>;

export interface OrderTimeline {
  steps: Array<{ key: TimelineStepKey; state: TimelineStepState; at: Date | null }>;
  end: { status: TimelineEndStatus; at: Date | null } | null;
}

interface TimelineFacts {
  status: OrderStatus;
  paidAt: Date | null;
  acceptedAt: Date | null;
  readyAt: Date | null;
  handedOverAt: Date | null;
}

const ENDS: readonly OrderStatus[] = ['CANCELLED', 'PAYMENT_EXPIRED'];

/**
 * An order's timeline (story 09-02): its four steps, each reached one with its moment, the step it
 * stands at `current` (none once handed over: the order is closed), the steps after it `upcoming`
 * with no moment. A cancelled or expired order was never paid: it shows its end, from its history,
 * and no step. One rule for the reader's order page and the shop's parcel page; the page writes the
 * steps in its language (« Prête à être livrée » / « Prête au retrait » follows the mode there).
 */
export function orderTimeline(order: TimelineFacts, history: ReadonlyArray<{ to: OrderStatus; at: Date }>): OrderTimeline {
  if (ENDS.includes(order.status)) {
    const status = order.status as TimelineEndStatus;
    const line = [...history].reverse().find((step) => step.to === status);
    return { steps: [], end: { status, at: line?.at ?? null } };
  }
  const reached = TIMELINE_STEPS.indexOf(order.status as TimelineStepKey); // -1 while awaiting payment
  const closed = order.status === 'HANDED_OVER';
  const momentOf: Record<TimelineStepKey, Date | null> = {
    PAID: order.paidAt,
    ACCEPTED: order.acceptedAt,
    READY_FOR_HANDOVER: order.readyAt,
    HANDED_OVER: order.handedOverAt,
  };
  return {
    steps: TIMELINE_STEPS.map((key, index) => {
      if (index > reached) return { key, state: 'upcoming', at: null };
      return { key, state: index === reached && !closed ? 'current' : 'done', at: momentOf[key] };
    }),
    end: null,
  };
}
