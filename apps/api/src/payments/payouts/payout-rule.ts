import { DISBURSEMENT_MAX_XAF } from '../disbursements/disbursement-rule.js';

/*
 * The rules of the 10:00 payouts (story 08-06), pure. One payout per shop per day, of what the shop
 * has available, from 500 F, 500 000 F at most and never above the batch's share of 08-14's day's
 * limit; the batch leaves 10 % of that limit to the readers' refunds. Days and hours are Douala's (UTC+1, no summer time).
 */

/** The owner's decision 6, not a setting. */
export const PAYOUT_MIN_XAF = 500;
export const PAYOUT_HOUR = 10;
/** One payout has one disbursement: its limit. What is above stays available for the next day. */
export const PAYOUT_MAX_XAF = DISBURSEMENT_MAX_XAF;
/** The last hour of the passes that catch up (10:00 to 11:59). */
const LAST_PASS_HOUR = 11;
/** The minute of that hour's last pass: 11:50. */
const LAST_PASS_MINUTE = 50;
/** The share of 08-14's day's limit the batch may fill, in percent. */
const BATCH_SHARE_PERCENT = 90;

const DOUALA_OFFSET_MS = 3_600_000;
const DAY_MS = 24 * 3_600_000;

export const batchLimitXaf = (dailyMaxXaf: number): number => Math.floor((dailyMaxXaf * BATCH_SHARE_PERCENT) / 100);

/** The most one payout can be: a day's limit lowered by the environment lowers it too, or a large shop would never fit. */
export const payoutCapXaf = (dailyMaxXaf: number): number => Math.min(PAYOUT_MAX_XAF, batchLimitXaf(dailyMaxXaf));

/** What leaves out of `availableXaf`, `capXaf` at most; null under 500 F, which MMGate is never asked. */
export function payoutAmountXaf(availableXaf: number, capXaf: number): number | null {
  const amount = Math.min(availableXaf, capXaf);
  return amount < PAYOUT_MIN_XAF ? null : amount;
}

type LatestPayout = { status: string; reason: string | null; numberClearedAt: Date | null; payoutNumber: { msisdn: string } } | null;

/**
 * MMGate refused these digits (310) on the shop's latest payout, and nobody has said since that they
 * are good. The digits, not the row: the same number typed again is still refused.
 */
export const numberRefused = (latest: LatestPayout, msisdn: string): boolean => latest?.status === 'FAILED' && latest.reason === 'BAD_NUMBER' && !latest.numberClearedAt && latest.payoutNumber.msisdn === msisdn;

const douala = (at: Date) => new Date(at.getTime() + DOUALA_OFFSET_MS);

/** Douala's calendar day of `at`, `YYYY-MM-DD`. */
export const doualaDay = (at: Date): string => douala(at).toISOString().slice(0, 10);

/** Whether `at` is within the batch's passes, whatever the clock that woke the job says. */
export const batchHour = (at: Date): boolean => {
  const hour = douala(at).getUTCHours();
  return hour >= PAYOUT_HOUR && hour <= LAST_PASS_HOUR;
};

/**
 * The 10:00 of the passes a shop can next be paid at: today's until the last pass (11:50), even once
 * past, unless today has its payout; else tomorrow's.
 */
export function nextPayoutAt(now: Date, paidToday: boolean): Date {
  const today = Date.parse(`${doualaDay(now)}T${PAYOUT_HOUR}:00:00+01:00`);
  const lastPass = today + (LAST_PASS_HOUR - PAYOUT_HOUR) * 3_600_000 + LAST_PASS_MINUTE * 60_000;
  return new Date(!paidToday && now.getTime() < lastPass ? today : today + DAY_MS);
}

export type PayoutState = 'SENDING' | 'WAITING' | 'CHECKING' | 'SUSPENDED' | 'OWING' | 'BELOW_MIN' | 'NUMBER_REFUSED' | 'NO_NUMBER' | 'NUMBER_LATER' | 'PAUSED' | 'PLANNED';

export type PayoutFacts = {
  /** A payout is QUEUED. */
  sending: boolean;
  /** Nothing of it is being asked, and no send leaves now: the gate stopped or `MONEY_OUT` off. */
  waiting: boolean;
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
  if (facts.sending) return facts.waiting ? 'WAITING' : 'SENDING';
  if (facts.checking) return 'CHECKING';
  // A debt first: a suspended shop that owes has nothing kept for it.
  if (facts.availableXaf < 0) return 'OWING';
  if (facts.suspended) return 'SUSPENDED';
  if (facts.availableXaf < PAYOUT_MIN_XAF) return 'BELOW_MIN';
  // A replacement already confirmed: the shop has done what « refused » asks.
  if (facts.payable && facts.refused) return facts.scheduled ? 'NUMBER_LATER' : 'NUMBER_REFUSED';
  if (!facts.payable) return facts.scheduled ? 'NUMBER_LATER' : 'NO_NUMBER';
  return facts.paused ? 'PAUSED' : 'PLANNED';
}
