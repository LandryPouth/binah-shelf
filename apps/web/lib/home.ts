import type { ApiClient, HomeData } from "@binah/openapi-client";
import { api } from "./api";
import { routes } from "./navigation";

/** Seconds the home's data is reused, as the API's `Cache-Control` says. */
export const HOME_REVALIDATE_S = 60;

/** Longest the page waits for the home's data before it shows the error state instead. */
export const HOME_FETCH_TIMEOUT_MS = 3_000;

/** The hero shelf is drawn only with at least this many books in stock. */
export const SHELF_MIN_BOOKS = 3;

/**
 * The public home's data in one call (`GET /v1/home`), shared by every visitor for 60 s:
 * it holds no user data, so it is asked without the visitor's cookies. Throws when the
 * API fails or takes longer than 3 s; the page then shows its static sections and the
 * error state. `next.revalidate` reaches Next's fetch: openapi-fetch copies an option the
 * Request does not know onto the Request itself, where Next reads it (home-client test).
 */
export async function getHome(client: ApiClient = api): Promise<HomeData> {
  const { data, response } = await client.GET("/v1/home", {
    next: { revalidate: HOME_REVALIDATE_S },
    signal: AbortSignal.timeout(HOME_FETCH_TIMEOUT_MS),
  });
  if (!response.ok || !data) throw new Error(`GET /v1/home failed with status ${response.status}`);
  return data;
}

/** A search for `query`, as the hero's chips and field open it. */
export function searchHref(query: string): string {
  return `${routes.search}?${new URLSearchParams({ q: query })}`;
}

/** A book's page: it opens on the book's default copy. */
export function bookHref(slug: string): string {
  return `/books/${encodeURIComponent(slug)}`;
}
