import type { ApiClient, ShelfCopy } from "@binah/openapi-client";
import { fetchWithSession } from "./session-client";

/**
 * « Mon étagère » (story 06-06). The API keys every call on the session (its httpOnly
 * cookies), never on an id sent from here. No server-only import: the heart and the shelf's
 * remove buttons load this file in the browser.
 */

/** The shelf as the page reads it: the kept copies, or signed out between the guard and the data. */
export type ShelfRead = { signedOut: false; items: ShelfCopy[] } | { signedOut: true };

/** `GET /v1/shelf` through a client that speaks for the visitor (`visitorApi()`). Throws when the API fails. */
export async function readShelf(client: ApiClient): Promise<ShelfRead> {
  const { data, response } = await client.GET("/v1/shelf", { cache: "no-store" });
  if (response.status === 401) return { signedOut: true };
  if (!data) throw new Error(`GET /v1/shelf failed with status ${response.status}`);
  return { signedOut: false, items: data.items };
}

/**
 * The copies the signed-in reader keeps, for the first state of the book page's hearts (one per
 * offer, story 04-09): one read of the shelf. Any failure (signed out, API down) reads as none
 * kept: the hearts are never worth failing the page.
 */
export async function readKeptIds(client: ApiClient): Promise<Set<string>> {
  try {
    const shelf = await readShelf(client);
    return new Set(shelf.signedOut ? [] : shelf.items.map((item) => item.listingId));
  } catch {
    return new Set();
  }
}

/** Why keeping or removing did not happen: keys of `shelf.errors` in fr.json. */
export type ShelfError = "signedOut" | "full" | "gone" | "failed";
export type ShelfOutcome = { ok: true } | { ok: false; error: ShelfError };

/**
 * Keeps (`PUT`) or removes (`DELETE`) one copy, from the browser, through the site's own
 * origin. Both are idempotent: the last tap wins, whatever another tab did.
 */
export async function setKept(listingId: string, kept: boolean, send: typeof fetch = fetch): Promise<ShelfOutcome> {
  let res: Response;
  try {
    res = await fetchWithSession(
      `/api/v1/shelf/${encodeURIComponent(listingId)}`,
      { method: kept ? "PUT" : "DELETE", credentials: "same-origin" },
      send,
    );
  } catch {
    return { ok: false, error: "failed" };
  }
  if (res.ok) return { ok: true };
  if (res.status === 401) return { ok: false, error: "signedOut" };
  if (res.status === 404) return { ok: false, error: "gone" };
  if (res.status === 409) return { ok: false, error: "full" };
  return { ok: false, error: "failed" };
}

/** The first word of the reader's name, for the shelf's eyebrow (« Aïcha · 9 livres gardés »). */
export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? "";
}

/** The board's spine heights (`170 + (i × 37) mod 70` of 250 px), as shares of the shelf's height. */
export function spineHeight(index: number): number {
  return (170 + ((index * 37) % 70)) / 250;
}
