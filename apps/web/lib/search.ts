import type { ApiClient, CopyResults, SearchResults, SuggestResults } from "@binah/openapi-client";
import {
  type BookConditionKey,
  type City,
  LANGUAGE_PATTERN,
  type Rayon,
  SEARCH_FILTERS,
  SEARCH_RULES,
  type SearchSort,
  searchQueryText,
  STORE_SLUG_PATTERN,
} from "@binah/shared";
import { routes } from "./navigation";

/** The reader's page language, sent to the search (story 15-03): the web's locales. */
export type PageLanguage = "fr" | "en";

/**
 * What narrows and orders a search (story 06-02), as the address carries it. Keys only: the
 * labels are in the messages. The API checks them again (`INVALID_FILTER`); the web only ever
 * builds values it accepts.
 */
export type SearchFilterValues = {
  rayon: Rayon | null;
  /** Any of these; empty: every condition. In the brief's order, best first. */
  conditions: BookConditionKey[];
  priceMin: number | null;
  priceMax: number | null;
  language: string | null;
  city: City | null;
  store: string | null;
  sort: SearchSort;
};

/** A search as its address says it: the words (none with a filter alone) and the filters. */
export type SearchAddress = SearchFilterValues & { q: string | null };

export const NO_SEARCH_FILTERS: SearchFilterValues = {
  rayon: null,
  conditions: [],
  priceMin: null,
  priceMax: null,
  language: null,
  city: null,
  store: null,
  sort: "relevance",
};

type Params = Record<string, string | string[] | undefined>;

const all = (value: string | string[] | undefined) => (value === undefined ? [] : Array.isArray(value) ? value : [value]);
const first = (value: string | string[] | undefined) => all(value)[0];
const oneOf = <T extends string>(value: string | undefined, list: readonly T[]): T | null =>
  value !== undefined && (list as readonly string[]).includes(value) ? (value as T) : null;
const price = (value: string | undefined): number | null =>
  value !== undefined && /^\d{1,9}$/.test(value) && Number(value) <= SEARCH_FILTERS.priceMax ? Number(value) : null;

/**
 * The search an address asks for (`/search?q=oyono&condition=VERY_GOOD&priceMax=3000`). The
 * only place that reads the filters' parameters: a value the API would refuse (an unknown
 * condition, a typed price, an inverted range) is dropped, never sent, so an old or edited
 * link still shows results.
 */
export function readSearchAddress(params: Params): SearchAddress {
  const conditions = SEARCH_FILTERS.conditions.filter((condition) => all(params.condition).includes(condition));
  let priceMin = price(first(params.priceMin));
  let priceMax = price(first(params.priceMax));
  if (priceMin !== null && priceMax !== null && priceMin > priceMax) [priceMin, priceMax] = [null, null];
  const language = first(params.language);
  const store = first(params.store);
  return {
    q: searchQueryText(first(params.q)),
    rayon: oneOf(first(params.rayon), SEARCH_FILTERS.rayons),
    conditions,
    priceMin,
    priceMax,
    language: language !== undefined && LANGUAGE_PATTERN.test(language) ? language : null,
    city: oneOf(first(params.city), SEARCH_FILTERS.cities),
    store: store !== undefined && STORE_SLUG_PATTERN.test(store) && store.length <= SEARCH_FILTERS.storeMaxLength ? store : null,
    sort: oneOf(first(params.sort), SEARCH_FILTERS.sorts) ?? "relevance",
  };
}

/** The filters of the drawer and the bar, counted as the « Filtres » badge shows them: each condition, the price, the language, the city, the shop. */
export function activeFilterCount(filters: SearchFilterValues): number {
  const { conditions, priceMin, priceMax, language, city, store } = filters;
  return conditions.length + (priceMin !== null || priceMax !== null ? 1 : 0) + [language, city, store].filter((v) => v !== null).length;
}

