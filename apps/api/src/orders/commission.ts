/**
 * The order's commission and the shop's share, in the API (story 07-07).
 * A copy of `orderCommissionXaf` / `sellerPayoutXaf` in packages/shared: the API's build never
 * compiles packages/shared, so `commission.spec.ts` checks both give the same amounts on the same cases.
 */

/** The commission on the books only (rule A1), at the order's copied rate in basis points, rounded half up. */
export function orderCommissionXaf(booksXaf: number, rateBps: number): number {
  if (!Number.isInteger(booksXaf) || booksXaf < 0) throw new RangeError(`orderCommissionXaf expects a whole, non-negative amount, received ${booksXaf}`);
  if (!Number.isInteger(rateBps) || rateBps < 0 || rateBps > 10_000) throw new RangeError(`orderCommissionXaf expects a rate of 0–10 000 basis points, received ${rateBps}`);
  return Math.floor((booksXaf * rateBps + 5000) / 10_000);
}

/** « Pour vous, après la remise »: the books less the commission, plus the delivery fee the shop collects. A display: the payout is epic 08's. */
export function sellerPayoutXaf(order: { booksXaf: number; deliveryFeeXaf: number; commissionRateBps: number }): number {
  return order.booksXaf - orderCommissionXaf(order.booksXaf, order.commissionRateBps) + order.deliveryFeeXaf;
}
