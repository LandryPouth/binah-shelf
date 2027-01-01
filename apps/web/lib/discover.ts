import type { ApiClient, DiscoverData } from "@binah/openapi-client";
import { api } from "./api";
import type { Locale } from "./locale";

/** Seconds the shelves are reused, as the API's `Cache-Control` says. */
export const DISCOVER_REVALIDATE_S = 60;

/** Longest the page waits for the shelves before it shows the error block instead. */
export const DISCOVER_FETCH_TIMEOUT_MS = 3_000;

/** The shelves, or why there are none: the page draws each case, it never throws. */
export type DiscoverAnswer = { ok: true; data: DiscoverData } | { ok: false };

/**
 * The idle search page's shelves (`GET /v1/discover`, story 16-03) in the page's language, shared
 * by every visitor of that language for 60 s: no user data, so asked without the visitor's cookies (as the home). A failure or a wait
 * over 3 s answers `{ ok: false }`: the page keeps its chips and shows the error block.
 */
export async function getDiscover(lang: Locale, client: ApiClient = api): Promise<DiscoverAnswer> {
  try {
    const { data, response } = await client.GET("/v1/discover", {
      params: { query: { lang } },
      next: { revalidate: DISCOVER_REVALIDATE_S },
      signal: AbortSignal.timeout(DISCOVER_FETCH_TIMEOUT_MS),
    });
    return response.ok && data ? { ok: true, data } : { ok: false };
  } catch {
    return { ok: false };
  }
}
