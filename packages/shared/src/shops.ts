import { SEARCH_FILTERS } from './search.ts';

/**
 * A shop application's field rules (story 03-01), one source for the web form that stays
 * inside them and the API that enforces them (`apps/api/src/shops/shop-application.dto.ts`;
 * the API's build does not compile this package, its shop-rules.spec.ts checks they agree).
 * Story 03-03 adds the profile fields here.
 */
export const SHOP_RULES = {
  /** A shop's name, trimmed: 1 to this many characters, with at least one letter or digit. */
  nameMax: 80,
  /** Its district (« Bastos »), trimmed: 1 to this many characters. */
  districtMax: 80,
  /** The cities a shop can be in: the search's « Ville » filter. */
  cities: SEARCH_FILTERS.cities,
} as const;
