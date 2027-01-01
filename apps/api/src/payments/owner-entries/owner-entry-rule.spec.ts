import { daysOverlap, doualaDay, linesOf, originKindOf, refusalOf, shareAfter, shownShare, uncoveredSince } from './owner-entry-rule.js';

/**
 * Story 08-16, spec.md « Numbers »: N1 paid, released and paid out three times (W0: cash 5 070, revenue
 * 5 070), then fees (W1), a withdrawal (W2), one franc too many (W3), its undo (W4) and a fee typed
 * wrong (W5). Every figure is written by hand.
 */
const W0 = { cashXaf: 5070, shareXaf: 5070 };
const W1 = { cashXaf: 3708, shareXaf: 3708 };
const W2 = { cashXaf: 708, shareXaf: 708 };

describe('the rule of an owner’s entry (story 08-16)', () => {
  it('W1: fees of 3 × 454 = 1 362 F leave the cash; « à vous » goes from 5 070 to 3 708', () => {
    expect(refusalOf('FEE', 1362, W0)).toBeNull();
    expect(shareAfter(1362, W0.shareXaf, false)).toBe(3708);
    expect(linesOf('FEE', 1362, false)).toEqual([
      { account: 'PROVIDER_FEES', side: 'DEBIT', amountXaf: 1362 },
      { account: 'PROVIDER_CASH', side: 'CREDIT', amountXaf: 1362 },
    ]);
  });

  it('W2: a withdrawal of 3 000 F leaves 708', () => {
    expect(refusalOf('WITHDRAWAL', 3000, W1)).toBeNull();
    expect(shareAfter(3000, W1.shareXaf, false)).toBe(708);
    expect(linesOf('WITHDRAWAL', 3000, false)).toEqual([
      { account: 'OWNER_WITHDRAWN', side: 'DEBIT', amountXaf: 3000 },
      { account: 'PROVIDER_CASH', side: 'CREDIT', amountXaf: 3000 },
    ]);
  });

  it('W3: 708 F can be withdrawn, 709 F not', () => {
    expect(refusalOf('WITHDRAWAL', 708, W2)).toBeNull();
    expect(refusalOf('WITHDRAWAL', 709, W2)).toEqual({ code: 'ABOVE_YOUR_SHARE', amountXaf: 708 });
  });

  it('W4: undoing W2 is the reverse, and gives 3 708 back', () => {
    expect(shareAfter(3000, W2.shareXaf, true)).toBe(3708);
    expect(linesOf('WITHDRAWAL', 3000, true)).toEqual([
      { account: 'PROVIDER_CASH', side: 'DEBIT', amountXaf: 3000 },
      { account: 'OWNER_WITHDRAWN', side: 'CREDIT', amountXaf: 3000 },
    ]);
    expect(linesOf('FEE', 1362, true)).toEqual([
      { account: 'PROVIDER_CASH', side: 'DEBIT', amountXaf: 1362 },
      { account: 'PROVIDER_FEES', side: 'CREDIT', amountXaf: 1362 },
    ]);
  });

  it('W5: a fee of 13 620 F with 5 070 F in cash is refused; one of the whole cash is not', () => {
    expect(refusalOf('FEE', 13_620, W0)).toEqual({ code: 'ABOVE_CASH', amountXaf: 5070 });
    expect(refusalOf('FEE', 5071, W0)).toEqual({ code: 'ABOVE_CASH', amountXaf: 5070 });
    expect(refusalOf('FEE', 5070, W0)).toBeNull();
    // A fee may take « à vous » below 0: the cash alone bounds it.
    expect(refusalOf('FEE', 1000, { cashXaf: 15_690, shareXaf: 0 })).toBeNull();
    expect(shareAfter(1000, 0, false)).toBe(-1000);
  });

  it('« à vous » is never shown below 0: what is missing is said beside it, and nothing can be withdrawn', () => {
    expect(shownShare(708)).toEqual({ yourShareXaf: 708, shortXaf: 0 });
    expect(shownShare(0)).toEqual({ yourShareXaf: 0, shortXaf: 0 });
    expect(shownShare(-3000)).toEqual({ yourShareXaf: 0, shortXaf: 3000 });
    expect(refusalOf('WITHDRAWAL', 1, { cashXaf: 15_690, shareXaf: -3000 })).toEqual({ code: 'ABOVE_YOUR_SHARE', amountXaf: 0 });
    // L1 alone: the money is held, revenue 0.
    expect(refusalOf('WITHDRAWAL', 1, { cashXaf: 15_690, shareXaf: 0 })).toEqual({ code: 'ABOVE_YOUR_SHARE', amountXaf: 0 });
  });

  it('each kind has its own ledger origin', () => {
    expect([originKindOf('FEE'), originKindOf('WITHDRAWAL')]).toEqual(['PROVIDER_FEE', 'OWNER_WITHDRAWAL']);
  });

  it('two periods overlap from one shared day', () => {
    const january = { from: '2026-01-01', to: '2026-01-15' };
    for (const other of [{ from: '2026-01-15', to: '2026-01-20' }, { from: '2025-12-20', to: '2026-01-01' }, { from: '2026-01-05', to: '2026-01-06' }, { from: '2025-12-01', to: '2026-02-01' }, january])
      expect([daysOverlap(january, other), daysOverlap(other, january)], `${other.from} ${other.to}`).toEqual([true, true]);
    for (const other of [{ from: '2026-01-16', to: '2026-01-20' }, { from: '2025-12-20', to: '2025-12-31' }])
      expect([daysOverlap(january, other), daysOverlap(other, january)], `${other.from} ${other.to}`).toEqual([false, false]);
  });

  it('a day is Douala’s (UTC+1)', () => {
    expect(doualaDay(new Date('2026-12-31T22:59:59.999Z'))).toBe('2026-12-31');
    expect(doualaDay(new Date('2026-12-31T23:00:00.000Z'))).toBe('2027-01-01');
  });

  it('fees are late past 7 days that are over and recorded nowhere', () => {
    // The last fee covers up to 1 January: on 9 January, 2 to 8 are 7 days; on the 10th, 8.
    expect(uncoveredSince('2027-01-01', null, '2027-01-09')).toBeNull();
    expect(uncoveredSince('2027-01-01', null, '2027-01-10')).toBe('2027-01-02');
    // No fee yet: since the first money received.
    expect(uncoveredSince(null, '2026-12-20', '2027-01-10')).toBe('2026-12-20');
    expect(uncoveredSince(null, '2027-01-05', '2027-01-10')).toBeNull();
    expect(uncoveredSince(null, null, '2027-01-10')).toBeNull();
  });
});
