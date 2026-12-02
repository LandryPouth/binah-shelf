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
