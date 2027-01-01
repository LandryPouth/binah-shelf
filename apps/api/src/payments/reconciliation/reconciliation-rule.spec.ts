import { type Figures, feeMaxBps, isSameTrouble, isTrouble, verdictOf } from './reconciliation-rule.js';

/** The figures of one row of the story's « Numbers » table. */
const figures = (cash: number, paid: number, out: number, inn: number, fee: number, solde: number, rounding = 0): Figures => ({
  cashXaf: BigInt(cash),
  paidNotBookedXaf: BigInt(paid),
  inFlightOutXaf: BigInt(out),
  inFlightInXaf: BigInt(inn),
  feeMaxXaf: BigInt(fee),
  soldeXaf: BigInt(solde),
  roundingXaf: BigInt(rounding),
});

describe('the verdict of a comparison (story 08-09)', () => {
  it.each([
    ['R1', figures(1_236, 0, 0, 0, 900, 1_236), 0, 'MATCH'],
    ['R2', figures(15_690, 0, 0, 0, 0, 13_690), -2_000, 'DRIFT'],
    ['R3', figures(15_690, 0, 0, 0, 471, 15_376), -314, 'FEES'],
    ['R4', figures(15_690, 0, 0, 0, 471, 15_219), -471, 'FEES'],
    ['R5', figures(15_690, 0, 0, 0, 471, 15_218), -472, 'DRIFT'],
    ['R6', figures(15_690, 0, 14_000, 0, 0, 1_690), -14_000, 'IN_FLIGHT'],
    ['R7', figures(15_690, 0, 14_000, 0, 0, 1_689), -14_001, 'DRIFT'],
    ['R8', figures(15_690, 5_000, 4_999, 0, 0, 10_690), 0, 'MATCH'],
    ['R9', figures(15_690, 0, 0, 14_845, 0, 30_535), 14_845, 'IN_FLIGHT'],
    ['R10', figures(15_690, 0, 0, 14_845, 0, 30_536), 14_846, 'DRIFT'],
  ] as const)('%s', (_row, given, difference, verdict) => {
    expect(verdictOf(given)).toEqual({ differenceXaf: BigInt(difference), verdict });
  });

  it('a surplus is never fees, and money under way explains its own side only', () => {
    // 1 F above what the ledger counts, with room for fees: not fees.
    expect(verdictOf(figures(10_000, 0, 0, 0, 500, 10_001)).verdict).toBe('DRIFT');
    // Money going out explains nothing above, money coming in nothing below.
    expect(verdictOf(figures(10_000, 0, 5_000, 0, 0, 10_001)).verdict).toBe('DRIFT');
    expect(verdictOf(figures(10_000, 0, 0, 5_000, 0, 9_999)).verdict).toBe('DRIFT');
  });

  it('with money going out, fees start past it and stop at it plus the most they can be', () => {
    const at = (solde: number) => verdictOf(figures(20_000, 0, 5_000, 0, 300, solde)).verdict;
    expect([at(15_000), at(14_999), at(14_700), at(14_699)]).toEqual(['IN_FLIGHT', 'FEES', 'FEES', 'DRIFT']);
  });

  it('a franc of rounding a recorded fee, on either side, is no difference (review 1)', () => {
    // Two live fee entries: M holds their 2 F, beside the money under way.
    const at = (solde: number, out = 0, inn = 0) => verdictOf(figures(10_000, 0, out, inn, 2, solde, 2)).verdict;
    expect([at(9_997), at(9_998), at(10_000), at(10_002), at(10_003)]).toEqual(['DRIFT', 'MATCH', 'MATCH', 'MATCH', 'DRIFT']);
    // The residue adds to what money under way explains.
    expect([at(10_000 - 500 - 2, 500), at(10_000 - 500 - 3, 500)]).toEqual(['IN_FLIGHT', 'DRIFT']);
    expect([at(10_000 + 500 + 2, 0, 500), at(10_000 + 500 + 3, 0, 500)]).toEqual(['IN_FLIGHT', 'DRIFT']);
  });

  it('sums above 32 bits are exact', () => {
    const big = 9_000_000_000;
    expect(verdictOf(figures(big, 0, 0, 0, 0, big)).verdict).toBe('MATCH');
    expect(verdictOf(figures(big, 0, 0, 0, 0, big - 1)).differenceXaf).toBe(-1n);
  });

  it('trouble is a difference nothing explains, or a hole in the entries even when the sums agree', () => {
    expect(isTrouble({ verdict: 'DRIFT', gapCount: 0 })).toBe(true);
    expect(isTrouble({ verdict: 'MATCH', gapCount: 1 })).toBe(true);
    for (const verdict of ['MATCH', 'IN_FLIGHT', 'FEES'] as const) expect(isTrouble({ verdict, gapCount: 0 })).toBe(false);
  });

  const list = (...ids: string[]) => ({ count: ids.length, ids });
  const none = list();

  it('the same unexplained difference: same difference and lists; anything else is a new one', () => {
    const told = { verdict: 'DRIFT', differenceXaf: -2_000n, unbooked: none, stray: list('a'), payouts: none } as const;
    expect(isSameTrouble(told, { ...told, stray: list('a') })).toBe(true);
    for (const other of [{ differenceXaf: -2_001n }, { stray: list('a', 'b') }, { unbooked: list('c') }, { payouts: list('d') }, { verdict: 'MATCH' as const }])
      expect(isSameTrouble(told, { ...told, ...other })).toBe(false);
  });

  it('one hole replaced by another is a new trouble, though the counts agree; their order says nothing', () => {
    const told = { verdict: 'MATCH', differenceXaf: 0n, unbooked: list('a', 'b'), stray: none, payouts: none } as const;
    expect(isSameTrouble(told, { ...told, unbooked: list('b', 'a') })).toBe(true);
    expect(isSameTrouble(told, { ...told, unbooked: list('a', 'c') })).toBe(false);
  });

  it('a hole in the entries stays the same trouble while the explained difference moves with each sale', () => {
    const gap = { verdict: 'FEES', differenceXaf: -471n, unbooked: list('a'), stray: none, payouts: none } as const;
    expect(isSameTrouble(gap, { ...gap, differenceXaf: -942n })).toBe(true);
    expect(isSameTrouble(gap, { ...gap, verdict: 'MATCH', differenceXaf: 0n })).toBe(true);
    expect(isSameTrouble(gap, { ...gap, unbooked: list('a', 'b') })).toBe(false);
    expect(isSameTrouble(gap, { ...gap, verdict: 'DRIFT', differenceXaf: -2_000n })).toBe(false);
  });

  it('the most MMGate takes: 300 basis points by default, 0 to 1 000, whole, anything else refused at start', () => {
    expect(feeMaxBps({})).toBe(300);
    expect(feeMaxBps({ RECONCILIATION_FEE_MAX_BPS: ' 0 ' })).toBe(0);
    expect(feeMaxBps({ RECONCILIATION_FEE_MAX_BPS: '1000' })).toBe(1_000);
    for (const wrong of ['1001', '-1', '3.5', 'abc', '1e2']) expect(() => feeMaxBps({ RECONCILIATION_FEE_MAX_BPS: wrong })).toThrow('RECONCILIATION_FEE_MAX_BPS');
  });
});
