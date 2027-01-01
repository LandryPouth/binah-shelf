import type { ApiClient, ConnectedHome, ReaderTaste } from "@binah/openapi-client";
import type { Locale } from "./locale";
import { fetchWithSession, refusedForTerms } from "./session-client";

/**
 * The connected home (story 11-07). The API keys every call on the session (its httpOnly cookies),
 * never on an id sent from here, and never lets an answer be cached. No server-only import: the
 * tastes dialog and the book page's view load this file in the browser.
 */

/** The tastes a reader may choose, in the dialog's order (the 7 rayons, then English and used books). */
export const TASTES: readonly ReaderTaste[] = ["ROMANS", "SCOLAIRE", "JEUNESSE", "BUSINESS", "BD_MANGAS", "RELIGION", "ESSAIS", "ENGLISH", "USED"];

/** The home as the page reads it, or signed out (the public home then). */
export type ConnectedHomeRead = { signedOut: false; home: ConnectedHome } | { signedOut: true };

/** `GET /v1/me/home` in the page's language, through a client that speaks for the visitor (`visitorApi()`). Throws when the API fails. */
export async function readConnectedHome(client: ApiClient, lang: Locale): Promise<ConnectedHomeRead> {
  const { data, response } = await client.GET("/v1/me/home", { params: { query: { lang } }, cache: "no-store" });
  if (response.status === 401) return { signedOut: true };
  if (!data) throw new Error(`GET /v1/me/home failed with status ${response.status}`);
  return { signedOut: false, home: data };
}

/** Why the tastes were not saved: keys of `connectedHome.tastes.errors`. */
export type TastesError = "signedOut" | "terms" | "failed";

/** « Mettre à jour »: the reader's tastes, from the browser, through the site's own origin. */
export async function saveTastes(tastes: readonly ReaderTaste[], send: typeof fetch = fetch): Promise<{ ok: true } | { ok: false; error: TastesError }> {
  let res: Response;
  try {
    res = await fetchWithSession(
      "/api/v1/me/tastes",
      { method: "PUT", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ tastes }) },
      send,
    );
  } catch {
    return { ok: false, error: "failed" };
  }
  if (res.ok) return { ok: true };
  // Story 13-03: the acceptance step declined.
  if (await refusedForTerms(res)) return { ok: false, error: "terms" };
  return { ok: false, error: res.status === 401 ? "signedOut" : "failed" };
}

/**
 * A signed-in reader opened a book's page (owner decision 5): one more signal for their picks,
 * recorded at most once a day by the API, never shown to shops. Sent as a beacon (same origin, the
 * session's cookies): it never holds the page, survives leaving it, and is never worth an error —
 * a refusal (an expired session) or a browser without beacons drops it.
 */
export function recordBookView(bookSlug: string, nav: Pick<Navigator, "sendBeacon"> | undefined = globalThis.navigator): boolean {
  if (typeof nav?.sendBeacon !== "function") return false;
  try {
    return nav.sendBeacon("/api/v1/me/views", new Blob([JSON.stringify({ bookSlug })], { type: "application/json" }));
  } catch {
    return false;
  }
}
