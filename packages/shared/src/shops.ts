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

/**
 * The admin's review of an application (story 03-04): a reason to refuse it or a note to ask
 * for a change, trimmed, between these bounds; an optional note on an approval, at most `max`.
 * The API enforces them (`apps/api/src/shops/shop-review.dto.ts`; shop-rules.spec.ts checks they agree).
 */
export const SHOP_REVIEW_RULES = {
  reasonMin: 10,
  reasonMax: 500,
} as const;

/** The owner's reason to suspend or reinstate a shop (story 10-03): the API's bounds (shop-rules.spec.ts). */
export const SHOP_SUSPENSION_RULES = {
  reasonMin: 5,
  reasonMax: 300,
} as const;

/**
 * What the team checked by a call or a visit before deciding (story 03-04; décidé par l'humain
 * le 01/12: no document is uploaded). `IDENTITY` for every shop, `RCCM` for a bookshop with
 * premises, `STAND_PHOTO` for a market stand.
 */
export const SHOP_CHECKS = ['IDENTITY', 'RCCM', 'STAND_PHOTO'] as const;
export type ShopCheck = (typeof SHOP_CHECKS)[number];

/** The checks that apply to a shop of `activityType` (none chosen: the identity only). */
export function shopChecksFor(activityType: ShopActivityType | null): ShopCheck[] {
  if (activityType === 'SHOP_WITH_PREMISES') return ['IDENTITY', 'RCCM'];
  if (activityType === 'MARKET_STAND') return ['IDENTITY', 'STAND_PHOTO'];
  return ['IDENTITY'];
}

/**
 * A change to an approved shop (stories 03-07, 04-11: online at once): the fields a storefront
 * change may hold, in the storefront's order, and the bounds of the two texts the storefront adds.
 * The other fields keep `SHOP_RULES`. The slug never changes. The API enforces
 * them (`apps/api/src/shops/store-change.rules.ts`; shop-rules.spec.ts checks they agree).
 */
export const STORE_CHANGE_RULES = {
  fields: ['name', 'tagline', 'about', 'city', 'district', 'address', 'hours', 'specialities', 'activityType'],
  /** « À propos »: plain text, paragraphs kept, at most this many characters; may be cleared. */
  aboutMax: 1000,
  /** « Horaires »: one line (« Lun – sam · 9 h – 19 h · dimanche fermé »), at most this many characters; may be cleared. */
  hoursMax: 120,
} as const;

export type StoreChangeField = (typeof STORE_CHANGE_RULES.fields)[number];

/**
 * « À propos » as it is kept: line ends as `\n`, spaces and tabs inside a line collapsed, each line
 * trimmed, at most one empty line between paragraphs, the whole trimmed.
 */
export function tidyAbout(value: string): string {
  return value
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t\f\v\u00a0]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** In « À propos », a control or format character other than the line break: refused. */
export const STORE_ABOUT_FORBIDDEN = /(?!\n)[\p{Cc}\p{Cf}]/u;
