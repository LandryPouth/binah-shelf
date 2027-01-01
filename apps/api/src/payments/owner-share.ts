/*
 * « À vous » (story 08-16): what the platform earned and has not spent nor taken out, less what shops
 * owe it. By the ledger's own equality, that is the cash left once readers and shops are paid.
 * 08-17 takes `LOSSES` off too, once that account exists.
 */

/** The ledger's `totals`, as far as the share reads them: each account on its natural side. */
export type ShareTotals = { PLATFORM_REVENUE: number; PROVIDER_FEES: number; OWNER_WITHDRAWN: number };

/** Signed: below 0, that much is missing (a fee booked late, a refund after a release). */
export const ownerShareXaf = ({ PLATFORM_REVENUE, PROVIDER_FEES, OWNER_WITHDRAWN }: ShareTotals, owedByShopsXaf: number): number =>
  PLATFORM_REVENUE - PROVIDER_FEES - OWNER_WITHDRAWN - owedByShopsXaf;
