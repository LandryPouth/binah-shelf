/**
 * What the search's filters and sort accept (story 06-02), read from the query string before
 * any SQL. The lists are the database's enums; they match `SEARCH_FILTERS` of packages/shared,
 * which the web builds its addresses from (search-filters.spec.ts checks they agree). Hostile
 * input: a value of the wrong shape (an object, a repeated single value), unknown, or out of
 * bounds is refused as a whole, never partly applied.
 */
import { BookCondition, City, Rayon } from '../generated/prisma/enums.js';

export const RAYONS = Object.values(Rayon);
export const CONDITIONS = Object.values(BookCondition);
/**
 * The launch cities (01/12/2026), in the order readers see them: Douala first, not the enum's
 * order (Postgres appends a new value after the others). Every value of `City`, once each
 * (search-filters.spec.ts checks it).
 */
export const CITIES: readonly City[] = [City.DOUALA, City.YAOUNDE, City.KRIBI, City.LIMBE, City.BUEA, City.BAFANG, City.BAFOUSSAM];
export const SEARCH_SORTS = ['relevance', 'price-asc', 'price-desc', 'newest'] as const;
export type SearchSort = (typeof SEARCH_SORTS)[number];
/** A price bound, in whole CFA francs: 0 to this. */
export const PRICE_MAX = 100_000_000;
export const STORE_MAX_LENGTH = 120;
/** The shop facet lists at most this many shops, the most copies first, plus the chosen one (review 06-02, P2-2). */
export const STORE_FACET_LIMIT = 30;
const LANGUAGE = /^[a-z]{2}$/;
/** A shop's slug as the contract states it (`pattern` of `store`, review 06-02, P3-6). */
export const STORE_SLUG = /^[a-z0-9-]+$/;
const PRICE = /^\d{1,9}$/;

export type SearchFilters = {
  rayon: Rayon | null;
  /** Any of these; empty: every condition. */
  conditions: BookCondition[];
  priceMin: number | null;
  priceMax: number | null;
  language: string | null;
  city: City | null;
  /** A shop's slug; an unknown one leaves no result, it is not an error. */
  store: string | null;
};

/** The query-string fields, as they arrive (strings, arrays when repeated, objects when bracketed). */
export type RawSearchFilters = Partial<Record<'rayon' | 'condition' | 'priceMin' | 'priceMax' | 'language' | 'city' | 'store' | 'sort', unknown>>;

export type ReadFilters =
  | { ok: true; filters: SearchFilters; sort: SearchSort }
  | { ok: false; message: string };

const refused = (message: string): ReadFilters => ({ ok: false, message });
const UNKNOWN = 'Ce filtre n’existe pas : effacez les filtres et relancez la recherche.';
const PRICE_TWICE = 'Un prix minimum ou maximum se donne une seule fois : effacez les filtres et relancez la recherche.';

/** One value, or absent; an array (the field repeated) or an object is not one value. */
function single(raw: unknown): string | null | undefined {
  if (raw === undefined) return null;
  return typeof raw === 'string' ? raw : undefined;
}

function oneOf<T extends string>(raw: unknown, list: readonly T[]): T | null | undefined {
  const value = single(raw);
  if (value === null || value === undefined) return value;
  return (list as readonly string[]).includes(value) ? (value as T) : undefined;
}

function price(raw: unknown): number | null | undefined {
  const value = single(raw);
  if (value === null || value === undefined) return value;
  if (!PRICE.test(value)) return undefined;
  const n = Number(value);
  return n <= PRICE_MAX ? n : undefined;
}

export function readSearchFilters(raw: RawSearchFilters): ReadFilters {
  if (Array.isArray(raw.priceMin) || Array.isArray(raw.priceMax)) return refused(PRICE_TWICE);
  const rayon = oneOf(raw.rayon, RAYONS);
  const city = oneOf(raw.city, CITIES);
  const sort = oneOf(raw.sort, SEARCH_SORTS);
  const priceMin = price(raw.priceMin);
  const priceMax = price(raw.priceMax);
  const language = single(raw.language);
  const store = single(raw.store);
  const conditionList = raw.condition === undefined ? [] : Array.isArray(raw.condition) ? raw.condition : [raw.condition];
  if ([rayon, city, sort, priceMin, priceMax, language, store].includes(undefined)) return refused(UNKNOWN);
  if (conditionList.length > CONDITIONS.length || !conditionList.every((c) => typeof c === 'string' && (CONDITIONS as string[]).includes(c)))
    return refused(UNKNOWN);
  if (language !== null && !LANGUAGE.test(language as string)) return refused(UNKNOWN);
  if (store !== null && (!STORE_SLUG.test(store as string) || (store as string).length > STORE_MAX_LENGTH)) return refused(UNKNOWN);
  if (priceMin != null && priceMax != null && priceMin > priceMax)
    return refused('Le prix minimum doit être inférieur ou égal au prix maximum.');
  return {
    ok: true,
    sort: sort ?? 'relevance',
    filters: {
      rayon: rayon ?? null,
      conditions: [...new Set(conditionList as BookCondition[])],
      priceMin: priceMin ?? null,
      priceMax: priceMax ?? null,
      language: language ?? null,
      city: city ?? null,
      store: store ?? null,
    },
  };
}

/** Whether any filter narrows the results: a search without words needs one (the sort is not one). */
export function hasFilter(filters: SearchFilters): boolean {
  const { conditions, ...single } = filters;
  return conditions.length > 0 || Object.values(single).some((value) => value !== null);
}
