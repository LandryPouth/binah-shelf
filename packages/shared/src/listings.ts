import { SEARCH_FILTERS } from './search.ts';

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
export const LISTING_TEXT_FORBIDDEN = /[\p{Cc}\p{Cf}]/u;

/** Trimmed, inner spaces collapsed, as the API stores it. */
export const tidyListingText = (value: string) => value.trim().replace(/\s+/g, ' ');

/** The length of a text as Postgres `char_length` counts it: in code points (an emoji is one). */
export function listingTextLength(value: string): number {
  let count = 0;
  for (const _ of value) count += 1;
  return count;
}
