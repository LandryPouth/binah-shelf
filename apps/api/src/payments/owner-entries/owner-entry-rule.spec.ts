import { daysOverlap, doualaDay, linesOf, originKindOf, refusalOf, shareAfter, shownShare, uncoveredDays } from './owner-entry-rule.js';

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

  const period = (from: string, to: string) => ({ from, to });

  const lateSince = (...args: Parameters<typeof uncoveredDays>) => uncoveredDays(...args).lateSince;

  it('fees are late past 7 days that are over and recorded nowhere', () => {
    // Money since 20 December, fees recorded up to 1 January: on 9 January, 2 to 8 are 7 days; on the 10th, 8.
    const fees = [period('2026-12-20', '2027-01-01')];
    expect(lateSince(fees, '2026-12-20', '2027-01-09')).toBeNull();
    expect(lateSince(fees, '2026-12-20', '2027-01-10')).toBe('2027-01-02');
    // No fee yet: since the first money received.
    expect(lateSince([], '2026-12-20', '2027-01-10')).toBe('2026-12-20');
    expect(lateSince([], '2027-01-05', '2027-01-10')).toBeNull();
    expect(lateSince([], null, '2027-01-10')).toBeNull();
    // Nothing was ever received: nothing is late, whatever the periods say.
    expect(lateSince(fees, null, '2027-03-01')).toBeNull();
  });

  it('the first uncovered day is told whatever the size of the hole, apart from the 7-day warning', () => {
    // An old fee of 3 days, undone while everything around it is recorded: nothing to warn of, the days to type.
    const around = [period('2026-06-01', '2026-06-30'), period('2026-07-04', '2027-01-09')];
    expect(uncoveredDays(around, '2026-06-01', '2027-01-10')).toEqual({ first: '2026-07-01', lateSince: null });
    expect(uncoveredDays([], '2026-12-20', '2027-01-10')).toEqual({ first: '2026-12-20', lateSince: '2026-12-20' });
    expect(uncoveredDays([period('2026-12-20', '2027-01-09')], '2026-12-20', '2027-01-10')).toEqual({ first: null, lateSince: null });
    // Today is not over.
    expect(uncoveredDays([], '2027-01-10', '2027-01-10')).toEqual({ first: null, lateSince: null });
    expect(uncoveredDays([], null, '2027-01-10')).toEqual({ first: null, lateSince: null });
  });

  it('a hole in the recorded periods is late too: the first day no fee covers', () => {
    // Before the first period: 200 days of money, only last week recorded.
    expect(lateSince([period('2027-01-01', '2027-01-07')], '2026-06-20', '2027-01-08')).toBe('2026-06-20');
    // Between two periods (given in any order): 11 to 19 December are 9 days.
    const holed = [period('2026-12-20', '2027-01-09'), period('2026-12-01', '2026-12-10')];
    expect(lateSince(holed, '2026-12-01', '2027-01-10')).toBe('2026-12-11');
    // Several small holes count together: 5 days (6 to 10) and 3 (21 to 23) are 8.
    const two = [period('2026-12-01', '2026-12-05'), period('2026-12-11', '2026-12-20'), period('2026-12-24', '2027-01-09')];
    expect(lateSince(two, '2026-12-01', '2027-01-10')).toBe('2026-12-06');
    // 7 days in all are not late yet.
    expect(lateSince([period('2026-12-01', '2026-12-05'), period('2026-12-13', '2027-01-09')], '2026-12-01', '2027-01-10')).toBeNull();
    // A period that began before the first money covers from it; one that ended before changes nothing.
    expect(lateSince([period('2026-11-01', '2026-11-05'), period('2026-11-25', '2027-01-09')], '2026-12-01', '2027-01-10')).toBeNull();
  });
});
