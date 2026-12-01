/**
 * The search's bounds (story 06-01), one source for the API that enforces them and the web
 * that stays inside them: the page shows its placeholder for a query out of bounds, the bar
 * keeps only a query the page searches, and no link asks for a page the API refuses.
 */
export const SEARCH_RULES = {
  /** A query, trimmed and with its spaces collapsed, has 1 to this many characters. */
  queryMax: 100,
  /** The live search (story 06-05) asks from this many characters; below, it sends nothing. */
  suggestMin: 2,
  /** Copies per page. */
  pageSize: 24,
  /** Far beyond any real catalogue; bounds the OFFSET a `?page=` request can ask for. */
  maxPage: 1000,
} as const;

/** The query as the search reads it: trimmed, spaces collapsed; null when out of bounds. */
export function searchQueryText(raw: string | null | undefined): string | null {
  const text = (raw ?? '').trim().replace(/\s+/g, ' ');
  // A control character left once the spaces are collapsed (a NUL byte, an escape): the API refuses it.
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return null;
  }
  return text.length === 0 || text.length > SEARCH_RULES.queryMax ? null : text;
}

/** The query the live search asks about: the search's own reading, from `suggestMin` characters; null below or out of bounds. */
export function suggestQueryText(raw: string | null | undefined): string | null {
  const text = searchQueryText(raw);
  return text !== null && text.length >= SEARCH_RULES.suggestMin ? text : null;
}

/**
 * The search's filters and sorts (story 06-02), one source for the web that builds the address
 * and the API that refuses anything else (`INVALID_FILTER`; the API's build does not compile
 * this package, its search-filters.spec.ts checks they agree). Keys, never labels: the French
 * names live in the web's messages.
 */
export const SEARCH_FILTERS = {
  /** The rayons of board Recherche, in its order (decision of 01/12/2026): one per book. */
  rayons: ['ROMANS', 'SCOLAIRE', 'JEUNESSE', 'BUSINESS', 'BD_MANGAS', 'RELIGION', 'ESSAIS'],
  /** The five conditions of the technical brief §5.4, best first. */
  conditions: ['NEW', 'LIKE_NEW', 'VERY_GOOD', 'GOOD', 'ACCEPTABLE'],
  /** The launch cities (01/12/2026), in this order everywhere they are listed. */
  cities: ['DOUALA', 'YAOUNDE', 'KRIBI', 'LIMBE', 'BUEA', 'BAFANG', 'BAFOUSSAM'],
  /** `relevance` is the default, never written in an address. */
  sorts: ['relevance', 'price-asc', 'price-desc', 'newest'],
  /** A price bound, in whole CFA francs: 0 to this. */
  priceMax: 100_000_000,
  /** A shop's slug, as the address carries it. */
  storeMaxLength: 120,
  /** The shop facet lists at most this many shops (the most copies first), plus the chosen one. */
  storeFacetLimit: 30,
} as const;

export type Rayon = (typeof SEARCH_FILTERS.rayons)[number];
export type BookConditionKey = (typeof SEARCH_FILTERS.conditions)[number];
export type City = (typeof SEARCH_FILTERS.cities)[number];
export type SearchSort = (typeof SEARCH_FILTERS.sorts)[number];

/** A language as the API accepts it: ISO 639-1, two lower-case letters. */
export const LANGUAGE_PATTERN = /^[a-z]{2}$/;
/** A shop's slug: lower-case letters, digits and hyphens. */
export const STORE_SLUG_PATTERN = /^[a-z0-9-]+$/;