/** Whether anything narrows the results (the rayon included; the sort is not a filter). */
export function hasSearchFilter(filters: SearchFilterValues): boolean {
  return filters.rayon !== null || activeFilterCount(filters) > 0;
}

/** The same search with no filter: the query's own results (« Effacer les filtres »). The order stays. */
export function withoutFilters(address: SearchAddress): SearchAddress {
  return { ...NO_SEARCH_FILTERS, q: address.q, sort: address.sort };
}

/** The API's parameters for these filters: only what is set; repeated `condition`. */
function filterQuery(filters: SearchFilterValues) {
  const { rayon, conditions, priceMin, priceMax, language, city, store, sort } = filters;
  return {
    ...(rayon === null ? {} : { rayon }),
    ...(conditions.length ? { condition: conditions } : {}),
    ...(priceMin === null ? {} : { priceMin }),
    ...(priceMax === null ? {} : { priceMax }),
    ...(language === null ? {} : { language }),
    ...(city === null ? {} : { city }),
    ...(store === null ? {} : { store }),
    ...(sort === "relevance" ? {} : { sort }),
  };
}

/**
 * The address of a search, in one fixed order (so the same search is the same address):
 * the words, then each set filter, the order when not by relevance, and `page` when given.
 */
export function searchAddressHref(address: SearchAddress, page?: number): string {
  const params = new URLSearchParams();
  if (address.q !== null) params.set("q", address.q);
  for (const [key, value] of Object.entries(filterQuery(address))) {
    for (const one of Array.isArray(value) ? value : [value]) params.append(key, String(one));
  }
  if (page !== undefined) params.set("page", String(page));
  const query = params.toString();
  return query ? `${routes.search}?${query}` : routes.search;
}

/**
 * A page of results for `q` (null: the filters alone) from the API, asked through a client
 * that speaks for the visitor: `visitorApi()` on the server, the site's own `/api` in the
 * browser. Either way the API throttles each reader on their own address, not every search
 * under the web server's one. Throws when the API fails. No server-only import here: the
 * browser loads this file for the pages after the first, and for the filters' live count.
 */
export async function searchListings(
  q: string | null,
  from: number | { after: string },
  client: ApiClient,
  options: { filters?: SearchFilterValues; signal?: AbortSignal; lang?: PageLanguage } = {},
): Promise<SearchResults> {
  const { filters = NO_SEARCH_FILTERS, signal, lang } = options;
  const { data, error, response } = await client.GET("/v1/search", {
    // A page number for an address (`?page=`), the previous page's `next` for the continued list.
    params: {
      query: {
        ...(q === null ? {} : { q }),
        ...filterQuery(filters),
        ...(typeof from === "number" ? { page: from } : { after: from.after }),
        // The page's language (story 15-03): at an equal match, its books first. A cursor keeps it.
        ...(lang && { lang }),
      },
    },
    cache: "no-store",
    signal,
  });
  if (error !== undefined || !data) {
    if ((error as { error?: { code?: string } } | undefined)?.error?.code === "INVALID_CURSOR") throw new InvalidCursorError();
    throw new Error(`GET /v1/search failed with status ${response.status}`);
  }
  return data;
}

/**
 * The API refused the `after` cursor (`INVALID_CURSOR`): one from an older list (a page kept from
 * before a deploy, story 04-10). Asking again with it fails again; the list starts over at page 1.
 */
export class InvalidCursorError extends Error {
  constructor() {
    super("GET /v1/search refused the cursor (INVALID_CURSOR)");
    this.name = "InvalidCursorError";
  }
}

/**
 * A shop's copies (`GET /v1/search/copies`, story 04-10): its page keeps one card per copy while
 * the search shows one card per book. Same words, filters (the shop's `store` required), pages
 * and cursors as `searchListings`.
 */
