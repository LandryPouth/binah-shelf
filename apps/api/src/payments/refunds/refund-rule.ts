import { operatorOf } from '../../common/phone/cameroon-phone.js';
import type { DisputeOutcomeBy, PaymentOperator, PaymentOrderOutcome, RefundCause } from '../../generated/prisma/enums.js';
import { refundedFees } from '../../pricing/public/index.js';
import { DISBURSEMENT_MAX_XAF } from '../disbursements/disbursement-rule.js';
import { type EscrowOrder, escrowParts } from '../escrow-parts.js';

/*
 * The rules of a refund (story 08-07), pure: what is given back, why, and whether it may leave by
 * itself. Nobody types an amount: it comes from the order's frozen amounts, what is held, and the
 * lines a dispute named.
 */

/** Why the money of a collection that paid nothing goes back. A new outcome does not compile without its cause. */
export const SET_ASIDE_CAUSE = {
  ALREADY_PAID: 'DOUBLE_PAYMENT',
  SHOP_SUSPENDED: 'SHOP_SUSPENDED_PAID',
  EXPIRED: 'LATE_PAYMENT',
  RELEASED: 'LATE_PAYMENT',
  PAYMENT_EXPIRED: 'LATE_PAYMENT',
  CANCELLED: 'LATE_PAYMENT',
  NOT_FOUND: 'LATE_PAYMENT',
} as const satisfies Record<Exclude<PaymentOrderOutcome, 'PAID'>, RefundCause>;

/** The outcomes of a payment that came too late: what « Argent » counts (08-09) is what is refunded as late. */
export const LATE_OUTCOMES = (Object.keys(SET_ASIDE_CAUSE) as (keyof typeof SET_ASIDE_CAUSE)[]).filter((outcome) => SET_ASIDE_CAUSE[outcome] === 'LATE_PAYMENT');

/** Who settled the dispute says which cause it is. */
export const DISPUTE_CAUSE = { SHOP: 'DISPUTE_AGREED', OWNER: 'DISPUTE_DECIDED' } as const satisfies Record<DisputeOutcomeBy, RefundCause>;

/** The refunds taken from an order's held money: the ones its shop is told of. The others give back money that never was its. */
export const HELD_CAUSES: readonly RefundCause[] = ['DISPUTE_AGREED', 'DISPUTE_DECIDED', 'SHOP_CANCELLED', 'NOT_HANDED_OVER_7D', 'OWNER'];

/** A refund that cannot be written as asked: nothing is. Its code only. */
export class RefundRefused extends Error {
  constructor(readonly code: 'HELD_MISMATCH' | 'UNKNOWN_LINE' | 'ABOVE_HELD') {
    super(`refund refused: ${code}`);
    this.name = 'RefundRefused';
  }
}

export type RefundLine = { orderItemId: string; quantity: number; unitPriceXaf: number };

export type HeldRefund = {
  amountXaf: number;
  /** The refunded books alone, without fee nor delivery. */
  booksXaf: number;
  /** Nothing is left held once it is booked. */
  whole: boolean;
  items: { orderItemId: string; quantity: number; amountXaf: number }[];
};

/**
 * What a refund of an order's held money gives back. `lines`: those not refunded yet;
 * `refundedBooksXaf`: the books refunded before; `heldXaf`: what the ledger holds now, which must be
 * the order's parts. `ALL`: everything held, delivery and fees included. Some lines: their price and
 * their part of the reader's fee (`refundedFees`, 08-03), never delivery nor the shop's fee. Never
 * above what is held. Null: nothing is held any more.
 */
export function heldRefund(order: EscrowOrder, lines: readonly RefundLine[], refundedBooksXaf: number, heldXaf: number, asked: 'ALL' | { itemIds: readonly string[] }): HeldRefund | null {
  const parts = escrowParts(order, refundedBooksXaf);
  if (heldXaf !== parts.shopXaf + parts.revenueXaf) throw new RefundRefused('HELD_MISMATCH');
  if (heldXaf === 0) return null;
  const chosen = asked === 'ALL' ? lines : lines.filter((line) => asked.itemIds.includes(line.orderItemId));
  if (asked !== 'ALL' && (chosen.length === 0 || chosen.length !== asked.itemIds.length)) throw new RefundRefused('UNKNOWN_LINE');
  const items = chosen.map(({ orderItemId, quantity, unitPriceXaf }) => ({ orderItemId, quantity, amountXaf: quantity * unitPriceXaf }));
  const booksXaf = asked === 'ALL' ? order.booksXaf - refundedBooksXaf : items.reduce((sum, item) => sum + item.amountXaf, 0);
  if (booksXaf > order.booksXaf - refundedBooksXaf) throw new RefundRefused('ABOVE_HELD');
  const amountXaf = asked === 'ALL' ? heldXaf : booksXaf + refundedFees(order, refundedBooksXaf, booksXaf).buyerFeeXaf;
  if (amountXaf > heldXaf) throw new RefundRefused('ABOVE_HELD');
  return { amountXaf, booksXaf, whole: amountXaf === heldXaf, items };
}

/** The number that paid, as the payment kept it. `lastTry`: the paid operation is its intent's latest. */
export type Payer = { msisdn: string; operator: PaymentOperator; lastTry: boolean };

export type WaitingReason = 'NUMBER_UNKNOWN' | 'ABOVE_MAX' | 'ORANGE_NUMBER' | 'DAILY_LIMIT';

const NATIONAL_MOBILE = /^6[0-9]{8}$/;

/** The operator to send under: the number's prefix when it says one, else what the payment was. */
export const payerOperator = (msisdn: string, paidAs: PaymentOperator): PaymentOperator => operatorOf(msisdn) ?? paidAs;

/**
 * Why a refund waits instead of leaving, or null. A later try may have changed the intent's number,
 * so only the latest one's is the payer's. `toOrange` lifts the Orange wait (MMGate, question 15:
 * whether another SIM may pay an Orange code). Last, the day's limit (`roomXaf`, 08-14): above what
 * is left the job would stop all the money going out, so the refund waits and is tried again.
 */
export function waitingReason({ msisdn, operator, lastTry }: Payer, amountXaf: number, toOrange: boolean, roomXaf: number): WaitingReason | null {
  if (!lastTry || !NATIONAL_MOBILE.test(msisdn)) return 'NUMBER_UNKNOWN';
  if (amountXaf > DISBURSEMENT_MAX_XAF) return 'ABOVE_MAX';
  if (!toOrange && (operator === 'ORANGE' || operatorOf(msisdn) === 'ORANGE')) return 'ORANGE_NUMBER';
  if (amountXaf > roomXaf) return 'DAILY_LIMIT';
  return null;
}

/**
 * `REFUND_TO_ORANGE` (`on` or `off`, off unset), read when the API starts: off, a refund to an Orange
 * number waits for the owner. A bad value stops the API, never read as the default.
 */
export function refundConfig(env: NodeJS.ProcessEnv = process.env): { toOrange: boolean } {
  const raw = env.REFUND_TO_ORANGE?.trim() || 'off';
  if (raw !== 'on' && raw !== 'off') throw new Error('REFUND_TO_ORANGE must be on or off');
  return { toOrange: raw === 'on' };
}
