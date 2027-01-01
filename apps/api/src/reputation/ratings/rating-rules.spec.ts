import { publishesAt, RATING_RULES, ratingOpen, ratingWindowEnd, READER_RATING_TAGS, shopSummary, SHOP_RATING_TAGS, smoothedMean, tagCounts, tidyRatingText } from './rating-rules.js';

type Shared = {
  RATING_RULES: object;
  READER_RATING_TAGS: readonly string[];
  SHOP_RATING_TAGS: readonly string[];
  tidyRatingText: (value: string) => string;
};

const DAY = 24 * 60 * 60 * 1000;
const HANDED = new Date('2027-01-02T10:00:00.000Z');
const after = (ms: number) => new Date(HANDED.getTime() + ms);

describe('rating rules (story 18-04)', () => {
  it('the window’s two ends are in: from the handover to 7 × 24 h after it', () => {
    expect(ratingWindowEnd(HANDED)).toEqual(after(7 * DAY));
    expect(ratingOpen(HANDED, after(-1))).toBe(false);
    expect(ratingOpen(HANDED, HANDED)).toBe(true);
    expect(ratingOpen(HANDED, after(7 * DAY))).toBe(true);
    expect(ratingOpen(HANDED, after(7 * DAY + 1))).toBe(false);
    expect(ratingOpen(null, HANDED)).toBe(false);
  });

  it('a lone rating is public 5 minutes after the window’s end', () => {
    expect(publishesAt(HANDED)).toEqual(after(7 * DAY + 5 * 60 * 1000));
  });

  it('the smoothed mean: prior 4.0 × 5, one decimal', () => {
    // 5, 5 and 2 read « 4 sur 5 » (AC 2).
    expect(smoothedMean([5, 5, 2])).toBe(4);
    expect(smoothedMean([5, 5, 5])).toBe(4.4);
    expect(smoothedMean([1, 1, 1])).toBe(2.9);
    expect(smoothedMean([5, 4, 3, 5, 5])).toBe(4.2);
    // A half is rounded up: 87 / 20 = 4.35, which `4.35 * 10` would give as 43.499….
    expect(smoothedMean([...Array<number>(7).fill(5), ...Array<number>(8).fill(4)])).toBe(4.4);
    expect(smoothedMean([])).toBe(4);
  });

  it('stars show from 3 readers only', () => {
    expect(shopSummary([5, 5])).toBeNull();
    expect(shopSummary([5, 5, 2])).toEqual({ mean: 4, raters: 3 });
  });

  it('tags are counted in their own order, the absent ones left out', () => {
    expect(tagCounts([['ON_TIME'], ['WELL_PACKED', 'ON_TIME'], []])).toEqual([
      { tag: 'WELL_PACKED', count: 1 },
      { tag: 'ON_TIME', count: 2 },
    ]);
  });

  it('a text is kept trimmed, its spaces tidied', () => {
    expect(tidyRatingText('  Très   bien \n\n\n\n emballé  ')).toBe('Très bien\n\nemballé');
  });

  it('the bounds and tags are those of @binah/shared', async () => {
    // A variable specifier: the API's build never compiles packages/shared.
    const specifier = '@binah/shared';
    const shared = (await import(specifier)) as Shared;
    expect(RATING_RULES).toEqual(shared.RATING_RULES);
    expect(READER_RATING_TAGS).toEqual(shared.READER_RATING_TAGS);
    expect(SHOP_RATING_TAGS).toEqual(shared.SHOP_RATING_TAGS);
    for (const text of ['  a   b \n\n\n c ', 'x \n y']) expect(tidyRatingText(text)).toBe(shared.tidyRatingText(text));
  });
});
