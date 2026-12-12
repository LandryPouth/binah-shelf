import { vi } from 'vitest';
import { main, type MarkPaidApi } from './mark-paid.js';

const ORDER_ID = '7d1f0a52-3c1e-4f43-9a55-2b1e4f7c9a10';

function fakeApi(found: string | null = ORDER_ID) {
  const orderIdOf = vi.fn(async (_ref: string) => found);
  const markPaid = vi.fn(async (orderId: string) => ({
    ok: true as const,
    orderId,
    ref: 'BNH-1212-0001',
    status: 'PAID' as const,
    paidAt: new Date('2026-12-12T10:00:00Z'),
    acceptBy: new Date('2026-12-12T12:00:00Z'),
    commissionRateBps: 1000,
  }));
  const settled = vi.fn(async () => undefined);
  const api: MarkPaidApi = { orderIdOf, markPaid, settled };
  return { orderIdOf, markPaid, settled, factory: vi.fn(() => api) };
}

describe('order:mark-paid (story 07-06)', () => {
  it('refused in production: nothing is read nor paid', async () => {
    const fake = fakeApi();
    const lines: string[] = [];
    expect(await main(['--', 'BNH-1212-0001'], { NODE_ENV: 'production' }, fake.factory, (l) => lines.push(l))).toBe(1);
    expect(fake.factory).not.toHaveBeenCalled();
    expect(fake.markPaid).not.toHaveBeenCalled();
    expect(lines.join('\n')).toMatch(/Refused: NODE_ENV is production/);
  });

  it('refused with a remote DATABASE_URL in development: nothing is read nor paid', async () => {
    const fake = fakeApi();
    const lines: string[] = [];
    const env = { NODE_ENV: 'development', DATABASE_URL: 'postgresql://u:p@db.example.org:5432/binah' };
    expect(await main(['BNH-1212-0001'], env, fake.factory, (l) => lines.push(l))).toBe(1);
    expect(fake.factory).not.toHaveBeenCalled();
    expect(lines.join('\n')).toMatch(/not a local database/);
  });

  it('pays the order named by its ref', async () => {
    const fake = fakeApi();
    const lines: string[] = [];
    expect(await main(['--', 'bnh-1212-0001'], { NODE_ENV: 'development' }, fake.factory, (l) => lines.push(l))).toBe(0);
    expect(fake.orderIdOf).toHaveBeenCalledWith('BNH-1212-0001');
    expect(fake.markPaid).toHaveBeenCalledWith(ORDER_ID);
    // The shop owner's new-order email is handed over before the database closes (story 14-05).
    expect(fake.settled).toHaveBeenCalledTimes(1);
    expect(lines.join('\n')).toMatch(/BNH-1212-0001 is PAID/);
  });

  it('a bad call or an unknown ref pays nothing', async () => {
    for (const argv of [[], ['--'], ['BNH-1212'], ['BNH-1212-0001', 'extra'], ['../x']]) {
      const fake = fakeApi();
      expect(await main(argv, {}, fake.factory, () => {})).toBe(2);
      expect(fake.markPaid).not.toHaveBeenCalled();
    }
    const missing = fakeApi(null);
    expect(await main(['BNH-1212-0009'], {}, missing.factory, () => {})).toBe(1);
    expect(missing.markPaid).not.toHaveBeenCalled();
  });

  it('a payment refused (expired hold) exits 1 and says why', async () => {
    const fake = fakeApi();
    fake.markPaid.mockResolvedValueOnce({ ok: false, reason: 'EXPIRED' } as never);
    const lines: string[] = [];
    expect(await main(['BNH-1212-0001'], {}, fake.factory, (l) => lines.push(l))).toBe(1);
    expect(lines.join('\n')).toMatch(/Not paid: EXPIRED/);
  });
});
