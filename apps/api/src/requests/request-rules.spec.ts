import { expiryOf, LIFETIME_DAYS, PRICE_MAX_XAF, PRICE_MIN_XAF, TITLE_MAX, TITLE_MIN } from './request-rules.js';

describe('request rules', () => {
  // A variable specifier: the API's build never compiles packages/shared.
  const specifier = '@binah/shared';

  it('match the ones the web form keeps to (packages/shared)', async () => {
    const { REQUEST_RULES } = (await import(specifier)) as { REQUEST_RULES: Record<string, unknown> };
    expect(REQUEST_RULES).toEqual({ titleMin: TITLE_MIN, titleMax: TITLE_MAX, priceMin: PRICE_MIN_XAF, priceMax: PRICE_MAX_XAF, lifetimeDays: LIFETIME_DAYS });
  });

  it('a request closes 60 days after it was posted', () => {
    expect(expiryOf(new Date('2026-12-13T10:00:00Z')).toISOString()).toBe('2027-02-11T10:00:00.000Z');
  });
});
