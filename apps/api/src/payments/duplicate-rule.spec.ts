import {
  askableSeconds,
  confirmsRequest,
  DUPLICATE_WAIT_MS,
  duplicateRule,
  duplicateScreen,
  payableAfter,
  type OtherRow,
  otherRequest,
  ownRefusal,
  secondsUntil,
} from './duplicate-rule.js';

const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const NOW = new Date('2026-12-30T12:00:00.000Z');
const at = (ms: number) => new Date(NOW.getTime() + ms);
const ago = (ms: number) => at(-ms);

const refused = (over: Partial<Parameters<typeof ownRefusal>[0] & object> = {}) => ({ id: 'op-1', state: 'CANCELLED' as const, raw: { kind: 'duplicate' }, settledAt: NOW, ...over });

describe('ownRefusal (story 08-11): this order’s latest try was a 600', () => {
  const HELD = at(15 * MINUTE);

  it('waits 5 minutes from the refusal, on its own settled time', () => {
    expect(ownRefusal(refused({ settledAt: ago(MINUTE) }), HELD)).toEqual({ operationId: 'op-1', waitUntil: at(4 * MINUTE) });
    expect(DUPLICATE_WAIT_MS).toBe(5 * MINUTE);
  });

  it('is none without an operation, or for one still open, unknown, under review or paid', () => {
    expect(ownRefusal(null, HELD)).toBeNull();
    for (const state of ['SENDING', 'ACCEPTED', 'PENDING', 'UNKNOWN', 'REQUIRES_REVIEW', 'SUCCEEDED'] as const) expect(ownRefusal(refused({ state }), HELD)).toBeNull();
  });

  it('is none for another refusal, or a row we cannot read', () => {
    for (const raw of [{ kind: 'cancelled' }, { kind: 'not_sent' }, { kind: 'bad_number' }, null, 'duplicate']) expect(ownRefusal(refused({ raw }), HELD)).toBeNull();
    expect(ownRefusal(refused({ settledAt: null }), HELD)).toBeNull();
  });

  it('a 600 with fields we did not expect waits until the reservation ends', () => {
    expect(ownRefusal(refused({ raw: { kind: 'duplicate', etat: 600, codeInterpretation: null } }), HELD)).toEqual({ operationId: 'op-1', waitUntil: HELD });
    // The key alone says it: an IDOPER beside the refusal may come with no code at all.
    expect(ownRefusal(refused({ raw: { kind: 'duplicate', etat: null } }), HELD)).toEqual({ operationId: 'op-1', waitUntil: HELD });
  });

  it('for another amount it is none, unless a phone may have been asked: the number is then held all the same', () => {
    expect(ownRefusal(refused(), HELD, false)).toBeNull();
    expect(ownRefusal(refused({ raw: { kind: 'duplicate', etat: null } }), HELD, false)).toEqual({ operationId: 'op-1', waitUntil: HELD });
  });
});

