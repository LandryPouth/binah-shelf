import type { ReliabilityFaultKind } from '../../generated/prisma/enums.js';

/*
 * The reliability scale (story 18-01), the same for a reader and a shop: one table of weights with no
 * party in it, one level, one duration. Pure; the web never computes a level.
 */

/** Nothing before this instant ever counts: the merge day at 00:00 in Douala (set at the story's closure). */
export const RELIABILITY_SINCE = new Date('2027-01-02T00:00:00+01:00');

/** Injects another start into the tests; in the app it is `RELIABILITY_SINCE`. */
export const RELIABILITY_CONFIG = Symbol('RELIABILITY_CONFIG');
export type ReliabilityConfig = { since: Date };

/** The weight of each fault, in half points (no float in the database): 2 is one point. */
export const FAULT_HALF_POINTS: Readonly<Record<ReliabilityFaultKind, number>> = {
  DISPUTE_LOST: 2,
  // Replaces DISPUTE_LOST when the owner ticks bad faith: twice as heavy.
  DISPUTE_BAD_FAITH: 4,
  ACCEPT_DEADLINE_MISSED: 1,
  LISTING_MISLEADING: 2,
};

export const RELIABILITY_LEVELS = ['NEW', 'VERY_RELIABLE', 'RELIABLE', 'TO_WATCH'] as const;
export type ReliabilityLevel = (typeof RELIABILITY_LEVELS)[number];

/**
 * The level of `handed` orders that count and `halfPoints` of live faults. With p = faults:
 * under `handed + p < 3` NEW; else `rate = (handed + 2.7) / (handed + p + 3)`, ≥ 0.95 VERY_RELIABLE,
 * ≥ 0.85 RELIABLE, below TO_WATCH. Written in integers (the inequalities multiplied out, p being
 * `halfPoints / 2`): 5.7 / 6 lands exactly on 0.95 and a float would decide.
 */
export function levelOf(handed: number, halfPoints: number): ReliabilityLevel {
  if (2 * handed + halfPoints < 6) return 'NEW';
  if (2 * handed >= 19 * halfPoints + 6) return 'VERY_RELIABLE';
  if (6 * handed + 6 >= 17 * halfPoints) return 'RELIABLE';
  return 'TO_WATCH';
}

/** The same calendar day one year later, UTC: until when a fact or a fault counts. */
export function countsUntil(at: Date): Date {
  const until = new Date(at);
  until.setUTCFullYear(until.getUTCFullYear() + 1);
  return until;
}

/** The same calendar day one year earlier, UTC: what is older than this no longer counts. */
export function yearBefore(now: Date): Date {
  const since = new Date(now);
  since.setUTCFullYear(since.getUTCFullYear() - 1);
  return since;
}
