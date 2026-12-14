import {
  AUTHOR_MAX,
  conditionFits,
  DETAILS_MAX,
  expiryOf,
  LIFETIME_DAYS,
  offerFits,
  OPEN_MAX,
  suggestedPrice,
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
      lifetimeDays: LIFETIME_DAYS,
      authorMax: AUTHOR_MAX,
      detailsMax: DETAILS_MAX,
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

  it('an offer fits in the city and the condition, at any price (story 11-09: no budget)', () => {
    const request = { city: 'YAOUNDE', acceptedCondition: 'USED' as const };
    expect(offerFits(request, { city: 'YAOUNDE', condition: 'GOOD' })).toBe(
      true,
    );
    expect(offerFits(request, { city: 'DOUALA', condition: 'GOOD' })).toBe(
      false,
    );
    expect(offerFits(request, { city: 'YAOUNDE', condition: 'NEW' })).toBe(
      false,
    );
    expect(offerFits.length).toBe(2);
  });

  it('the studio’s price after « Je l’ai » is the median of the offers in stock, never a budget (story 11-09)', () => {
    expect(suggestedPrice([])).toBeNull();
    expect(suggestedPrice([3000, 5550, 9000])).toBe(5500);
    expect(suggestedPrice([3000, 4050])).toBe(3500);
    expect(suggestedPrice([40])).toBe(100);
    expect(suggestedPrice.length).toBe(1);
  });
});
