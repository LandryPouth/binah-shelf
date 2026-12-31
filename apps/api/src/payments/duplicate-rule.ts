import type { ProviderOperationState } from '../generated/prisma/enums.js';
import { answerKindOf, OPEN_OPERATION_STATES } from './payment-state.js';
import type { DuplicateStep, OtherState, PaymentOperatorName } from './payments.dto.js';
import { POLL_GIVE_UP_AFTER_MS } from './poll-schedule.js';

/**
 * The same request (same number, same amount) asked again (story 08-11): MMGate answers 600 for
 * about 10 minutes. Pure: « Payer » and the payment page use these same functions, so the refusal
 * and the screen cannot disagree. Every time is the database's.
 */

/** After its own 600, an order waits this long before it may confirm (owner decision 10). */
export const DUPLICATE_WAIT_MS = 5 * 60_000;
/** MMGate's window: a request under way on another order is not asked again within it. */
export const OTHER_REQUEST_LIVE_MS = 10 * 60_000;
/** An older request still not final is asked about as long as the job follows one. */
export const OTHER_REQUEST_FOLLOWED_MS = POLL_GIVE_UP_AFTER_MS;
/** Money just received for another order: asked about during this long. */
export const OTHER_REQUEST_RECEIVED_MS = 10 * 60_000;

/**
 * The least time left on the reservation to ask for a payment: to find the phone, type the code and
 * be read by the job. With Orange the reader has 3 minutes to dial, then 1 to be read.
 */
export const MIN_HOLD_LEFT_MS: Record<PaymentOperatorName, number> = { MTN: 2 * 60_000, ORANGE: 4 * 60_000 };

/** This order's latest try, a 600, and when it may be confirmed. */
export type OwnRefusal = { operationId: string; waitUntil: Date };

/**
 * `latest`: the order's newest operation; the caller checks that the number sent is the one it was
 * for, and says whether the amount to ask still is (`sameAmount`). `raw.etat` is kept only of a 600
 * that came with fields we did not expect: a phone may have been asked, so it cannot be confirmed,
 * its wait is the reservation itself, whatever the amount.
 */
export function ownRefusal(latest: { id: string; state: ProviderOperationState; raw: unknown; settledAt: Date | null } | null, heldUntil: Date, sameAmount = true): OwnRefusal | null {
  if (!latest || latest.state !== 'CANCELLED' || answerKindOf(latest.raw) !== 'duplicate' || !latest.settledAt) return null;
  const odd = typeof latest.raw === 'object' && latest.raw !== null && 'etat' in latest.raw;
  if (!odd && !sameAmount) return null;
  return { operationId: latest.id, waitUntil: odd ? heldUntil : new Date(latest.settledAt.getTime() + DUPLICATE_WAIT_MS) };
}

/** A collection of the same account, number and amount, on another order. */
export type OtherRow = { orderRef: string; state: ProviderOperationState; createdAt: Date; settledAt: Date | null };
/** `waitUntil`: nothing is sent before it, confirmed or not; null once a confirmation is enough. */
export type OtherRequest = { orderRef: string; state: OtherState; waitUntil: Date | null };

/** The one request to name: under way since less than 10 minutes, else older, else just received; the newest of those. */
export function otherRequest(rows: readonly OtherRow[], now: Date): OtherRequest | null {
  const found: Array<OtherRequest & { rank: number; asked: number }> = [];
  for (const row of rows) {
    const asked = row.createdAt.getTime();
    const age = now.getTime() - asked;
    if ((OPEN_OPERATION_STATES as readonly ProviderOperationState[]).includes(row.state)) {
      if (age < OTHER_REQUEST_LIVE_MS) found.push({ orderRef: row.orderRef, state: 'OPEN', waitUntil: new Date(asked + OTHER_REQUEST_LIVE_MS), rank: 0, asked });
      else if (age < OTHER_REQUEST_FOLLOWED_MS) found.push({ orderRef: row.orderRef, state: 'OPEN', waitUntil: null, rank: 1, asked });
    } else if (row.state === 'SUCCEEDED' && row.settledAt && now.getTime() - row.settledAt.getTime() < OTHER_REQUEST_RECEIVED_MS) {
      found.push({ orderRef: row.orderRef, state: 'RECEIVED', waitUntil: null, rank: 2, asked });
    }
  }
  const [first] = found.sort((a, b) => a.rank - b.rank || b.asked - a.asked);
  return first ? { orderRef: first.orderRef, state: first.state, waitUntil: first.waitUntil } : null;
}

/** What holds « Payer » back: this order's own refusal (`here`), another order's request, or both. */
export type DuplicateRule = { here: boolean; waitUntil: Date | null; other: OtherRequest | null };

export function duplicateRule(own: OwnRefusal | null, other: OtherRequest | null): DuplicateRule | null {
  if (!own && !other) return null;
  const ends = [own?.waitUntil, other?.waitUntil].filter((end): end is Date => Boolean(end));
  return { here: own !== null, waitUntil: ends.length > 0 ? new Date(Math.max(...ends.map((end) => end.getTime()))) : null, other };
}

/** What the reader was shown of the other request, as they send it back. */
export type ShownRequest = { orderRef: string; state: OtherState };

/** « Payer quand même »: the yes, and the other request exactly as it is found now. */
export function confirmsRequest(rule: DuplicateRule, confirmDuplicate: boolean | undefined, shown: ShownRequest | undefined): boolean {
  if (confirmDuplicate !== true) return false;
  if (!rule.other) return shown === undefined;
  return shown?.orderRef === rule.other.orderRef && shown.state === rule.other.state;
}

/** Whole seconds until `deadline`, rounded up. */
export const secondsUntil = (deadline: Date, now: Date): number => Math.max(0, Math.ceil((deadline.getTime() - now.getTime()) / 1000));

/**
 * Whether the reservation still leaves this operator's minimum once the wait that ends at `waitUntil`
 * is over: a wait is only promised when it does.
 */
export const payableAfter = (holdExpiresAt: Date, waitUntil: Date | null, operator: PaymentOperatorName, now: Date): boolean =>
  holdExpiresAt.getTime() - Math.max(now.getTime(), waitUntil?.getTime() ?? 0) >= MIN_HOLD_LEFT_MS[operator];

/** Whole seconds during which a number of `operator` can still be asked: the reservation less its minimum. */
export const askableSeconds = (holdExpiresAt: Date, operator: PaymentOperatorName, now: Date): number => secondsUntil(new Date(holdExpiresAt.getTime() - MIN_HOLD_LEFT_MS[operator]), now);

export type DuplicateScreen = { step: DuplicateStep; secondsLeft: number | null; canPayOther: boolean; other: ShownRequest | null };

/** What the payment page is told of this order's 600. CLOSED: the reservation ends too soon to use this number again. */
export function duplicateScreen(rule: DuplicateRule, holdExpiresAt: Date, operator: PaymentOperatorName, now: Date): DuplicateScreen {
  const end = Math.max(now.getTime(), rule.waitUntil?.getTime() ?? 0);
  const step: DuplicateStep = !payableAfter(holdExpiresAt, rule.waitUntil, operator, now) ? 'CLOSED' : end > now.getTime() ? 'WAIT' : 'READY';
  return {
    step,
    secondsLeft: step === 'WAIT' ? secondsUntil(new Date(end), now) : null,
    // MTN's minimum is the shortest: below it no number can be asked.
    canPayOther: holdExpiresAt.getTime() - now.getTime() >= MIN_HOLD_LEFT_MS.MTN,
    other: rule.other ? { orderRef: rule.other.orderRef, state: rule.other.state } : null,
  };
}
