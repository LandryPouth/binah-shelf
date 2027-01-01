import { DISBURSEMENT_MAX_XAF } from '../disbursements/disbursement-rule.js';

/*
 * The rules of the 10:00 payouts (story 08-06), pure. One payout per shop per day, of what the shop
 * has available, from 500 F, 500 000 F at most; the batch leaves 10 % of 08-14's day's limit to the
 * readers' refunds. Days and hours are Douala's (UTC+1, no summer time).
 */

/** The owner's decision 6, not a setting. */
export const PAYOUT_MIN_XAF = 500;
export const PAYOUT_HOUR = 10;
/** One payout has one disbursement: its limit. What is above stays available for the next day. */
export const PAYOUT_MAX_XAF = DISBURSEMENT_MAX_XAF;
/** The last hour of the passes that catch up (10:00 to 11:59). */
const LAST_PASS_HOUR = 11;
/** The share of 08-14's day's limit the batch may fill, in percent. */
const BATCH_SHARE_PERCENT = 90;

const DOUALA_OFFSET_MS = 3_600_000;
const DAY_MS = 24 * 3_600_000;

export const payoutAmountXaf = (availableXaf: number): number | null => (availableXaf < PAYOUT_MIN_XAF ? null : Math.min(availableXaf, PAYOUT_MAX_XAF));

export const batchLimitXaf = (dailyMaxXaf: number): number => Math.floor((dailyMaxXaf * BATCH_SHARE_PERCENT) / 100);

const douala = (at: Date) => new Date(at.getTime() + DOUALA_OFFSET_MS);

/** Douala's calendar day of `at`, `YYYY-MM-DD`. */
export const doualaDay = (at: Date): string => douala(at).toISOString().slice(0, 10);

/** Whether `at` is within the batch's passes, whatever the clock that woke the job says. */
export const batchHour = (at: Date): boolean => {
  const hour = douala(at).getUTCHours();
  return hour >= PAYOUT_HOUR && hour <= LAST_PASS_HOUR;
};

/** The next 10:00 a shop can be paid at: today's before it, unless today has its payout. */
export function nextPayoutAt(now: Date, paidToday: boolean): Date {
  const today = Date.parse(`${doualaDay(now)}T${PAYOUT_HOUR}:00:00+01:00`);
  return new Date(!paidToday && now.getTime() < today ? today : today + DAY_MS);
}

export type PayoutState = 'SENDING' | 'CHECKING' | 'SUSPENDED' | 'OWING' | 'BELOW_MIN' | 'NUMBER_REFUSED' | 'NO_NUMBER' | 'NUMBER_LATER' | 'PAUSED' | 'PLANNED';

export type PayoutFacts = {
  /** A payout is QUEUED. */
  sending: boolean;
  /** A payout is HELD or UNKNOWN. */
  checking: boolean;
  suspended: boolean;
  availableXaf: number;
  /** MMGate refused the payable number. */
  refused: boolean;
  /** A number may be paid now. */
  payable: boolean;
  /** A confirmed number waits for its date. */
  scheduled: boolean;
  /** The gate stopped, `MONEY_OUT` off or the batch disabled. */
  paused: boolean;
};

/** What the shop reads: the first that is true. */
export function payoutState(facts: PayoutFacts): PayoutState {
  if (facts.sending) return 'SENDING';
  if (facts.checking) return 'CHECKING';
  if (facts.suspended) return 'SUSPENDED';
  if (facts.availableXaf < 0) return 'OWING';
  if (facts.availableXaf < PAYOUT_MIN_XAF) return 'BELOW_MIN';
  if (facts.payable && facts.refused) return 'NUMBER_REFUSED';
  if (!facts.payable) return facts.scheduled ? 'NUMBER_LATER' : 'NO_NUMBER';
  return facts.paused ? 'PAUSED' : 'PLANNED';
}
