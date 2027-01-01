import type { ProviderOperationState } from '../../generated/prisma/enums.js';
import { normalise } from '../provider/normalise.js';
import { decideAnswer, DISBURSEMENT_MAX_XAF, DUPLICATE_WAIT_MS, TWIN_WINDOW_MS, nextPiece, nextStatus, type OperationFacts, usableCapacity } from './disbursement-rule.js';

const NOW = new Date('2026-12-31T12:00:00Z');
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const after = (ms: number) => new Date(NOW.getTime() + ms);

describe('what each answer to `disburse` does (story 08-14, the spec’s table)', () => {
  const read = (body: object) => normalise('disburse', body);
  const followed = { to: 'ACCEPTED', stop: null };
  const cancelled = (stop: string | null = null) => ({ to: 'CANCELLED', stop });
  const unknown = { to: 'UNKNOWN', stop: 'UNKNOWN_ANSWER', report: true };

  it.each([
    ['300 with an IDOPER', { ETAT: 300, IDOPER: 'OP1' }, { ...followed, idoper: 'OP1', report: false }],
    ['301 with an IDOPER', { ETAT: 301, IDOPER: 'OP2' }, { ...followed, idoper: 'OP2', report: false }],
    ['500 with an IDOPER', { ETAT: 500, IDOPER: 'OP3' }, { ...followed, idoper: 'OP3', report: true }],
    ['305 with an IDOPER', { ETAT: 305, IDOPER: 'OP4' }, { ...followed, idoper: 'OP4', report: true }],
    ['311 with a capacity', { ETAT: 311, capaciteMaxUneOperation: 5000 }, { ...cancelled(), report: false }],
    ['311 without one', { ETAT: 311 }, { ...cancelled(), report: false }],
    ['305', { ETAT: 305 }, cancelled('CEILING')],
    ['307', { ETAT: 307 }, cancelled('BALANCE')],
    ['308', { ETAT: 308 }, cancelled('AUTH')],
    ['309', { ETAT: 309 }, cancelled('AUTH')],
    ['V2_TOKEN_INVALID', { ETAT: 400, codeInterpretation: 'V2_TOKEN_INVALID' }, cancelled('AUTH')],
    ['302', { ETAT: 302 }, cancelled('IDENTIFICATION')],
    ['303', { ETAT: 303 }, cancelled('IDENTIFICATION')],
    ['304', { ETAT: 304 }, cancelled('IDENTIFICATION')],
    ['306', { ETAT: 306 }, cancelled('IDENTIFICATION')],
    ['310', { ETAT: 310 }, cancelled()],
    ['400 V2_BODY_INVALID', { ETAT: 400, codeInterpretation: 'V2_BODY_INVALID' }, { ...cancelled(), report: true }],
    ['900', { ETAT: 900 }, cancelled()],
    ['600 with an IDOPER', { ETAT: 600, IDOPER: 'OP5' }, unknown],
    ['301 without an IDOPER', { ETAT: 301 }, unknown],
    ['500', { ETAT: 500 }, unknown],
    ['501', { ETAT: 501 }, unknown],
    ['300 without an IDOPER', { ETAT: 300 }, unknown],
    ['a code nobody knows', { ETAT: 777 }, unknown],
    ['a status code on a payout', { ETATO: 400 }, unknown],
    ['not JSON', 'oops' as unknown as object, unknown],
  ] as const)('%s', (_name, body, expected) => {
    expect(decideAnswer(read(body), false)).toMatchObject(expected);
    // A known twin explains a plain 600 only: nothing else changes with it.
    if ((body as { ETAT?: unknown }).ETAT !== 600) expect(decideAnswer(read(body), true)).toEqual(decideAnswer(read(body), false));
  });

  it('another amount or number than asked: followed all the same, and everything stops', () => {
    const answer = normalise('disburse', { ETAT: 300, IDOPER: 'OP1', MONT: 13_000 }, undefined, { msisdn: '671731400', amountXaf: 14_000 });
    expect(decideAnswer(answer, false)).toEqual({ to: 'ACCEPTED', idoper: 'OP1', stop: 'MISMATCH', report: false });
  });

  it('a timeout or the network: unknown; a call never made: cancelled', () => {
    expect(decideAnswer('unreachable', false)).toMatchObject(unknown);
    expect(decideAnswer('not_called', false)).toEqual({ to: 'CANCELLED', stop: null, report: false });
  });

  it('a 600 is sent again only when we know the request it repeats', () => {
    const refused = read({ ETAT: 600, codeInterpretation: 'DOUBLON_OPERATION_PROBABLE' });
    expect(decideAnswer(refused, true)).toEqual({ to: 'CANCELLED', stop: null, report: false });
    expect(decideAnswer(refused, false)).toMatchObject(unknown);
    expect(decideAnswer(read({ ETAT: 600, IDOPER: 'OP' }), true)).toMatchObject(unknown);
  });
});