export async function shopCopies(
  q: string | null,
  from: number | { after: string },
  client: ApiClient,
  options: { filters: SearchFilterValues; signal?: AbortSignal },
): Promise<CopyResults> {
  const { filters, signal } = options;
  const { data, error, response } = await client.GET("/v1/search/copies", {
    params: {
      query: {
        ...(q === null ? {} : { q }),
        ...filterQuery(filters),
        ...(typeof from === "number" ? { page: from } : { after: from.after }),
      },
    },
    cache: "no-store",
    signal,
  });
  if (error !== undefined || !data) throw new Error(`GET /v1/search/copies failed with status ${response.status}`);
  return data;
}

/** A live search the API did not answer: its HTTP status, and for a 429 how long to wait (`Retry-After`, seconds). */
export class SuggestError extends Error {
  constructor(
    readonly status: number,
    readonly retryAfterS: number | null,
  ) {
    super(`GET /v1/search/suggest failed with status ${status}`);
  }
}

/**
 * What the live search shows for `q` (story 06-05), from the browser through the site's
 * own `/api`. `signal` aborts it when the reader types on. Throws a `SuggestError` when the
 * API fails. The browser's own cache may answer (the API marks an answer reusable for 30 s:
 * a backspace, the same prefix typed again).
 */
export async function suggestListings(q: string, signal: AbortSignal, client: ApiClient, lang?: PageLanguage): Promise<SuggestResults> {
  const { data, error, response } = await client.GET("/v1/search/suggest", { params: { query: { q, ...(lang && { lang }) } }, signal });
  if (error !== undefined || !data) {
    const retryAfter = Number.parseInt(response.headers.get("retry-after") ?? "", 10);
    throw new SuggestError(response.status, Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : null);
  }
  return data;
}

/** How long the live search stays quiet after a 429 without `Retry-After`: the API's window (120 a minute per address). */
export const SUGGEST_QUIET_S = 60;

/**
 * `ask`, kept quiet after the API refused it for too many requests (429): until the
 * `Retry-After` it gave (at most SUGGEST_QUIET_S), every call fails at once without reaching
 * the network, instead of a request per key that only feeds the limit (review 06-05: readers
 * behind one mobile operator's address share it). The dropdown shows nothing meanwhile; Enter
 * still opens the full search, which has its own budget.
 */
export function quietAfterRateLimit<A extends unknown[], R>(ask: (...args: A) => Promise<R>, now: () => number = Date.now) {
  let quietUntil = 0;
  return async (...args: A): Promise<R> => {
    if (now() < quietUntil) throw new SuggestError(429, null);
    try {
      return await ask(...args);
    } catch (error) {
      if (error instanceof SuggestError && error.status === 429) quietUntil = now() + Math.min(error.retryAfterS ?? SUGGEST_QUIET_S, SUGGEST_QUIET_S) * 1000;
      throw error;
    }
  };
}

/**
 * The book page with every shop's offer (story 04-10: a book card opens it, with no `listing`);
 * `language`: the one the search was filtered on, which the page then shows (story 15-13).
 */
export function bookHref(bookSlug: string, language?: string | null): string {
  const query = language ? `?${new URLSearchParams({ language })}` : "";
  return `/books/${encodeURIComponent(bookSlug)}${query}`;
}

/** The book page opened on this copy (story 06-03 reads `listing`). */
export function listingHref(bookSlug: string, listingId: string): string {
  return `/books/${encodeURIComponent(bookSlug)}?listing=${encodeURIComponent(listingId)}`;
}

/** A search for `query`, as the hero's chips and field, the live search and the idle page open it. */
export function searchHref(query: string): string {
  return `${routes.search}?${new URLSearchParams({ q: query })}`;
}

/** A page of the results, for links that work without JavaScript: the same search (filters kept), at `page`. */
export function searchPageHref(address: SearchAddress, page: number): string {
  return searchAddressHref(address, page);
}

/** The last page an address may ask for: the results' last, never past the API's bound. */
export function lastSearchPage(results: Pick<SearchResults, "total" | "pageSize">): number {
  return Math.min(Math.ceil(results.total / results.pageSize), SEARCH_RULES.maxPage);
}
