import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { checkedRequest, HOLD_LOCK_CLASS } from './stock-holds.service.js';
import { holdExpiry, stockHoldMinutes } from './stock-holds.config.js';

const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';

describe('a hold lasts STOCK_HOLD_MINUTES (story 05-02)', () => {
  it('15 minutes by default; a whole number from 1 to 60 otherwise; anything else stops the API', () => {
    expect(stockHoldMinutes({})).toBe(15);
    expect(stockHoldMinutes({ STOCK_HOLD_MINUTES: ' ' })).toBe(15);
    expect(stockHoldMinutes({ STOCK_HOLD_MINUTES: '1' })).toBe(1);
    expect(stockHoldMinutes({ STOCK_HOLD_MINUTES: '60' })).toBe(60);
    for (const bad of ['0', '61', '1.5', '-3', '15m', 'abc']) expect(() => stockHoldMinutes({ STOCK_HOLD_MINUTES: bad }), bad).toThrow(/STOCK_HOLD_MINUTES/);
  });

  it('a hold made at 10:00 ends at 10:15 (over from then: `expiresAt <= now` in the database)', () => {
    expect(holdExpiry(new Date('2026-12-07T10:00:00.000Z'), 15).toISOString()).toBe('2026-12-07T10:15:00.000Z');
    expect(holdExpiry(new Date('2026-12-07T23:50:30.250Z'), 15).toISOString()).toBe('2026-12-08T00:05:30.250Z');
  });
});

describe('a hold request (story 05-02)', () => {
  const request = (lines: unknown, holderRef = 'checkout-1', idempotencyKey = 'k1') => ({ holderRef, idempotencyKey, lines }) as never;

  it('its lines in id order: the lock order that keeps two carts from deadlocking', () => {
    expect(checkedRequest(request([{ listingId: B, quantity: 1 }, { listingId: A.toUpperCase(), quantity: 2 }])).lines).toEqual([
      { listingId: A, quantity: 2 },
      { listingId: B, quantity: 1 },
    ]);
  });

  it('refuses a caller mistake: no lines, a copy twice, a bad quantity or id, empty or long references', () => {
    const bad = [
      request([]),
      request([{ listingId: A, quantity: 1 }, { listingId: A, quantity: 1 }]),
      request([{ listingId: A, quantity: 0 }]),
      request([{ listingId: A, quantity: 1000 }]),
      request([{ listingId: A, quantity: 1.5 }]),
      request([{ listingId: 'petit-pays', quantity: 1 }]),
      request([{ listingId: A, quantity: 1 }], ''),
      request([{ listingId: A, quantity: 1 }], 'c', 'x'.repeat(101)),
      request(Array.from({ length: 51 }, (_, i) => ({ listingId: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, quantity: 1 }))),
    ];
    for (const [i, r] of bad.entries()) expect(() => checkedRequest(r), String(i)).toThrow(RangeError);
  });
});

describe("the holds' advisory lock (review P3-3)", () => {
  it('has its own class (two-key form): no other `*_LOCK_CLASS` of the API shares its number', () => {
    const src = fileURLToPath(new URL('../', import.meta.url));
    const classes = (readdirSync(src, { recursive: true, encoding: 'utf8' }) as string[])
      .filter((file) => file.endsWith('.ts') && !file.includes('generated') && !file.endsWith('.spec.ts'))
      .flatMap((file) => [...readFileSync(`${src}${file}`, 'utf8').matchAll(/const (\w+_LOCK_CLASS) = (\d+);/g)].map((m) => [m[1], Number(m[2])] as const));
    expect(classes).toContainEqual(['HOLD_LOCK_CLASS', HOLD_LOCK_CLASS]);
    expect(classes.length).toBeGreaterThanOrEqual(2);
    expect(new Set(classes.map(([, n]) => n)).size).toBe(classes.length);
  });
});
