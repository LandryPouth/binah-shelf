import type { OrderStatus } from '../generated/prisma/enums.js';

const HOUR = 3_600_000;

/**
 * Story 08-13: waited past the 24 h before a release. A dispute may be opened up to 24 h 00, its time
 * read on the API's clock before it queues for the order's lock (09-04); the release reads the
 * database's clock. The margin covers the wait and a gap between the clocks.
 */
export const RELEASE_MARGIN_MS = 5 * 60_000;

/** What the release reads of an order once its row is locked. `now` is the database's clock. */
export type ReleaseFacts = {
  status: OrderStatus;
  handedOverAt: Date | null;
  now: Date;
  /** `ESCROW_RELEASE_HOURS`. */
  hours: number;
  /** The escrow is already released or refunded. */
  closed: boolean;
  /** A dispute is `OPEN`, `SHOP_ANSWERED` or `ESCALATED`. */
  disputeOpen: boolean;
  /** A dispute ended in a refund that is not booked yet. */
  refundOwed: boolean;
  /** What the ledger holds for the order. */
  heldXaf: number;
  /** What it must hold: `escrowParts`' two parts. */
  expectedXaf: number;
};

export type ReleaseVerdict = 'RELEASE' | 'CLOSED' | 'NOT_HANDED_OVER' | 'TOO_EARLY' | 'DISPUTE' | 'REFUND_OWED' | 'NOTHING_HELD' | 'MISMATCH';

/** Whether the order's money may be released now, and why not. The amount is judged last: only a due order raises an alert. */
export function releaseVerdict(facts: ReleaseFacts): ReleaseVerdict {
  if (facts.closed) return 'CLOSED';
  if (facts.status !== 'HANDED_OVER' || !facts.handedOverAt) return 'NOT_HANDED_OVER';
  if (facts.now.getTime() - facts.handedOverAt.getTime() < facts.hours * HOUR + RELEASE_MARGIN_MS) return 'TOO_EARLY';
  if (facts.disputeOpen) return 'DISPUTE';
  if (facts.refundOwed) return 'REFUND_OWED';
  return amountVerdict(facts.heldXaf, facts.expectedXaf);
}

/** Whether the money held can be released as it is: the expected amount, and not nothing. */
export function amountVerdict(heldXaf: number, expectedXaf: number): 'RELEASE' | 'NOTHING_HELD' | 'MISMATCH' {
  if (heldXaf !== expectedXaf) return 'MISMATCH';
  // All refunded, nothing left: no entry to write. 08-07 closes such an escrow as refunded.
  return heldXaf === 0 ? 'NOTHING_HELD' : 'RELEASE';
}

/** Past its time by more than this, a release is no longer « under way »: it fails at every run (the margin and the 10 min job are well inside). */
export const RELEASE_OVERDUE_MS = HOUR;

/** What the order's page says of a release that is on: still to come, under way, or not happening. `now` is the database's clock. */
export function releaseProgress(releasesFrom: Date, now: Date): 'HELD' | 'RELEASING' | 'HELD_STOPPED' {
  if (releasesFrom > now) return 'HELD';
  return now.getTime() - releasesFrom.getTime() > RELEASE_OVERDUE_MS ? 'HELD_STOPPED' : 'RELEASING';
}

/** Below it a dispute would find its money gone: the reader has 24 h (rule R4). */
export const ESCROW_RELEASE_HOURS_MIN = 24;
const ESCROW_RELEASE_HOURS_MAX = 720;

/**
 * `ESCROW_RELEASE_HOURS` (24, up to 720) and `ESCROW_RELEASE_ENABLED` (`true` or `false`), read when
 * the API starts: a bad value stops it, naming the variable, never read as the default.
 */
export function escrowReleaseConfig(env: NodeJS.ProcessEnv = process.env): { hours: number; enabled: boolean } {
  const raw = env.ESCROW_RELEASE_HOURS?.trim() || String(ESCROW_RELEASE_HOURS_MIN);
  const hours = Number(raw);
  if (!/^\d+$/.test(raw) || hours < ESCROW_RELEASE_HOURS_MIN || hours > ESCROW_RELEASE_HOURS_MAX)
    throw new Error(`ESCROW_RELEASE_HOURS must be a whole number of hours from ${ESCROW_RELEASE_HOURS_MIN} to ${ESCROW_RELEASE_HOURS_MAX}`);
  const enabled = env.ESCROW_RELEASE_ENABLED?.trim() || 'true';
  if (enabled !== 'true' && enabled !== 'false') throw new Error('ESCROW_RELEASE_ENABLED must be true or false');
  return { hours, enabled: enabled === 'true' };
}
