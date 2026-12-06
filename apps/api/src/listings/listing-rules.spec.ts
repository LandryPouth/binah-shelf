import { BookCondition } from '../generated/prisma/enums.js';
import { charLength } from '../common/validation/char-length.js';
import {
  DESCRIPTION_MAX,
  LISTING_TEXT_FORBIDDEN,
  PHOTO_BYTES_MAX,
  PHOTO_FORMATS,
  PHOTOS_MAX,
  PRICE_MAX_XAF,
  PRICE_MIN_XAF,
  QUANTITY_MAX,
  QUANTITY_MIN,
  SELLER_REF_MAX,
  tidyText,
} from './listing-rules.js';

type Shared = {
  LISTING_RULES: Record<string, unknown>;
  PHOTO_RULES: Record<string, unknown>;
  LISTING_TEXT_FORBIDDEN: RegExp;
  charLength: (value: string) => number;
  tidyListingText: (value: string) => string;
};

const TEXTS = ['Coin corné', '❤️ variation',  '  deux   espaces ', '📚 livre', 'é́', 'zéro​largeur', 'nul\u0000', 'ﬁn', 'x'.repeat(600)];

describe('listing rules', () => {
  // A variable specifier: the API's build never compiles packages/shared.
  const specifier = '@binah/shared';
  const load = async () => (await import(specifier)) as Shared;

  it('match the ones the web form keeps to (packages/shared)', async () => {
    const { LISTING_RULES } = await load();
    expect(LISTING_RULES).toEqual({
      priceMin: PRICE_MIN_XAF,
      priceMax: PRICE_MAX_XAF,
      quantityMin: QUANTITY_MIN,
      quantityMax: QUANTITY_MAX,
      descriptionMax: DESCRIPTION_MAX,
      sellerRefMax: SELLER_REF_MAX,
      conditions: Object.values(BookCondition),
    });
  });

  it('photo rules match the ones the photo section keeps to (story 04-03)', async () => {
    const { PHOTO_RULES } = await load();
    expect(PHOTO_RULES).toMatchObject({ max: PHOTOS_MAX, maxBytes: PHOTO_BYTES_MAX, formats: [...PHOTO_FORMATS] });
    // One photo at least to publish, whatever the condition (story 04-07): no condition is exempt any more.
    expect(PHOTO_RULES).not.toHaveProperty('optionalFor');
    expect(PHOTO_BYTES_MAX).toBe(10_485_760);
  });

  it('tidy, measure and refuse a text alike', async () => {
    const shared = await load();
    for (const text of TEXTS) {
      expect(shared.tidyListingText(text) || undefined, text).toBe(tidyText({ value: text }));
      expect(shared.charLength(text), text).toBe(charLength(text));
      expect(shared.LISTING_TEXT_FORBIDDEN.test(text), text).toBe(LISTING_TEXT_FORBIDDEN.test(text));
    }
    expect(charLength('📚'.repeat(3))).toBe(3);
    expect(tidyText({ value: '   ' })).toBeUndefined();
    expect(tidyText({ value: null })).toBeNull();
  });
});
