import { orderAcceptHours } from './payment.config.js';

describe('payment config (story 07-06)', () => {
  it('defaults: 2 hours to accept', () => {
    expect(orderAcceptHours({})).toBe(2);
  });

  it('reads whole values within range', () => {
    expect(orderAcceptHours({ ORDER_ACCEPT_HOURS: '48' })).toBe(48);
  });

  it('refuses a value out of range or not whole, never falling back silently', () => {
    for (const value of ['0', '49', '1.5', 'two', '-1']) expect(() => orderAcceptHours({ ORDER_ACCEPT_HOURS: value })).toThrow(/ORDER_ACCEPT_HOURS/);
  });
});
