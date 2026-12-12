import { commissionRateBps, orderAcceptHours } from './payment.config.js';

describe('payment config (story 07-06)', () => {
  it('defaults: 2 hours to accept, a 10 % commission', () => {
    expect(orderAcceptHours({})).toBe(2);
    expect(commissionRateBps({})).toBe(1000);
  });

  it('reads whole values within range', () => {
    expect(orderAcceptHours({ ORDER_ACCEPT_HOURS: '48' })).toBe(48);
    expect(commissionRateBps({ COMMISSION_RATE_BPS: '0' })).toBe(0);
    expect(commissionRateBps({ COMMISSION_RATE_BPS: ' 10000 ' })).toBe(10_000);
  });

  it('refuses a value out of range or not whole, never falling back silently', () => {
    for (const value of ['0', '49', '1.5', 'two', '-1']) expect(() => orderAcceptHours({ ORDER_ACCEPT_HOURS: value })).toThrow(/ORDER_ACCEPT_HOURS/);
    for (const value of ['10001', '10%', '-5', '1e3']) expect(() => commissionRateBps({ COMMISSION_RATE_BPS: value })).toThrow(/COMMISSION_RATE_BPS/);
  });
});