describe('the next piece (story 08-14, plan « The rule, by hand »)', () => {
  /** A modem that refuses above `capacity` (311); `refusals` change it before the n-th piece call. */
  function pieces(total: number, capacity: number | null, change?: { atCall: number; capacity: number }) {
    const asked: number[] = [];
    const calls: number[] = [];
    let max: number | null = null;
    let unpaid = total;
    let paid = 0;
    let modem = capacity;
    let paidPieces = 0;
    while (unpaid > 0) {
      const piece = nextPiece(unpaid, max, asked, paidPieces);
      if (piece === null) return { calls, paid, waits: true };
      asked.push(piece);
      calls.push(piece);
      if (change && calls.length === change.atCall) modem = change.capacity;
      if (modem !== null && piece > modem) {
        const usable = usableCapacity(modem, piece);
        if (usable === null) return { calls, paid, waits: true };
        max = usable;
      } else {
        unpaid -= piece;
        paid += piece;
        paidPieces += 1;
      }
    }
    return { calls, paid, waits: false };
  }

  it.each([
    [14_000, null, [14_000]],
    [14_000, 5_000, [14_000, 5_000, 4_999, 4_001]],
    [10_000, 5_000, [10_000, 5_000, 4_500, 500]],
    [5_200, 5_000, [5_200, 4_700, 500]],
  ])('%i F with a capacity of %s: %j', (total, capacity, calls) => {
    expect(pieces(total, capacity)).toEqual({ calls, paid: total, waits: false });
  });

  it('1 000 F at 500: 500, then none left to ask', () => {
    expect(pieces(1_000, 500)).toEqual({ calls: [1_000, 500], paid: 500, waits: true });
  });

  it.each([
    [900, 600],
    [300, 200],
  ])('%i F at %i: none, it waits', (total, capacity) => {
    expect(pieces(total, capacity)).toEqual({ calls: [total], paid: 0, waits: true });
  });

  it('14 000 F at 5 000, then 3 000: 4 999 is refused, then 3 000, 2 999, 2 501, 500', () => {
    expect(pieces(14_000, 5_000, { atCall: 3, capacity: 3_000 })).toEqual({ calls: [14_000, 5_000, 4_999, 3_000, 2_999, 2_501, 500], paid: 14_000, waits: false });
  });

  it('500 000 F at 5 000: more than 10 pieces foreseen, it waits', () => {
    expect(pieces(DISBURSEMENT_MAX_XAF, 5_000)).toEqual({ calls: [500_000], paid: 0, waits: true });
    // 10 pieces is the last count allowed.
    expect(nextPiece(50_000, 5_000, [], 0)).toBe(5_000);
    expect(nextPiece(45_000, 5_000, [], 2)).toBeNull();
  });

  it('a capacity is usable from 500, rounded down, below what was refused', () => {
    expect(usableCapacity(500.9, 14_000)).toBe(500);
    for (const max of [null, 499, 499.9, 0, -1, 14_000, 20_000]) expect(usableCapacity(max, 14_000)).toBeNull();
  });

  it('every total from 1 to 3 000 at 500, 501, 750 and 999: the largest piece never asked, leaving 0 or 500 and more', () => {
    for (const capacity of [500, 501, 750, 999]) {
      for (let total = 1; total <= 3_000; total++) {
        expect(nextPiece(total, null, [total])).toBe(total);
        if (usableCapacity(capacity, total) === null) continue;
        const asked = [total];
        let unpaid = total;
        for (let paidPieces = 0; unpaid > 0; paidPieces++) {
          const piece = nextPiece(unpaid, capacity, asked, paidPieces);
          const fits = (p: number) => p >= 500 && !asked.includes(p) && (unpaid - p === 0 || unpaid - p >= 500);
          const foreseenTooMany = paidPieces + Math.ceil(unpaid / capacity) > 10;
          let largest: number | null = null;
          for (let p = Math.min(unpaid, capacity); p >= 500 && largest === null && !foreseenTooMany; p--) if (fits(p)) largest = p;
          if (piece !== largest) expect({ total, capacity, unpaid, asked, piece }).toEqual({ total, capacity, unpaid, asked, piece: largest });
          if (piece === null) break;
          asked.push(piece);
          unpaid -= piece;
        }
        expect(unpaid).toBeGreaterThanOrEqual(0);
      }
    }
  });
});

