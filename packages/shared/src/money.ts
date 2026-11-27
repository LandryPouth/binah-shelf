/** U+202F, the narrow no-break space French typography puts between digit groups and before the unit. */
const NARROW_NO_BREAK_SPACE = '\u202F';

/**
 * Formats an amount in CFA francs the way every Binah Shelf screen shows it: `7 500 F`.
 * XAF has no subunit, so the amount must be a whole number.
 */
export function formatXaf(amount: number): string {
  if (!Number.isInteger(amount)) {
    throw new RangeError(`formatXaf expects a whole number of XAF, received ${amount}`);
  }
  const digits = Math.abs(amount).toString();
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, NARROW_NO_BREAK_SPACE);
  return `${amount < 0 ? '-' : ''}${grouped}${NARROW_NO_BREAK_SPACE}F`;
}
