import type { ApiClient, SearchResults } from "@binah/openapi-client";
import { routes } from "./navigation";

/**
 * A page of results for `q` from the API, asked through a client that speaks for the
 * visitor: `visitorApi()` on the server, the site's own `/api` in the browser. Either
 * way the API throttles each reader on their own address, not every search under the
 * web server's one. Throws when the API fails. No server-only import here: the browser
 * loads this file for the pages after the first.
 */
export async function searchListings(q: string, page: number, client: ApiClient): Promise<SearchResults> {
  const { data, error, response } = await client.GET("/v1/search", {
    params: { query: { q, page } },
    cache: "no-store",
  });
  if (error !== undefined || !data) throw new Error(`GET /v1/search failed with status ${response.status}`);
  return data;
}

/** The book page opened on this copy (story 06-03 reads `listing`). */
export function listingHref(bookSlug: string, listingId: string): string {
  return `/books/${encodeURIComponent(bookSlug)}?listing=${encodeURIComponent(listingId)}`;
}

/** A page of the results, for links that work without JavaScript. */
export function searchPageHref(query: string, page: number): string {
  return `${routes.search}?${new URLSearchParams({ q: query, page: String(page) })}`;
}
