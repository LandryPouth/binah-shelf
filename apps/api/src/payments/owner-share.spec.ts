import { ownerShareXaf } from './owner-share.js';

/** Story 08-16: « à vous » = revenue − fees − withdrawn − what shops owe, by hand. */
describe('the owner’s share', () => {
  const figures = { PLATFORM_REVENUE: 5070, PROVIDER_FEES: 1362, OWNER_WITHDRAWN: 0 };

  it('W1 leaves 3 708; a shop owing 3 000 F leaves 708', () => {
    expect(ownerShareXaf(figures, 0)).toBe(3708);
    expect(ownerShareXaf(figures, 3000)).toBe(708);
  });

  it('answers a signed figure: the caller shows what is missing', () => {
    expect(ownerShareXaf({ ...figures, OWNER_WITHDRAWN: 5000 }, 0)).toBe(-1292);
  });

  it('holds sums above 2^31', () => {
    expect(ownerShareXaf({ PLATFORM_REVENUE: 5_000_000_000, PROVIDER_FEES: 100_000_001, OWNER_WITHDRAWN: 2_500_000_000 }, 7)).toBe(2_399_999_992);
  });
});
