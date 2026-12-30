import type { OrderStatus, PaymentOrderOutcome, ProviderOperationState } from '../generated/prisma/enums.js';
import type { PaymentFailure, ReaderPaymentState } from './payments.dto.js';

/** The operation states that block a new collection: open, or unknown (never resent, G9). */
export const OPEN_OPERATION_STATES = ['SENDING', 'ACCEPTED', 'PENDING', 'UNKNOWN'] as const satisfies readonly ProviderOperationState[];
/** The states the polling job reads (they have an IDOPER). */
export const POLLED_OPERATION_STATES = ['ACCEPTED', 'PENDING'] as const satisfies readonly ProviderOperationState[];

/** Order statuses before or without a payment: any other one is paid (and maybe further). */
const UNPAID: readonly OrderStatus[] = ['PENDING_PAYMENT', 'PAYMENT_EXPIRED', 'CANCELLED'];

/** What the operation row keeps of its last answer (`raw.kind`): `normalise`'s kind, or `unreachable`. */
export function answerKindOf(raw: unknown): string | null {
  return typeof raw === 'object' && raw !== null && 'kind' in raw && typeof raw.kind === 'string' ? raw.kind : null;
}

/**
 * The reader's view of their payment (story 08-01): `PAID` once the order is paid; `WAITING_PHONE`
 * while the operator waits for their code; `CHECKING` when nobody knows yet (a timeout, a check past
 * 24 h, or money received for an order that could no longer be paid: it is refunded by 08-07);
 * `FAILED` once refused or never sent, with why.
 */
export function readerState(
  orderStatus: OrderStatus,
  operation: { state: ProviderOperationState; orderOutcome: PaymentOrderOutcome | null; raw: unknown } | null,
): { state: ReaderPaymentState; failure: PaymentFailure | null } {
  // Paid through this operation: paid, whatever the order became since (a shop's refusal is a refund, 08-07).
  if (operation?.state === 'SUCCEEDED' && operation.orderOutcome === 'PAID') return { state: 'PAID', failure: null };
  if (!UNPAID.includes(orderStatus)) return { state: 'PAID', failure: null };
  if (!operation) return { state: 'FAILED', failure: 'UNAVAILABLE' };
  switch (operation.state) {
    case 'SENDING':
    case 'ACCEPTED':
    case 'PENDING':
      return { state: 'WAITING_PHONE', failure: null };
    case 'UNKNOWN':
    case 'REQUIRES_REVIEW':
      return { state: 'CHECKING', failure: null };
    case 'SUCCEEDED':
      return { state: operation.orderOutcome === 'PAID' ? 'PAID' : 'CHECKING', failure: null };
    case 'CANCELLED':
      return { state: 'FAILED', failure: failureOf(answerKindOf(operation.raw)) };
  }
}

function failureOf(kind: string | null): PaymentFailure {
  if (kind === 'cancelled') return 'REFUSED';
  if (kind === 'duplicate') return 'DUPLICATE';
  if (kind === 'bad_number') return 'BAD_NUMBER';
  return 'UNAVAILABLE';
}