describe('otherRequest (story 08-11): the same request on another order of the account', () => {
  const row = (over: Partial<OtherRow> = {}): OtherRow => ({ orderRef: 'BNH-A', state: 'ACCEPTED', createdAt: ago(MINUTE), settledAt: null, ...over });

  it.each(['SENDING', 'ACCEPTED', 'PENDING', 'UNKNOWN'] as const)('%s asked less than 10 minutes ago: wait for those 10 minutes', (state) => {
    expect(otherRequest([row({ state, createdAt: ago(MINUTE) })], NOW)).toEqual({ orderRef: 'BNH-A', state: 'OPEN', waitUntil: at(9 * MINUTE) });
    expect(otherRequest([row({ state, createdAt: ago(10 * MINUTE - SECOND) })], NOW)).toEqual({ orderRef: 'BNH-A', state: 'OPEN', waitUntil: at(SECOND) });
  });

  it.each(['SENDING', 'ACCEPTED', 'PENDING', 'UNKNOWN'] as const)('%s asked 10 minutes to 24 hours ago: a confirmation, no wait', (state) => {
    for (const age of [10 * MINUTE, 11 * MINUTE, 24 * HOUR - SECOND]) expect(otherRequest([row({ state, createdAt: ago(age) })], NOW)).toEqual({ orderRef: 'BNH-A', state: 'OPEN', waitUntil: null });
    expect(otherRequest([row({ state, createdAt: ago(24 * HOUR) })], NOW)).toBeNull();
  });

  it('received less than 10 minutes ago, whenever it was asked: a confirmation', () => {
    const received = row({ state: 'SUCCEEDED', createdAt: ago(12 * MINUTE), settledAt: ago(MINUTE) });
    expect(otherRequest([received], NOW)).toEqual({ orderRef: 'BNH-A', state: 'RECEIVED', waitUntil: null });
    expect(otherRequest([{ ...received, settledAt: ago(10 * MINUTE - SECOND) }], NOW)).toMatchObject({ state: 'RECEIVED' });
    expect(otherRequest([{ ...received, settledAt: ago(10 * MINUTE) }], NOW)).toBeNull();
    expect(otherRequest([{ ...received, settledAt: null }], NOW)).toBeNull();
  });

  it('refused or under the owner’s review: nothing', () => {
    expect(otherRequest([row({ state: 'CANCELLED' }), row({ state: 'REQUIRES_REVIEW' })], NOW)).toBeNull();
    expect(otherRequest([], NOW)).toBeNull();
  });

  it('several: the live one first, then the old one, then the received one, then the newest', () => {
    const live = row({ orderRef: 'LIVE', createdAt: ago(8 * MINUTE) });
    const liveNewer = row({ orderRef: 'LIVE-NEW', createdAt: ago(2 * MINUTE) });
    const old = row({ orderRef: 'OLD', createdAt: ago(HOUR) });
    const oldNewer = row({ orderRef: 'OLD-NEW', createdAt: ago(30 * MINUTE) });
    const received = row({ orderRef: 'IN', state: 'SUCCEEDED', createdAt: ago(MINUTE), settledAt: ago(30 * SECOND) });
    const pick = (rows: OtherRow[]) => otherRequest(rows, NOW)?.orderRef;
    for (const rows of [[live, old, received], [received, old, live]]) expect(pick(rows)).toBe('LIVE');
    expect(pick([received, old])).toBe('OLD');
    expect(pick([received, old, oldNewer])).toBe('OLD-NEW');
    expect(pick([old, live, liveNewer])).toBe('LIVE-NEW');
  });
});

describe('duplicateRule, confirmsRequest (story 08-11)', () => {
  const own = { operationId: 'op-1', waitUntil: at(2 * MINUTE) };
  const open = { orderRef: 'BNH-A', state: 'OPEN' as const, waitUntil: at(7 * MINUTE) };
  const received = { orderRef: 'BNH-B', state: 'RECEIVED' as const, waitUntil: null };

  it('is nothing with neither a refusal of its own nor another request', () => {
    expect(duplicateRule(null, null)).toBeNull();
  });

  it('the wait ends at the later of the two', () => {
    expect(duplicateRule(own, null)).toEqual({ here: true, waitUntil: own.waitUntil, other: null });
    expect(duplicateRule(own, open)).toEqual({ here: true, waitUntil: open.waitUntil, other: open });
    expect(duplicateRule({ ...own, waitUntil: at(9 * MINUTE) }, open)).toMatchObject({ waitUntil: at(9 * MINUTE) });
    expect(duplicateRule(null, open)).toEqual({ here: false, waitUntil: open.waitUntil, other: open });
    expect(duplicateRule(null, received)).toEqual({ here: false, waitUntil: null, other: received });
    expect(duplicateRule(own, received)).toMatchObject({ here: true, waitUntil: own.waitUntil });
  });

  it('a confirmation is the yes, and the other request exactly as it was shown', () => {
    const alone = duplicateRule(own, null)!;
    expect(confirmsRequest(alone, true, undefined)).toBe(true);
    expect(confirmsRequest(alone, false, undefined)).toBe(false);
    expect(confirmsRequest(alone, undefined, undefined)).toBe(false);
    // What she read is gone: asked again with the new words.
    expect(confirmsRequest(alone, true, { orderRef: 'BNH-A', state: 'OPEN' })).toBe(false);
    const named = duplicateRule(null, received)!;
    expect(confirmsRequest(named, true, { orderRef: 'BNH-B', state: 'RECEIVED' })).toBe(true);
    expect(confirmsRequest(named, true, undefined)).toBe(false);
    expect(confirmsRequest(named, true, { orderRef: 'BNH-B', state: 'OPEN' })).toBe(false);
    expect(confirmsRequest(named, true, { orderRef: 'BNH-C', state: 'RECEIVED' })).toBe(false);
    expect(confirmsRequest(named, false, { orderRef: 'BNH-B', state: 'RECEIVED' })).toBe(false);
  });

  it('counts whole seconds up, never below 0', () => {
    expect(secondsUntil(at(1), NOW)).toBe(1);
    expect(secondsUntil(at(100 * SECOND), NOW)).toBe(100);
    expect(secondsUntil(at(100 * SECOND + 1), NOW)).toBe(101);
    expect(secondsUntil(ago(SECOND), NOW)).toBe(0);
  });
});

