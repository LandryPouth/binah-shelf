import type { ApiClient, HomeData } from "@binah/openapi-client";
import { api } from "./api";
import type { Locale } from "./locale";

/** Seconds the home's data is reused, as the API's `Cache-Control` says. */
export const HOME_REVALIDATE_S = 60;

/** Longest the page waits for the home's data before it shows the error state instead. */
export const HOME_FETCH_TIMEOUT_MS = 3_000;

/** The places on the hero shelf (the API sends at most this many books). */
export const SHELF_MAX = 6;

/**
 * The public home's data in one call (`GET /v1/home`) in the page's language, shared by every
 * visitor of that language for 60 s (one cached copy per address, so per `lang`, story 15-14):
 * it holds no user data, so it is asked without the visitor's cookies. Throws when the
 * API fails or takes longer than 3 s; the page then shows its static sections and the
 * error state. `next.revalidate` reaches Next's fetch: openapi-fetch copies an option the
 * Request does not know onto the Request itself, where Next reads it (home-client test).
 */
export async function getHome(lang: Locale, client: ApiClient = api): Promise<HomeData> {
  const { data, response } = await client.GET("/v1/home", {
    params: { query: { lang } },
    next: { revalidate: HOME_REVALIDATE_S },
    signal: AbortSignal.timeout(HOME_FETCH_TIMEOUT_MS),
  });
  if (!response.ok || !data) throw new Error(`GET /v1/home failed with status ${response.status}`);
  return data;
}

/** Lives in lib/search.ts, which the browser may load (this file reads the server's API client). */
export { searchHref } from "./search";

/** A book's page: it opens on the book's default copy. */
export function bookHref(slug: string): string {
  return `/books/${encodeURIComponent(slug)}`;
}
