import { SEARCH_FILTERS } from './search.ts';

/**
 * A shop application's field rules (story 03-01), one source for the web form that stays
 * inside them and the API that enforces them (`apps/api/src/shops/shop-application.dto.ts`;
 * the API's build does not compile this package, its shop-rules.spec.ts checks they agree).
 * Story 03-03 adds the profile fields here.
 */
export const SHOP_RULES = {
  /** A shop's name, trimmed: 1 to this many characters, with at least one Latin letter or digit (`shopNameHasSlug`). */
  nameMax: 80,
  /** Its district (« Bastos »), trimmed: 1 to this many characters. */
  districtMax: 80,
  /** The cities a shop can be in: the search's « Ville » filter. */
  cities: SEARCH_FILTERS.cities,
} as const;

/**
 * A control character (NUL, escape…) or a format one (zero-width, bidi override): refused in
 * a shop's name and district, which reach the admin's queue and the public page. Spaces, tabs
 * and line breaks are collapsed to one space before this check.
 */
export const SHOP_TEXT_FORBIDDEN = /[\p{Cc}\p{Cf}]/u;

/**
 * Whether a shop's name gives a slug: at least one Latin letter (accents and ligatures
 * included) or digit once decomposed, as the API's `slugify` keeps (apps/api/src/shops/slug.ts;
 * its shop-rules.spec.ts checks they agree). « Éclat » yes; « Βιβλία », « مكتبة », « 书店 » no.
 */
export function shopNameHasSlug(name: string): boolean {
  return /[a-z0-9œæ]/.test(name.normalize('NFKD').toLowerCase());
}
