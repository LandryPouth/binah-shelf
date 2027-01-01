import type { ReconciliationVerdict } from '../../generated/prisma/enums.js';

/*
 * The comparison of our ledger with MMGate's balance (story 08-09), pure: figures in, verdict out,
 * in whole francs as `bigint`. Nothing else decides. The comparison is a range, not one number: we do
 * not know when MMGate moves its balance for an operation still under way.
 */

/** One side's figures, read in one snapshot, and MMGate's balance. */
export type Figures = {
  /** `PROVIDER_CASH`: our own count of what MMGate holds. */
  cashXaf: bigint;
  /** P: pieces MMGate paid whose disbursement is not final, so not yet taken from our count. */
  paidNotBookedXaf: bigint;
  /** Fo: asked to leave, nobody knows yet whether it did. */
  inFlightOutXaf: bigint;
  /** Fi: asked to come in, nobody knows yet whether it did (48 h at most). */
  inFlightInXaf: bigint;
  /** M: the most MMGate's fees not booked can be, R included. */
  feeMaxXaf: bigint;
  /** R: 1 F for each fee recorded, whole francs against a balance with decimals. */
  roundingXaf: bigint;
  /** `SOLDE`, rounded down. */
  soldeXaf: bigint;
};

/** d = SOLDE − (Cash − P), and what explains it. Within R either way, nothing is to explain. */
export function verdictOf({ cashXaf, paidNotBookedXaf, inFlightOutXaf, inFlightInXaf, feeMaxXaf, roundingXaf, soldeXaf }: Figures): { differenceXaf: bigint; verdict: ReconciliationVerdict } {
  const differenceXaf = soldeXaf - (cashXaf - paidNotBookedXaf);
  const verdict = ((): ReconciliationVerdict => {
    const gap = differenceXaf < 0n ? -differenceXaf : differenceXaf;
    if (gap <= roundingXaf) return 'MATCH';
    // More at MMGate than we count: only money coming in explains it. Never fees.
    if (differenceXaf > 0n) return gap <= inFlightInXaf + roundingXaf ? 'IN_FLIGHT' : 'DRIFT';
    if (gap <= inFlightOutXaf + roundingXaf) return 'IN_FLIGHT';
    return gap <= inFlightOutXaf + feeMaxXaf ? 'FEES' : 'DRIFT';
  })();
  return { differenceXaf, verdict };
}

/** What the owner is told of: a difference nothing explains, or a hole in the entries, whatever the sums. */
export const isTrouble = ({ verdict, gapCount }: { verdict: ReconciliationVerdict; gapCount: number }): boolean => verdict === 'DRIFT' || gapCount > 0;

/** One list of holes as a night keeps it: the real count, and the ids kept. */
type Holes = { count: number; ids: readonly string[] };

/** What makes two nights' trouble one and the same. */
export type Trouble = { verdict: ReconciliationVerdict; differenceXaf: bigint; unbooked: Holes; stray: Holes; payouts: Holes };

/** The same count and the same ids, in any order: one hole replaced by another is a new one. */
export const sameHoles = (a: Holes, b: Holes): boolean => a.count === b.count && a.ids.length === b.ids.length && a.ids.every((id) => b.ids.includes(id));

export function isSameTrouble(a: Trouble, b: Trouble): boolean {
  // The difference is the trouble only when nothing explains it. Explained (fees, money under way),
  // it moves with every sale, and a hole in the entries would be said again every night.
  const unexplained = a.verdict === 'DRIFT' || b.verdict === 'DRIFT';
  return (
    sameHoles(a.unbooked, b.unbooked) &&
    sameHoles(a.stray, b.stray) &&
    sameHoles(a.payouts, b.payouts) &&
    (!unexplained || (a.verdict === b.verdict && a.differenceXaf === b.differenceXaf))
  );
}

/**
 * Assumption (unconfirmed, owner absent 01/01/2027): MMGate takes at most 3 % of an operation. To be
 * set from the real-money test. Too high hides a real loss on a day whose fee is not recorded yet
 * (08-16); too low raises an alarm for fees alone.
 */
export const FEE_MAX_BPS_DEFAULT = 300;
const FEE_MAX_BPS_LIMIT = 1_000;

/** `RECONCILIATION_FEE_MAX_BPS`, read once at start: a wrong value stops the API, naming the variable. */
export function feeMaxBps(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.RECONCILIATION_FEE_MAX_BPS?.trim() || String(FEE_MAX_BPS_DEFAULT);
  if (!/^\d{1,4}$/.test(raw) || Number(raw) > FEE_MAX_BPS_LIMIT) throw new Error(`RECONCILIATION_FEE_MAX_BPS must be a whole number of basis points from 0 to ${FEE_MAX_BPS_LIMIT}`);
  return Number(raw);
}
