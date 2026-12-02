import { SEARCH_FILTERS } from './search.ts';

/**
 * A shop application's field rules (story 03-01), one source for the web form that stays
 * inside them and the API that enforces them (`apps/api/src/shops/shop-application.dto.ts`;
 * the API's build does not compile this package, its shop-rules.spec.ts checks they agree).
 * Story 03-03 adds the profile of board Vendeur-inscription step 2.
 */
export const SHOP_RULES = {
  /** A shop's name, trimmed: 1 to this many characters, with at least one Latin letter or digit (`shopNameHasSlug`). */
  nameMax: 80,
  /** Its district (« Bastos »), trimmed: 1 to this many characters. */
  districtMax: 80,
  /** The cities a shop can be in: the search's « Ville » filter. */
  cities: SEARCH_FILTERS.cities,
  /** « En une phrase », trimmed: at most this many characters (the board's « N / 120 caractères »). */
  taglineMax: 120,
  /** « Adresse et repère », trimmed: at most this many characters. */
  addressMax: 300,
  /** « Ce que vous vendez surtout », in the board's order: at least one to send the application. */
  specialities: ['LITTERATURE_AFRICAINE', 'JEUNESSE', 'NEUF', 'OCCASION', 'SCOLAIRE', 'BD_MANGAS', 'UNIVERSITAIRE', 'ANGLAIS'],
  /** « Type d'activité »: a bookshop with premises, or a market stand. */
  activityTypes: ['SHOP_WITH_PREMISES', 'MARKET_STAND'],
} as const;

export type ShopSpeciality = (typeof SHOP_RULES.specialities)[number];
export type ShopActivityType = (typeof SHOP_RULES.activityTypes)[number];

/**
 * The fields an application needs before it is sent (story 03-03): the whole profile of step 2.
 * The draft may lack any of them; `POST /v1/shop-application/submit` refuses it then, naming them.
 */
export const SHOP_REQUIRED_FIELDS = ['name', 'tagline', 'city', 'district', 'address', 'specialities', 'activityType'] as const;
export type ShopProfileField = (typeof SHOP_REQUIRED_FIELDS)[number];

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
