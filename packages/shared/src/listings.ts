import { SEARCH_FILTERS } from './search.ts';
import { SHOP_TEXT_FORBIDDEN } from './shops.ts';

/**
 * A seller's copy (story 04-02, decided by the human on 02/12/2026), one source for the web form
 * that stays inside these rules and the API that enforces them (`apps/api/src/listings/listing-rules.ts`;
 * the API's build does not compile this package, its listing-rules.spec.ts checks they agree).
 */
export const LISTING_RULES = {
  /** Whole francs. */
  priceMin: 100,
  priceMax: 500_000,
  /** The opening quantity, set only at creation (changes wait for epic 05). */
  quantityMin: 1,
  quantityMax: 99,
  /** « Défauts à signaler », trimmed, counted in characters (code points, as the database counts). */
  descriptionMax: 500,
  /** « Votre référence (facultatif) », trimmed; never shown to a reader. */
  sellerRefMax: 40,
  /** The five conditions, best first (the form's chips). */
  conditions: SEARCH_FILTERS.conditions,
  /** The condition whose defects must be written. */
  defectsRequiredFor: 'ACCEPTABLE',
} as const;

/** A control (NUL, escape) or format (zero-width, bidi override) character: refused in a copy's texts. */
export const LISTING_TEXT_FORBIDDEN = SHOP_TEXT_FORBIDDEN;

/** Trimmed, inner spaces collapsed, as the API stores it. */
export const tidyListingText = (value: string) => value.trim().replace(/\s+/g, ' ');

/**
 * A copy's photos (story 04-03, decided by the human on 02/12/2026): 1 to 6, ordered, the first is
 * the main one; at least one to publish a used copy (any condition but `NEW`). The API enforces
 * them (`apps/api/src/listings/listing-rules.ts`; Cloudinary's own report decides size and format).
 */
export const PHOTO_RULES = {
  max: 6,
  /** 10 MB. */
  maxBytes: 10 * 1024 * 1024,
  /** Cloudinary's formats of an accepted photo. */
  formats: ['jpg', 'jpeg', 'png', 'webp', 'heic'],
  /**
   * What the file picker offers, and the client's type check (a HEIC may come with no type: its
   * name decides). No HEIF: the Cloudinary preset accepts jpg, jpeg, png, webp and heic only.
   */
  mimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/heic'],
  /** The condition that publishes without a photo. */
  optionalFor: 'NEW',
} as const;
