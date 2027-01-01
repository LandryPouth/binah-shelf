import type { ProviderOperationState } from '../../generated/prisma/enums.js';
import type { ProviderAnswer } from '../provider/normalise.js';

/*
 * The rules of the money going out (story 08-14), pure: what an answer to `disburse` does, the next
 * piece after a 311, and what a disbursement becomes from its operations. `disburse` has no
 * idempotency key, no cancel and no way back: nothing here sends again what may have left.
 */

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** Per disbursement (a CHECK says it too): raised by a migration, on purpose. */
export const DISBURSEMENT_MAX_XAF = 500_000;
/** No piece under this, and none leaving less than this. */
export const PIECE_MIN_XAF = 500;
/** Foreseen pieces of one disbursement, past which it waits. */
export const PIECES_MAX = 10;
/** At this many refusals (311 or 600) within 24 h, it is held. */
export const REFUSALS_MAX = 6;
const REFUSALS_WINDOW_MS = 24 * HOUR;
/** After a 311 without a usable capacity, or when no piece can be asked. */
export const NO_PIECE_WAIT_MS = 30 * MINUTE;
/** After a 600 we can explain: MMGate says « about 10 minutes ». */
export const DUPLICATE_WAIT_MS = 15 * MINUTE;
/**
 * How old, at most, the request a 600 repeats may be: MMGate's own « about 10 minutes », no more. An
 * older one of ours cannot be what it repeats. The next send still waits `DUPLICATE_WAIT_MS`.
 */
export const TWIN_WINDOW_MS = 10 * MINUTE;

/** Why money stops leaving, for everyone, until the owner restarts it. */
export type GateStopCode = 'CEILING' | 'BALANCE' | 'AUTH' | 'IDENTIFICATION' | 'UNKNOWN_ANSWER' | 'DAILY_LIMIT' | 'MISMATCH';
export type HeldReason = 'ORIGIN_REFUSED' | 'IDENTIFICATION' | 'INVALID_REQUEST' | 'TRIES_EXHAUSTED' | 'NOT_SENT' | 'ABOVE_DAILY_LIMIT';
export type FailedReason = 'REFUSED' | 'BAD_NUMBER' | 'CANCELLED';

/** `disburse`'s answer; `unreachable`: a timeout or the network; `not_called`: the call was never made. */
export type DisburseAnswer = ProviderAnswer | 'unreachable' | 'not_called';

export type AnswerDecision = {
  to: 'ACCEPTED' | 'CANCELLED' | 'UNKNOWN';
  idoper?: string;
  stop: GateStopCode | null;
  report: boolean;
};

const NOBODY_KNOWS: AnswerDecision = { to: 'UNKNOWN', stop: 'UNKNOWN_ANSWER', report: true };
const nothingSent = (stop: GateStopCode | null, report = false): AnswerDecision => ({ to: 'CANCELLED', stop, report });

/**
 * What an answer to `disburse` does to its operation and to the gate. `twin`: we have another
 * operation with an IDOPER, the same number and amount, under 10 min old, which a plain 600 then
 * repeats. Without it, something outside our records sent that request: the money may have left.
 */
export function decideAnswer(answer: DisburseAnswer, twin: boolean): AnswerDecision {
  if (answer === 'not_called') return nothingSent(null);
  if (answer === 'unreachable') return NOBODY_KNOWS;
  switch (answer.kind) {
    case 'accepted':
      // Another amount or number than asked: the operation is followed, never sent again, and all else stops.
      return { to: 'ACCEPTED', idoper: answer.idoper, stop: answer.mismatch ? 'MISMATCH' : null, report: answer.unexpected !== undefined };
    case 'modem_liquidity':
    case 'bad_number':
      return nothingSent(null);
    case 'invalid':
      return nothingSent(null, true);
    case 'ceiling':
      return nothingSent('CEILING');
    case 'balance':
      return nothingSent('BALANCE');
    case 'auth':
      return nothingSent('AUTH');
    case 'identification':
      return nothingSent('IDENTIFICATION', true);
    case 'duplicate':
      return !answer.unexpected && twin ? nothingSent(null) : NOBODY_KNOWS;
    // « Not sent » (301 without an IDOPER) is not taken at its word; the rest, a payout never answers.
    case 'not_sent':
    case 'unknown':
    case 'pending':
    case 'succeeded':
    case 'cancelled':
    case 'not_found':
    case 'solde':
      return NOBODY_KNOWS;
  }
}

/** The capacity a 311 gave, rounded down, when pieces can be made of it: 500 or more, below what was refused. */
export function usableCapacity(max: number | null, refusedXaf: number): number | null {
  if (max === null) return null;
  const capacity = Math.floor(max);
  return capacity >= PIECE_MIN_XAF && capacity < refusedXaf ? capacity : null;
}

/**
 * The amount of the next call: the whole unpaid part without a capacity; else the largest amount up
 * to it never asked for this disbursement (MMGate answers 600 to the same number and amount), of 500
 * or more, leaving 0 or 500 or more. Null: none, or more than 10 pieces foreseen.
 */
export function nextPiece(unpaidXaf: number, pieceMaxXaf: number | null, askedXaf: readonly number[], paidPieces = 0): number | null {
  if (pieceMaxXaf === null) return unpaidXaf;
  if (paidPieces + Math.ceil(unpaidXaf / pieceMaxXaf) > PIECES_MAX) return null;
  const asked = new Set(askedXaf);
  for (let piece = Math.min(unpaidXaf, pieceMaxXaf); piece >= PIECE_MIN_XAF; piece--)
    if (!asked.has(piece) && (piece === unpaidXaf || unpaidXaf - piece >= PIECE_MIN_XAF)) return piece;
  return null;
}

