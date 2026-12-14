import {
  AUTHOR_MAX,
  BUDGET_MAX_XAF,
  BUDGET_MIN_XAF,
  conditionFits,
  DETAILS_MAX,
  expiryOf,
  LIFETIME_DAYS,
  offerFits,
  OPEN_MAX,
  PRICE_MAX_XAF,
  PRICE_MIN_XAF,
  TITLE_MAX,
  TITLE_MIN,
} from './request-rules.js';

describe('request rules', () => {
  // A variable specifier: the API's build never compiles packages/shared.
  const specifier = '@binah/shared';

  it('match the ones the web form keeps to (packages/shared)', async () => {
    const { REQUEST_RULES } = (await import(specifier)) as { REQUEST_RULES: Record<string, unknown> };
    expect(REQUEST_RULES).toEqual({
      titleMin: TITLE_MIN,
      titleMax: TITLE_MAX,
      priceMin: PRICE_MIN_XAF,
      priceMax: PRICE_MAX_XAF,
      lifetimeDays: LIFETIME_DAYS,
      authorMax: AUTHOR_MAX,
      detailsMax: DETAILS_MAX,
      budgetMin: BUDGET_MIN_XAF,
      budgetMax: BUDGET_MAX_XAF,
      openMax: OPEN_MAX,
    });
  });

  it('a request closes 60 days after it was posted', () => {
    expect(expiryOf(new Date('2026-12-13T10:00:00Z')).toISOString()).toBe('2027-02-11T10:00:00.000Z');
  });

  it('the accepted condition (story 11-04): new only, second-hand only, any', () => {
    expect(conditionFits('NEW_ONLY', 'NEW')).toBe(true);
    expect(conditionFits('NEW_ONLY', 'LIKE_NEW')).toBe(false);
    expect(conditionFits('USED', 'GOOD')).toBe(true);
    expect(conditionFits('USED', 'ACCEPTABLE')).toBe(true);
    expect(conditionFits('USED', 'NEW')).toBe(false);
    for (const condition of ['NEW', 'LIKE_NEW', 'VERY_GOOD', 'GOOD', 'ACCEPTABLE'] as const) expect(conditionFits('ANY', condition)).toBe(true);
  });

  it('an offer fits in the city, the condition and the budget; no budget is any price', () => {
    const request = { city: 'YAOUNDE', acceptedCondition: 'USED' as const, budgetXaf: 6000 };
    expect(offerFits(request, { city: 'YAOUNDE', condition: 'GOOD', priceXaf: 5500 })).toBe(true);
    expect(offerFits(request, { city: 'YAOUNDE', condition: 'GOOD', priceXaf: 6000 })).toBe(true);
    expect(offerFits(request, { city: 'YAOUNDE', condition: 'GOOD', priceXaf: 7000 })).toBe(false);
    expect(offerFits(request, { city: 'DOUALA', condition: 'GOOD', priceXaf: 3000 })).toBe(false);
    expect(offerFits(request, { city: 'YAOUNDE', condition: 'NEW', priceXaf: 4000 })).toBe(false);
    expect(offerFits({ ...request, budgetXaf: null }, { city: 'YAOUNDE', condition: 'GOOD', priceXaf: 150_000 })).toBe(true);
  });
});
