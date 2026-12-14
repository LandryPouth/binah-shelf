import { SECOND_FACTOR_TTL_MS, secondFactorValidUntil } from './session-facts.js';

const HOUR = 3_600_000;
const NOW = Date.UTC(2026, 11, 14, 12);

describe('secondFactorValidUntil (story 10-07): 12 hours, never beyond the session', () => {
  const facts = (secondFactorAgoMs: number | null, sessionLeftMs = 30 * 24 * HOUR) => ({
    sessionId: 's1',
    sessionExpiresAt: new Date(NOW + sessionLeftMs),
    secondFactorAt: secondFactorAgoMs === null ? null : new Date(NOW - secondFactorAgoMs),
  });

  it('is 12 hours', () => expect(SECOND_FACTOR_TTL_MS).toBe(12 * HOUR));

  it('valid until 12 hours after the code; at 12 hours it is over', () => {
    expect(secondFactorValidUntil(facts(0), NOW)).toEqual(new Date(NOW + 12 * HOUR));
    expect(secondFactorValidUntil(facts(12 * HOUR - 1), NOW)).toEqual(new Date(NOW + 1));
    expect(secondFactorValidUntil(facts(12 * HOUR), NOW)).toBeNull();
  });

  it('ends with the session, and never exists without one or without a code', () => {
    expect(secondFactorValidUntil(facts(0, HOUR), NOW)).toEqual(new Date(NOW + HOUR));
    expect(secondFactorValidUntil(facts(null), NOW)).toBeNull();
    expect(secondFactorValidUntil({ sessionId: null, sessionExpiresAt: null, secondFactorAt: new Date(NOW) }, NOW)).toBeNull();
    expect(secondFactorValidUntil(undefined, NOW)).toBeNull();
  });
});
