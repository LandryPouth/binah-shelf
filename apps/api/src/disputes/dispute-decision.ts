import { refundOf } from './dispute-window.js';

export const DECISION_OUTCOMES = ['REFUND_ALL', 'REFUND_ITEMS', 'NO_REFUND'] as const;
export type DecisionOutcome = (typeof DECISION_OUTCOMES)[number];
export const DECIDED_AGAINST = ['SHOP', 'READER', 'NONE'] as const;
export type DecidedAgainst = (typeof DECIDED_AGAINST)[number];

/** The owner's reason for a decision (story 09-05): 10 to 500 characters once tidied. */
export const DECISION_REASON_MIN = 10;
export const DECISION_REASON_MAX = 500;

export type DecisionInput = { outcome: DecisionOutcome; itemIds?: readonly string[]; decidedAgainst: DecidedAgainst; badFaith?: boolean };
/** `badFaith` is there only when the owner ticked it (story 18-01). */
export type Decision = { outcome: DecisionOutcome; refundItemIds: string[]; decidedAgainst: DecidedAgainst; badFaith?: true };

/**
 * Who a decision may be against, by outcome (Assumption (owner absent), plan.md): a refund is against
 * the shop or no one (a parcel lost, nobody at fault); « Pas de remboursement » is « en faveur de la
 * boutique » (against the reader) or « sans suite » (no one).
 */
export const DECISION_SIDES: Record<DecisionOutcome, readonly DecidedAgainst[]> = {
  REFUND_ALL: ['SHOP', 'NONE'],
  REFUND_ITEMS: ['SHOP', 'NONE'],
  NO_REFUND: ['READER', 'NONE'],
};

/**
 * The owner's decision on an escalated dispute, as it is stored (story 09-05): `REFUND_ALL` refunds every
 * line of the order; `REFUND_ITEMS` refunds books among the dispute's (every line of the order is
 * `REFUND_ALL`, 09-04's `refundOf`); `NO_REFUND` carries no line. Null: refused (incoherent side, a line
 * outside the dispute, a line twice, lines with « Pas de remboursement », bad faith against no one).
 * Nothing here moves money.
 */
export function decisionOf(orderItemIds: readonly string[], disputeItemIds: readonly string[], input: DecisionInput): Decision | null {
  // Bad faith (story 18-01) is held against a party: never with « sans suite ».
  if (input.badFaith && input.decidedAgainst === 'NONE') return null;
  const decision = outcomeDecision(orderItemIds, disputeItemIds, input);
  return decision && input.badFaith ? { ...decision, badFaith: true } : decision;
}

function outcomeDecision(orderItemIds: readonly string[], disputeItemIds: readonly string[], input: DecisionInput): Decision | null {
  if (!DECISION_SIDES[input.outcome].includes(input.decidedAgainst)) return null;
  const sent = input.itemIds ?? [];
  if (input.outcome === 'NO_REFUND') return sent.length === 0 ? { outcome: 'NO_REFUND', refundItemIds: [], decidedAgainst: input.decidedAgainst } : null;
  if (input.outcome === 'REFUND_ALL') {
    const whole = sent.length === 0 || refundOf(orderItemIds, disputeItemIds, sent)?.outcome === 'REFUND_ALL';
    return whole && orderItemIds.length > 0 ? { outcome: 'REFUND_ALL', refundItemIds: [...orderItemIds].sort(), decidedAgainst: input.decidedAgainst } : null;
  }
  const refund = refundOf(orderItemIds, disputeItemIds, sent);
  return refund ? { ...refund, decidedAgainst: input.decidedAgainst } : null;
}
