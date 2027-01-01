import type { DisputeDecidedAgainst, DisputeOutcome } from '../../generated/prisma/enums.js';

/*
 * Whether a handed-over order counts, and for whom (story 18-01). Pure: what it needs of the order,
 * its disputes and the pair is read by the caller.
 */

/** At least this much of books must be kept for the order to count. */
export const MIN_BOOKS_KEPT_XAF = 1_000;

/** What a dispute of the order ended with; `decidedAgainst` is null when the parties settled it. */
export type Verdict = { outcome: DisputeOutcome | null; refundItemIds: readonly string[]; decidedAgainst: DisputeDecidedAgainst | null };

export type HandoverFacts = {
  booksXaf: number;
  items: readonly { id: string; quantity: number; unitPriceXaf: number }[];
  verdicts: readonly Verdict[];
  /** The buyer owns the shop, or they share a phone number. */
  selfDealt: boolean;
  /** Another order of this reader at this shop already counts within 30 days. */
  pairTaken: boolean;
};

export type Counts = { forReader: boolean; forShop: boolean };

const NOBODY: Counts = { forReader: false, forShop: false };

export function handoverCounts({ booksXaf, items, verdicts, selfDealt, pairTaken }: HandoverFacts): Counts {
  if (selfDealt || pairTaken) return NOBODY;
  const refunded = new Set(verdicts.flatMap((verdict) => (verdict.outcome === 'REFUND_ALL' || verdict.outcome === 'REFUND_ITEMS' ? [...verdict.refundItemIds] : [])));
  // A whole refund gives no point: the money came back, so the point would be free.
  if (verdicts.some((verdict) => verdict.outcome === 'REFUND_ALL') || items.every((item) => refunded.has(item.id))) return NOBODY;
  const back = items.filter((item) => refunded.has(item.id)).reduce((sum, item) => sum + item.quantity * item.unitPriceXaf, 0);
  if (booksXaf - back < MIN_BOOKS_KEPT_XAF) return NOBODY;
  // The side the owner decided against gets no point; the other does.
  return {
    forReader: !verdicts.some((verdict) => verdict.decidedAgainst === 'READER'),
    forShop: !verdicts.some((verdict) => verdict.decidedAgainst === 'SHOP'),
  };
}
