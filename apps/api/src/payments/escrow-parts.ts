import { refundedFees, shopShareXaf } from '../pricing/public/index.js';

/** What of an order the release reads: its amounts, as frozen at its creation (story 08-03). */
export type EscrowOrder = { booksXaf: number; deliveryFeeXaf: number; buyerFeeXaf: number; shopFeeXaf: number };

/** Who gets the money held: the shop, and our revenue (both fees). Together: all of it. */
export type EscrowParts = { shopXaf: number; revenueXaf: number };

/**
 * The parts of an order's escrow once `refundedBooksXaf` F of books were refunded (story 08-13): the
 * one place the money held is shared. The fees already refunded are `refundedFees`' on the running
 * total (08-03), so nothing is prorated here. The shop gets its books kept and its delivery, less its
 * part of the fee; we get both fees less their refunded parts. `shopXaf + revenueXaf` is what the
 * escrow must hold: the order's total less the refunded books and their part of the reader's fee.
 */
export function escrowParts(order: EscrowOrder, refundedBooksXaf: number): EscrowParts {
  const back = refundedFees(order, 0, refundedBooksXaf);
  const shopFeeXaf = order.shopFeeXaf - back.shopFeeXaf;
  return {
    shopXaf: shopShareXaf({ booksXaf: order.booksXaf - refundedBooksXaf, deliveryFeeXaf: order.deliveryFeeXaf, shopFeeXaf }),
    revenueXaf: order.buyerFeeXaf - back.buyerFeeXaf + shopFeeXaf,
  };
}