describe('what a disbursement becomes from its operations', () => {
  const op = (state: ProviderOperationState, kind: string | null = null, more: Partial<OperationFacts> = {}): OperationFacts => ({ state, kind, amountXaf: 14_000, max: null, createdAt: NOW, ...more });
  const running = { status: 'IN_PROGRESS' as const, amountXaf: 14_000, pieceMaxXaf: null, triesFrom: after(-HOUR) };
  const lost = { ...running, status: 'UNKNOWN' as const };
  const next = (operations: OperationFacts[], current: typeof running | typeof lost = running) => nextStatus(current, operations, NOW);

  it('nothing while an operation is open; unknown as soon as one is', () => {
    for (const state of ['SENDING', 'ACCEPTED', 'PENDING'] as const) {
      expect(next([op(state)])).toBeNull();
      expect(next([op(state)], lost)).toEqual({ status: 'IN_PROGRESS' });
    }
    for (const state of ['UNKNOWN', 'REQUIRES_REVIEW'] as const) {
      expect(next([op(state)])).toEqual({ status: 'UNKNOWN' });
      expect(next([op(state)], lost)).toBeNull();
    }
  });

  it('a mismatch nobody answered: nothing settles nor queues it, unknown once nothing is followed', () => {
    const mismatched = { ...running, mismatch: 'amount' };
    const piece = op('SUCCEEDED', null, { amountXaf: 5_000 });
    for (const operations of [[], [op('SUCCEEDED')], [piece], [op('CANCELLED', 'cancelled')], [op('CANCELLED', 'accepted')], [op('REQUIRES_REVIEW')]]) {
      expect(nextStatus(mismatched, operations, NOW)).toEqual({ status: 'UNKNOWN' });
      expect(nextStatus({ ...mismatched, status: 'UNKNOWN' }, operations, NOW)).toBeNull();
    }
    for (const state of ['SENDING', 'ACCEPTED', 'PENDING'] as const) {
      expect(nextStatus(mismatched, [op(state)], NOW)).toBeNull();
      expect(nextStatus({ ...mismatched, status: 'UNKNOWN' }, [op(state)], NOW)).toEqual({ status: 'IN_PROGRESS' });
    }
  });

  it('a 600 is blamed on a request under 10 min old, MMGate’s own window; the next send still waits 15', () => {
    expect([TWIN_WINDOW_MS, DUPLICATE_WAIT_MS]).toEqual([10 * MINUTE, 15 * MINUTE]);
  });

  it('paid in full: succeeded; a piece paid with some left: queued now', () => {
    expect(next([op('SUCCEEDED')])).toEqual({ status: 'SUCCEEDED' });
    expect(next([op('SUCCEEDED')], lost)).toEqual({ status: 'SUCCEEDED' });
    const piece = [op('CANCELLED', 'modem_liquidity', { max: 5_000 }), op('SUCCEEDED', 'succeeded', { amountXaf: 5_000 })];
    const queued = { status: 'QUEUED', nextStepAt: NOW, pieceMaxXaf: 5_000 };
    expect(nextStatus({ ...running, pieceMaxXaf: 5_000 }, piece, NOW)).toEqual(queued);
    // After a doubt, money left: « Relancer » or « Annuler » decides (review round 4, P2-2).
    expect(nextStatus({ ...lost, pieceMaxXaf: 5_000 }, piece, NOW)).toEqual({ status: 'HELD', reason: 'NOT_SENT' });
  });

  it.each([null, 'unreachable', 'accepted', 'pending', 'unknown', 'auth'])(
    'a piece paid that no status read said (%s), money left: held, though the disbursement never said unknown',
    (kind) => {
      // The owner's answer (08-09) leaves `raw` as it was: after `UNKNOWN` or `REQUIRES_REVIEW`.
      const piece = [op('CANCELLED', 'modem_liquidity', { max: 5_000 }), op('SUCCEEDED', kind, { amountXaf: 5_000 })];
      expect(nextStatus({ ...running, pieceMaxXaf: 5_000 }, piece, NOW)).toEqual({ status: 'HELD', reason: 'NOT_SENT' });
      // Nothing left to send: paid.
      expect(next([op('SUCCEEDED', kind)])).toEqual({ status: 'SUCCEEDED' });
    },
  );

  it('unknown, then an answer at last that is followed: unknown until its end when it would not pay the rest', () => {
    for (const state of ['ACCEPTED', 'PENDING'] as const) {
      const first = [op('CANCELLED', 'modem_liquidity', { max: 5_000 }), op(state, 'accepted', { amountXaf: 5_000 })];
      expect(nextStatus({ ...lost, pieceMaxXaf: 5_000 }, first, NOW)).toBeNull();
      // The last piece pays all that is left: nothing could leave after it.
      const last = [op('SUCCEEDED', 'succeeded', { amountXaf: 5_000 }), op(state, 'accepted', { amountXaf: 9_000 })];
      expect(nextStatus({ ...lost, pieceMaxXaf: 9_000 }, last, NOW)).toEqual({ status: 'IN_PROGRESS' });
    }
  });

  it('a piece paid with nothing left to ask: waits 30 minutes, then the whole', () => {
    const operations = [op('CANCELLED', 'modem_liquidity', { amountXaf: 1_000, max: 500 }), op('SUCCEEDED', 'succeeded', { amountXaf: 500 })];
    expect(nextStatus({ ...running, amountXaf: 1_000, pieceMaxXaf: 500 }, operations, NOW)).toEqual({ status: 'QUEUED', nextStepAt: after(30 * MINUTE), pieceMaxXaf: null });
  });

  it.each([
    ['cancelled', { status: 'FAILED', reason: 'REFUSED' }],
    ['bad_number', { status: 'FAILED', reason: 'BAD_NUMBER' }],
    ['identification', { status: 'HELD', reason: 'IDENTIFICATION' }],
    ['invalid', { status: 'HELD', reason: 'INVALID_REQUEST' }],
    ['ceiling', { status: 'QUEUED', nextStepAt: NOW, pieceMaxXaf: null }],
    ['balance', { status: 'QUEUED', nextStepAt: NOW, pieceMaxXaf: null }],
    ['auth', { status: 'QUEUED', nextStepAt: NOW, pieceMaxXaf: null }],
    ['not_called', { status: 'QUEUED', nextStepAt: NOW, pieceMaxXaf: null }],
    ['duplicate', { status: 'QUEUED', nextStepAt: after(15 * MINUTE), pieceMaxXaf: null }],
    ['modem_liquidity', { status: 'QUEUED', nextStepAt: after(30 * MINUTE), pieceMaxXaf: null }],
    // An operation cancelled by a hand, or an answer we do not know: never sent again on its own.
    ['unreachable', { status: 'HELD', reason: 'NOT_SENT' }],
    ['unknown', { status: 'HELD', reason: 'NOT_SENT' }],
    [null, { status: 'HELD', reason: 'NOT_SENT' }],
  ])('cancelled with %s', (kind, expected) => {
    expect(next([op('CANCELLED', kind)])).toEqual(expected);
    // Once unknown, only MMGate's own « 403 » ends it otherwise: never sent again without a hand.
    expect(next([op('CANCELLED', kind)], lost)).toEqual(kind === 'cancelled' ? expected : { status: 'HELD', reason: 'NOT_SENT' });
  });

  it('a 311 with a usable capacity is sent again now, by pieces', () => {
    expect(next([op('CANCELLED', 'modem_liquidity', { max: 5_000 })])).toEqual({ status: 'QUEUED', nextStepAt: NOW, pieceMaxXaf: 5_000 });
    expect(next([op('CANCELLED', 'modem_liquidity', { max: 499 })])).toEqual({ status: 'QUEUED', nextStepAt: after(30 * MINUTE), pieceMaxXaf: null });
  });

  it('the 6th refusal (311 or 600) within 24 h, counted from the last resume, holds it', () => {
    const refusals = (count: number, at = NOW) => Array.from({ length: count }, (_, i) => op('CANCELLED', i % 2 ? 'duplicate' : 'modem_liquidity', { createdAt: at }));
    const held = { status: 'HELD', reason: 'TRIES_EXHAUSTED' };
    expect(next(refusals(5))).not.toEqual(held);
    expect(next(refusals(6))).toEqual(held);
    // Older than 24 h, or than the last resume: not counted.
    expect(next([...refusals(5, after(-25 * HOUR)), ...refusals(1)])).not.toEqual(held);
    expect(nextStatus({ ...running, triesFrom: after(-MINUTE) }, [...refusals(5, after(-2 * MINUTE)), ...refusals(1)], NOW)).not.toEqual(held);
    // Another refusal is not one of them.
    expect(next([...refusals(5), op('CANCELLED', 'ceiling')])).not.toEqual(held);
  });
});
