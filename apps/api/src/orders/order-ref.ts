/** The day and month of an order, as Douala reads them (no daylight saving: UTC+1 all year). */
const DAY_MONTH = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Africa/Douala', day: '2-digit', month: '2-digit' });

/**
 * « BNH-DDMM-NNNN » (boards Commandes and Vendeur-colis, `BNH-2611-0482`): the day and month of
 * `createdAt` in Africa/Douala, then `sequence` (`nextval('order_ref_seq')`) mod 10 000 on 4 digits.
 * The unique index on `Order.ref` is the guard: a ref seen again 10 000 orders later on the same day
 * of another year is retried once with the next value (`OrdersService`).
 */
export function orderRef(createdAt: Date, sequence: bigint): string {
  const parts = DAY_MONTH.formatToParts(createdAt);
  const day = parts.find((part) => part.type === 'day')!.value;
  const month = parts.find((part) => part.type === 'month')!.value;
  return `BNH-${day}${month}-${String(sequence % 10_000n).padStart(4, '0')}`;
}
