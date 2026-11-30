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

/**
 * What the live search shows for `q` (story 06-05), from the browser through the site's
 * own `/api`. `signal` aborts it when the reader types on. Throws when the API fails.
 */
export async function suggestListings(q: string, signal: AbortSignal, client: ApiClient): Promise<SuggestResults> {
  const { data, error, response } = await client.GET("/v1/search/suggest", { params: { query: { q } }, signal, cache: "no-store" });
  if (error !== undefined || !data) throw new Error(`GET /v1/search/suggest failed with status ${response.status}`);
  return data;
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
