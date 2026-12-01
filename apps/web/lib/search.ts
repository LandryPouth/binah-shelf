import type { ApiClient, SearchResults, SuggestResults } from "@binah/openapi-client";
import { SEARCH_RULES } from "@binah/shared";
import { routes } from "./navigation";

/**
 * A page of results for `q` from the API, asked through a client that speaks for the
 * visitor: `visitorApi()` on the server, the site's own `/api` in the browser. Either
 * way the API throttles each reader on their own address, not every search under the
 * web server's one. Throws when the API fails. No server-only import here: the browser
 * loads this file for the pages after the first.
 */
export async function searchListings(q: string, from: number | { after: string }, client: ApiClient): Promise<SearchResults> {
  const { data, error, response } = await client.GET("/v1/search", {
    // A page number for an address (`?page=`), the previous page's `next` for the continued list.
    params: { query: typeof from === "number" ? { q, page: from } : { q, after: from.after } },
    cache: "no-store",
  });
  if (error !== undefined || !data) throw new Error(`GET /v1/search failed with status ${response.status}`);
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
export async function suggestListings(q: string, signal: AbortSignal, client: ApiClient): Promise<SuggestResults> {
  const { data, error, response } = await client.GET("/v1/search/suggest", { params: { query: { q } }, signal });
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

/** The book page opened on this copy (story 06-03 reads `listing`). */
export function listingHref(bookSlug: string, listingId: string): string {
  return `/books/${encodeURIComponent(bookSlug)}?listing=${encodeURIComponent(listingId)}`;
}

/** A search for `query`, as the hero's chips and field, the live search and the idle page open it. */
export function searchHref(query: string): string {
  return `${routes.search}?${new URLSearchParams({ q: query })}`;
}

/** A page of the results, for links that work without JavaScript. */
export function searchPageHref(query: string, page: number): string {
  return `${routes.search}?${new URLSearchParams({ q: query, page: String(page) })}`;
}

/** The last page an address may ask for: the results' last, never past the API's bound. */
export function lastSearchPage(results: Pick<SearchResults, "total" | "pageSize">): number {
  return Math.min(Math.ceil(results.total / results.pageSize), SEARCH_RULES.maxPage);
}
