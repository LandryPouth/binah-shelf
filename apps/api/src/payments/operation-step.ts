import type { ProviderAnswer } from './provider/normalise.js';

/**
 * What one provider answer does to a collection's operation (story 08-01), decided in one place for
 * the « Payer » call and the polling job:
 * - `ACCEPTED`: MMGate inserted it, follow its IDOPER;
 * - `PENDING`: still waiting for the payer's code;
 * - `SUCCEEDED`: paid: the order is paid in the same unit of work (`markPaidIn`);
 * - `CANCELLED`: final, nothing taken;
 * - `UNKNOWN`: nobody knows whether money moved (a timeout, an answer we cannot read to a collect):
 *   never resent (G9), resolved by its IDOPER or by the owner (08-09);
 * - `WAIT`: no news (unreachable, unreadable): the operation keeps its state and is read again.
 * `report`: an answer that is ours to fix, that we cannot read, or a collect nobody answered (money
 * may move and only the owner can tell), sent to Sentry by its kind only.
 */
export type OperationStep = {
  to: 'ACCEPTED' | 'PENDING' | 'SUCCEEDED' | 'CANCELLED' | 'UNKNOWN' | 'WAIT';
  idoper?: string;
  report: boolean;
};

/** What the operation row keeps of an answer (`raw`): its kind and what `normalise` kept, never a URL, a token or a number. */
export type StoredAnswer = { kind: string } & Record<string, string | number | null>;

/** `collect`'s answer, or `unreachable` when the call timed out or never left. */
export function stepAfterCollect(answer: ProviderAnswer | 'unreachable'): OperationStep {
  if (answer === 'unreachable') return { to: 'UNKNOWN', report: true };
  switch (answer.kind) {
    case 'accepted':
      return { to: 'ACCEPTED', idoper: answer.idoper, report: answer.unexpected !== undefined };
    case 'duplicate':
      return { to: 'CANCELLED', report: answer.unexpected !== undefined };
    case 'cancelled':
    case 'bad_number':
      return { to: 'CANCELLED', report: false };
    // Nothing was created: final for this operation, and ours (or MMGate's) to fix.
    case 'not_sent':
    case 'auth':
    case 'invalid':
    case 'ceiling':
    case 'balance':
    case 'modem_liquidity':
      return { to: 'CANCELLED', report: true };
    // A collect never answers these: we cannot tell whether MMGate inserted it.
    case 'identification':
    case 'pending':
    case 'succeeded':
    case 'not_found':
    case 'solde':
    case 'unknown':
      return { to: 'UNKNOWN', report: true };
  }
}

/** A status read's answer (`GET /v2/transactions/{IDOPER}`), or `unreachable`. */
export function stepAfterStatus(answer: ProviderAnswer | 'unreachable'): OperationStep {
  if (answer === 'unreachable') return { to: 'WAIT', report: false };
  switch (answer.kind) {
    case 'succeeded':
      return { to: 'SUCCEEDED', report: false };
    case 'pending':
      return { to: 'PENDING', report: false };
    case 'cancelled':
      return { to: 'CANCELLED', report: false };
    // Never read as a success or a failure: read again until 24 h, then the owner (08-09).
    case 'not_found':
    case 'auth':
    case 'invalid':
    case 'unknown':
    case 'accepted':
    case 'not_sent':
    case 'duplicate':
    case 'modem_liquidity':
    case 'ceiling':
    case 'balance':
    case 'bad_number':
    case 'identification':
    case 'solde':
      return { to: 'WAIT', report: true };
  }
}

/** The row's copy of an answer. */
export function storedAnswer(answer: ProviderAnswer | 'unreachable'): StoredAnswer {
  if (answer === 'unreachable') return { kind: 'unreachable' };
  switch (answer.kind) {
    case 'unknown':
      return { kind: 'unknown', route: answer.raw.route, etat: answer.raw.etat, codeInterpretation: answer.raw.codeInterpretation };
    case 'modem_liquidity':
      return { kind: 'modem_liquidity', max: answer.max };
    case 'solde':
      return { kind: 'solde' };
    case 'accepted':
    case 'duplicate':
      return {
        kind: answer.kind,
        ...(answer.unexpected ? { etat: answer.unexpected.etat, codeInterpretation: answer.unexpected.codeInterpretation } : {}),
        // Which of the two differs, never the amount or the number answered (story 08-14).
        ...(answer.kind === 'accepted' && answer.mismatch ? { mismatch: answer.mismatch } : {}),
      };
    default:
      return { kind: answer.kind };
  }
}
