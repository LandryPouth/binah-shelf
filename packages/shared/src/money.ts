/** U+202F, the narrow no-break space French typography puts between digit groups and before the unit. */
const NARROW_NO_BREAK_SPACE = '\u202F';

/**
 * Formats an amount in CFA francs the way every Binah Shelf screen shows it: `7 500 F`.
 * XAF has no subunit, so the amount must be a whole number.
 */
export function formatXaf(amount: number): string {
  return `${xafDigits(amount)}${NARROW_NO_BREAK_SPACE}F`;
}

/**
 * The amount alone, its digits grouped as in `formatXaf` (`7 500`), for a screen that names
 * the unit in its own words (the live search's « 7 500 FCFA », board Recherche-live).
 */
export function xafDigits(amount: number): string {
  if (!Number.isInteger(amount)) {
    throw new RangeError(`formatXaf expects a whole number of XAF, received ${amount}`);
  }
  const digits = Math.abs(amount).toString();
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, NARROW_NO_BREAK_SPACE);
  return `${amount < 0 ? '-' : ''}${grouped}`;
}

/**
 * Rule A1: the commission, in percent of the books' amount, never of the delivery (10 % at
 * launch, decided 27/11/2026). One value for every screen that states it (the home, `/sell`);
 * the rate an order pays is copied onto it at payment (epic 08), never read from here then.
 */
export const COMMISSION_RATE_PERCENT = 10;

/** The commission on a book sold `priceXaf` at `ratePercent`, in whole francs (rounded half up). */
export function commissionXaf(priceXaf: number, ratePercent: number = COMMISSION_RATE_PERCENT): number {
  return Math.round((priceXaf * ratePercent) / 100);
}

/**
 * The commission an order pays (story 07-07): `booksXaf` at the rate copied on the order when it
 * was paid (rule A2, `Order.commissionRateBps`, 1 000 = 10 %), never on the delivery fee, in whole
 * francs rounded half up. Integer arithmetic only. One function for the parcel's page and, later,
 * epic 08's ledger.
 */
export function orderCommissionXaf(booksXaf: number, rateBps: number): number {
  if (!Number.isInteger(booksXaf) || booksXaf < 0) throw new RangeError(`orderCommissionXaf expects a whole, non-negative amount, received ${booksXaf}`);
  if (!Number.isInteger(rateBps) || rateBps < 0 || rateBps > 10_000) throw new RangeError(`orderCommissionXaf expects a rate of 0–10 000 basis points, received ${rateBps}`);
  return Math.floor((booksXaf * rateBps + 5000) / 10_000);
}

/** « Pour vous, après la remise » (story 07-07): the books less the commission, plus the delivery fee the shop collects. A display: the payout itself is epic 08's. */
export function sellerPayoutXaf(order: { booksXaf: number; deliveryFeeXaf: number; commissionRateBps: number }): number {
  return order.booksXaf - orderCommissionXaf(order.booksXaf, order.commissionRateBps) + order.deliveryFeeXaf;
}
