import type { ApiClient, SearchResults } from "@binah/openapi-client";
import { visitorApi } from "./api";

/**
 * A page of results for `q` from the API. It speaks for the visitor (`visitorApi`), so
 * the API throttles each reader on their own address, not every search under the web
 * server's one. Throws when the API fails: the page shows its error state.
 */
export async function searchListings(q: string, page = 1, client?: ApiClient): Promise<SearchResults> {
  const { data, error, response } = await (client ?? (await visitorApi())).GET("/v1/search", {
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
