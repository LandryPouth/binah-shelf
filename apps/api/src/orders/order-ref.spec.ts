import { orderRef } from './order-ref.js';

describe('orderRef: « BNH-DDMM-NNNN » (story 07-01)', () => {
  it('reads the day and month in Africa/Douala (UTC+1), then the counter mod 10 000 on 4 digits', () => {
    expect(orderRef(new Date('2026-11-26T09:00:00Z'), 482n)).toBe('BNH-2611-0482');
    // 23:30 UTC on 30/11 is already 01/12 in Douala.
    expect(orderRef(new Date('2026-11-30T23:30:00Z'), 1n)).toBe('BNH-0112-0001');
    expect(orderRef(new Date('2026-12-07T10:00:00Z'), 12_345n)).toBe('BNH-0712-2345');
    expect(orderRef(new Date('2026-12-07T10:00:00Z'), 10_000n)).toBe('BNH-0712-0000');
  });

  it('always matches the shared pattern (packages/shared) and the CHECK Order_ref_shape', async () => {
    // A variable specifier: the API's build never compiles packages/shared.
    const specifier = '@binah/shared';
    const { ORDER_REF_PATTERN } = (await import(specifier)) as { ORDER_REF_PATTERN: RegExp };
    for (const n of [0n, 9n, 99n, 999n, 9_999n, 123_456_789n]) {
      expect(orderRef(new Date(), n)).toMatch(ORDER_REF_PATTERN);
      expect(orderRef(new Date(), n)).toMatch(/^BNH-[0-9]{4}-[0-9]{4}$/);
    }
  }, 20_000);
});
