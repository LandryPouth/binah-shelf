import type { ApiClient, Cart } from "@binah/openapi-client";
import { type ApiFailure, readApiFailure } from "./api-errors";
import { fetchWithSession } from "./session-client";

/**
 * The reader's cart (story 07-01; the order is placed from `/checkout`, `lib/checkout.ts`, story 07-04). The API keys every call on the
 * session (its httpOnly cookies), never on an id sent from here, and computes every total and
 * availability: this file only carries them. No server-only import: the add button loads it in the browser.
 */

/** The cart as the page reads it, or signed out between the guard and the data. */
export type CartRead = { signedOut: false; cart: Cart } | { signedOut: true };

/** `GET /v1/cart` through a client that speaks for the visitor (`visitorApi()`). Throws when the API fails. */
export async function readCart(client: ApiClient): Promise<CartRead> {
  const { data, response } = await client.GET("/v1/cart", { cache: "no-store" });
  if (response.status === 401) return { signedOut: true };
  if (!data) throw new Error(`GET /v1/cart failed with status ${response.status}`);
  return { signedOut: false, cart: data };
}

/** The copies in the reader's cart (story 07-02's book page); none when signed out or when the API fails. */
export async function readCartListingIds(client: ApiClient): Promise<Set<string>> {
  try {
    const read = await readCart(client);
    return new Set(read.signedOut ? [] : read.cart.items.map((item) => item.copy.listingId));
  } catch {
    return new Set();
  }
}

/**
 * Why a call did not do what was asked: `signedOut` (sign in, then tap again), `refused` (a 404
 * or 409: its `code`, `details` and request id, said in the page's language by `errorText` of
 * `lib/api-errors.ts`; never the API's French `message`, story 12-02), `rateLimited` (429: too many
 * cart writes from this account in a minute, story 14-03, worded by the page in its language),
 * `failed` (network, server).
 */
export type CartFailure =
  | { ok: false; error: "signedOut" }
  | ({ ok: false; error: "refused"; code: string } & Omit<ApiFailure, "code">)
  | { ok: false; error: "rateLimited" }
  | { ok: false; error: "failed" };

async function refusal(res: Response): Promise<CartFailure> {
  if (res.status === 401) return { ok: false, error: "signedOut" };
  if (res.status === 429) return { ok: false, error: "rateLimited" };
  // 403: only the terms refusal has a sentence of its own (the reader declined the step, story 13-03).
  if (res.status === 403 || res.status === 404 || res.status === 409) {
    const failure = readApiFailure(await res.json().catch(() => null), res.status);
    if (failure.code && (res.status !== 403 || failure.code === "TERMS_NOT_ACCEPTED"))
      return { ok: false, error: "refused", ...failure, code: failure.code };
  }
  return { ok: false, error: "failed" };
}

/**
 * The cart's shop as a 409 `CART_OTHER_SHOP` names it (story 07-02), for the conflict drawer:
 * `null` when the API named none (its shop is no longer approved) or the answer is not one.
 */
export function conflictShop(failure: CartFailure): { slug: string; name: string } | null {
  if (failure.error !== "refused" || failure.code !== "CART_OTHER_SHOP") return null;
  const store = (failure.details as { store?: unknown } | undefined)?.store as { slug?: unknown; name?: unknown } | null | undefined;
  return store && typeof store.slug === "string" && typeof store.name === "string" ? { slug: store.slug, name: store.name } : null;
}

async function cartAnswer(res: Response): Promise<{ ok: true; cart: Cart } | CartFailure> {
  if (!res.ok) return refusal(res);
  try {
    return { ok: true, cart: (await res.json()) as Cart };
  } catch {
    return { ok: false, error: "failed" };
  }
}

/**
 * `PUT /v1/cart/items/{listingId}` from the browser: the line set to `quantity`; the cart as it
 * now is (lines, total, count, suggestions). `replace` (story 07-02's drawer): a cart of another
 * shop is emptied first, in the same request.
 */
export async function putCartItem(
  listingId: string,
  quantity: number,
  { replace = false, send = fetch }: { replace?: boolean; send?: typeof fetch } = {},
): Promise<{ ok: true; cart: Cart } | CartFailure> {
  let res: Response;
  try {
    res = await fetchWithSession(
      `/api/v1/cart/items/${encodeURIComponent(listingId)}${replace ? "?replace=true" : ""}`,
      { method: "PUT", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ quantity }) },
      send,
    );
  } catch {
    return { ok: false, error: "failed" };
  }
  return cartAnswer(res);
}

/**
 * « Retirer » (story 07-02): `DELETE /v1/cart/items/{listingId}` (idempotent), then the cart as
 * it now is (`GET /v1/cart`), so every figure on screen is still the API's.
 */
export async function removeCartItem(listingId: string, send: typeof fetch = fetch): Promise<{ ok: true; cart: Cart } | CartFailure> {
  try {
    const res = await fetchWithSession(`/api/v1/cart/items/${encodeURIComponent(listingId)}`, { method: "DELETE", credentials: "same-origin" }, send);
    if (!res.ok) return refusal(res);
    return cartAnswer(await fetchWithSession("/api/v1/cart", { credentials: "same-origin", cache: "no-store" }, send));
  } catch {
    return { ok: false, error: "failed" };
  }
}

/** The order page's address: `/orders/BNH-0712-0001`. */
export const orderHref = (ref: string) => `/orders/${encodeURIComponent(ref)}`;