/** One operation of a disbursement, oldest first; `kind` and `max` as its `raw` keeps them. */
export type OperationFacts = {
  state: ProviderOperationState;
  amountXaf: number;
  kind: string | null;
  max: number | null;
  createdAt: Date;
};

export type Next =
  | { status: 'QUEUED'; nextStepAt: Date; pieceMaxXaf: number | null }
  | { status: 'IN_PROGRESS' | 'UNKNOWN' | 'SUCCEEDED' }
  | { status: 'HELD'; reason: HeldReason }
  | { status: 'FAILED'; reason: FailedReason };

export const paidOf = (operations: readonly { state: ProviderOperationState; amountXaf: number }[]): number =>
  operations.reduce((sum, operation) => (operation.state === 'SUCCEEDED' ? sum + operation.amountXaf : sum), 0);

const held = (reason: HeldReason): Next => ({ status: 'HELD', reason });
const failed = (reason: FailedReason): Next => ({ status: 'FAILED', reason });
const later = (now: Date, ms: number) => new Date(now.getTime() + ms);

/**
 * What a disbursement `IN_PROGRESS` or `UNKNOWN` becomes, from all its operations; null when nothing
 * changes. Unknown while one operation is; queued again only after an answer that says nothing left,
 * and never once it was unknown: what is left then waits for a hand. A paid piece queues the next one
 * only when a status read said it (`succeeded`): the owner's answer leaves `raw` as it was, and the
 * disbursement may not have said « unknown » yet (its end is a transaction of its own).
 * With a `mismatch` (MMGate answered another amount or number), nothing settles nor queues it: it is
 * followed, then unknown until the owner's answer (08-09) clears it.
 */
export function nextStatus(
  current: { status: 'IN_PROGRESS' | 'UNKNOWN'; amountXaf: number; pieceMaxXaf: number | null; triesFrom: Date; mismatch?: string | null },
  operations: readonly OperationFacts[],
  now: Date,
): Next | null {
  const followed = operations.some(({ state }) => state === 'SENDING' || state === 'ACCEPTED' || state === 'PENDING');
  const lost = operations.some(({ state }) => state === 'UNKNOWN' || state === 'REQUIRES_REVIEW');
  if (lost || (current.mismatch && !followed)) return current.status === 'UNKNOWN' ? null : { status: 'UNKNOWN' };
  if (followed) {
    if (current.status === 'IN_PROGRESS') return null;
    // It was unknown, and what is followed would not pay all that is left: it stays unknown, so its
    // end waits for a hand.
    const asked = operations.reduce((sum, operation) => (operation.state === 'CANCELLED' ? sum : sum + operation.amountXaf), 0);
    return asked < current.amountXaf ? null : { status: 'IN_PROGRESS' };
  }

  const paid = paidOf(operations);
  if (paid >= current.amountXaf) return { status: 'SUCCEEDED' };
  const last = operations.at(-1);
  if (!last) return held('NOT_SENT');

  /** Queued now with this capacity, or in 30 min for the whole when no piece of it can be asked. */
  const byPieces = (pieceMaxXaf: number | null): Next => {
    const piece = nextPiece(current.amountXaf - paid, pieceMaxXaf, operations.map(({ amountXaf }) => amountXaf), operations.filter(({ state }) => state === 'SUCCEEDED').length);
    return piece === null ? { status: 'QUEUED', nextStepAt: later(now, NO_PIECE_WAIT_MS), pieceMaxXaf: null } : { status: 'QUEUED', nextStepAt: now, pieceMaxXaf };
  };

  // Money is left. After a doubt, nothing more leaves by itself: « Relancer » or « Annuler » decides.
  if (last.state === 'SUCCEEDED') return current.status === 'UNKNOWN' || last.kind !== 'succeeded' ? held('NOT_SENT') : byPieces(current.pieceMaxXaf);
  // MMGate's « 403 », read on an operation it had accepted: refused, whatever we believed before.
  if (last.kind === 'cancelled') return failed('REFUSED');
  // It was unknown and is now cancelled (a late answer, or the owner): never sent again without a hand.
  if (current.status === 'UNKNOWN') return held('NOT_SENT');

  switch (last.kind) {
    case 'bad_number':
      return failed('BAD_NUMBER');
    case 'identification':
      return held('IDENTIFICATION');
    case 'invalid':
      return held('INVALID_REQUEST');
    // The gate is stopped: these leave once the owner restarts it. A call never made leaves at once.
    case 'ceiling':
    case 'balance':
    case 'auth':
    case 'not_called':
      return { status: 'QUEUED', nextStepAt: now, pieceMaxXaf: current.pieceMaxXaf };
    case 'modem_liquidity':
    case 'duplicate': {
      const from = Math.max(current.triesFrom.getTime(), now.getTime() - REFUSALS_WINDOW_MS);
      const refusals = operations.filter(({ state, kind, createdAt }) => state === 'CANCELLED' && (kind === 'modem_liquidity' || kind === 'duplicate') && createdAt.getTime() >= from);
      if (refusals.length >= REFUSALS_MAX) return held('TRIES_EXHAUSTED');
      if (last.kind === 'duplicate') return { status: 'QUEUED', nextStepAt: later(now, DUPLICATE_WAIT_MS), pieceMaxXaf: current.pieceMaxXaf };
      const capacity = usableCapacity(last.max, last.amountXaf);
      return capacity === null ? { status: 'QUEUED', nextStepAt: later(now, NO_PIECE_WAIT_MS), pieceMaxXaf: null } : byPieces(capacity);
    }
    default:
      return held('NOT_SENT');
  }
}
