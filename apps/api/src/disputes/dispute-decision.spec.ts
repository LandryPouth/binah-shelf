import { DECISION_OUTCOMES, DECISION_REASON_MAX, DECISION_REASON_MIN, DECISION_SIDES, decisionOf } from './dispute-decision.js';

const ORDER = ['a', 'b', 'c'];
const DISPUTE = ['b'];

describe('decisionOf (story 09-05: the owner’s decision)', () => {
  it('REFUND_ALL refunds every line of the order, against the shop or no one', () => {
    expect(decisionOf(ORDER, DISPUTE, { outcome: 'REFUND_ALL', decidedAgainst: 'SHOP' })).toEqual({ outcome: 'REFUND_ALL', refundItemIds: ['a', 'b', 'c'], decidedAgainst: 'SHOP' });
    expect(decisionOf(ORDER, DISPUTE, { outcome: 'REFUND_ALL', decidedAgainst: 'NONE' })?.refundItemIds).toEqual(['a', 'b', 'c']);
  });

  it('REFUND_ITEMS refunds books among the dispute’s; every line of the order is REFUND_ALL', () => {
    expect(decisionOf(ORDER, DISPUTE, { outcome: 'REFUND_ITEMS', itemIds: ['b'], decidedAgainst: 'SHOP' })).toEqual({ outcome: 'REFUND_ITEMS', refundItemIds: ['b'], decidedAgainst: 'SHOP' });
    expect(decisionOf(ORDER, ORDER, { outcome: 'REFUND_ITEMS', itemIds: ['c', 'a', 'b'], decidedAgainst: 'SHOP' })).toEqual({ outcome: 'REFUND_ALL', refundItemIds: ['a', 'b', 'c'], decidedAgainst: 'SHOP' });
  });

  it('REFUND_ITEMS refuses no book, a book outside the dispute, a book twice', () => {
    for (const itemIds of [[], ['a'], ['b', 'b'], ['z']]) expect(decisionOf(ORDER, DISPUTE, { outcome: 'REFUND_ITEMS', itemIds, decidedAgainst: 'SHOP' })).toBeNull();
    expect(decisionOf(ORDER, DISPUTE, { outcome: 'REFUND_ITEMS', decidedAgainst: 'SHOP' })).toBeNull();
  });

  it('NO_REFUND carries no line: in favour of the shop (READER) or without follow-up (NONE)', () => {
    expect(decisionOf(ORDER, DISPUTE, { outcome: 'NO_REFUND', decidedAgainst: 'READER' })).toEqual({ outcome: 'NO_REFUND', refundItemIds: [], decidedAgainst: 'READER' });
    expect(decisionOf(ORDER, DISPUTE, { outcome: 'NO_REFUND', decidedAgainst: 'NONE' })?.outcome).toBe('NO_REFUND');
    expect(decisionOf(ORDER, DISPUTE, { outcome: 'NO_REFUND', itemIds: ['b'], decidedAgainst: 'READER' })).toBeNull();
  });

  it('refuses an incoherent side: a refund against the reader, no refund against the shop', () => {
    expect(decisionOf(ORDER, DISPUTE, { outcome: 'REFUND_ALL', decidedAgainst: 'READER' })).toBeNull();
    expect(decisionOf(ORDER, DISPUTE, { outcome: 'REFUND_ITEMS', itemIds: ['b'], decidedAgainst: 'READER' })).toBeNull();
    expect(decisionOf(ORDER, DISPUTE, { outcome: 'NO_REFUND', decidedAgainst: 'SHOP' })).toBeNull();
  });

  it('REFUND_ALL ignores no sent line silently: lines sent with it must be every line', () => {
    expect(decisionOf(ORDER, DISPUTE, { outcome: 'REFUND_ALL', itemIds: ['b'], decidedAgainst: 'SHOP' })).toBeNull();
    expect(decisionOf(ORDER, DISPUTE, { outcome: 'REFUND_ALL', itemIds: ['a', 'b', 'c'], decidedAgainst: 'SHOP' })?.outcome).toBe('REFUND_ALL');
  });

  it('takes bad faith with a side only, and says nothing of it when not ticked (story 18-01)', () => {
    expect(decisionOf(ORDER, DISPUTE, { outcome: 'REFUND_ALL', decidedAgainst: 'SHOP', badFaith: true })?.badFaith).toBe(true);
    expect(decisionOf(ORDER, DISPUTE, { outcome: 'REFUND_ITEMS', itemIds: ['b'], decidedAgainst: 'SHOP', badFaith: true })?.badFaith).toBe(true);
    expect(decisionOf(ORDER, DISPUTE, { outcome: 'NO_REFUND', decidedAgainst: 'READER', badFaith: true })?.badFaith).toBe(true);
    for (const outcome of DECISION_OUTCOMES) expect(decisionOf(ORDER, ORDER, { outcome, itemIds: outcome === 'REFUND_ITEMS' ? ['b'] : undefined, decidedAgainst: 'NONE', badFaith: true })).toBeNull();
    for (const badFaith of [false, undefined]) expect(decisionOf(ORDER, DISPUTE, { outcome: 'NO_REFUND', decidedAgainst: 'NONE', badFaith })?.badFaith).toBeUndefined();
  });

  it('has the same outcomes, sides and reason bounds as the web (packages/shared)', async () => {
    // A variable specifier: the API's build never compiles packages/shared.
    const specifier = '@binah/shared';
    const shared = (await import(specifier)) as { DISPUTE_DECISION_RULES: { outcomes: readonly string[]; sides: unknown; reasonMin: number; reasonMax: number } };
    expect(shared.DISPUTE_DECISION_RULES).toEqual({ outcomes: [...DECISION_OUTCOMES], sides: DECISION_SIDES, reasonMin: DECISION_REASON_MIN, reasonMax: DECISION_REASON_MAX });
  });
});
