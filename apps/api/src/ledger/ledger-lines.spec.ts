import { LedgerAccount } from '../generated/prisma/enums.js';
import { checkLines, credit, debit, naturalXaf, signedXaf } from './ledger-lines.js';

const ORDER = '00000000-0000-4000-8000-000000000001';
const STORE = '00000000-0000-4000-8000-000000000002';

describe('a ledger line (story 08-04): debit or credit, never a sign', () => {
  it('a debit is positive, a credit negative', () => {
    expect(debit('PROVIDER_CASH', 15_690)).toEqual({ account: 'PROVIDER_CASH', side: 'DEBIT', amountXaf: 15_690 });
    expect(credit('ESCROW_HELD', 15_690, { orderId: ORDER, storeId: STORE })).toEqual({ account: 'ESCROW_HELD', side: 'CREDIT', amountXaf: 15_690, orderId: ORDER, storeId: STORE });
    expect(signedXaf(debit('PROVIDER_CASH', 15_690))).toBe(15_690);
    expect(signedXaf(credit('PLATFORM_REVENUE', 15_690))).toBe(-15_690);
  });

  it('each account reads on its natural side: money held reads +, a shop’s debt reads −', () => {
    const debitSide = ['PROVIDER_CASH', 'PROVIDER_FEES', 'OWNER_WITHDRAWN'];
    for (const account of Object.values(LedgerAccount)) {
      expect(naturalXaf(account, 15_690), account).toBe(debitSide.includes(account) ? 15_690 : -15_690);
      expect(Object.is(naturalXaf(account, 0), 0), account).toBe(true);
    }
    expect(naturalXaf('ESCROW_HELD', -15_690)).toBe(15_690);
    expect(naturalXaf('SHOP_AVAILABLE', 500)).toBe(-500);
  });

  it('two lines or more that sum to 0 pass, past 32 bits too', () => {
    expect(() => checkLines([debit('PROVIDER_CASH', 3_000_000_000), credit('PLATFORM_REVENUE', 3_000_000_000)])).not.toThrow();
    expect(() => checkLines([debit('ESCROW_HELD', 15_690), credit('SHOP_AVAILABLE', 14_000), credit('PLATFORM_REVENUE', 1_690)])).not.toThrow();
  });

  it.each([
    ['no line', []],
    ['one line alone', [debit('PROVIDER_CASH', 5)]],
    ['lines that do not sum to 0', [debit('PROVIDER_CASH', 1_000), credit('PLATFORM_REVENUE', 999)]],
    ['two debits', [debit('PROVIDER_CASH', 5), debit('PROVIDER_FEES', 5)]],
  ])('refuses %s', (_, lines) => {
    expect(() => checkLines(lines)).toThrow(/ledger/i);
  });

  it.each([0, -5, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1])('refuses an amount of %s', (amount) => {
    expect(() => checkLines([debit('PROVIDER_CASH', amount), credit('PLATFORM_REVENUE', amount)])).toThrow(/whole number above 0/);
  });

  it('sums exactly: one franc off is seen however large the amounts', () => {
    const big = Number.MAX_SAFE_INTEGER;
    expect(() => checkLines([debit('PROVIDER_CASH', big), debit('PROVIDER_FEES', 2), credit('PLATFORM_REVENUE', big), credit('SHOP_AVAILABLE', 1)])).toThrow(/sum to 0/);
  });
});