describe('duplicateScreen (story 08-11): what the payment page is told of a 600', () => {
  /** `left`: the reservation from now; `wait`: what is left of the wait; `late`: the page read that much after. */
  const screen = (left: number, wait: number, operator: 'MTN' | 'ORANGE' = 'MTN') => duplicateScreen({ here: true, waitUntil: at(wait), other: null }, at(left), operator, NOW);

  it.each([
    // left, wait, operator, step, canPayOther
    [15 * MINUTE, 5 * MINUTE, 'MTN', 'WAIT', true],
    [7 * MINUTE, 5 * MINUTE, 'MTN', 'WAIT', true],
    [7 * MINUTE - SECOND, 5 * MINUTE, 'MTN', 'CLOSED', true],
    [9 * MINUTE, 5 * MINUTE, 'ORANGE', 'WAIT', true],
    [9 * MINUTE - SECOND, 5 * MINUTE, 'ORANGE', 'CLOSED', true],
    [2 * MINUTE, -SECOND, 'MTN', 'READY', true],
    [2 * MINUTE - SECOND, -SECOND, 'MTN', 'CLOSED', false],
    [4 * MINUTE, -SECOND, 'ORANGE', 'READY', true],
    [4 * MINUTE - SECOND, -SECOND, 'ORANGE', 'CLOSED', true],
    [2 * MINUTE, 0, 'MTN', 'READY', true],
    // An odd 600: its wait is the reservation itself.
    [10 * MINUTE, 10 * MINUTE, 'MTN', 'CLOSED', true],
    // The page read 3 minutes late: nothing left of the wait, what is left of the reservation decides.
    [12 * MINUTE, -3 * MINUTE, 'ORANGE', 'READY', true],
  ] as const)('%i ms of reservation, %i ms of wait, %s: %s', (left, wait, operator, step, canPayOther) => {
    expect(screen(left, wait, operator)).toMatchObject({ step, canPayOther });
  });

  it('gives the seconds in WAIT only, rounded up', () => {
    expect(screen(15 * MINUTE, 4 * MINUTE + 10 * SECOND + 1)).toEqual({ step: 'WAIT', secondsLeft: 251, canPayOther: true, other: null });
    expect(screen(15 * MINUTE, -SECOND)).toMatchObject({ step: 'READY', secondsLeft: null });
    expect(screen(MINUTE, 5 * MINUTE)).toEqual({ step: 'CLOSED', secondsLeft: null, canPayOther: false, other: null });
  });

  it('names the other request with no time of its own', () => {
    const other = { orderRef: 'BNH-A', state: 'OPEN' as const, waitUntil: at(7 * MINUTE) };
    expect(duplicateScreen({ here: true, waitUntil: other.waitUntil, other }, at(15 * MINUTE), 'MTN', NOW)).toEqual({ step: 'WAIT', secondsLeft: 420, canPayOther: true, other: { orderRef: 'BNH-A', state: 'OPEN' } });
  });
});

describe('payableAfter (story 08-11): can the reservation still be paid once the wait is over', () => {
  it.each([
    // left, wait, operator, payable
    [7 * MINUTE, 5 * MINUTE, 'MTN', true],
    [7 * MINUTE - SECOND, 5 * MINUTE, 'MTN', false],
    [9 * MINUTE, 5 * MINUTE, 'ORANGE', true],
    [9 * MINUTE - SECOND, 5 * MINUTE, 'ORANGE', false],
    // A wait already over: from now.
    [2 * MINUTE, -MINUTE, 'MTN', true],
    [2 * MINUTE - SECOND, -MINUTE, 'MTN', false],
  ] as const)('%i ms of reservation, %i ms of wait, %s: %s', (left, wait, operator, payable) => {
    expect(payableAfter(at(left), at(wait), operator, NOW)).toBe(payable);
  });
});

describe('askableSeconds (story 08-11): how long a number can still be asked, on the operator’s minimum', () => {
  it.each([
    // left of the reservation, operator, seconds
    [6 * MINUTE, 'MTN', 240],
    [6 * MINUTE, 'ORANGE', 120],
    [4 * MINUTE + 1, 'ORANGE', 1],
    [4 * MINUTE, 'ORANGE', 0],
    [MINUTE, 'MTN', 0],
  ] as const)('%i ms of reservation, %s: %i', (left, operator, seconds) => {
    expect(askableSeconds(at(left), operator, NOW)).toBe(seconds);
  });
});
