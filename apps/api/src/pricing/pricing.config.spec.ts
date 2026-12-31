import { commissionRateBps, providerFeeBps } from './pricing.config.js';

describe('pricing config (story 08-03)', () => {
  it('defaults: a 10 % commission, no provider rate yet', () => {
    expect(commissionRateBps({})).toBe(1000);
    expect(providerFeeBps({})).toBe(0);
  });

  it('reads the bounds and the steps', () => {
    expect(commissionRateBps({ COMMISSION_RATE_BPS: '0' })).toBe(0);
    expect(commissionRateBps({ COMMISSION_RATE_BPS: ' 3000 ' })).toBe(3000);
    expect(commissionRateBps({ COMMISSION_RATE_BPS: '1050' })).toBe(1050);
    expect(providerFeeBps({ PROVIDER_FEE_BPS: '1500' })).toBe(1500);
    expect(providerFeeBps({ PROVIDER_FEE_BPS: '10' })).toBe(10);
  });

  it.each(['3050', '1025', '1505', '15', '10%', '-50', '1e3', 'two', '1.5'])('refuses %s, naming the variable', (value) => {
    expect(() => commissionRateBps({ COMMISSION_RATE_BPS: value })).toThrow(/COMMISSION_RATE_BPS/);
    expect(() => providerFeeBps({ PROVIDER_FEE_BPS: value })).toThrow(/PROVIDER_FEE_BPS/);
  });
});
